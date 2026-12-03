import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { extractClientIp } from '@/lib/api/rate-limit';
import { parseJsonBody } from '@/lib/api/validation';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import { requireMasterAuth } from '@/lib/auth/master-session';
import { evaluateMerchantAccess } from '@/lib/billing/access-guard';
import { getBillingMode, isSimulationAllowed } from '@/lib/billing/wompi-service';
import {
  DEFAULT_PLAN_PRICE_COP,
  DEFAULT_TRIAL_DAYS,
  ProvisioningError,
  provisionMerchant,
} from '@/lib/master/merchant-provisioning';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

const CreateMerchantSchema = z.object({
  name: z.string().trim().min(2, 'El nombre comercial debe tener al menos 2 caracteres').max(120),
  slug: z.string().trim().min(2).max(64).optional(),
  vertical: z.string().trim().min(2).max(40).optional(),
  adminUsername: z.string().trim().min(3).max(60).optional(),
  adminPassword: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres').max(128).optional(),
  adminPin: z.string().regex(/^\d{4}$/, 'El PIN de admin debe tener 4 dígitos').optional(),
  cashierPin: z.string().regex(/^\d{4}$/, 'El PIN de cajero debe tener 4 dígitos').optional(),
  planPriceCop: z.coerce.number().int().min(0).max(50_000_000).optional(),
  trialDays: z.coerce.number().int().min(1).max(90).optional(),
  brandColor: z.string().trim().max(24).optional(),
  secondaryColor: z.string().trim().max(24).optional(),
  stampsNeeded: z.coerce.number().int().min(1).max(30).optional(),
  rewardDescription: z.string().trim().max(200).optional(),
  location: z
    .object({
      name: z.string().trim().max(120).optional(),
      address: z.string().trim().max(200).optional(),
      latitude: z.coerce.number().optional(),
      longitude: z.coerce.number().optional(),
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireMasterAuth(req);
  if (auth.response) {
    return auth.response;
  }

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date();

    const [rawMerchants, auditLogs] = await Promise.all([
      merchantRepo.listAllForMaster(supabase),
      billingRepo.listSecurityAuditLogs(supabase, { limit: 30 }).catch(() => []),
    ]);

    let active = 0;
    let trialing = 0;
    let grace = 0;
    let suspended = 0;
    let mrrCop = 0;

    const merchants = rawMerchants.map((merchant) => {
      const billingAccess = evaluateMerchantAccess(merchant, now);
      const priceCop = merchant.plan_price_cop ?? DEFAULT_PLAN_PRICE_COP;

      if (billingAccess.mode === 'active') {
        active += 1;
        mrrCop += priceCop;
      } else if (billingAccess.mode === 'trialing') {
        trialing += 1;
      } else if (billingAccess.mode === 'grace') {
        grace += 1;
      } else {
        suspended += 1;
      }

      return {
        id: merchant.id,
        name: merchant.name,
        slug: merchant.slug,
        business_vertical: merchant.business_vertical ?? 'custom',
        is_active: merchant.is_active,
        subscription_status: merchant.subscription_status ?? 'trialing',
        plan_price_cop: priceCop,
        trial_ends_at: merchant.trial_ends_at ?? null,
        current_period_end: merchant.current_period_end ?? null,
        grace_until: merchant.grace_until ?? null,
        suspended_reason: merchant.suspended_reason ?? null,
        billing_provider: merchant.billing_provider ?? 'manual',
        card:
          merchant.card_last4 || merchant.wompi_payment_source_id
            ? {
                brand: merchant.card_brand ?? 'CARD',
                last4: merchant.card_last4 ?? '****',
                exp: merchant.card_exp ?? '',
              }
            : null,
        created_at: merchant.created_at,
        billingAccess,
      };
    });

    return NextResponse.json(
      {
        success: true,
        kpis: {
          total: merchants.length,
          active,
          trialing,
          grace,
          suspended,
          mrrCop,
        },
        merchants,
        auditLogs,
        billingMode: getBillingMode(),
        simulationEnabled: isSimulationAllowed(),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error listando comercios del Control Maestro';
    return NextResponse.json(
      { error: 'MASTER_MERCHANTS_LIST_FAILED', message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireMasterAuth(req);
  if (auth.response) {
    return auth.response;
  }

  const parsed = await parseJsonBody(req, CreateMerchantSchema);
  if (!parsed.success) {
    return parsed.response;
  }

  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  try {
    const supabase = getSupabaseAdmin();
    const result = await provisionMerchant(supabase, {
      ...parsed.data,
      planPriceCop: parsed.data.planPriceCop ?? DEFAULT_PLAN_PRICE_COP,
      trialDays: parsed.data.trialDays ?? DEFAULT_TRIAL_DAYS,
      appUrl: req.nextUrl.origin,
    });

    await writeSecurityAuditLog(
      {
        actorType: 'master',
        actorId: auth.session.identifier,
        merchantId: result.merchant.id,
        action: 'master_merchant_provisioned',
        severity: 'info',
        ipHash,
        uaHash,
        details: {
          slug: result.merchant.slug,
          vertical: result.vertical,
          planPriceCop: result.merchant.plan_price_cop,
          trialEndsAt: result.merchant.trial_ends_at,
        },
      },
      { client: supabase }
    );

    return NextResponse.json(
      {
        success: true,
        merchant: result.merchant,
        billingAccess: evaluateMerchantAccess(result.merchant),
        locationId: result.locationId,
        vertical: result.vertical,
        urls: result.urls,
        credentials: result.credentials,
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    if (err instanceof ProvisioningError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    const message = err instanceof Error ? err.message : 'Error aprovisionando comercio';
    return NextResponse.json(
      { error: 'MASTER_PROVISION_FAILED', message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
