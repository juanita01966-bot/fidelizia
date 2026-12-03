import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { extractClientIp } from '@/lib/api/rate-limit';
import { parseJsonBody } from '@/lib/api/validation';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import { requireMasterAuth } from '@/lib/auth/master-session';
import { evaluateMerchantAccess } from '@/lib/billing/access-guard';
import {
  generateInvoiceReference,
  getBillingMode,
  isSimulationAllowed,
  wompiService,
} from '@/lib/billing/wompi-service';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

const SimulateRequestSchema = z.object({
  action: z.enum([
    'simulate_approved_payment',
    'simulate_declined_payment',
    'expire_trial_now',
    'run_lifecycle_sweep',
  ]),
  merchantId: z.string().uuid('ID de comercio inválido').optional(),
});

function computeNextPeriodEnd(currentIso: string | null | undefined, now: Date, days = 30): string {
  const nowMs = now.getTime();
  const currentMs = currentIso ? Date.parse(currentIso) : NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + days * MS_PER_DAY).toISOString();
}

export async function POST(req: NextRequest) {
  // Lock 1: Exclusive Master 3FA session
  const auth = await requireMasterAuth(req);
  if (auth.response) {
    return auth.response;
  }

  // Lock 2: Simulation flag must be enabled AND BILLING_MODE !== 'production'
  if (!isSimulationAllowed()) {
    return NextResponse.json(
      {
        error: 'SIMULATION_DISABLED',
        message: 'La simulación de pagos está deshabilitada en este entorno.',
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = await parseJsonBody(req, SimulateRequestSchema);
  if (!parsed.success) {
    return parsed.response;
  }

  const { action, merchantId } = parsed.data;
  const billingMode = getBillingMode();
  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();

    if (action === 'run_lifecycle_sweep') {
      const targetMerchants = merchantId
        ? [await merchantRepo.getByIdForMaster(supabase, merchantId)].filter(
            (m): m is NonNullable<typeof m> => Boolean(m)
          )
        : await merchantRepo.listAllForMaster(supabase);

      if (merchantId && targetMerchants.length === 0) {
        return NextResponse.json(
          { error: 'MERCHANT_NOT_FOUND', message: 'Comercio no encontrado.' },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const transitions: Array<{
        merchantId: string;
        slug: string;
        from: string;
        to: string;
        reason: string;
      }> = [];

      for (const m of targetMerchants) {
        const status = m.subscription_status ?? 'trialing';
        if (status === 'trialing') {
          const trialEndMs = m.trial_ends_at ? Date.parse(m.trial_ends_at) : NaN;
          if (Number.isFinite(trialEndMs) && trialEndMs <= nowMs) {
            const graceUntil = new Date(nowMs + 2 * MS_PER_DAY).toISOString();
            const reason = 'Prueba vencida (sweep simulado) — 2 días de gracia.';
            await billingRepo.updateMerchantSubscription(supabase, m.id, {
              subscription_status: 'past_due',
              grace_until: graceUntil,
              suspended_reason: reason,
            });
            transitions.push({ merchantId: m.id, slug: m.slug, from: 'trialing', to: 'past_due', reason });
          }
        } else if (status === 'active') {
          const periodEndMs = m.current_period_end ? Date.parse(m.current_period_end) : NaN;
          if (Number.isFinite(periodEndMs) && periodEndMs <= nowMs) {
            const graceUntil = new Date(nowMs + 3 * MS_PER_DAY).toISOString();
            const reason = 'Periodo vencido (sweep simulado) — 3 días de gracia.';
            await billingRepo.updateMerchantSubscription(supabase, m.id, {
              subscription_status: 'past_due',
              grace_until: graceUntil,
              suspended_reason: reason,
            });
            transitions.push({ merchantId: m.id, slug: m.slug, from: 'active', to: 'past_due', reason });
          }
        } else if (status === 'past_due') {
          const graceEndMs = m.grace_until ? Date.parse(m.grace_until) : NaN;
          if (!Number.isFinite(graceEndMs) || graceEndMs <= nowMs) {
            const reason = 'Periodo de gracia vencido (sweep simulado) — suspendido.';
            await billingRepo.updateMerchantSubscription(supabase, m.id, {
              subscription_status: 'suspended',
              suspended_reason: reason,
            });
            transitions.push({ merchantId: m.id, slug: m.slug, from: 'past_due', to: 'suspended', reason });
          }
        }
      }

      await writeSecurityAuditLog(
        {
          actorType: 'master',
          actorId: auth.session.identifier,
          merchantId: merchantId ?? null,
          action: 'master_simulate_run_lifecycle_sweep',
          severity: 'info',
          ipHash,
          uaHash,
          details: {
            scannedCount: targetMerchants.length,
            transitionedCount: transitions.length,
          },
        },
        { client: supabase }
      );

      return NextResponse.json(
        {
          success: true,
          action,
          isSimulated: true,
          billingMode,
          scannedCount: targetMerchants.length,
          transitionedCount: transitions.length,
          transitions,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (!merchantId) {
      return NextResponse.json(
        { error: 'MERCHANT_ID_REQUIRED', message: 'merchantId es obligatorio para esta acción.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const merchant = await merchantRepo.getByIdForMaster(supabase, merchantId);
    if (!merchant) {
      return NextResponse.json(
        { error: 'MERCHANT_NOT_FOUND', message: 'Comercio no encontrado.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (action === 'expire_trial_now') {
      const expiredTrialIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
      const updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
        subscription_status: 'trialing',
        trial_ends_at: expiredTrialIso,
        current_period_end: null,
        grace_until: null,
        suspended_reason: null,
      });

      await writeSecurityAuditLog(
        {
          actorType: 'master',
          actorId: auth.session.identifier,
          merchantId: merchant.id,
          action: 'master_simulate_expire_trial_now',
          severity: 'warn',
          ipHash,
          uaHash,
          details: { trialEndsAt: expiredTrialIso },
        },
        { client: supabase }
      );

      return NextResponse.json(
        {
          success: true,
          action,
          isSimulated: true,
          billingMode,
          merchant: updatedMerchant,
          billingAccess: evaluateMerchantAccess(updatedMerchant, now),
          invoice: null,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const isApproved = action === 'simulate_approved_payment';
    const amountCop = merchant.plan_price_cop ?? 300000;
    const reference = generateInvoiceReference(merchant.slug, now);
    const tx = await wompiService.createTransaction({
      provider: 'simulator',
      reference,
      amountCop,
      customerEmail: merchant.wompi_customer_email ?? `billing+${merchant.slug}@fidelizia.co`,
      paymentSourceId: merchant.wompi_payment_source_id ?? 'sim_src_master',
      simulatedOutcome: isApproved ? 'APPROVED' : 'DECLINED',
    });

    const periodEnd = isApproved ? computeNextPeriodEnd(merchant.current_period_end, now, 30) : null;
    const graceUntil = !isApproved ? new Date(nowMs + 3 * MS_PER_DAY).toISOString() : null;

    const invoice = await billingRepo.createInvoice(supabase, {
      merchantId: merchant.id,
      reference,
      amountCop,
      currency: 'COP',
      status: isApproved ? 'paid' : 'failed',
      provider: 'simulator',
      paymentMethod: 'card',
      providerTxId: tx.transactionId,
      periodStart: isApproved ? nowIso : null,
      periodEnd,
      paidAt: isApproved ? nowIso : null,
      isSimulated: true,
      recordedBy: auth.session.identifier,
      notes: isApproved
        ? 'Pago aprobado simulado desde Control Maestro'
        : 'Pago rechazado simulado desde Control Maestro',
      metadata: { simulatedByMaster: true, txStatus: tx.status },
    });

    const updatedMerchant = await billingRepo.updateMerchantSubscription(
      supabase,
      merchant.id,
      isApproved
        ? {
            subscription_status: 'active',
            current_period_end: periodEnd,
            grace_until: null,
            suspended_reason: null,
            billing_provider: 'simulator',
            is_active: true,
          }
        : {
            subscription_status: 'past_due',
            grace_until: graceUntil,
            billing_provider: 'simulator',
          }
    );

    await writeSecurityAuditLog(
      {
        actorType: 'master',
        actorId: auth.session.identifier,
        merchantId: merchant.id,
        action: `master_simulate_${action}`,
        severity: isApproved ? 'info' : 'warn',
        ipHash,
        uaHash,
        details: {
          reference,
          amountCop,
          invoiceId: invoice.id,
          status: tx.status,
        },
      },
      { client: supabase }
    );

    return NextResponse.json(
      {
        success: true,
        action,
        isSimulated: true,
        billingMode,
        merchant: updatedMerchant,
        billingAccess: evaluateMerchantAccess(updatedMerchant, now),
        invoice,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error ejecutando simulación de billing';
    return NextResponse.json(
      { error: 'MASTER_SIMULATION_FAILED', message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
