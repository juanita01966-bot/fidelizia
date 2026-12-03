import { NextRequest, NextResponse } from 'next/server';
import { extractClientIp } from '@/lib/api/rate-limit';
import { hashTelemetryIdentifier, timingSafeEqualString } from '@/lib/auth/master-crypto';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

function verifyCronAuthorization(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
  const expectedSecret = (process.env.CRON_SECRET ?? '').trim();
  if (!expectedSecret) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'CRON_NOT_CONFIGURED', message: 'CRON_SECRET no está configurado.' },
        { status: 503, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const authHeader = req.headers.get('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'CRON_UNAUTHORIZED', message: 'Token Bearer de cron requerido.' },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const providedToken = authHeader.slice('Bearer '.length).trim();
  if (!providedToken || !timingSafeEqualString(providedToken, expectedSecret)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'CRON_UNAUTHORIZED', message: 'Token de cron inválido.' },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return { ok: true };
}

async function handleBillingLifecycleSweep(req: NextRequest) {
  const authCheck = verifyCronAuthorization(req);
  if (!authCheck.ok) {
    return authCheck.response;
  }

  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();
    const nowMs = now.getTime();
    const merchants = await merchantRepo.listAllForMaster(supabase);

    const transitions: Array<{
      merchantId: string;
      slug: string;
      from: string;
      to: string;
      reason: string;
    }> = [];

    for (const merchant of merchants) {
      const status = merchant.subscription_status ?? 'trialing';

      if (status === 'trialing') {
        const trialEndMs = merchant.trial_ends_at ? Date.parse(merchant.trial_ends_at) : NaN;
        if (Number.isFinite(trialEndMs) && trialEndMs <= nowMs) {
          const graceUntil = new Date(nowMs + 2 * MS_PER_DAY).toISOString();
          const reason = 'Periodo de prueba vencido — 2 días de gracia para activar tu suscripción.';
          await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
            subscription_status: 'past_due',
            grace_until: graceUntil,
            suspended_reason: reason,
          });
          transitions.push({
            merchantId: merchant.id,
            slug: merchant.slug,
            from: 'trialing',
            to: 'past_due',
            reason,
          });
          await writeSecurityAuditLog(
            {
              actorType: 'cron',
              actorId: 'billing-lifecycle',
              merchantId: merchant.id,
              action: 'cron_trial_expired_to_past_due',
              severity: 'warn',
              ipHash,
              uaHash,
              details: { graceUntil, trialEndsAt: merchant.trial_ends_at },
            },
            { client: supabase }
          );
        }
        continue;
      }

      if (status === 'active') {
        const periodEndMs = merchant.current_period_end
          ? Date.parse(merchant.current_period_end)
          : NaN;
        if (Number.isFinite(periodEndMs) && periodEndMs <= nowMs) {
          const graceUntil = new Date(nowMs + 3 * MS_PER_DAY).toISOString();
          const reason = 'Periodo mensual vencido — 3 días de gracia para regularizar el pago.';
          await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
            subscription_status: 'past_due',
            grace_until: graceUntil,
            suspended_reason: reason,
          });
          transitions.push({
            merchantId: merchant.id,
            slug: merchant.slug,
            from: 'active',
            to: 'past_due',
            reason,
          });
          await writeSecurityAuditLog(
            {
              actorType: 'cron',
              actorId: 'billing-lifecycle',
              merchantId: merchant.id,
              action: 'cron_active_expired_to_past_due',
              severity: 'warn',
              ipHash,
              uaHash,
              details: { graceUntil, currentPeriodEnd: merchant.current_period_end },
            },
            { client: supabase }
          );
        }
        continue;
      }

      if (status === 'past_due') {
        const graceEndMs = merchant.grace_until ? Date.parse(merchant.grace_until) : NaN;
        if (!Number.isFinite(graceEndMs) || graceEndMs <= nowMs) {
          const reason = 'Servicio suspendido automáticamente por vencimiento del periodo de gracia.';
          await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
            subscription_status: 'suspended',
            suspended_reason: reason,
          });
          transitions.push({
            merchantId: merchant.id,
            slug: merchant.slug,
            from: 'past_due',
            to: 'suspended',
            reason,
          });
          await writeSecurityAuditLog(
            {
              actorType: 'cron',
              actorId: 'billing-lifecycle',
              merchantId: merchant.id,
              action: 'cron_grace_expired_to_suspended',
              severity: 'critical',
              ipHash,
              uaHash,
              details: { graceUntil: merchant.grace_until },
            },
            { client: supabase }
          );
        }
      }
    }

    await writeSecurityAuditLog(
      {
        actorType: 'cron',
        actorId: 'billing-lifecycle',
        action: 'cron_billing_lifecycle_completed',
        severity: 'info',
        ipHash,
        uaHash,
        details: {
          scannedCount: merchants.length,
          transitionedCount: transitions.length,
        },
      },
      { client: supabase }
    );

    return NextResponse.json(
      {
        success: true,
        ranAt: now.toISOString(),
        scannedCount: merchants.length,
        transitionedCount: transitions.length,
        transitions,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error ejecutando sweep de billing';
    return NextResponse.json(
      { error: 'CRON_BILLING_SWEEP_FAILED', message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleBillingLifecycleSweep(req);
}

export async function POST(req: NextRequest) {
  return handleBillingLifecycleSweep(req);
}
