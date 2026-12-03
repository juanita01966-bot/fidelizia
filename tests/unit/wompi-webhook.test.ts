import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as wompiWebhookPost } from '@/app/api/v1/webhooks/wompi/route';
import { POST as masterSimulatePost } from '@/app/api/v1/master/billing/simulate/route';
import {
  isSimulationAllowed,
  verifyWompiWebhookChecksum,
  type WompiWebhookPayload,
} from '@/lib/billing/wompi-service';
import {
  MASTER_SESSION_COOKIE_NAME,
  signMasterSessionToken,
} from '@/lib/auth/master-session';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/token';
import {
  resetSupabaseAdmin,
  setSupabaseAdminForTests,
  type SupabaseAdminClient,
} from '@/lib/supabase/server';

const EVENTS_SECRET = 'test_events_secret_wompi_fidelizia_123456';
const MASTER_SECRET = 'master-secret-wompi-test-32-chars-minimum!!';
const MERCHANT_SECRET = 'merchant-secret-wompi-test-32-chars-minimum!!';

function signWompiPayload(
  payload: Omit<WompiWebhookPayload, 'signature'> & {
    signature: { properties: string[]; checksum?: string };
  },
  secret = EVENTS_SECRET
): WompiWebhookPayload {
  const getNested = (obj: Record<string, unknown> | undefined, path: string): unknown => {
    let curr: unknown = obj;
    for (const seg of path.split('.')) {
      if (curr && typeof curr === 'object') {
        curr = (curr as Record<string, unknown>)[seg];
      } else {
        return undefined;
      }
    }
    return curr;
  };

  let raw = '';
  for (const prop of payload.signature.properties) {
    raw += String(getNested(payload.data, prop));
  }
  raw += String(payload.timestamp);
  raw += secret;

  const checksum = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  return {
    ...payload,
    signature: {
      properties: payload.signature.properties,
      checksum,
    },
  };
}

function createBillingSupabaseMock() {
  const recordedEvents = new Set<string>();
  const invoiceUpdates: Array<Record<string, unknown>> = [];
  const merchantUpdates: Array<Record<string, unknown>> = [];
  const createdInvoices: Array<Record<string, unknown>> = [];

  const merchantRow = {
    id: '00000000-0000-0000-0000-000000000001',
    slug: 'cafe-canelo',
    name: 'Café Canelo',
    is_active: true,
    subscription_status: 'past_due',
    plan_price_cop: 300000,
    trial_ends_at: null,
    current_period_end: null,
    grace_until: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    suspended_reason: null,
    billing_provider: 'wompi',
    wompi_payment_source_id: 'src_123',
    wompi_customer_email: 'owner@canelo.com',
    card_brand: 'VISA',
    card_last4: '4242',
    card_exp: '12/30',
  };

  const invoiceRow = {
    id: '00000000-0000-0000-0000-000000000101',
    merchant_id: merchantRow.id,
    reference: 'FDZ-CAFECANELO-202612-ABCD1234',
    amount_cop: 300000,
    currency: 'COP',
    status: 'pending',
    provider: 'wompi',
    payment_method: 'card',
    provider_tx_id: null,
    period_start: null,
    period_end: null,
    paid_at: null,
    is_simulated: false,
    recorded_by: null,
    notes: null,
    metadata: {},
    created_at: new Date().toISOString(),
  };

  const client = {
    from: (table: string) => {
      if (table === 'billing_invoices') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({
                data: val === invoiceRow.reference ? { ...invoiceRow } : null,
                error: null,
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => {
            invoiceUpdates.push(patch);
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({
                    data: { ...invoiceRow, ...patch },
                    error: null,
                  }),
                }),
              }),
            };
          },
          insert: (row: Record<string, unknown>) => {
            createdInvoices.push(row);
            return {
              select: () => ({
                single: async () => ({
                  data: {
                    id: '00000000-0000-0000-0000-000000000202',
                    created_at: new Date().toISOString(),
                    ...row,
                  },
                  error: null,
                }),
              }),
            };
          },
        };
      }

      if (table === 'billing_events') {
        return {
          insert: (row: { provider: string; event_id: string }) => {
            const key = `${row.provider}:${row.event_id}`;
            const isDup = recordedEvents.has(key);
            if (!isDup) recordedEvents.add(key);
            return {
              select: () => ({
                single: async () => {
                  if (isDup) {
                    return {
                      data: null,
                      error: { code: '23505', message: 'duplicate key value violates unique constraint' },
                    };
                  }
                  return {
                    data: {
                      id: '00000000-0000-0000-0000-000000000303',
                      processed_at: new Date().toISOString(),
                      ...row,
                    },
                    error: null,
                  };
                },
              }),
            };
          },
        };
      }

      if (table === 'merchants') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({
                data: val === merchantRow.id ? { ...merchantRow } : null,
                error: null,
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => {
            merchantUpdates.push(patch);
            Object.assign(merchantRow, patch);
            return {
              eq: () => ({
                select: () => ({
                  single: async () => ({
                    data: { ...merchantRow },
                    error: null,
                  }),
                }),
              }),
            };
          },
        };
      }

      if (table === 'security_audit_logs') {
        return {
          insert: async () => ({ data: null, error: null }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as SupabaseAdminClient;

  return {
    client,
    merchantRow,
    invoiceRow,
    invoiceUpdates,
    merchantUpdates,
    createdInvoices,
  };
}

describe('Wompi Webhook Checksum, Idempotency & Simulator Double Lock', () => {
  const envBackup: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    'WOMPI_EVENTS_SECRET',
    'ALLOW_PAYMENT_SIMULATION',
    'BILLING_MODE',
    'MASTER_SESSION_SECRET',
    'AUTH_SESSION_SECRET',
    'SECURITY_LOG_PEPPER',
  ];

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      envBackup[key] = process.env[key];
    }
    process.env.WOMPI_EVENTS_SECRET = EVENTS_SECRET;
    process.env.MASTER_SESSION_SECRET = MASTER_SECRET;
    process.env.AUTH_SESSION_SECRET = MERCHANT_SECRET;
    process.env.SECURITY_LOG_PEPPER = 'test-pepper-wompi';
    resetSupabaseAdmin();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetSupabaseAdmin();
    for (const key of ENV_KEYS) {
      if (envBackup[key] === undefined) delete process.env[key];
      else process.env[key] = envBackup[key];
    }
  });

  it('verifyWompiWebhookChecksum validates SHA-256 signature and rejects altered payloads', () => {
    const signed = signWompiPayload({
      event: 'transaction.updated',
      timestamp: 1733200000,
      data: {
        transaction: {
          id: 'tx_wompi_001',
          status: 'APPROVED',
          amount_in_cents: 30000000,
          reference: 'FDZ-CAFECANELO-202612-ABCD1234',
        },
      },
      signature: {
        properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      },
    });

    // Valid body checksum
    expect(verifyWompiWebhookChecksum(signed)).toBe(true);

    // Valid matching header checksum
    expect(
      verifyWompiWebhookChecksum(signed, { headerChecksum: signed.signature?.checksum })
    ).toBe(true);

    // Altered amount in payload -> false
    const tamperedPayload: WompiWebhookPayload = {
      ...signed,
      data: {
        transaction: {
          ...(signed.data?.transaction as Record<string, unknown>),
          amount_in_cents: 100,
        },
      },
    };
    expect(verifyWompiWebhookChecksum(tamperedPayload)).toBe(false);

    // Altered checksum -> false
    const tamperedChecksum: WompiWebhookPayload = {
      ...signed,
      signature: {
        ...signed.signature,
        checksum: '0'.repeat(64),
      },
    };
    expect(verifyWompiWebhookChecksum(tamperedChecksum)).toBe(false);

    // Altered header checksum even when body checksum matches -> false
    expect(verifyWompiWebhookChecksum(signed, { headerChecksum: 'f'.repeat(64) })).toBe(false);
  });

  it('POST /api/v1/webhooks/wompi rejects tampered signature with 401 and handles duplicate webhooks idempotently', async () => {
    const mock = createBillingSupabaseMock();
    setSupabaseAdminForTests(mock.client);

    const signed = signWompiPayload({
      event: 'transaction.updated',
      timestamp: 1733200100,
      data: {
        transaction: {
          id: 'tx_wompi_002',
          status: 'APPROVED',
          amount_in_cents: 30000000,
          reference: mock.invoiceRow.reference,
          payment_method_type: 'CARD',
        },
      },
      signature: {
        properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      },
    });

    // 1. Altered checksum -> 401
    const badReq = new NextRequest('http://localhost/api/v1/webhooks/wompi', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-event-checksum': 'a'.repeat(64),
      },
      body: JSON.stringify(signed),
    });
    const badRes = await wompiWebhookPost(badReq);
    expect(badRes.status).toBe(401);
    expect((await badRes.json()).error).toBe('INVALID_WEBHOOK_SIGNATURE');
    expect(mock.invoiceUpdates).toHaveLength(0);

    // 2. First valid delivery -> 200, duplicate: false, activates merchant & marks invoice paid
    const firstReq = new NextRequest('http://localhost/api/v1/webhooks/wompi', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-event-checksum': signed.signature!.checksum!,
      },
      body: JSON.stringify(signed),
    });
    const firstRes = await wompiWebhookPost(firstReq);
    expect(firstRes.status).toBe(200);
    const firstBody = await firstRes.json();
    expect(firstBody.received).toBe(true);
    expect(firstBody.duplicate).toBe(false);
    expect(mock.invoiceUpdates).toHaveLength(1);
    expect(mock.invoiceUpdates[0].status).toBe('paid');
    expect(mock.merchantUpdates).toHaveLength(1);
    expect(mock.merchantUpdates[0].subscription_status).toBe('active');

    // 3. Exact duplicate delivery -> 200, duplicate: true, NO extra DB mutations
    const secondReq = new NextRequest('http://localhost/api/v1/webhooks/wompi', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-event-checksum': signed.signature!.checksum!,
      },
      body: JSON.stringify(signed),
    });
    const secondRes = await wompiWebhookPost(secondReq);
    expect(secondRes.status).toBe(200);
    const secondBody = await secondRes.json();
    expect(secondBody.received).toBe(true);
    expect(secondBody.duplicate).toBe(true);
    expect(mock.invoiceUpdates).toHaveLength(1);
    expect(mock.merchantUpdates).toHaveLength(1);
  });

  it('enforces simulator double lock (requires Master 3FA session AND ALLOW_PAYMENT_SIMULATION=true outside production)', async () => {
    const mock = createBillingSupabaseMock();
    setSupabaseAdminForTests(mock.client);

    const masterToken = await signMasterSessionToken({
      identifier: 'root@fidelizia.co',
      ipHash: 'ip-hash-1',
    });
    const merchantToken = await signSessionToken({
      userId: 'emp-1',
      merchantId: mock.merchantRow.id,
      merchantSlug: 'cafe-canelo',
      role: 'admin',
      name: 'Dueño',
    });

    const payload = JSON.stringify({
      action: 'simulate_approved_payment',
      merchantId: mock.merchantRow.id,
    });

    // Lock 1a: Unauthenticated -> 401
    process.env.ALLOW_PAYMENT_SIMULATION = 'true';
    process.env.BILLING_MODE = 'simulator';
    const unauthRes = await masterSimulatePost(
      new NextRequest('http://localhost/api/v1/master/billing/simulate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
      })
    );
    expect(unauthRes.status).toBe(401);

    // Lock 1b: Merchant admin session (not master) -> 401
    const merchantRes = await masterSimulatePost(
      new NextRequest('http://localhost/api/v1/master/billing/simulate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${merchantToken}`,
        },
        body: payload,
      })
    );
    expect(merchantRes.status).toBe(401);

    // Lock 2a: Master session present, but ALLOW_PAYMENT_SIMULATION !== 'true' -> 403
    process.env.ALLOW_PAYMENT_SIMULATION = 'false';
    process.env.BILLING_MODE = 'simulator';
    expect(isSimulationAllowed()).toBe(false);
    const disabledFlagRes = await masterSimulatePost(
      new NextRequest('http://localhost/api/v1/master/billing/simulate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${MASTER_SESSION_COOKIE_NAME}=${masterToken}`,
        },
        body: payload,
      })
    );
    expect(disabledFlagRes.status).toBe(403);
    expect((await disabledFlagRes.json()).error).toBe('SIMULATION_DISABLED');

    // Lock 2b: Master session + ALLOW_PAYMENT_SIMULATION='true', but BILLING_MODE='production' -> 403
    process.env.ALLOW_PAYMENT_SIMULATION = 'true';
    process.env.BILLING_MODE = 'production';
    expect(isSimulationAllowed()).toBe(false);
    const prodBlockedRes = await masterSimulatePost(
      new NextRequest('http://localhost/api/v1/master/billing/simulate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${MASTER_SESSION_COOKIE_NAME}=${masterToken}`,
        },
        body: payload,
      })
    );
    expect(prodBlockedRes.status).toBe(403);
    expect((await prodBlockedRes.json()).error).toBe('SIMULATION_DISABLED');

    // Both locks satisfied -> 200 and simulated payment succeeds
    process.env.ALLOW_PAYMENT_SIMULATION = 'true';
    process.env.BILLING_MODE = 'simulator';
    expect(isSimulationAllowed()).toBe(true);
    const okRes = await masterSimulatePost(
      new NextRequest('http://localhost/api/v1/master/billing/simulate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${MASTER_SESSION_COOKIE_NAME}=${masterToken}`,
        },
        body: payload,
      })
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.success).toBe(true);
    expect(okBody.isSimulated).toBe(true);
    expect(okBody.merchant.subscription_status).toBe('active');
    expect(mock.createdInvoices).toHaveLength(1);
    expect(mock.createdInvoices[0].is_simulated).toBe(true);
  });
});
