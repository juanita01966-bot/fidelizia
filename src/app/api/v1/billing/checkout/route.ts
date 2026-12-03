import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { applyRateLimit, extractClientIp } from '@/lib/api/rate-limit';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import { requireAuth } from '@/lib/auth/session';
import { evaluateMerchantAccess } from '@/lib/billing/access-guard';
import {
  buildIntegritySignature,
  generateInvoiceReference,
  getBillingMode,
  isSimulationAllowed,
  wompiService,
  WompiServiceError,
} from '@/lib/billing/wompi-service';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const CheckoutRequestSchema = z.object({
  simulatedOutcome: z.enum(['APPROVED', 'DECLINED']).optional(),
  customerEmail: z.string().trim().email('Correo electrónico inválido').optional(),
});

function computeNextPeriodEnd(currentPeriodEnd: string | null | undefined, now: Date, days = 30): string {
  const nowMs = now.getTime();
  const currentMs = currentPeriodEnd ? Date.parse(currentPeriodEnd) : NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + days * MS_PER_DAY).toISOString();
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ['admin', 'manager']);
  if (auth.response) {
    return auth.response;
  }

  const rateLimit = applyRateLimit(req, 'billing:checkout', {
    limit: 10,
    windowMs: 60_000,
    keySuffix: auth.session.merchantId,
  });
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  let rawBody: unknown = {};
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { error: 'INVALID_JSON', message: 'El cuerpo de la solicitud debe ser JSON válido.' },
      { status: 400, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
    );
  }

  const parsed = CheckoutRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: 'Parámetros de checkout inválidos.',
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
    );
  }

  const { simulatedOutcome, customerEmail } = parsed.data;
  const billingMode = getBillingMode();
  const ipHash = hashTelemetryIdentifier(extractClientIp(req));
  const uaHash = hashTelemetryIdentifier(req.headers.get('user-agent') ?? 'unknown');

  try {
    const supabase = getSupabaseAdmin();
    const merchant = await merchantRepo.getByIdForMaster(supabase, auth.session.merchantId);
    if (!merchant) {
      return NextResponse.json(
        { error: 'MERCHANT_NOT_FOUND', message: 'Comercio no encontrado.' },
        { status: 404, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const amountCop = merchant.plan_price_cop ?? 300000;
    const reference = generateInvoiceReference(merchant.slug, now);
    const resolvedEmail = (
      customerEmail ??
      merchant.wompi_customer_email ??
      `billing+${merchant.slug}@fidelizia.co`
    )
      .trim()
      .toLowerCase();

    // 1. SIMULATOR MODE (strictly gated by isSimulationAllowed())
    if (billingMode === 'simulator') {
      if (!isSimulationAllowed()) {
        return NextResponse.json(
          {
            error: 'SIMULATION_DISABLED',
            message: 'El simulador de pagos está deshabilitado en este entorno.',
          },
          { status: 403, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
        );
      }

      const tx = await wompiService.createTransaction({
        provider: 'simulator',
        reference,
        amountCop,
        customerEmail: resolvedEmail,
        paymentSourceId: merchant.wompi_payment_source_id ?? 'sim_src_inline',
        cardLast4: merchant.card_last4,
        simulatedOutcome,
      });

      const isApproved = tx.status === 'APPROVED';
      const periodEnd = isApproved ? computeNextPeriodEnd(merchant.current_period_end, now, 30) : null;
      const graceUntil = !isApproved ? new Date(now.getTime() + 3 * MS_PER_DAY).toISOString() : null;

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
        recordedBy: auth.session.userId,
        notes: isApproved
          ? 'Pago simulado aprobado desde /admin/billing'
          : 'Pago simulado rechazado desde /admin/billing',
        metadata: { simulated: true, txStatus: tx.status },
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
          actorType: 'merchant_admin',
          actorId: auth.session.userId,
          merchantId: merchant.id,
          action: isApproved ? 'billing_checkout_simulated_approved' : 'billing_checkout_simulated_declined',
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
          success: isApproved,
          status: tx.status,
          billingMode,
          isSimulated: true,
          invoice,
          billingAccess: evaluateMerchantAccess(updatedMerchant, now),
          merchant: {
            id: updatedMerchant.id,
            name: updatedMerchant.name,
            slug: updatedMerchant.slug,
            subscription_status: updatedMerchant.subscription_status,
            plan_price_cop: updatedMerchant.plan_price_cop,
            current_period_end: updatedMerchant.current_period_end,
            grace_until: updatedMerchant.grace_until,
          },
          checkout: null,
        },
        { status: 200, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
      );
    }

    // 2. WOMPI SANDBOX / PRODUCTION WITH SAVED PAYMENT SOURCE
    if (merchant.wompi_payment_source_id && !merchant.wompi_payment_source_id.startsWith('sim_')) {
      const pendingInvoice = await billingRepo.createInvoice(supabase, {
        merchantId: merchant.id,
        reference,
        amountCop,
        currency: 'COP',
        status: 'pending',
        provider: 'wompi',
        paymentMethod: 'card',
        isSimulated: false,
        recordedBy: auth.session.userId,
        notes: 'Cobro Wompi iniciado con tarjeta guardada',
      });

      const tx = await wompiService.createTransaction({
        provider: 'wompi',
        reference,
        amountCop,
        customerEmail: resolvedEmail,
        paymentSourceId: merchant.wompi_payment_source_id,
        recurrent: true,
      });

      let finalInvoice = pendingInvoice;
      let updatedMerchant = merchant;

      if (tx.status === 'APPROVED') {
        const periodEnd = computeNextPeriodEnd(merchant.current_period_end, now, 30);
        finalInvoice = await billingRepo.updateInvoice(supabase, pendingInvoice.id, {
          status: 'paid',
          providerTxId: tx.transactionId,
          periodStart: nowIso,
          periodEnd,
          paidAt: nowIso,
        });
        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          subscription_status: 'active',
          current_period_end: periodEnd,
          grace_until: null,
          suspended_reason: null,
          billing_provider: 'wompi',
          is_active: true,
        });
      } else if (tx.status === 'DECLINED' || tx.status === 'ERROR' || tx.status === 'VOIDED') {
        const graceUntil = new Date(now.getTime() + 3 * MS_PER_DAY).toISOString();
        finalInvoice = await billingRepo.updateInvoice(supabase, pendingInvoice.id, {
          status: 'failed',
          providerTxId: tx.transactionId,
        });
        updatedMerchant = await billingRepo.updateMerchantSubscription(supabase, merchant.id, {
          subscription_status: 'past_due',
          grace_until: graceUntil,
          billing_provider: 'wompi',
        });
      } else {
        finalInvoice = await billingRepo.updateInvoice(supabase, pendingInvoice.id, {
          providerTxId: tx.transactionId,
        });
      }

      await writeSecurityAuditLog(
        {
          actorType: 'merchant_admin',
          actorId: auth.session.userId,
          merchantId: merchant.id,
          action: 'billing_checkout_wompi_charged',
          severity: tx.status === 'DECLINED' ? 'warn' : 'info',
          ipHash,
          uaHash,
          details: {
            reference,
            amountCop,
            invoiceId: finalInvoice.id,
            status: tx.status,
            transactionId: tx.transactionId,
          },
        },
        { client: supabase }
      );

      return NextResponse.json(
        {
          success: tx.status === 'APPROVED' || tx.status === 'PENDING',
          status: tx.status,
          billingMode,
          isSimulated: false,
          invoice: finalInvoice,
          billingAccess: evaluateMerchantAccess(updatedMerchant, now),
          merchant: {
            id: updatedMerchant.id,
            name: updatedMerchant.name,
            slug: updatedMerchant.slug,
            subscription_status: updatedMerchant.subscription_status,
            plan_price_cop: updatedMerchant.plan_price_cop,
            current_period_end: updatedMerchant.current_period_end,
            grace_until: updatedMerchant.grace_until,
          },
          checkout: null,
        },
        { status: 200, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
      );
    }

    // 3. WOMPI SANDBOX / PRODUCTION CHECKOUT WIDGET PARAMS (no saved payment source yet)
    const publicKey = (process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ?? '').trim();
    if (!publicKey) {
      return NextResponse.json(
        {
          error: 'WOMPI_CONFIG_MISSING',
          message: 'Falta configurar NEXT_PUBLIC_WOMPI_PUBLIC_KEY para iniciar Wompi Checkout.',
        },
        { status: 500, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
      );
    }

    const amountInCents = Math.max(0, Math.round(amountCop * 100));
    const signature = buildIntegritySignature({
      reference,
      amountInCents,
      currency: 'COP',
    });

    const pendingInvoice = await billingRepo.createInvoice(supabase, {
      merchantId: merchant.id,
      reference,
      amountCop,
      currency: 'COP',
      status: 'pending',
      provider: 'wompi',
      paymentMethod: 'wompi_checkout',
      isSimulated: false,
      recordedBy: auth.session.userId,
      notes: 'Orden de pago Wompi Checkout generada',
    });

    return NextResponse.json(
      {
        success: true,
        status: 'PENDING',
        billingMode,
        isSimulated: false,
        invoice: pendingInvoice,
        billingAccess: evaluateMerchantAccess(merchant, now),
        merchant: {
          id: merchant.id,
          name: merchant.name,
          slug: merchant.slug,
          subscription_status: merchant.subscription_status,
          plan_price_cop: merchant.plan_price_cop,
          current_period_end: merchant.current_period_end,
          grace_until: merchant.grace_until,
        },
        checkout: {
          publicKey,
          reference,
          amountInCents,
          currency: 'COP',
          signature,
          customerEmail: resolvedEmail,
          mode: billingMode,
        },
      },
      { status: 200, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
    );
  } catch (err: unknown) {
    if (err instanceof WompiServiceError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.statusCode, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
      );
    }
    const message = err instanceof Error ? err.message : 'Error procesando checkout de suscripción';
    return NextResponse.json(
      { error: 'BILLING_CHECKOUT_FAILED', message },
      { status: 500, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
    );
  }
}
