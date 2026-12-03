import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { applyRateLimit, extractClientIp } from '@/lib/api/rate-limit';
import { parseJsonBody } from '@/lib/api/validation';
import { hashTelemetryIdentifier } from '@/lib/auth/master-crypto';
import { requireAuth } from '@/lib/auth/session';
import {
  getBillingMode,
  isSimulationAllowed,
  wompiService,
  WompiServiceError,
} from '@/lib/billing/wompi-service';
import { billingRepo, merchantRepo } from '@/lib/repositories';
import { writeSecurityAuditLog } from '@/lib/security/lockout';
import { getSupabaseAdmin } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const PaymentSourceRequestSchema = z.object({
  token: z.string().trim().min(4).max(256).optional(),
  acceptanceToken: z.string().trim().min(4).max(1024).optional(),
  cardNumber: z.string().trim().min(4).max(32).optional(),
  expMonth: z.union([z.string(), z.number()]).optional(),
  expYear: z.union([z.string(), z.number()]).optional(),
  holderName: z.string().trim().min(2).max(120).optional(),
  customerEmail: z.string().trim().email('Correo electrónico inválido').optional(),
  cardBrand: z.string().trim().max(32).optional(),
});

function inferCardBrand(cardNumber?: string, explicitBrand?: string): string {
  if (explicitBrand?.trim()) return explicitBrand.trim().toUpperCase();
  const digits = (cardNumber ?? '').replace(/\D/g, '');
  if (digits.startsWith('4')) return 'VISA';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'MASTERCARD';
  if (/^3[47]/.test(digits)) return 'AMEX';
  return 'SIM_VISA';
}

function formatCardExp(expMonth?: string | number, expYear?: string | number): string {
  const m = String(expMonth ?? '12')
    .replace(/\D/g, '')
    .slice(0, 2)
    .padStart(2, '0');
  const y = String(expYear ?? '30')
    .replace(/\D/g, '')
    .slice(-2)
    .padStart(2, '0');
  return `${m}/${y}`;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ['admin', 'manager']);
  if (auth.response) {
    return auth.response;
  }

  const rateLimit = applyRateLimit(req, 'billing:payment-source', {
    limit: 15,
    windowMs: 60_000,
    keySuffix: auth.session.merchantId,
  });
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  const parsed = await parseJsonBody(req, PaymentSourceRequestSchema);
  if (!parsed.success) {
    return parsed.response;
  }

  const { token, acceptanceToken, cardNumber, expMonth, expYear, holderName, customerEmail, cardBrand } =
    parsed.data;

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

    const resolvedEmail = (
      customerEmail ??
      merchant.wompi_customer_email ??
      `billing+${merchant.slug}@fidelizia.co`
    )
      .trim()
      .toLowerCase();

    let sourceResult;

    if (billingMode === 'simulator') {
      if (!isSimulationAllowed()) {
        return NextResponse.json(
          {
            error: 'SIMULATION_DISABLED',
            message: 'El modo simulador de pagos está deshabilitado en este entorno.',
          },
          { status: 403, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
        );
      }

      const cleanDigits = (cardNumber ?? '').replace(/\D/g, '');
      const last4 = cleanDigits.length >= 4 ? cleanDigits.slice(-4) : '4242';
      const resolvedBrand = inferCardBrand(cleanDigits, cardBrand);
      const resolvedExp = formatCardExp(expMonth, expYear);

      sourceResult = await wompiService.createPaymentSource({
        mode: 'simulator',
        customerEmail: resolvedEmail,
        simulatedCardLast4: last4,
        simulatedCardBrand: resolvedBrand,
        simulatedCardExp: resolvedExp,
      });
    } else {
      if (!token) {
        return NextResponse.json(
          {
            error: 'MISSING_WOMPI_TOKEN',
            message: 'Debes proporcionar el token de tarjeta generado por Wompi.',
          },
          { status: 400, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
        );
      }

      let resolvedAcceptanceToken = acceptanceToken;
      if (!resolvedAcceptanceToken) {
        const acceptance = await wompiService.getMerchantAcceptanceToken(billingMode);
        resolvedAcceptanceToken = acceptance.acceptanceToken;
      }

      sourceResult = await wompiService.createPaymentSource({
        mode: 'wompi',
        customerEmail: resolvedEmail,
        cardToken: token,
        acceptanceToken: resolvedAcceptanceToken,
      });
    }

    const updatedMerchant = await billingRepo.updateMerchantPaymentSource(supabase, merchant.id, {
      billingProvider: sourceResult.provider,
      paymentSourceId: sourceResult.paymentSourceId,
      customerEmail: sourceResult.customerEmail,
      cardBrand: sourceResult.cardBrand,
      cardLast4: sourceResult.cardLast4,
      cardExp: sourceResult.cardExp,
    });

    await writeSecurityAuditLog(
      {
        actorType: 'merchant_admin',
        actorId: auth.session.userId,
        merchantId: merchant.id,
        action: 'billing_payment_source_saved',
        severity: 'info',
        ipHash,
        uaHash,
        details: {
          billingMode,
          provider: sourceResult.provider,
          isSimulated: sourceResult.isSimulated,
          cardBrand: sourceResult.cardBrand,
          cardLast4: sourceResult.cardLast4,
          holderProvided: Boolean(holderName),
        },
      },
      { client: supabase }
    );

    return NextResponse.json(
      {
        success: true,
        billingMode,
        isSimulated: sourceResult.isSimulated,
        card: {
          brand: updatedMerchant.card_brand ?? sourceResult.cardBrand,
          last4: updatedMerchant.card_last4 ?? sourceResult.cardLast4,
          exp: updatedMerchant.card_exp ?? sourceResult.cardExp,
          customerEmail: updatedMerchant.wompi_customer_email ?? sourceResult.customerEmail,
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
    const message = err instanceof Error ? err.message : 'Error guardando método de pago';
    return NextResponse.json(
      { error: 'PAYMENT_SOURCE_FAILED', message },
      { status: 500, headers: { ...rateLimit.headers, ...NO_STORE_HEADERS } }
    );
  }
}
