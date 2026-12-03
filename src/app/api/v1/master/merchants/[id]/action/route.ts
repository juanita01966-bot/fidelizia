import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { extractClientIp } from '@/lib/api/rate-limit';
import { parseJsonBody } from '@/lib/api/validation';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import { requireMasterAuth } from '@/lib/auth/master-session';
import { evaluateMerchantAccess } from '@/lib/billing/access-guard';
import { generateInvoiceReference } from '@/lib/billing/wompi-service';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import type { BillingInvoice, Merchant } from '@/types/domain';

export const runtime = 'nodejs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

const UuidSchema = z.string().uuid('ID de comercio inválido');

const MasterMerchantActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('record_manual_payment'),
    paymentMethod: z.enum(['nequi', 'bancolombia', 'cash']),
    amountCop: z.coerce.number().int().min(0).max(50_000_000).optional(),
    notes: z.string().trim().max(300).optional(),
    days: z.coerce.number().int().min(1).max(365).optional(),
  }),
  z.object({
    action: z.literal('extend_trial'),
    days: z.coerce.number().int().min(1).max(90).optional(),
    notes: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal('suspend'),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal('reactivate'),
    days: z.coerce.number().int().min(1).max(365).optional(),
    notes: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal('update_price'),
    planPriceCop: z.coerce.number().int().min(0).max(50_000_000),
  }),
]);

function addDaysFromFutureOrNow(currentIso: string | null | undefined, now: Date, days: number): string {
  const nowMs = now.getTime();
  const currentMs = currentIso ? Date.parse(currentIso) : NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + days * MS_PER_DAY).toISOString();
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMasterAuth(req);
  if (auth.response) {
    return auth.response;
  }

  const { id: merchantId } = await context.params;
  if (!UuidSchema.safeParse(merchantId).success) {
    return NextResponse.json(
      { error: 'INVALID_MERCHANT_ID', message: 'ID de comercio inválido.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = await parseJsonBody(req, MasterMerchantActionSchema);
  if (!parsed.success) {
    return parsed.response;
  }

  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  try {
    const supabase = getSupabaseAdmin();
    const merchant = await merchantRepo.getByIdForMaster(supabase, merchantId);
    if (!merchant) {
      return NextResponse.json(
        { error: 'MERCHANT_NOT_FOUND', message: 'Comercio no encontrado.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const body = parsed.data;

    let updatedMerchant: Merchant = merchant;
    let createdInvoice: BillingInvoice | null = null;
    let auditDetails: Record<string, unknown> = {};

    switch (body.action) {
      case 'record_manual_payment': {
        const days = body.days ?? 30;
        const amountCop = body.amountCop ?? merchant.plan_price_cop ?? 300000;
        const periodEnd = addDaysFromFutureOrNow(merchant.current_period_end, now, days);
        const reference = generateInvoiceReference(merchant.slug, now);

        createdInvoice = await billingRepo.createInvoice(supabase, {
          merchantId: merchant.id,
          reference,
          amountCop,
          currency: 'COP',
          status: 'paid',
          provider: 'manual',
          paymentMethod: body.paymentMethod,
          periodStart: nowIso,
          periodEnd,
          paidAt: nowIso,
          isSimulated: false,
          recordedBy: auth.session.identifier,
          notes: body.notes ?? `Pago manual registrado vía ${body.paymentMethod.toUpperCase()}`,
          metadata: { recordedFrom: 'control_maestro' },
        });

        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          subscription_status: 'active',
          current_period_end: periodEnd,
          grace_until: null,
          suspended_reason: null,
          is_active: true,
        });

        auditDetails = {
          paymentMethod: body.paymentMethod,
          amountCop,
          days,
          periodEnd,
          invoiceId: createdInvoice.id,
          reference,
        };
        break;
      }

      case 'extend_trial': {
        const days = body.days ?? 7;
        const trialEndsAt = addDaysFromFutureOrNow(merchant.trial_ends_at, now, days);

        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          subscription_status: 'trialing',
          trial_ends_at: trialEndsAt,
          grace_until: null,
          suspended_reason: null,
          is_active: true,
        });

        auditDetails = { days, trialEndsAt, notes: body.notes ?? null };
        break;
      }

      case 'suspend': {
        const reason = body.reason?.trim() || 'Suspendido manualmente desde Control Maestro.';

        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          subscription_status: 'suspended',
          grace_until: null,
          suspended_reason: reason,
        });

        auditDetails = { reason };
        break;
      }

      case 'reactivate': {
        const days = body.days ?? 30;
        const periodEnd = addDaysFromFutureOrNow(merchant.current_period_end, now, days);

        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          subscription_status: 'active',
          current_period_end: periodEnd,
          grace_until: null,
          suspended_reason: null,
          is_active: true,
        });

        auditDetails = { days, periodEnd, notes: body.notes ?? null };
        break;
      }

      case 'update_price': {
        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          plan_price_cop: body.planPriceCop,
        });

        auditDetails = {
          previousPriceCop: merchant.plan_price_cop ?? 300000,
          planPriceCop: body.planPriceCop,
        };
        break;
      }
    }

    await writeSecurityAuditLog(
      {
        actorType: 'master',
        actorId: auth.session.identifier,
        merchantId: merchant.id,
        action: `master_action_${body.action}`,
        severity: body.action === 'suspend' ? 'warn' : 'info',
        ipHash,
        uaHash,
        details: auditDetails,
      },
      { client: supabase }
    );

    return NextResponse.json(
      {
        success: true,
        action: body.action,
        merchant: updatedMerchant,
        billingAccess: evaluateMerchantAccess(updatedMerchant, now),
        invoice: createdInvoice,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error ejecutando acción maestra';
    return NextResponse.json(
      { error: 'MASTER_ACTION_FAILED', message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
