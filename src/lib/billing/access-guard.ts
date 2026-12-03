import { NextResponse } from 'next/server';
import { getSupabaseAdmin, type SupabaseAdminClient } from '@/lib/supabase/server';
import { merchantRepo } from '@/lib/repositories/merchantRepo';
import type { Merchant, MerchantAccessState, SubscriptionStatus } from '@/types/domain';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type EvaluableMerchant = Pick<
  Merchant,
  | 'is_active'
  | 'subscription_status'
  | 'trial_ends_at'
  | 'current_period_end'
  | 'grace_until'
  | 'suspended_reason'
>;

function parseTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function computeDaysRemaining(targetMs: number | null, nowMs: number): number | null {
  if (targetMs === null) return null;
  const diff = targetMs - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / MS_PER_DAY);
}

/**
 * Pure server-side evaluation of a merchant's operational access based on
 * subscription_status, trial_ends_at, current_period_end, and grace_until.
 */
export function evaluateMerchantAccess(
  merchant: EvaluableMerchant,
  now: Date = new Date()
): MerchantAccessState {
  const nowMs = now.getTime();
  const status: SubscriptionStatus = merchant.subscription_status ?? 'trialing';
  const trialEndsAt = merchant.trial_ends_at ?? null;
  const currentPeriodEnd = merchant.current_period_end ?? null;
  const graceEndsAt = merchant.grace_until ?? null;

  if (merchant.is_active === false) {
    return {
      allowed: false,
      mode: 'suspended',
      status,
      code: 'MERCHANT_INACTIVE',
      httpStatus: 402,
      daysRemaining: 0,
      trialEndsAt,
      currentPeriodEnd,
      graceEndsAt,
      bannerSeverity: 'error',
      reason: merchant.suspended_reason ?? 'Comercio desactivado por administración.',
    };
  }

  if (status === 'active') {
    const periodEndMs = parseTimestamp(currentPeriodEnd);
    const daysRemaining = computeDaysRemaining(periodEndMs, nowMs);
    return {
      allowed: true,
      mode: 'active',
      status: 'active',
      code: 'OK',
      httpStatus: 200,
      daysRemaining,
      trialEndsAt,
      currentPeriodEnd,
      graceEndsAt,
      bannerSeverity: daysRemaining !== null && daysRemaining <= 5 ? 'info' : 'none',
      reason: null,
    };
  }

  if (status === 'trialing') {
    const trialEndMs = parseTimestamp(trialEndsAt);
    if (trialEndMs !== null && nowMs <= trialEndMs) {
      const daysRemaining = computeDaysRemaining(trialEndMs, nowMs);
      return {
        allowed: true,
        mode: 'trialing',
        status: 'trialing',
        code: 'TRIAL_ACTIVE',
        httpStatus: 200,
        daysRemaining,
        trialEndsAt,
        currentPeriodEnd,
        graceEndsAt,
        bannerSeverity: daysRemaining !== null && daysRemaining <= 3 ? 'warning' : 'info',
        reason: null,
      };
    }

    return {
      allowed: false,
      mode: 'suspended',
      status: 'trialing',
      code: 'TRIAL_EXPIRED',
      httpStatus: 402,
      daysRemaining: 0,
      trialEndsAt,
      currentPeriodEnd,
      graceEndsAt,
      bannerSeverity: 'error',
      reason:
        merchant.suspended_reason ??
        'Tu periodo de prueba de 7 días ha finalizado. Activa tu suscripción en /admin/billing.',
    };
  }

  if (status === 'past_due') {
    const graceEndMs = parseTimestamp(graceEndsAt);
    if (graceEndMs !== null && nowMs <= graceEndMs) {
      const daysRemaining = computeDaysRemaining(graceEndMs, nowMs);
      return {
        allowed: true,
        mode: 'grace',
        status: 'past_due',
        code: 'GRACE_PERIOD',
        httpStatus: 200,
        daysRemaining,
        trialEndsAt,
        currentPeriodEnd,
        graceEndsAt,
        bannerSeverity: 'warning',
        reason:
          'Pago pendiente. Estás en periodo de gracia; regulariza tu plan en /admin/billing para evitar suspensión.',
      };
    }

    return {
      allowed: false,
      mode: 'suspended',
      status: 'past_due',
      code: 'GRACE_EXPIRED',
      httpStatus: 402,
      daysRemaining: 0,
      trialEndsAt,
      currentPeriodEnd,
      graceEndsAt,
      bannerSeverity: 'error',
      reason:
        merchant.suspended_reason ??
        'El periodo de gracia expiró. Realiza el pago en /admin/billing para reactivar tu servicio.',
    };
  }

  if (status === 'cancelled') {
    return {
      allowed: false,
      mode: 'suspended',
      status: 'cancelled',
      code: 'SUBSCRIPTION_CANCELLED',
      httpStatus: 402,
      daysRemaining: 0,
      trialEndsAt,
      currentPeriodEnd,
      graceEndsAt,
      bannerSeverity: 'error',
      reason:
        merchant.suspended_reason ??
        'Suscripción cancelada. Reactiva tu plan en /admin/billing para volver a operar.',
    };
  }

  return {
    allowed: false,
    mode: 'suspended',
    status: 'suspended',
    code: 'SUBSCRIPTION_SUSPENDED',
    httpStatus: 402,
    daysRemaining: 0,
    trialEndsAt,
    currentPeriodEnd,
    graceEndsAt,
    bannerSeverity: 'error',
    reason:
      merchant.suspended_reason ??
      'Servicio suspendido por falta de pago. Regulariza tu plan en /admin/billing.',
  };
}

export function buildSuspendedResponse(
  access: MerchantAccessState,
  merchantName?: string
): NextResponse {
  return NextResponse.json(
    {
      error: access.code,
      message: access.reason ?? 'Servicio temporalmente pausado. Regulariza tu plan en /admin/billing.',
      billingUrl: '/admin/billing',
      subscriptionStatus: access.status,
      access,
      ...(merchantName ? { merchantName } : {}),
    },
    { status: 402 }
  );
}

export type RequireOperationalMerchantResult =
  | {
      allowed: true;
      merchant: Merchant;
      access: MerchantAccessState;
      response: null;
    }
  | {
      allowed: false;
      merchant: Merchant | null;
      access: MerchantAccessState | null;
      response: NextResponse;
    };

/**
 * Enforces that a merchant has an operational subscription (active, valid trial, or valid grace).
 * Accepts either a preloaded Merchant object or a merchantId string.
 */
export async function requireOperationalMerchant(
  merchantOrId: Merchant | string,
  options?: { client?: SupabaseAdminClient; now?: Date }
): Promise<RequireOperationalMerchantResult> {
  let merchant: Merchant | null;

  if (typeof merchantOrId === 'string') {
    const client = options?.client ?? getSupabaseAdmin();
    merchant = await merchantRepo.getById(client, merchantOrId);
  } else {
    merchant = merchantOrId;
  }

  if (!merchant) {
    return {
      allowed: false,
      merchant: null,
      access: null,
      response: NextResponse.json(
        { error: 'MERCHANT_NOT_FOUND', message: 'Comercio no encontrado o inactivo.' },
        { status: 404 }
      ),
    };
  }

  const access = evaluateMerchantAccess(merchant, options?.now);
  if (!access.allowed) {
    return {
      allowed: false,
      merchant,
      access,
      response: buildSuspendedResponse(access, merchant.name),
    };
  }

  return {
    allowed: true,
    merchant,
    access,
    response: null,
  };
}
