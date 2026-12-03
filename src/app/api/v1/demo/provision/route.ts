import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { applyRateLimit } from '@/lib/api/rate-limit';
import { parseJsonBody } from '@/lib/api/validation';
import { hashSecret } from '@/lib/auth/password';
import {
  getVerticalPreset,
  inferMerchantVertical,
} from '@/lib/presets/business-verticals';
import {
  customerRepo,
  employeeRepo,
  merchantRepo,
  passRepo,
  transactionRepo,
} from '@/lib/repositories';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import {
  getAppleWalletDiagnostics,
  isAppleWalletConfigured,
  triggerApplePassUpdate,
} from '@/lib/wallet/apple-wallet-service';
import {
  ensureGoogleLoyaltyClass,
  generateGoogleWalletSaveUrl,
  getGoogleWalletDiagnostics,
  isGoogleWalletConfigured,
  sendGoogleWalletNotification,
  syncGooglePassStamps,
} from '@/lib/wallet/google-wallet-service';
import type { Database } from '@/types/database';
import type { BusinessVerticalId, Location, Merchant } from '@/types/domain';

export const runtime = 'nodejs';

const BUSINESS_VERTICAL_IDS = [
  'cafe',
  'barbershop',
  'beauty_spa',
  'restaurant',
  'fitness',
  'retail',
  'pets',
  'automotive',
  'custom',
] as const;

const ProvisionSchema = z.object({
  action: z.literal('provision').optional().default('provision'),
  businessName: z.string().trim().min(2, 'Nombre del negocio muy corto').max(80),
  businessVertical: z.enum(BUSINESS_VERTICAL_IDS),
  brandColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal inválido (#RRGGBB)'),
  stampsNeeded: z.coerce.number().int().min(3).max(20).default(8),
  rewardDescription: z.string().trim().min(3, 'Premio requerido').max(200),
  ownerPhone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, 'Teléfono E.164 inválido (ej. +573001234567)')
    .optional()
    .or(z.literal('')),
  passType: z.enum(['google', 'apple']).default('google'),
});

const SimulateStampSchema = z.object({
  action: z.enum(['simulate_stamp', 'add_stamp']),
  merchantSlug: z.string().trim().min(5).max(80),
  passSerialNumber: z.string().trim().min(3).max(100),
});

const TestPushSchema = z.object({
  action: z.literal('test_push'),
  merchantSlug: z.string().trim().min(5).max(80),
  passSerialNumber: z.string().trim().min(3).max(100),
  title: z.string().trim().min(2).max(80).optional(),
  message: z.string().trim().min(2).max(200).optional(),
});

const DemoRequestSchema = z.union([
  ProvisionSchema,
  SimulateStampSchema,
  TestPushSchema,
]);

function slugifyDemoBusiness(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);

  return `demo-${normalized || 'negocio'}`;
}

function generateDemoSerial(slug: string): string {
  const prefix =
    slug
      .replace(/^demo-/, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6) || 'DEMO';
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DEMO-${prefix}-${rand}`;
}

function generateSyntheticDemoPhone(): string {
  const suffix = String(crypto.randomInt(1000000, 9999999));
  return `+57300${suffix}`;
}

function isMissingBusinessVerticalColumnError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : String(err ?? '');

  return (
    /business_vertical/i.test(message) &&
    /(column|schema cache|does not exist|could not find|PGRST204|42703)/i.test(message)
  );
}

function buildHeroPreviewUrl(
  merchantSlug: string,
  stamps: number,
  needed: number,
  tier = 'bronze'
): string {
  return `/api/v1/wallet/assets/${encodeURIComponent(merchantSlug)}/hero.png?stamps=${stamps}&needed=${needed}&tier=${encodeURIComponent(tier)}&v=${Date.now()}`;
}

interface EnsureDemoMerchantResult {
  merchant: Merchant;
  businessVerticalColumnFallback: boolean;
}

async function ensureDemoMerchant(
  businessName: string,
  businessVertical: BusinessVerticalId,
  brandColor: string,
  stampsNeeded: number,
  rewardDescription: string
): Promise<EnsureDemoMerchantResult> {
  const supabase = getSupabaseAdmin();
  const slug = slugifyDemoBusiness(businessName);
  const preset = getVerticalPreset(businessVertical);
  const existing = await merchantRepo.getBySlug(supabase, slug);

  const milestones = preset.defaultMilestones.map((m, idx) =>
    idx === preset.defaultMilestones.length - 1
      ? { ...m, stamp_number: stampsNeeded, reward: rewardDescription }
      : { ...m, stamp_number: Math.max(1, Math.min(stampsNeeded - 1, m.stamp_number)) }
  );

  if (existing) {
    const baseSettings = {
      name: businessName,
      brand_color: brandColor,
      secondary_color: preset.defaultSecondaryColor,
      card_gradient: preset.defaultGradient,
      stamps_needed: stampsNeeded,
      reward_description: rewardDescription,
      reward_milestones: milestones,
      preconfigured_rewards: preset.defaultPromos,
      cooldown_hours: 0,
      scanner_geofence_meters: 50000,
    };

    try {
      const updated = await merchantRepo.updateSettings(supabase, existing.id, {
        ...baseSettings,
        business_vertical: businessVertical,
      });
      return {
        merchant: { ...updated, business_vertical: businessVertical },
        businessVerticalColumnFallback: false,
      };
    } catch (err: unknown) {
      if (!isMissingBusinessVerticalColumnError(err)) {
        throw err;
      }
      const updated = await merchantRepo.updateSettings(supabase, existing.id, baseSettings);
      return {
        merchant: { ...updated, business_vertical: businessVertical },
        businessVerticalColumnFallback: true,
      };
    }
  }

  const baseInsertPayload: Database['public']['Tables']['merchants']['Insert'] = {
    name: businessName,
    slug,
    brand_color: brandColor,
    secondary_color: preset.defaultSecondaryColor,
    card_gradient: preset.defaultGradient as unknown as Database['public']['Tables']['merchants']['Insert']['card_gradient'],
    stamps_needed: stampsNeeded,
    reward_description: rewardDescription,
    reward_milestones: milestones as unknown as Database['public']['Tables']['merchants']['Insert']['reward_milestones'],
    preconfigured_rewards: preset.defaultPromos as unknown as Database['public']['Tables']['merchants']['Insert']['preconfigured_rewards'],
    cooldown_hours: 0,
    scanner_geofence_meters: 50000,
    is_active: true,
  };

  let businessVerticalColumnFallback = false;
  let insertedData: { id: string } | null = null;

  const firstAttempt = await supabase
    .from('merchants')
    .insert({ ...baseInsertPayload, business_vertical: businessVertical })
    .select('*')
    .single();

  if (firstAttempt.error) {
    if (isMissingBusinessVerticalColumnError(firstAttempt.error)) {
      businessVerticalColumnFallback = true;
      const fallbackAttempt = await supabase
        .from('merchants')
        .insert(baseInsertPayload)
        .select('*')
        .single();

      if (fallbackAttempt.error || !fallbackAttempt.data) {
        throw new Error(
          `[demo:ensureMerchant] ${fallbackAttempt.error?.message ?? 'No se pudo crear el comercio demo'}`
        );
      }
      insertedData = fallbackAttempt.data;
    } else {
      throw new Error(`[demo:ensureMerchant] ${firstAttempt.error.message}`);
    }
  } else {
    insertedData = firstAttempt.data;
  }

  if (!insertedData) {
    throw new Error('[demo:ensureMerchant] No se pudo crear el comercio demo');
  }

  const created = await merchantRepo.getById(supabase, insertedData.id);
  if (!created) {
    throw new Error('No se pudo recuperar el comercio demo recién creado');
  }

  return {
    merchant: { ...created, business_vertical: businessVertical },
    businessVerticalColumnFallback,
  };
}

async function ensureDemoLocation(merchant: Merchant): Promise<Location[]> {
  const supabase = getSupabaseAdmin();
  const existing = await merchantRepo.listLocations(supabase, merchant.id);
  if (existing.length > 0) {
    return existing;
  }

  const created = await merchantRepo.upsertLocation(supabase, merchant.id, {
    name: `${merchant.name} - Sede Principal`,
    address: 'Zona T, Calle 82 #12-15, Bogotá',
    latitude: 4.6669,
    longitude: -74.0544,
    radius_meters: 50000,
    relevant_text: `¡Estás cerca de ${merchant.name}! Muestra tu tarjeta digital y suma sellos.`,
    is_active: true,
  });

  return [created];
}

async function ensureDemoCashier(merchantId: string) {
  const supabase = getSupabaseAdmin();
  const existing = await employeeRepo.listByMerchant(supabase, merchantId);
  const activeCashier = existing.find((e) => e.is_active);
  if (activeCashier) {
    return activeCashier;
  }

  const pinHash = await hashSecret('1234');
  return employeeRepo.create(supabase, merchantId, {
    name: 'Cajero Demo',
    username: 'demo',
    role: 'cashier',
    pinHash,
  });
}

function classifyGoogleDeliveryError(errorText?: string): string | undefined {
  if (!errorText) return undefined;
  if (errorText.includes('404') || /not found|no encontrado/i.test(errorText)) {
    return '404: El dueño aún no guarda la tarjeta en Google Wallet (escanear o abrir el botón Guardar primero).';
  }
  if (errorText.includes('429') || /quota|rate/i.test(errorText)) {
    return '429: Límite diario de notificaciones de Google Wallet alcanzado para este pase.';
  }
  return errorText;
}

function isPublicDemoEnabled(): boolean {
  const raw = process.env.ALLOW_PUBLIC_DEMO?.trim().toLowerCase();
  if (process.env.NODE_ENV === 'production') {
    return raw === 'true';
  }
  return raw !== 'false';
}

export async function POST(req: NextRequest) {
  if (!isPublicDemoEnabled()) {
    return NextResponse.json(
      {
        error: 'PUBLIC_DEMO_DISABLED',
        message: 'El aprovisionamiento demo público está deshabilitado en este entorno.',
      },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(req, DemoRequestSchema);
  if (!parsed.success) {
    return parsed.response;
  }

  const payload = parsed.data;

  // ── ACTION: SIMULATE STAMP / TEST PUSH (Demo-only, strictly rate-limited) ───
  if (payload.action === 'simulate_stamp' || payload.action === 'add_stamp') {
    const rateLimit = applyRateLimit(req, 'demo:simulate-stamp', {
      limit: 20,
      windowMs: 60_000,
    });
    if (!rateLimit.allowed) {
      return rateLimit.response;
    }

    if (!payload.merchantSlug.startsWith('demo-')) {
      return NextResponse.json(
        {
          error: 'DEMO_ONLY',
          message: 'Esta acción solo está permitida para comercios en modo demo (demo-*).',
        },
        { status: 403, headers: rateLimit.headers }
      );
    }

    try {
      const supabase = getSupabaseAdmin();
      const bundle = await passRepo.getWithCustomerAndMerchantBySerial(
        supabase,
        payload.passSerialNumber
      );

      if (!bundle || bundle.merchant.slug !== payload.merchantSlug) {
        return NextResponse.json(
          { error: 'PASS_NOT_FOUND', message: 'Pase demo no encontrado para este negocio.' },
          { status: 404, headers: rateLimit.headers }
        );
      }

      const cashier = await ensureDemoCashier(bundle.merchant.id);
      const locations = await ensureDemoLocation(bundle.merchant);
      const primaryLocation = locations[0];

      const scanResult = await transactionRepo.processPosScan(supabase, {
        merchantId: bundle.merchant.id,
        employeeId: cashier.id,
        passSerialNumber: bundle.pass.pass_serial_number,
        ticketNumber: `DEMO-${Date.now().toString(36).toUpperCase()}`,
        amount: 25000,
        scannerLat: primaryLocation?.latitude ?? 4.6669,
        scannerLng: primaryLocation?.longitude ?? -74.0544,
        locationId: primaryLocation?.id ?? null,
        stampsToAdd: 1,
      });

      const updatedPass = await passRepo.getBySerial(supabase, bundle.pass.pass_serial_number);
      const passForSync = updatedPass ?? {
        ...bundle.pass,
        current_stamps: bundle.pass.current_stamps + 1,
      };

      let walletSync: Record<string, unknown>;
      if (passForSync.pass_type === 'google') {
        const gRes = await syncGooglePassStamps(passForSync, bundle.merchant, {
          customer: bundle.customer,
          notify: true,
          requestOrigin: req.nextUrl.origin,
        });
        walletSync = {
          provider: 'google',
          httpStatus: gRes.success ? 200 : gRes.simulated ? 503 : 422,
          success: gRes.success,
          simulated: Boolean(gRes.simulated),
          message: gRes.success
            ? '200 OK: Sello sincronizado con Google Wallet en tiempo real.'
            : classifyGoogleDeliveryError(gRes.error) ?? 'No se pudo sincronizar con Google Wallet.',
          rawError: gRes.error,
        };
      } else {
        const aRes = await triggerApplePassUpdate(supabase, bundle.merchant.id, passForSync);
        walletSync = {
          provider: 'apple',
          httpStatus: aRes.success ? 200 : aRes.errors.length > 0 ? 422 : 503,
          success: aRes.success,
          sentCount: aRes.sentCount,
          failedCount: aRes.failedCount,
          errors: aRes.errors,
          message:
            aRes.sentCount > 0
              ? `200 OK: Push APNs enviado a ${aRes.sentCount} dispositivo(s) Apple.`
              : aRes.errors[0] ||
                '0 dispositivos iOS registrados aún para este pase (.pkpass no instalado todavía).',
        };
      }

      const { authentication_token: _omit, ...safePass } = passForSync;
      const heroPreviewUrl = buildHeroPreviewUrl(
        bundle.merchant.slug,
        safePass.current_stamps,
        bundle.merchant.stamps_needed,
        bundle.customer.loyalty_tier || 'bronze'
      );

      return NextResponse.json(
        {
          success: true,
          action: 'simulate_stamp',
          scanResult,
          pass: safePass,
          heroPreviewUrl,
          walletSync,
        },
        { status: 200, headers: rateLimit.headers }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al simular visita';
      return NextResponse.json(
        { error: 'SIMULATE_STAMP_FAILED', message: msg },
        { status: 500, headers: rateLimit.headers }
      );
    }
  }

  if (payload.action === 'test_push') {
    const rateLimit = applyRateLimit(req, 'demo:test-push', {
      limit: 15,
      windowMs: 60_000,
    });
    if (!rateLimit.allowed) {
      return rateLimit.response;
    }

    if (!payload.merchantSlug.startsWith('demo-')) {
      return NextResponse.json(
        {
          error: 'DEMO_ONLY',
          message: 'El envío de prueba solo está permitido para comercios demo (demo-*).',
        },
        { status: 403, headers: rateLimit.headers }
      );
    }

    try {
      const supabase = getSupabaseAdmin();
      const bundle = await passRepo.getWithCustomerAndMerchantBySerial(
        supabase,
        payload.passSerialNumber
      );

      if (!bundle || bundle.merchant.slug !== payload.merchantSlug) {
        return NextResponse.json(
          { error: 'PASS_NOT_FOUND', message: 'Pase demo no encontrado.' },
          { status: 404, headers: rateLimit.headers }
        );
      }

      const preset = getVerticalPreset(inferMerchantVertical(bundle.merchant));
      const cleanTitle = payload.title?.trim() || `2×1 Hoy en ${bundle.merchant.name}`;
      const cleanMessage =
        payload.message?.trim() ||
        preset.pushTemplates[0]?.message ||
        `Presenta tu tarjeta digital hoy en ${bundle.merchant.name} y disfruta un beneficio exclusivo.`;

      if (bundle.pass.pass_type === 'google') {
        const gRes = await sendGoogleWalletNotification(
          bundle.pass,
          bundle.merchant,
          cleanTitle,
          cleanMessage
        );

        const friendlyError = classifyGoogleDeliveryError(gRes.error);
        const httpStatus = gRes.success
          ? 200
          : gRes.simulated
          ? 503
          : gRes.error?.includes('404')
          ? 404
          : gRes.error?.includes('429')
          ? 429
          : 422;

        return NextResponse.json(
          {
            success: gRes.success,
            action: 'test_push',
            provider: 'google',
            httpStatus,
            simulated: Boolean(gRes.simulated),
            quotaFallback: Boolean(gRes.quotaFallback),
            title: cleanTitle,
            message: gRes.success
              ? `200 OK: Push "${cleanTitle}" entregado a Google Wallet.`
              : friendlyError ?? 'No se pudo entregar el push a Google Wallet.',
            rawError: gRes.error,
            diagnostics: getGoogleWalletDiagnostics(),
          },
          { status: 200, headers: rateLimit.headers }
        );
      }

      const aRes = await triggerApplePassUpdate(supabase, bundle.merchant.id, bundle.pass, {
        title: cleanTitle,
        message: cleanMessage,
        incrementQuota: false,
      });

      return NextResponse.json(
        {
          success: aRes.success,
          action: 'test_push',
          provider: 'apple',
          httpStatus: aRes.sentCount > 0 ? 200 : aRes.errors.length > 0 ? 422 : 404,
          sentCount: aRes.sentCount,
          failedCount: aRes.failedCount,
          errors: aRes.errors,
          title: cleanTitle,
          message:
            aRes.sentCount > 0
              ? `200 OK: Push APNs enviado a ${aRes.sentCount} dispositivo(s) iOS.`
              : aRes.errors[0] ||
                '0 dispositivos Apple registrados aún. Instala primero el archivo .pkpass en un iPhone.',
          diagnostics: getAppleWalletDiagnostics(),
        },
        { status: 200, headers: rateLimit.headers }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al disparar push de prueba';
      return NextResponse.json(
        { error: 'TEST_PUSH_FAILED', message: msg },
        { status: 500, headers: rateLimit.headers }
      );
    }
  }

  // ── ACTION: PROVISION DEMO MERCHANT + PASS ──────────────────────────────────
  const provisionPayload = ProvisionSchema.parse(payload);
  const rateLimit = applyRateLimit(req, 'demo:provision', {
    limit: 30,
    windowMs: 60_000,
  });
  if (!rateLimit.allowed) {
    return rateLimit.response;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { merchant, businessVerticalColumnFallback } = await ensureDemoMerchant(
      provisionPayload.businessName,
      provisionPayload.businessVertical,
      provisionPayload.brandColor,
      provisionPayload.stampsNeeded,
      provisionPayload.rewardDescription
    );

    const locations = await ensureDemoLocation(merchant);
    await ensureDemoCashier(merchant.id);

    const targetPhone = provisionPayload.ownerPhone?.trim() || generateSyntheticDemoPhone();
    let customer = await customerRepo.findByPhone(supabase, merchant.id, targetPhone);
    if (!customer) {
      customer = await customerRepo.create(supabase, merchant.id, {
        fullName: provisionPayload.ownerPhone?.trim() ? 'Dueño Invitado' : `Cliente Demo (${merchant.name})`,
        phone: targetPhone,
        termsAcceptedAt: new Date().toISOString(),
      });
    }

    let pass = await passRepo.getByCustomerAndType(
      supabase,
      merchant.id,
      customer.id,
      provisionPayload.passType
    );

    if (!pass) {
      pass = await passRepo.create(supabase, {
        merchantId: merchant.id,
        customerId: customer.id,
        passType: provisionPayload.passType,
        serialNumber: generateDemoSerial(merchant.slug),
        authenticationToken: crypto.randomBytes(24).toString('hex'),
        initialStamps: 1,
        initialVisits: 1,
      });
    }

    const googleDiagnostics = getGoogleWalletDiagnostics();
    const appleDiagnostics = getAppleWalletDiagnostics();

    let classSync: { success: boolean; simulated?: boolean; error?: string } | null = null;
    let googleSaveUrl: string | undefined;
    let googleError: string | undefined;

    if (isGoogleWalletConfigured()) {
      classSync = await ensureGoogleLoyaltyClass(merchant, locations, req.nextUrl.origin);
      if (provisionPayload.passType === 'google') {
        try {
          googleSaveUrl = await generateGoogleWalletSaveUrl(
            customer,
            pass,
            merchant,
            locations,
            req.nextUrl.origin
          );
        } catch (err: unknown) {
          googleError =
            err instanceof Error ? err.message : 'No se pudo generar el enlace de Google Wallet';
        }
      }
    }

    const appleDownloadUrl = isAppleWalletConfigured()
      ? `/api/v1/wallet/apple/download?serial=${encodeURIComponent(pass.pass_serial_number)}`
      : undefined;

    const heroPreviewUrl = buildHeroPreviewUrl(
      merchant.slug,
      pass.current_stamps,
      merchant.stamps_needed,
      'bronze'
    );

    const { authentication_token: _omitAuth, ...safePass } = pass;

    return NextResponse.json(
      {
        success: true,
        merchant,
        customer,
        pass: safePass,
        joinUrl: `/join/${merchant.slug}`,
        scannerUrl: '/scanner',
        heroPreviewUrl,
        googleSaveUrl,
        appleDownloadUrl,
        metadata: {
          businessVertical: provisionPayload.businessVertical,
          businessVerticalColumnFallback,
        },
        walletDiagnostics: {
          googleWallet: googleDiagnostics,
          appleWallet: appleDiagnostics,
          classSync,
          googleError,
          businessVerticalColumnFallback,
        },
      },
      { status: 201, headers: rateLimit.headers }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al aprovisionar demo';
    console.error('[Demo Provision Error]:', message);
    return NextResponse.json(
      { error: 'DEMO_PROVISION_FAILED', message },
      { status: 500, headers: rateLimit.headers }
    );
  }
}
