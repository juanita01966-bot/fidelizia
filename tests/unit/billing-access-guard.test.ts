import { describe, it, expect } from 'vitest';
import {
  buildSuspendedResponse,
  evaluateMerchantAccess,
  requireOperationalMerchant,
  type EvaluableMerchant,
} from '@/lib/billing/access-guard';
import type { Merchant } from '@/types/domain';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function isoOffset(days: number): string {
  return new Date(NOW.getTime() + days * DAY_MS).toISOString();
}

function makeMerchant(overrides: Partial<EvaluableMerchant> = {}): EvaluableMerchant {
  return {
    is_active: true,
    subscription_status: 'active',
    trial_ends_at: undefined,
    current_period_end: isoOffset(20),
    grace_until: null,
    suspended_reason: null,
    ...overrides,
  };
}

describe('evaluateMerchantAccess & requireOperationalMerchant', () => {
  it('allows active merchant with >5 days remaining (bannerSeverity: none)', () => {
    const state = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'active',
        current_period_end: isoOffset(15),
      }),
      NOW
    );
    expect(state.allowed).toBe(true);
    expect(state.mode).toBe('active');
    expect(state.status).toBe('active');
    expect(state.code).toBe('OK');
    expect(state.httpStatus).toBe(200);
    expect(state.daysRemaining).toBe(15);
    expect(state.bannerSeverity).toBe('none');
    expect(state.reason).toBeNull();
  });

  it('allows active merchant with <=5 days remaining and sets info banner', () => {
    const state = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'active',
        current_period_end: isoOffset(3),
      }),
      NOW
    );
    expect(state.allowed).toBe(true);
    expect(state.mode).toBe('active');
    expect(state.code).toBe('OK');
    expect(state.daysRemaining).toBe(3);
    expect(state.bannerSeverity).toBe('info');
  });

  it('allows trialing merchant when trial_ends_at is in the future (info >3d, warning <=3d)', () => {
    const freshTrial = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'trialing',
        trial_ends_at: isoOffset(6),
        current_period_end: null,
      }),
      NOW
    );
    expect(freshTrial.allowed).toBe(true);
    expect(freshTrial.mode).toBe('trialing');
    expect(freshTrial.code).toBe('TRIAL_ACTIVE');
    expect(freshTrial.httpStatus).toBe(200);
    expect(freshTrial.daysRemaining).toBe(6);
    expect(freshTrial.bannerSeverity).toBe('info');

    const endingTrial = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'trialing',
        trial_ends_at: isoOffset(2),
        current_period_end: null,
      }),
      NOW
    );
    expect(endingTrial.allowed).toBe(true);
    expect(endingTrial.mode).toBe('trialing');
    expect(endingTrial.code).toBe('TRIAL_ACTIVE');
    expect(endingTrial.daysRemaining).toBe(2);
    expect(endingTrial.bannerSeverity).toBe('warning');
  });

  it('blocks trialing merchant when trial_ends_at is expired or missing (402 TRIAL_EXPIRED)', () => {
    const expired = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'trialing',
        trial_ends_at: isoOffset(-1),
        current_period_end: null,
      }),
      NOW
    );
    expect(expired.allowed).toBe(false);
    expect(expired.mode).toBe('suspended');
    expect(expired.status).toBe('trialing');
    expect(expired.code).toBe('TRIAL_EXPIRED');
    expect(expired.httpStatus).toBe(402);
    expect(expired.daysRemaining).toBe(0);
    expect(expired.bannerSeverity).toBe('error');

    const missingDate = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'trialing',
        trial_ends_at: undefined,
        current_period_end: null,
      }),
      NOW
    );
    expect(missingDate.allowed).toBe(false);
    expect(missingDate.code).toBe('TRIAL_EXPIRED');
    expect(missingDate.httpStatus).toBe(402);
  });

  it('allows past_due merchant inside grace_until window (200 GRACE_PERIOD)', () => {
    const inGrace = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'past_due',
        grace_until: isoOffset(2),
      }),
      NOW
    );
    expect(inGrace.allowed).toBe(true);
    expect(inGrace.mode).toBe('grace');
    expect(inGrace.status).toBe('past_due');
    expect(inGrace.code).toBe('GRACE_PERIOD');
    expect(inGrace.httpStatus).toBe(200);
    expect(inGrace.daysRemaining).toBe(2);
    expect(inGrace.bannerSeverity).toBe('warning');
    expect(inGrace.reason).toBeTruthy();
  });

  it('blocks past_due merchant outside grace_until window (402 GRACE_EXPIRED)', () => {
    const expiredGrace = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'past_due',
        grace_until: isoOffset(-0.5),
      }),
      NOW
    );
    expect(expiredGrace.allowed).toBe(false);
    expect(expiredGrace.mode).toBe('suspended');
    expect(expiredGrace.status).toBe('past_due');
    expect(expiredGrace.code).toBe('GRACE_EXPIRED');
    expect(expiredGrace.httpStatus).toBe(402);
    expect(expiredGrace.daysRemaining).toBe(0);
    expect(expiredGrace.bannerSeverity).toBe('error');

    const noGrace = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'past_due',
        grace_until: null,
      }),
      NOW
    );
    expect(noGrace.allowed).toBe(false);
    expect(noGrace.code).toBe('GRACE_EXPIRED');
    expect(noGrace.httpStatus).toBe(402);
  });

  it('blocks suspended and cancelled merchants with 402 and preserves custom suspended_reason', () => {
    const suspended = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'suspended',
        suspended_reason: 'Factura vencida hace 10 días',
      }),
      NOW
    );
    expect(suspended.allowed).toBe(false);
    expect(suspended.mode).toBe('suspended');
    expect(suspended.code).toBe('SUBSCRIPTION_SUSPENDED');
    expect(suspended.httpStatus).toBe(402);
    expect(suspended.reason).toBe('Factura vencida hace 10 días');

    const cancelled = evaluateMerchantAccess(
      makeMerchant({
        subscription_status: 'cancelled',
      }),
      NOW
    );
    expect(cancelled.allowed).toBe(false);
    expect(cancelled.mode).toBe('suspended');
    expect(cancelled.code).toBe('SUBSCRIPTION_CANCELLED');
    expect(cancelled.httpStatus).toBe(402);
  });

  it('blocks merchant when is_active is false even if subscription_status is active', () => {
    const inactive = evaluateMerchantAccess(
      makeMerchant({
        is_active: false,
        subscription_status: 'active',
        current_period_end: isoOffset(30),
      }),
      NOW
    );
    expect(inactive.allowed).toBe(false);
    expect(inactive.code).toBe('MERCHANT_INACTIVE');
    expect(inactive.httpStatus).toBe(402);
  });

  it('buildSuspendedResponse and requireOperationalMerchant return structured 402 payload', async () => {
    const suspendedMerchant = {
      id: '00000000-0000-0000-0000-000000000001',
      slug: 'cafe-canelo',
      name: 'Café Canelo',
      is_active: true,
      subscription_status: 'suspended',
      trial_ends_at: null,
      current_period_end: null,
      grace_until: null,
      suspended_reason: 'Pago pendiente',
    } as unknown as Merchant;

    const guardResult = await requireOperationalMerchant(suspendedMerchant, { now: NOW });
    expect(guardResult.allowed).toBe(false);
    expect(guardResult.response?.status).toBe(402);

    const body = await guardResult.response!.json();
    expect(body.error).toBe('SUBSCRIPTION_SUSPENDED');
    expect(body.billingUrl).toBe('/admin/billing');
    expect(body.merchantName).toBe('Café Canelo');

    const directRes = buildSuspendedResponse(guardResult.access!, 'Café Canelo');
    expect(directRes.status).toBe(402);
  });
});
