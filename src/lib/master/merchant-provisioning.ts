import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { SupabaseAdminClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/types/database';
import type {
  BillingProvider,
  BusinessVerticalId,
  CardGradientConfig,
  CardMorphology,
  CardPattern,
  LoyaltyProgramMode,
  Merchant,
  RewardMilestone,
} from '@/types/domain';
import { mapMerchantRow } from '@/lib/repositories/merchantRepo';

export interface VerticalPreset {
  brandColor: string;
  secondaryColor: string;
  gradient: CardGradientConfig;
  reward: string;
  stampsNeeded: number;
  milestones: RewardMilestone[];
  promos: [string, string, string];
}

export const VERTICAL_DEFAULTS: Record<BusinessVerticalId, VerticalPreset> = {
  cafe: {
    brandColor: '#D49A45',
    secondaryColor: '#1E1108',
    gradient: { preset: 'roasted_gold', from: '#241407', via: '#140b04', to: '#080402', angle: 165 },
    reward: 'Bebida de especialidad gratis (cualquier tamaño)',
    stampsNeeded: 10,
    milestones: [
      { id: 'cafe-m1', stamp_number: 3, reward: 'Shot extra o leche vegetal sin costo', icon: 'coffee' },
      { id: 'cafe-m2', stamp_number: 6, reward: 'Pieza de panadería artesanal de cortesía', icon: 'cookie' },
      { id: 'cafe-m3', stamp_number: 10, reward: 'Bebida de especialidad gratis a tu elección', icon: 'gift' },
    ],
    promos: [
      'Bebida de especialidad de cortesía',
      '2x1 en espresso y métodos filtrados',
      'Doble sello de fidelidad en tu próxima visita',
    ],
  },
  barbershop: {
    brandColor: '#D4A373',
    secondaryColor: '#121216',
    gradient: { preset: 'obsidian', from: '#121216', via: '#1c1917', to: '#09090b', angle: 145 },
    reward: 'Corte + Perfilado de Barba VIP gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'barber-m1', stamp_number: 2, reward: 'Lavado capilar + masaje con toalla caliente', icon: 'sparkles' },
      { id: 'barber-m2', stamp_number: 4, reward: 'Perfilado de cejas o barba de cortesía', icon: 'star' },
      { id: 'barber-m3', stamp_number: 6, reward: 'Corte + Perfilado de Barba VIP gratis', icon: 'gift' },
    ],
    promos: [
      'Toalla caliente y masaje capilar de cortesía',
      '15% OFF en pomadas y aceites para barba',
      'Doble sello en cortes martes y miércoles',
    ],
  },
  beauty_spa: {
    brandColor: '#C084FC',
    secondaryColor: '#1B1026',
    gradient: { preset: 'purple_pbr', from: '#1f1035', via: '#140a24', to: '#09070f', angle: 150 },
    reward: 'Sesión de spa o manicure semipermanente gratis',
    stampsNeeded: 8,
    milestones: [
      { id: 'spa-m1', stamp_number: 3, reward: 'Hidratación profunda o aromaterapia de cortesía', icon: 'sparkles' },
      { id: 'spa-m2', stamp_number: 6, reward: '20% OFF en tu próximo tratamiento', icon: 'percent' },
      { id: 'spa-m3', stamp_number: 8, reward: 'Sesión de spa o manicure semipermanente gratis', icon: 'gift' },
    ],
    promos: [
      'Aromaterapia o exfoliación de cortesía',
      '20% OFF en tratamientos faciales entre semana',
      'Doble sello en tu próxima cita reservada',
    ],
  },
  restaurant: {
    brandColor: '#F59E0B',
    secondaryColor: '#18110B',
    gradient: { preset: 'roasted_gold', from: '#24140a', via: '#180f0a', to: '#09080a', angle: 155 },
    reward: 'Plato fuerte de autor o cóctel doble gratis',
    stampsNeeded: 8,
    milestones: [
      { id: 'rest-m1', stamp_number: 3, reward: 'Entrada o bebida de la casa de cortesía', icon: 'cup' },
      { id: 'rest-m2', stamp_number: 6, reward: 'Postre de autor sin costo', icon: 'star' },
      { id: 'rest-m3', stamp_number: 8, reward: 'Plato fuerte de autor gratis', icon: 'gift' },
    ],
    promos: [
      'Postre de la casa de cortesía',
      '2x1 en cócteles de autor hoy',
      'Doble sello en cenas de lunes a jueves',
    ],
  },
  fitness: {
    brandColor: '#10B981',
    secondaryColor: '#071C17',
    gradient: { preset: 'emerald', from: '#052e2b', via: '#064e3b', to: '#041210', angle: 145 },
    reward: '1 semana adicional o sesión personalizada gratis',
    stampsNeeded: 10,
    milestones: [
      { id: 'fit-m1', stamp_number: 4, reward: 'Batido proteico o bebida isotónica gratis', icon: 'cup' },
      { id: 'fit-m2', stamp_number: 7, reward: 'Pase de invitado VIP para entrenar con un amigo', icon: 'sparkles' },
      { id: 'fit-m3', stamp_number: 10, reward: 'Sesión de entrenamiento personalizado gratis', icon: 'gift' },
    ],
    promos: [
      'Pase de invitado VIP gratis por 1 día',
      'Batido proteico de cortesía post-entreno',
      'Doble sello entrenando antes de las 9am',
    ],
  },
  retail: {
    brandColor: '#8B5CF6',
    secondaryColor: '#111019',
    gradient: { preset: 'purple_pbr', from: '#1a0b2e', via: '#231245', to: '#0b0912', angle: 135 },
    reward: 'Bono de compra VIP o accesorio exclusivo gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'ret-m1', stamp_number: 2, reward: '10% OFF en tu siguiente compra', icon: 'percent' },
      { id: 'ret-m2', stamp_number: 4, reward: 'Acceso anticipado a nueva colección', icon: 'sparkles' },
      { id: 'ret-m3', stamp_number: 6, reward: 'Bono de compra VIP redimible en tienda', icon: 'gift' },
    ],
    promos: [
      '15% OFF exclusivo para miembros Wallet',
      'Envío o empaque de regalo sin costo',
      'Doble sello en compras superiores al ticket promedio',
    ],
  },
  pets: {
    brandColor: '#38BDF8',
    secondaryColor: '#0B1622',
    gradient: { preset: 'cobalt', from: '#0f172a', via: '#172554', to: '#070b14', angle: 145 },
    reward: 'Baño medicado / peluquería completa gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'pet-m1', stamp_number: 2, reward: 'Snack saludable o corte de uñas de cortesía', icon: 'star' },
      { id: 'pet-m2', stamp_number: 4, reward: '15% OFF en accesorios y alimento', icon: 'percent' },
      { id: 'pet-m3', stamp_number: 6, reward: 'Baño y peluquería completa gratis', icon: 'gift' },
    ],
    promos: [
      'Snack premium de regalo para tu mascota',
      '15% OFF en grooming entre semana',
      'Doble sello en tu próxima visita',
    ],
  },
  automotive: {
    brandColor: '#3B82F6',
    secondaryColor: '#0A101D',
    gradient: { preset: 'cobalt', from: '#0f172a', via: '#1e3a8a', to: '#030712', angle: 140 },
    reward: 'Lavado Premium + Encerado protector gratis',
    stampsNeeded: 6,
    milestones: [
      { id: 'auto-m1', stamp_number: 2, reward: 'Aspirado profundo o aromatizante de cortesía', icon: 'sparkles' },
      { id: 'auto-m2', stamp_number: 4, reward: 'Hidratación de plásticos y llantas gratis', icon: 'star' },
      { id: 'auto-m3', stamp_number: 6, reward: 'Lavado Premium + Encerado protector gratis', icon: 'gift' },
    ],
    promos: [
      'Brillado de llantas de cortesía hoy',
      '20% OFF en detailing interior',
      'Doble sello lavando de lunes a miércoles',
    ],
  },
  custom: {
    brandColor: '#8B5CF6',
    secondaryColor: '#09090B',
    gradient: { preset: 'obsidian', from: '#09090b', via: '#18181b', to: '#09090b', angle: 135 },
    reward: 'Beneficio exclusivo VIP de cortesía',
    stampsNeeded: 8,
    milestones: [
      { id: 'cust-m1', stamp_number: 3, reward: 'Obsequio de bienvenida nivel Plata', icon: 'star' },
      { id: 'cust-m2', stamp_number: 6, reward: 'Descuento especial VIP en tienda', icon: 'percent' },
      { id: 'cust-m3', stamp_number: 8, reward: 'Beneficio exclusivo VIP de cortesía', icon: 'gift' },
    ],
    promos: [
      'Beneficio sorpresa para miembros Wallet',
      '15% OFF en tu próxima visita',
      'Doble sello en tu consumo de hoy',
    ],
  },
};

export const DEFAULT_PLAN_PRICE_COP = 300000;
export const DEFAULT_TRIAL_DAYS = 7;

export class ProvisioningError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'ProvisioningError';
  }
}

export interface ProvisionMerchantInput {
  name: string;
  slug?: string;
  vertical?: BusinessVerticalId | string;
  brandColor?: string;
  secondaryColor?: string;
  stampsNeeded?: number;
  rewardDescription?: string;
  logoUrl?: string | null;
  googlePlaceId?: string | null;
  cooldownHours?: number;
  scannerGeofenceMeters?: number;
  cardPattern?: CardPattern;
  cardMorphology?: CardMorphology;
  cardGradient?: CardGradientConfig;
  loyaltyProgramMode?: LoyaltyProgramMode;
  rewardMilestones?: RewardMilestone[];
  preconfiguredRewards?: [string, string, string];
  showEmvChip?: boolean;
  showHologram?: boolean;
  location?: {
    name?: string;
    address?: string;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
    relevantText?: string;
  };
  adminUsername?: string;
  adminPassword?: string;
  adminPin?: string;
  cashierPin?: string;
  planPriceCop?: number;
  trialDays?: number;
  billingProvider?: BillingProvider;
  allowUpdateExisting?: boolean;
  appUrl?: string;
}

export interface ProvisionMerchantResult {
  merchant: Merchant;
  locationId: string;
  vertical: BusinessVerticalId;
  urls: {
    join: string;
    booking: string;
    scanner: string;
    dashboard: string;
    billing: string;
  };
  credentials: {
    merchantSlug: string;
    adminUsername: string;
    adminPassword: string;
    adminPin: string;
    cashierPin: string;
    createdOperators: boolean;
  };
}

export function slugifyMerchantName(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function resolveVertical(raw?: string): BusinessVerticalId {
  const clean = String(raw || 'custom').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(VERTICAL_DEFAULTS, clean)) {
    return clean as BusinessVerticalId;
  }
  return 'custom';
}

export async function provisionMerchant(
  client: SupabaseAdminClient,
  input: ProvisionMerchantInput
): Promise<ProvisionMerchantResult> {
  const name = String(input.name || '').trim();
  if (name.length < 2) {
    throw new ProvisioningError(
      'INVALID_NAME',
      400,
      'El nombre comercial debe tener al menos 2 caracteres.'
    );
  }

  const slug = slugifyMerchantName(input.slug || name);
  if (!slug || slug.length < 2) {
    throw new ProvisioningError('INVALID_SLUG', 400, 'No se pudo generar un slug válido.');
  }

  const vertical = resolveVertical(input.vertical);
  const preset = VERTICAL_DEFAULTS[vertical];

  const appUrl = (
    input.appUrl ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:3000'
  ).replace(/\/+$/, '');

  let logoUrl = input.logoUrl ?? null;
  if (typeof logoUrl === 'string' && logoUrl.startsWith('/')) {
    logoUrl = `${appUrl}${logoUrl}`;
  }

  const stampsNeeded = Math.max(
    1,
    Math.min(30, Math.round(Number(input.stampsNeeded ?? preset.stampsNeeded)))
  );
  const planPriceCop = Math.max(
    0,
    Math.round(Number(input.planPriceCop ?? DEFAULT_PLAN_PRICE_COP))
  );
  const trialDays = Math.max(1, Math.min(90, Math.round(Number(input.trialDays ?? DEFAULT_TRIAL_DAYS))));
  const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000).toISOString();

  const adminUsername = String(input.adminUsername || `admin-${slug}`).trim().slice(0, 60);
  const adminPassword = String(
    input.adminPassword || `Fdz${crypto.randomBytes(4).toString('hex')}!`
  );
  const adminPin = String(input.adminPin || '9999');
  const cashierPin = String(input.cashierPin || '1234');

  if (!/^\d{4}$/.test(adminPin) || !/^\d{4}$/.test(cashierPin)) {
    throw new ProvisioningError(
      'INVALID_PIN',
      400,
      'Los PINs de administrador y cajero deben tener exactamente 4 dígitos numéricos.'
    );
  }
  if (adminPassword.length < 6) {
    throw new ProvisioningError(
      'INVALID_PASSWORD',
      400,
      'La contraseña del administrador debe tener al menos 6 caracteres.'
    );
  }

  const { data: existing } = await client
    .from('merchants')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();

  if (existing?.id && !input.allowUpdateExisting) {
    throw new ProvisioningError(
      'SLUG_ALREADY_EXISTS',
      409,
      `Ya existe un comercio registrado con el slug "${slug}".`
    );
  }

  const merchantInsert: Database['public']['Tables']['merchants']['Insert'] = {
    name,
    slug,
    business_vertical: vertical,
    logo_url: logoUrl,
    brand_color: input.brandColor || preset.brandColor,
    secondary_color: input.secondaryColor || preset.secondaryColor,
    google_place_id: input.googlePlaceId ?? null,
    stamps_needed: stampsNeeded,
    reward_description: (input.rewardDescription || preset.reward).trim(),
    cooldown_hours: Number(input.cooldownHours ?? 3),
    scanner_geofence_meters: Number(input.scannerGeofenceMeters ?? 250),
    card_pattern: input.cardPattern ?? 'guilloche',
    card_morphology: input.cardMorphology ?? 'orthogonal',
    card_gradient: (input.cardGradient ?? preset.gradient) as unknown as Json,
    loyalty_program_mode: input.loyaltyProgramMode ?? 'multi_tier',
    reward_milestones: (input.rewardMilestones ?? preset.milestones) as unknown as Json,
    preconfigured_rewards: (input.preconfiguredRewards ?? preset.promos) as unknown as Json,
    show_emv_chip: input.showEmvChip ?? true,
    show_hologram: input.showHologram ?? true,
    opening_hours: {} as Json,
    subscription_status: 'trialing',
    plan_price_cop: planPriceCop,
    trial_ends_at: trialEndsAt,
    billing_provider: input.billingProvider ?? 'manual',
    is_active: true,
  };

  const merchantRes = existing?.id
    ? await client
        .from('merchants')
        .update({ ...merchantInsert, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select('*')
        .single()
    : await client.from('merchants').insert(merchantInsert).select('*').single();

  if (merchantRes.error || !merchantRes.data) {
    throw new ProvisioningError(
      'MERCHANT_PERSIST_FAILED',
      500,
      `Error persistiendo comercio: ${merchantRes.error?.message ?? 'desconocido'}`
    );
  }

  const merchant = mapMerchantRow(merchantRes.data);

  // 2. Primary location
  const locationPayload = {
    name: String(input.location?.name || `Sede Principal ${name}`).trim(),
    address: String(input.location?.address || 'Armenia, Quindío').trim(),
    latitude: Number(input.location?.latitude ?? 4.5339),
    longitude: Number(input.location?.longitude ?? -75.6811),
    radius_meters: Number(input.location?.radiusMeters ?? 250),
    relevant_text: String(
      input.location?.relevantText ||
        `¡Estás cerca de ${name}! Presenta tu pase para acumular sellos.`
    ),
    is_active: true,
  };

  const { data: existingLocs } = await client
    .from('locations')
    .select('id')
    .eq('merchant_id', merchant.id)
    .limit(1);

  let locationId = existingLocs?.[0]?.id ?? null;
  if (locationId) {
    await client.from('locations').update(locationPayload).eq('id', locationId);
  } else {
    const { data: createdLoc, error: locErr } = await client
      .from('locations')
      .insert({ ...locationPayload, merchant_id: merchant.id })
      .select('id')
      .single();

    if (locErr || !createdLoc) {
      throw new ProvisioningError(
        'LOCATION_CREATE_FAILED',
        500,
        `Error creando sede principal: ${locErr?.message ?? 'desconocido'}`
      );
    }
    locationId = createdLoc.id;
  }

  // 3. Admin & cashier operators (bcrypt hashed)
  const { data: existingEmps } = await client
    .from('employees')
    .select('id, role')
    .eq('merchant_id', merchant.id);

  const hasAdmin = (existingEmps ?? []).some((e) => e.role === 'admin' || e.role === 'manager');
  const hasCashier = (existingEmps ?? []).some((e) => e.role === 'cashier');

  const [adminPinHash, adminPwdHash, cashierPinHash] = await Promise.all([
    bcrypt.hash(adminPin, 10),
    bcrypt.hash(adminPassword, 10),
    bcrypt.hash(cashierPin, 10),
  ]);

  let createdOperators = false;

  if (!hasAdmin) {
    const { error: empErr } = await client.from('employees').insert({
      merchant_id: merchant.id,
      location_id: locationId,
      name: `Admin ${name}`,
      username: adminUsername,
      pin_hash: adminPinHash,
      dsb_password_hash: adminPwdHash,
      role: 'admin',
      is_active: true,
    });
    if (empErr) {
      throw new ProvisioningError(
        'ADMIN_CREATE_FAILED',
        500,
        `Error creando administrador: ${empErr.message}`
      );
    }
    createdOperators = true;
  }

  if (!hasCashier) {
    const { error: cashErr } = await client.from('employees').insert({
      merchant_id: merchant.id,
      location_id: locationId,
      name: `Caja ${name}`,
      username: `caja-${slug}`,
      pin_hash: cashierPinHash,
      dsb_password_hash: adminPwdHash,
      role: 'cashier',
      is_active: true,
    });
    if (cashErr) {
      throw new ProvisioningError(
        'CASHIER_CREATE_FAILED',
        500,
        `Error creando cajero: ${cashErr.message}`
      );
    }
    createdOperators = true;
  }

  return {
    merchant,
    locationId,
    vertical,
    urls: {
      join: `${appUrl}/join/${slug}`,
      booking: `${appUrl}/booking/${slug}`,
      scanner: `${appUrl}/scanner/${slug}`,
      dashboard: `${appUrl}/dsb`,
      billing: `${appUrl}/admin/billing`,
    },
    credentials: {
      merchantSlug: slug,
      adminUsername,
      adminPassword,
      adminPin,
      cashierPin,
      createdOperators,
    },
  };
}
