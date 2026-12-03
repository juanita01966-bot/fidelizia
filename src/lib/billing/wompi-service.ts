import crypto from 'node:crypto';
import type { BillingProvider } from '@/types/domain';

export type BillingMode = 'simulator' | 'sandbox' | 'production';
export type WompiTransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'VOIDED' | 'ERROR';

export class WompiServiceError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'WompiServiceError';
  }
}

export interface WompiWebhookPayload {
  event?: string;
  data?: Record<string, unknown>;
  sent_at?: string;
  timestamp?: number | string;
  signature?: {
    properties?: string[];
    checksum?: string;
  };
  environment?: string;
}

export interface CreatePaymentSourceInput {
  mode: 'wompi' | 'simulator';
  customerEmail: string;
  cardToken?: string;
  acceptanceToken?: string;
  simulatedCardLast4?: '4242' | '0002' | string;
  simulatedCardBrand?: string;
  simulatedCardExp?: string;
}

export interface CreatePaymentSourceResult {
  provider: BillingProvider;
  paymentSourceId: string;
  customerEmail: string;
  cardBrand: string;
  cardLast4: string;
  cardExp: string;
  status: string;
  isSimulated: boolean;
}

export interface CreateWompiTransactionInput {
  provider: 'wompi' | 'simulator';
  reference: string;
  amountCop: number;
  customerEmail: string;
  paymentSourceId: string;
  currency?: string;
  recurrent?: boolean;
  cardLast4?: string | null;
  simulatedOutcome?: 'APPROVED' | 'DECLINED';
}

export interface CreateWompiTransactionResult {
  provider: BillingProvider;
  transactionId: string;
  reference: string;
  status: WompiTransactionStatus;
  amountInCents: number;
  currency: string;
  isSimulated: boolean;
  raw: Record<string, unknown>;
}

export function getBillingMode(): BillingMode {
  const raw = process.env.BILLING_MODE?.trim().toLowerCase();
  if (raw === 'production') return 'production';
  if (raw === 'sandbox') return 'sandbox';
  return 'simulator';
}

/**
 * Simulation is allowed ONLY when ALLOW_PAYMENT_SIMULATION === 'true'
 * AND BILLING_MODE is strictly NOT 'production'.
 */
export function isSimulationAllowed(): boolean {
  return process.env.ALLOW_PAYMENT_SIMULATION === 'true' && getBillingMode() !== 'production';
}

export function getWompiBaseUrl(mode: BillingMode = getBillingMode()): string {
  return mode === 'production'
    ? 'https://production.wompi.co/v1'
    : 'https://sandbox.wompi.co/v1';
}

export function generateInvoiceReference(merchantSlug: string, now: Date = new Date()): string {
  const cleanSlug = merchantSlug
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12) || 'MERCHANT';
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const hex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `FDZ-${cleanSlug}-${y}${m}-${hex}`;
}

/**
 * Builds Wompi's SHA-256 integrity signature:
 * sha256(reference + amountInCents + currency + [expirationTime] + integritySecret)
 */
export function buildIntegritySignature(params: {
  reference: string;
  amountInCents: number;
  currency?: string;
  expirationTime?: string;
  integritySecret?: string;
}): string {
  const secret = (params.integritySecret ?? process.env.WOMPI_INTEGRITY_SECRET ?? '').trim();
  if (!secret) {
    throw new WompiServiceError(
      'WOMPI_CONFIG_MISSING',
      500,
      'Falta configurar WOMPI_INTEGRITY_SECRET en las variables de entorno.'
    );
  }

  const currency = (params.currency ?? 'COP').toUpperCase();
  const amountStr = String(Math.round(params.amountInCents));
  const raw = `${params.reference}${amountStr}${currency}${params.expirationTime ?? ''}${secret}`;
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function getNestedProperty(obj: Record<string, unknown> | undefined, path: string): unknown {
  if (!obj) return undefined;
  const segments = path.split('.');
  let current: unknown = obj;
  for (const segment of segments) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normA) || !/^[0-9a-f]{64}$/.test(normB)) {
    return false;
  }
  const bufA = Buffer.from(normA, 'hex');
  const bufB = Buffer.from(normB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Wompi webhook checksum using SHA-256 + crypto.timingSafeEqual.
 * Concatenates every property listed in payload.signature.properties (resolved from payload.data),
 * followed by String(payload.timestamp) and WOMPI_EVENTS_SECRET.
 */
export function verifyWompiWebhookChecksum(
  payload: WompiWebhookPayload,
  options?: { headerChecksum?: string | null; eventsSecret?: string }
): boolean {
  const secret = (options?.eventsSecret ?? process.env.WOMPI_EVENTS_SECRET ?? '').trim();
  if (!secret) return false;

  const properties = payload?.signature?.properties;
  if (!Array.isArray(properties) || properties.length === 0) return false;
  if (payload.timestamp === undefined || payload.timestamp === null) return false;

  const bodyChecksum = payload.signature?.checksum?.trim() ?? '';
  const headerChecksum = options?.headerChecksum?.trim() ?? '';
  if (!bodyChecksum && !headerChecksum) return false;

  let concatenated = '';
  for (const propPath of properties) {
    const val = getNestedProperty(payload.data, propPath);
    if (val === undefined || val === null) {
      return false;
    }
    concatenated += String(val);
  }
  concatenated += String(payload.timestamp);
  concatenated += secret;

  const expectedHex = crypto.createHash('sha256').update(concatenated, 'utf8').digest('hex');

  if (bodyChecksum && !constantTimeHexEqual(bodyChecksum, expectedHex)) {
    return false;
  }
  if (headerChecksum && !constantTimeHexEqual(headerChecksum, expectedHex)) {
    return false;
  }

  return true;
}

export async function getMerchantAcceptanceToken(mode: BillingMode = getBillingMode()): Promise<{
  acceptanceToken: string;
  permalink: string | null;
  publicKey: string;
  mode: BillingMode;
}> {
  if (mode === 'simulator') {
    if (!isSimulationAllowed()) {
      throw new WompiServiceError(
        'SIMULATION_DISABLED',
        403,
        'El modo simulador de pagos está deshabilitado en este entorno.'
      );
    }
    return {
      acceptanceToken: 'sim_acceptance_token',
      permalink: null,
      publicKey: 'pub_sim_fidelizia',
      mode: 'simulator',
    };
  }

  const publicKey = (process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ?? '').trim();
  if (!publicKey) {
    throw new WompiServiceError(
      'WOMPI_CONFIG_MISSING',
      500,
      'Falta configurar NEXT_PUBLIC_WOMPI_PUBLIC_KEY.'
    );
  }

  const res = await fetch(`${getWompiBaseUrl(mode)}/merchants/${encodeURIComponent(publicKey)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new WompiServiceError(
      'WOMPI_MERCHANT_LOOKUP_FAILED',
      502,
      `Error consultando aceptación Wompi (${res.status})`,
      text
    );
  }

  const json = (await res.json()) as {
    data?: {
      presigned_acceptance?: {
        acceptance_token?: string;
        permalink?: string;
      };
    };
  };

  const acceptanceToken = json.data?.presigned_acceptance?.acceptance_token;
  if (!acceptanceToken) {
    throw new WompiServiceError(
      'WOMPI_ACCEPTANCE_MISSING',
      502,
      'Wompi no devolvió presigned_acceptance.acceptance_token.'
    );
  }

  return {
    acceptanceToken,
    permalink: json.data?.presigned_acceptance?.permalink ?? null,
    publicKey,
    mode,
  };
}

export async function createPaymentSource(
  input: CreatePaymentSourceInput
): Promise<CreatePaymentSourceResult> {
  const email = input.customerEmail.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new WompiServiceError('INVALID_EMAIL', 400, 'Correo electrónico inválido para facturación.');
  }

  if (input.mode === 'simulator') {
    if (!isSimulationAllowed()) {
      throw new WompiServiceError(
        'SIMULATION_DISABLED',
        403,
        'La simulación de pagos está deshabilitada en este entorno.'
      );
    }

    const last4 = (input.simulatedCardLast4 ?? '4242').replace(/\D/g, '').slice(-4) || '4242';
    return {
      provider: 'simulator',
      paymentSourceId: `sim_src_${crypto.randomUUID()}`,
      customerEmail: email,
      cardBrand: input.simulatedCardBrand?.trim() || 'SIM_VISA',
      cardLast4: last4,
      cardExp: input.simulatedCardExp?.trim() || '12/30',
      status: 'AVAILABLE',
      isSimulated: true,
    };
  }

  const privateKey = (process.env.WOMPI_PRIVATE_KEY ?? '').trim();
  if (!privateKey) {
    throw new WompiServiceError(
      'WOMPI_CONFIG_MISSING',
      500,
      'Falta configurar WOMPI_PRIVATE_KEY en el servidor.'
    );
  }
  if (!input.cardToken || !input.acceptanceToken) {
    throw new WompiServiceError(
      'MISSING_WOMPI_TOKEN',
      400,
      'Se requieren cardToken y acceptanceToken para registrar la tarjeta en Wompi.'
    );
  }

  const mode = getBillingMode();
  const res = await fetch(`${getWompiBaseUrl(mode)}/payment_sources`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${privateKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      type: 'CARD',
      token: input.cardToken,
      customer_email: email,
      acceptance_token: input.acceptanceToken,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    data?: {
      id?: number | string;
      status?: string;
      public_data?: {
        brand?: string;
        last_four?: string;
        exp_month?: string;
        exp_year?: string;
      };
    };
    error?: unknown;
  };

  if (!res.ok || !body.data?.id) {
    throw new WompiServiceError(
      'WOMPI_PAYMENT_SOURCE_FAILED',
      502,
      'No fue posible crear la fuente de pago en Wompi.',
      body.error ?? body
    );
  }

  const pub = body.data.public_data ?? {};
  const expMonth = pub.exp_month ? String(pub.exp_month).padStart(2, '0') : '';
  const expYear = pub.exp_year ? String(pub.exp_year).slice(-2) : '';

  return {
    provider: 'wompi',
    paymentSourceId: String(body.data.id),
    customerEmail: email,
    cardBrand: pub.brand ?? 'CARD',
    cardLast4: (pub.last_four ?? '').slice(-4),
    cardExp: expMonth && expYear ? `${expMonth}/${expYear}` : '',
    status: body.data.status ?? 'AVAILABLE',
    isSimulated: false,
  };
}

export async function createTransaction(
  input: CreateWompiTransactionInput
): Promise<CreateWompiTransactionResult> {
  const currency = (input.currency ?? 'COP').toUpperCase();
  const amountInCents = Math.max(0, Math.round(input.amountCop * 100));

  if (input.provider === 'simulator') {
    if (!isSimulationAllowed()) {
      throw new WompiServiceError(
        'SIMULATION_DISABLED',
        403,
        'La simulación de pagos está deshabilitada en este entorno.'
      );
    }

    const shouldDecline =
      input.simulatedOutcome === 'DECLINED' || input.cardLast4?.trim() === '0002';
    const status: WompiTransactionStatus = shouldDecline ? 'DECLINED' : 'APPROVED';
    const transactionId = `sim_tx_${crypto.randomUUID()}`;

    return {
      provider: 'simulator',
      transactionId,
      reference: input.reference,
      status,
      amountInCents,
      currency,
      isSimulated: true,
      raw: {
        id: transactionId,
        reference: input.reference,
        status,
        amount_in_cents: amountInCents,
        currency,
        simulated: true,
      },
    };
  }

  const privateKey = (process.env.WOMPI_PRIVATE_KEY ?? '').trim();
  if (!privateKey) {
    throw new WompiServiceError(
      'WOMPI_CONFIG_MISSING',
      500,
      'Falta configurar WOMPI_PRIVATE_KEY en el servidor.'
    );
  }

  const signature = buildIntegritySignature({
    reference: input.reference,
    amountInCents,
    currency,
  });

  const numericSourceId = Number(input.paymentSourceId);
  const paymentSourceIdValue = Number.isFinite(numericSourceId)
    ? numericSourceId
    : input.paymentSourceId;

  const mode = getBillingMode();
  const res = await fetch(`${getWompiBaseUrl(mode)}/transactions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${privateKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      amount_in_cents: amountInCents,
      currency,
      signature,
      customer_email: input.customerEmail.trim().toLowerCase(),
      reference: input.reference,
      payment_source_id: paymentSourceIdValue,
      recurrent: input.recurrent ?? true,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    data?: {
      id?: string;
      reference?: string;
      status?: WompiTransactionStatus;
      amount_in_cents?: number;
      currency?: string;
    };
    error?: unknown;
  };

  if (!res.ok || !body.data?.id) {
    throw new WompiServiceError(
      'WOMPI_TRANSACTION_FAILED',
      502,
      'Wompi rechazó o no pudo iniciar la transacción.',
      body.error ?? body
    );
  }

  return {
    provider: 'wompi',
    transactionId: body.data.id,
    reference: body.data.reference ?? input.reference,
    status: body.data.status ?? 'PENDING',
    amountInCents: body.data.amount_in_cents ?? amountInCents,
    currency: body.data.currency ?? currency,
    isSimulated: false,
    raw: body.data as Record<string, unknown>,
  };
}

export const wompiService = {
  getBillingMode,
  isSimulationAllowed,
  getWompiBaseUrl,
  generateInvoiceReference,
  buildIntegritySignature,
  verifyWompiWebhookChecksum,
  getMerchantAcceptanceToken,
  createPaymentSource,
  createTransaction,
};
