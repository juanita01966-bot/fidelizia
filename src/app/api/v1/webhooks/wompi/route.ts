import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from '@/lib/api/rate-limit';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import {
  verifyWompiWebhookChecksum,
  type WompiWebhookPayload,
} from '@/lib/billing/wompi-service';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface WompiTransactionNode {
  id?: string;
  reference?: string;
  status?: string;
  amount_in_cents?: number;
  currency?: string;
  payment_method_type?: string;
}

function computeNextPeriodEnd(currentPeriodEnd: string | null | undefined, now: Date, days = 30): string {
  const nowMs = now.getTime();
  const currentMs = currentPeriodEnd ? Date.parse(currentPeriodEnd) : NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + days * MS_PER_DAY).toISOString();
}

export async function POST(req: NextRequest) {
  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  let payload: WompiWebhookPayload;
  try {
    payload = (await req.json()) as WompiWebhookPayload;
  } catch {
    return NextResponse.json(
      { error: 'INVALID_JSON', message: 'Payload JSON inválido.' },
      { status: 400 }
    );
  }

  const headerChecksum = req.headers.get('x-event-checksum');
  const signatureValid = verifyWompiWebhookChecksum(payload, { headerChecksum });

  if (!signatureValid) {
    await writeSecurityAuditLog({
      actorType: 'webhook',
      action: 'wompi_webhook_invalid_signature',
      severity: 'critical',
      ipHash,
      uaHash,
      details: {
        event: payload?.event ?? 'unknown',
        hasHeaderChecksum: Boolean(headerChecksum),
      },
    });

    return NextResponse.json(
      { error: 'INVALID_WEBHOOK_SIGNATURE', message: 'Firma de webhook Wompi inválida.' },
      { status: 401 }
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();
    const nowIso = now.toISOString();

    const eventType = String(payload.event ?? 'transaction.updated');
    const tx = (payload.data?.transaction ?? {}) as WompiTransactionNode;
    const txId = typeof tx.id === 'string' && tx.id.trim() ? tx.id.trim() : null;
    const reference =
      typeof tx.reference === 'string' && tx.reference.trim() ? tx.reference.trim() : null;
    const txStatus = typeof tx.status === 'string' ? tx.status.trim().toUpperCase() : 'UNKNOWN';
    const paymentMethod =
      typeof tx.payment_method_type === 'string'
        ? tx.payment_method_type.trim().toLowerCase()
        : 'card';

    const eventId = `${eventType}:${txId ?? reference ?? 'no_tx'}:${txStatus}:${String(payload.timestamp ?? '')}`;

    const invoice = reference
      ? await billingRepo.getInvoiceByReference(supabase, reference)
      : null;
    const merchantId = invoice?.merchant_id ?? null;

    const { inserted } = await billingRepo.recordEventIfNew(supabase, {
      provider: 'wompi',
      eventId,
      eventType,
      merchantId,
      invoiceId: invoice?.id ?? null,
      signatureVerified: true,
      payload: payload as unknown as Record<string, unknown>,
    });

    if (!inserted) {
      return NextResponse.json(
        {
          received: true,
          duplicate: true,
          eventId,
        },
        { status: 200 }
      );
    }

    if (invoice && merchantId) {
      const merchant = await merchantRepo.getByIdForMaster(supabase, merchantId);

      if (txStatus === 'APPROVED') {
        const periodEnd = computeNextPeriodEnd(merchant?.current_period_end, now, 30);

        await billingRepo.updateInvoice(supabase, invoice.id, {
          status: 'paid',
          provider: 'wompi',
          paymentMethod,
          providerTxId: txId ?? invoice.provider_tx_id,
          periodStart: nowIso,
          periodEnd,
          paidAt: nowIso,
        });

        await billingRepo.updateMerchantSubscription(supabase, merchantId, {
          subscription_status: 'active',
          current_period_end: periodEnd,
          grace_until: null,
          suspended_reason: null,
          billing_provider: 'wompi',
          is_active: true,
        });

        await writeSecurityAuditLog(
          {
            actorType: 'webhook',
            actorId: 'wompi',
            merchantId,
            action: 'wompi_webhook_payment_approved',
            severity: 'info',
            ipHash,
            uaHash,
            details: {
              eventId,
              invoiceId: invoice.id,
              reference,
              txId,
              periodEnd,
            },
          },
          { client: supabase }
        );
      } else if (txStatus === 'DECLINED' || txStatus === 'ERROR' || txStatus === 'VOIDED') {
        const graceUntil = new Date(now.getTime() + 3 * MS_PER_DAY).toISOString();

        await billingRepo.updateInvoice(supabase, invoice.id, {
          status: txStatus === 'VOIDED' ? 'void' : 'failed',
          provider: 'wompi',
          paymentMethod,
          providerTxId: txId ?? invoice.provider_tx_id,
        });

        await billingRepo.updateMerchantSubscription(supabase, merchantId, {
          subscription_status: 'past_due',
          grace_until: graceUntil,
          billing_provider: 'wompi',
        });

        await writeSecurityAuditLog(
          {
            actorType: 'webhook',
            actorId: 'wompi',
            merchantId,
            action: 'wompi_webhook_payment_declined',
            severity: 'warn',
            ipHash,
            uaHash,
            details: {
              eventId,
              invoiceId: invoice.id,
              reference,
              txId,
              txStatus,
              graceUntil,
            },
          },
          { client: supabase }
        );
      }
    }

    return NextResponse.json(
      {
        received: true,
        duplicate: false,
        eventId,
        status: txStatus,
        merchantId,
        invoiceId: invoice?.id ?? null,
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error procesando webhook Wompi';
    return NextResponse.json({ error: 'WOMPI_WEBHOOK_ERROR', message }, { status: 500 });
  }
}
