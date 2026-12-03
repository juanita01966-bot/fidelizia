import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { evaluateMerchantAccess } from '@/lib/billing/access-guard';
import { getBillingMode, isSimulationAllowed } from '@/lib/billing/wompi-service';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ['admin', 'manager']);
  if (auth.response) {
    return auth.response;
  }

  try {
    const supabase = getSupabaseAdmin();
    const merchant = await merchantRepo.getByIdForMaster(supabase, auth.session.merchantId);
    if (!merchant) {
      return NextResponse.json(
        { error: 'MERCHANT_NOT_FOUND', message: 'Comercio no encontrado.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const invoices = await billingRepo.listInvoicesByMerchant(supabase, merchant.id, 50);
    const billingAccess = evaluateMerchantAccess(merchant);
    const billingMode = getBillingMode();
    const simulationEnabled = isSimulationAllowed();

    const card =
      merchant.card_last4 || merchant.wompi_payment_source_id
        ? {
            brand: merchant.card_brand ?? 'CARD',
            last4: merchant.card_last4 ?? '****',
            exp: merchant.card_exp ?? '',
            customerEmail: merchant.wompi_customer_email ?? null,
          }
        : null;

    return NextResponse.json(
      {
        success: true,
        merchant: {
          id: merchant.id,
          name: merchant.name,
          slug: merchant.slug,
          subscription_status: merchant.subscription_status ?? 'trialing',
          plan_price_cop: merchant.plan_price_cop ?? 300000,
          trial_ends_at: merchant.trial_ends_at ?? null,
          current_period_end: merchant.current_period_end ?? null,
          grace_until: merchant.grace_until ?? null,
          suspended_reason: merchant.suspended_reason ?? null,
          billing_provider: merchant.billing_provider ?? 'manual',
          is_active: merchant.is_active,
        },
        billingAccess,
        billingMode,
        simulationEnabled,
        card,
        invoices,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error consultando estado de facturación';
    return NextResponse.json(
      { error: 'BILLING_STATUS_FAILED', message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
