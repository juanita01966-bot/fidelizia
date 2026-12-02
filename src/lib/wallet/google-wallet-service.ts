import { GoogleAuth } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { getVerticalPreset, inferMerchantVertical } from '@/lib/presets/business-verticals';
import type { Customer, Location, Merchant, WalletPass } from '@/types/domain';

const WALLETOBJECTS_BASE = 'https://walletobjects.googleapis.com/walletobjects/v1';
const GOOGLE_PUSH_24H_LIMIT = 3;

export const DEFAULT_HERO_IMAGE_URL =
  process.env.NEXT_PUBLIC_WALLET_HERO_IMAGE ||
  'https://fidelizia.app/api/v1/wallet/assets/default/hero.png';

export const DEFAULT_PROGRAM_LOGO_URL =
  process.env.NEXT_PUBLIC_LOGO_URL ||
  'https://fidelizia.app/api/v1/wallet/assets/default/logo.png';

export const DEFAULT_WALLET_HEX_BG = '#141418';

export interface GoogleWalletResult {
  success: boolean;
  simulated?: boolean;
  status?: number;
  notSavedYet?: boolean;
  quotaFallback?: boolean;
  incrementedQuota?: boolean;
  warning?: string;
  error?: string;
}

export function getGoogleIssuerId(): string {
  return (process.env.GOOGLE_ISSUER_ID || '').trim();
}

export function getGoogleServiceAccountEmail(): string {
  return (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim();
}

export function getGooglePrivateKey(): string {
  const raw = process.env.GOOGLE_PRIVATE_KEY || '';
  if (!raw) return '';
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned.replace(/\\n/g, '\n');
}

export function isGoogleWalletConfigured(): boolean {
  const issuerId = getGoogleIssuerId();
  const email = getGoogleServiceAccountEmail();
  const pk = getGooglePrivateKey();
  return Boolean(
    issuerId &&
      email &&
      pk.length > 50 &&
      pk.includes('BEGIN PRIVATE KEY') &&
      pk.includes('END PRIVATE KEY')
  );
}

function isPublicHttpsUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeOriginCandidate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

function getVercelPublicOrigin(): string | null {
  const candidates = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];
  for (const candidate of candidates) {
    const normalized = normalizeOriginCandidate(candidate);
    if (normalized && isPublicHttpsUrl(normalized)) {
      return normalized;
    }
  }
  return null;
}

function getConfiguredAppOrigin(): string {
  const explicitAppUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim();
  if (explicitAppUrl && isPublicHttpsUrl(explicitAppUrl)) {
    return normalizeOriginCandidate(explicitAppUrl) ?? explicitAppUrl;
  }
  const vercelOrigin = getVercelPublicOrigin();
  if (vercelOrigin) {
    return vercelOrigin;
  }
  return explicitAppUrl;
}

export function getGoogleWalletDiagnostics() {
  const issuerId = getGoogleIssuerId();
  const email = getGoogleServiceAccountEmail();
  const pk = getGooglePrivateKey();
  const hasPrivateKey = Boolean(pk && pk.length > 50);
  const privateKeyValidFormat =
    pk.includes('-----BEGIN PRIVATE KEY-----') && pk.includes('-----END PRIVATE KEY-----');
  const appUrl = getConfiguredAppOrigin();
  const isPublicHttpsOrigin = isPublicHttpsUrl(appUrl);

  const warnings: string[] = [];
  if (!issuerId) {
    warnings.push('Falta configurar GOOGLE_ISSUER_ID en las variables de entorno del servidor.');
  }
  if (!email) {
    warnings.push('Falta configurar GOOGLE_SERVICE_ACCOUNT_EMAIL en el servidor.');
  }
  if (!hasPrivateKey) {
    warnings.push('Falta configurar GOOGLE_PRIVATE_KEY (llave privada RSA de la cuenta de servicio).');
  } else if (!privateKeyValidFormat) {
    warnings.push('GOOGLE_PRIVATE_KEY no tiene formato PEM válido (-----BEGIN PRIVATE KEY-----).');
  }
  if (!appUrl) {
    warnings.push(
      'NEXT_PUBLIC_APP_URL no está definido. Google Wallet requiere una URL pública HTTPS para descargar el banner hero.png y logo.png dinámicos.'
    );
  } else if (!isPublicHttpsOrigin) {
    warnings.push(
      `NEXT_PUBLIC_APP_URL apunta a "${appUrl}" (entorno local o HTTP). Los servidores de Google Wallet NO pueden descargar hero.png ni logo.png desde localhost/HTTP; despliega en HTTPS o usa un túnel HTTPS público.`
    );
  }

  return {
    configured: Boolean(issuerId && email && hasPrivateKey && privateKeyValidFormat),
    hasIssuerId: Boolean(issuerId),
    hasServiceAccountEmail: Boolean(email),
    hasPrivateKey,
    privateKeyValidFormat,
    appUrl,
    isPublicHttpsOrigin,
    warnings,
  };
}

export function getGoogleClassId(merchantSlug: string): string {
  const issuerId = getGoogleIssuerId();
  if (!issuerId) {
    throw new Error('GOOGLE_ISSUER_ID no está configurado en el servidor.');
  }
  const cleanSlug = merchantSlug.trim().toLowerCase();
  if (!cleanSlug || cleanSlug === 'cafe-canelo') {
    return `${issuerId}.canelo_loyalty_v1`;
  }
  const safeSuffix = cleanSlug.replace(/[^a-z0-9_]/g, '_');
  return `${issuerId}.${safeSuffix}_loyalty_v1`;
}

export function getGoogleObjectId(serialNumber: string): string {
  const issuerId = getGoogleIssuerId();
  if (!issuerId) {
    throw new Error('GOOGLE_ISSUER_ID no está configurado en el servidor.');
  }
  return `${issuerId}.${serialNumber.trim()}`;
}

let cachedAuth: GoogleAuth | null = null;
let cachedAuthKeyFingerprint = '';

function getGoogleAuth(): GoogleAuth {
  const email = getGoogleServiceAccountEmail();
  const pk = getGooglePrivateKey();
  const fingerprint = `${email}:${pk.slice(0, 32)}:${pk.length}`;

  if (!cachedAuth || cachedAuthKeyFingerprint !== fingerprint) {
    cachedAuth = new GoogleAuth({
      credentials: {
        client_email: email,
        private_key: pk,
      },
      scopes: ['https://www.googleapis.com/auth/wallet_object.issuer'],
    });
    cachedAuthKeyFingerprint = fingerprint;
  }

  return cachedAuth;
}

export function resetGoogleAuthForTests(): void {
  cachedAuth = null;
  cachedAuthKeyFingerprint = '';
}

function buildAllowedOrigins(requestOrigin?: string): string[] {
  const candidates = [
    getConfiguredAppOrigin(),
    process.env.NEXT_PUBLIC_APP_URL,
    requestOrigin,
  ];
  const validOrigins: string[] = [];

  for (const candidate of candidates) {
    const normalized = normalizeOriginCandidate(candidate);
    if (normalized) {
      validOrigins.push(normalized);
    }
  }

  return Array.from(new Set(validOrigins));
}

function resolvePrimaryOrigin(requestOrigin?: string): string | null {
  const candidates = [
    requestOrigin,
    getConfiguredAppOrigin(),
    process.env.NEXT_PUBLIC_APP_URL,
  ];
  const normalized: string[] = [];

  for (const candidate of candidates) {
    const origin = normalizeOriginCandidate(candidate);
    if (origin) {
      normalized.push(origin);
    }
  }

  // Prefer public HTTPS origins so Vercel/production deploys never fall back to localhost
  const publicHttps = normalized.find((origin) => isPublicHttpsUrl(origin));
  if (publicHttps) {
    return publicHttps;
  }

  return normalized[0] ?? null;
}

function getMerchantAssetVersion(merchant: Merchant): string {
  const raw = merchant.updated_at || merchant.created_at || '';
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? String(ts) : '1';
}

function resolveMerchantColors(merchant: Merchant): string {
  const preset = getVerticalPreset(inferMerchantVertical(merchant));
  return merchant.card_gradient?.from || merchant.brand_color || preset.defaultBrandColor || DEFAULT_WALLET_HEX_BG;
}

function resolveProgramLogoUrl(merchant: Merchant, requestOrigin?: string): string {
  if (merchant.logo_url && /^https?:\/\/.+/.test(merchant.logo_url)) {
    return merchant.logo_url;
  }
  const origin = resolvePrimaryOrigin(requestOrigin);
  if (origin) {
    const version = encodeURIComponent(getMerchantAssetVersion(merchant));
    return `${origin}/api/v1/wallet/assets/${encodeURIComponent(merchant.slug)}/logo.png?v=${version}`;
  }
  return DEFAULT_PROGRAM_LOGO_URL;
}

function resolveHeroImageUrl(
  merchant: Merchant,
  options?: { stamps?: number; needed?: number; tier?: string; requestOrigin?: string }
): string {
  const origin = resolvePrimaryOrigin(options?.requestOrigin);
  if (!origin) {
    return DEFAULT_HERO_IMAGE_URL;
  }
  const stamps = Math.max(0, options?.stamps ?? 0);
  const total = Math.max(1, options?.needed ?? merchant.stamps_needed ?? 10);
  const tier = encodeURIComponent((options?.tier || 'bronze').trim().toLowerCase());
  const version = encodeURIComponent(getMerchantAssetVersion(merchant));
  return `${origin}/api/v1/wallet/assets/${encodeURIComponent(merchant.slug)}/hero.png?stamps=${stamps}&needed=${total}&tier=${tier}&v=${version}`;
}

function mapLocationsPayload(locations: Location[]) {
  return locations
    .filter((l) => l.is_active && Number.isFinite(l.latitude) && Number.isFinite(l.longitude))
    .map((l) => ({
      latitude: l.latitude,
      longitude: l.longitude,
    }));
}

function buildLoyaltyClassPayload(
  merchant: Merchant,
  locations: Location[],
  includeReviewStatus: boolean,
  requestOrigin?: string
) {
  const classId = getGoogleClassId(merchant.slug);
  const hexBg = resolveMerchantColors(merchant);
  const logoUrl = resolveProgramLogoUrl(merchant, requestOrigin);
  const heroUrl = resolveHeroImageUrl(merchant, { requestOrigin });
  const mappedLocations = mapLocationsPayload(locations);
  const verticalPreset = getVerticalPreset(inferMerchantVertical(merchant));

  const payload: Record<string, unknown> = {
    id: classId,
    issuerName: merchant.name,
    programName: `${merchant.name} · ${verticalPreset.label}`,
    programLogo: {
      sourceUri: { uri: logoUrl },
      contentDescription: {
        defaultValue: { language: 'es-CO', value: `${merchant.name} Logo` },
      },
    },
    heroImage: {
      sourceUri: { uri: heroUrl },
      contentDescription: {
        defaultValue: { language: 'es-CO', value: `${merchant.name} Tarjeta Oficial` },
      },
    },
    hexBackgroundColor: hexBg,
    ...(mappedLocations.length > 0 ? { locations: mappedLocations } : {}),
  };

  if (includeReviewStatus) {
    payload.reviewStatus = 'UNDER_REVIEW';
  }

  return payload;
}

function formatGoogleTierLabel(tier?: string): string {
  switch ((tier || 'bronze').toLowerCase()) {
    case 'champion':
      return 'Champion VIP';
    case 'gold':
      return 'Oro Prestige';
    case 'silver':
      return 'Plata Elite';
    case 'bronze':
    default:
      return 'Bronce Classic';
  }
}

function formatOpeningHoursSummary(openingHours: Merchant['opening_hours']): string | null {
  if (!openingHours || typeof openingHours !== 'object' || Array.isArray(openingHours)) {
    return null;
  }
  const entries = Object.entries(openingHours as Record<string, unknown>)
    .filter(([, val]) => typeof val === 'string' && val.trim().length > 0)
    .slice(0, 3)
    .map(([day, val]) => `${day}: ${String(val).trim()}`);
  return entries.length > 0 ? entries.join(' · ') : null;
}

function buildPointsFields(pass: WalletPass, merchant: Merchant, customer?: Customer) {
  const totalStamps = Math.max(1, merchant.stamps_needed || 10);
  const currentStamps = Math.max(0, pass.current_stamps || 0);
  const isRewardReady = currentStamps >= totalStamps;
  const remaining = Math.max(0, totalStamps - currentStamps);
  const rewardLabel = customer?.custom_reward || merchant.reward_description || 'Premio de Autor';

  return {
    totalStamps,
    currentStamps,
    isRewardReady,
    rewardLabel,
    loyaltyPoints: {
      label: isRewardReady ? 'PREMIO LISTO' : 'SELLOS',
      balance: {
        string: `${currentStamps} / ${totalStamps}`,
      },
    },
    secondaryLoyaltyPoints: {
      label: isRewardReady ? 'RECOMPENSA DISPONIBLE' : 'RECOMPENSA',
      balance: {
        string: isRewardReady
          ? rewardLabel
          : `${rewardLabel} (${remaining} rest.)`,
      },
    },
  };
}

function extractGoogleError(err: unknown): { status?: number; message: string; isQuotaError: boolean } {
  const errObj = err as {
    response?: { status?: number; data?: { error?: { message?: string; status?: string } } };
    message?: string;
  };
  const status = errObj?.response?.status;
  const apiMessage = errObj?.response?.data?.error?.message || errObj?.message || 'Error desconocido de Google Wallet';
  const apiStatus = errObj?.response?.data?.error?.status || '';
  const isQuotaError =
    status === 429 ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    /quota|rate limit|notification limit|too many/i.test(apiMessage);
  return { status, message: apiMessage, isQuotaError };
}

function formatGoogleApiError(
  parsed: { status?: number; message: string; isQuotaError: boolean },
  context: { serialNumber?: string; operation: 'class' | 'sync' | 'push' }
): string {
  if (parsed.status === 404) {
    if (context.operation === 'class') {
      return 'La clase de lealtad (LoyaltyClass) no existe todavía en Google Wallet (HTTP 404).';
    }
    const serialLabel = context.serialNumber ? ` (${context.serialNumber})` : '';
    return `El pase${serialLabel} aún no ha sido guardado en Google Wallet del cliente (HTTP 404). El cliente debe abrir primero el botón "Agregar a Google Wallet" y guardar su tarjeta en el teléfono antes de recibir actualizaciones o notificaciones push.`;
  }

  if (parsed.status === 429 || parsed.isQuotaError) {
    return 'Límite de cuota de Google Wallet alcanzado (HTTP 429). Google permite máximo 3 notificaciones push con alerta cada 24 horas por pase; intenta más tarde o usa actualización silenciosa.';
  }

  if (parsed.status === 403) {
    return 'Permiso denegado por Google Wallet (HTTP 403). Verifica en Google Pay & Wallet Console que la cuenta de servicio tenga rol de Desarrollador/Administrador sobre el Issuer ID, que la API esté habilitada y que la cuenta no esté bloqueada por restricciones de Modo Demo.';
  }

  if (parsed.status === 401) {
    return 'Error de autenticación con Google Wallet (HTTP 401). Verifica GOOGLE_SERVICE_ACCOUNT_EMAIL y GOOGLE_PRIVATE_KEY en las variables de entorno del servidor.';
  }

  return `Google Wallet API (${parsed.status || 'Error'}): ${parsed.message}`;
}

/**
 * Garantiza que exista la LoyaltyClass en Google Wallet.
 * En creación usa reviewStatus='UNDER_REVIEW'; en actualización (PATCH) NUNCA sobreescribe reviewStatus.
 */
export async function ensureGoogleLoyaltyClass(
  merchant: Merchant,
  locations: Location[] = [],
  requestOrigin?: string
): Promise<GoogleWalletResult> {
  if (!isGoogleWalletConfigured()) {
    return {
      success: false,
      simulated: true,
      error: 'Credenciales de Google Wallet no configuradas.',
    };
  }

  const classId = getGoogleClassId(merchant.slug);
  const classUrl = `${WALLETOBJECTS_BASE}/loyaltyClass/${encodeURIComponent(classId)}`;
  const auth = getGoogleAuth();
  const client = await auth.getClient();

  try {
    await client.request({ url: classUrl, method: 'GET' });
    const updateMask = [
      'heroImage',
      'hexBackgroundColor',
      'programLogo',
      'issuerName',
      'programName',
      ...(locations.length > 0 ? ['locations'] : []),
    ].join(',');
    const patchPayload = buildLoyaltyClassPayload(merchant, locations, false, requestOrigin);
    await client.request({
      url: `${classUrl}?updateMask=${updateMask}`,
      method: 'PATCH',
      data: patchPayload,
    });
    return { success: true, status: 200 };
  } catch (err: unknown) {
    const parsed = extractGoogleError(err);
    if (parsed.status === 404) {
      try {
        const createPayload = buildLoyaltyClassPayload(merchant, locations, true, requestOrigin);
        await client.request({
          url: `${WALLETOBJECTS_BASE}/loyaltyClass`,
          method: 'POST',
          data: createPayload,
        });
        return { success: true, status: 200 };
      } catch (createErr: unknown) {
        const createParsed = extractGoogleError(createErr);
        return {
          success: false,
          status: createParsed.status,
          error: formatGoogleApiError(createParsed, { operation: 'class' }),
        };
      }
    }
    return {
      success: false,
      status: parsed.status,
      error: formatGoogleApiError(parsed, { operation: 'class' }),
    };
  }
}

/**
 * Actualiza el diseño visual de la clase en caliente sin alterar reviewStatus.
 */
export async function updateGoogleLoyaltyClassDesign(
  merchant: Merchant,
  locations: Location[] = [],
  options?: {
    hexBackgroundColor?: string;
    issuerName?: string;
    programName?: string;
    heroImageUrl?: string;
    requestOrigin?: string;
  }
): Promise<GoogleWalletResult & { hexBackgroundColor?: string }> {
  const hexBg = options?.hexBackgroundColor || resolveMerchantColors(merchant);
  if (!isGoogleWalletConfigured()) {
    return {
      success: false,
      simulated: true,
      hexBackgroundColor: hexBg,
      error: 'Credenciales de Google Wallet no configuradas.',
    };
  }

  const classId = getGoogleClassId(merchant.slug);
  const classUrl = `${WALLETOBJECTS_BASE}/loyaltyClass/${encodeURIComponent(classId)}`;
  const auth = getGoogleAuth();
  const client = await auth.getClient();

  const verticalPreset = getVerticalPreset(inferMerchantVertical(merchant));
  const issuerName = options?.issuerName || merchant.name;
  const programName = options?.programName || `${merchant.name} · ${verticalPreset.label}`;
  const heroImageUrl =
    options?.heroImageUrl || resolveHeroImageUrl(merchant, { requestOrigin: options?.requestOrigin });

  const patchPayload = {
    hexBackgroundColor: hexBg,
    issuerName,
    programName,
    programLogo: {
      sourceUri: { uri: resolveProgramLogoUrl(merchant, options?.requestOrigin) },
      contentDescription: {
        defaultValue: { language: 'es-CO', value: `${issuerName} Logo` },
      },
    },
    heroImage: {
      sourceUri: { uri: heroImageUrl },
      contentDescription: {
        defaultValue: { language: 'es-CO', value: `${issuerName} Tarjeta Oficial` },
      },
    },
  };

  try {
    await client.request({
      url: `${classUrl}?updateMask=hexBackgroundColor,issuerName,programName,programLogo,heroImage`,
      method: 'PATCH',
      data: patchPayload,
    });
    return { success: true, status: 200, hexBackgroundColor: hexBg };
  } catch (err: unknown) {
    const parsed = extractGoogleError(err);
    if (parsed.status === 404) {
      const ensured = await ensureGoogleLoyaltyClass(merchant, locations, options?.requestOrigin);
      return { ...ensured, hexBackgroundColor: hexBg };
    }
    return {
      success: false,
      status: parsed.status,
      error: formatGoogleApiError(parsed, { operation: 'class' }),
      hexBackgroundColor: hexBg,
    };
  }
}

/**
 * Construye el LoyaltyObject + JWT RS256 firmado para "Add to Google Wallet".
 */
export async function generateGoogleWalletSaveUrl(
  customer: Customer,
  pass: WalletPass,
  merchant: Merchant,
  locations: Location[] = [],
  requestOrigin?: string
): Promise<string> {
  if (!isGoogleWalletConfigured()) {
    throw new Error(
      'Google Wallet no está configurado en el servidor (faltan GOOGLE_ISSUER_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL o GOOGLE_PRIVATE_KEY).'
    );
  }

  // Intentar asegurar la clase en Google API antes de emitir el JWT (sin bloquear si el mock/red responde luego)
  try {
    const classResult = await ensureGoogleLoyaltyClass(merchant, locations, requestOrigin);
    if (!classResult.success && !classResult.simulated) {
      if (classResult.status === 403 || classResult.status === 401) {
        throw new Error(classResult.error || 'Error de permisos en Google Wallet.');
      }
      console.warn('[Google Wallet] Advertencia al pre-verificar LoyaltyClass:', classResult.error);
    }
  } catch (err) {
    if (err instanceof Error && /HTTP 403|HTTP 401/.test(err.message)) {
      throw err;
    }
    console.warn('[Google Wallet] No se pudo pre-verificar LoyaltyClass:', err);
  }

  const classId = getGoogleClassId(merchant.slug);
  const objectId = getGoogleObjectId(pass.pass_serial_number);
  const points = buildPointsFields(pass, merchant, customer);
  const mappedLocations = mapLocationsPayload(locations);
  const primaryLoc = locations.find((l) => l.is_active) || locations[0];
  const verticalPreset = getVerticalPreset(inferMerchantVertical(merchant));
  const tierLabel = formatGoogleTierLabel(customer.loyalty_tier);
  const hoursSummary = formatOpeningHoursSummary(merchant.opening_hours);
  const dynamicHeroUrl = resolveHeroImageUrl(merchant, {
    stamps: points.currentStamps,
    needed: points.totalStamps,
    tier: customer.loyalty_tier || 'bronze',
    requestOrigin,
  });

  const vipDetails: string[] = [`Nivel actual: ${tierLabel}.`];
  if (customer.custom_reward) {
    vipDetails.push(`Beneficio personalizado: ${customer.custom_reward}.`);
  }
  if (customer.discount_percentage && customer.discount_percentage > 0) {
    vipDetails.push(`Descuento permanente: ${customer.discount_percentage}% OFF.`);
  }
  if (!customer.custom_reward && !(customer.discount_percentage && customer.discount_percentage > 0)) {
    vipDetails.push(verticalPreset.shortDesc);
  }

  const locationParts: string[] = [];
  if (primaryLoc?.address) {
    locationParts.push(primaryLoc.address);
  }
  if (hoursSummary) {
    locationParts.push(`Horario: ${hoursSummary}`);
  }
  locationParts.push('Presenta tu código QR en caja para sumar sellos.');

  const textModules = [
    {
      id: 'recompensa',
      header: `Recompensa · ${verticalPreset.label}`,
      body: points.isRewardReady
        ? `¡Premio desbloqueado! Reclama en caja: ${points.rewardLabel}.`
        : `Acumula ${points.totalStamps} sellos para recibir: ${points.rewardLabel}. Llevas ${points.currentStamps} de ${points.totalStamps}.`,
    },
    {
      id: 'beneficio_vip',
      header: `Membresía ${tierLabel}`,
      body: vipDetails.join(' '),
    },
    {
      id: 'sede_horarios',
      header: primaryLoc ? primaryLoc.name : `${merchant.name} · Sede`,
      body: locationParts.join(' · '),
    },
  ];

  if (
    merchant.loyalty_program_mode === 'single_card' &&
    merchant.reward_milestones &&
    merchant.reward_milestones.length > 0
  ) {
    const milestonesText = merchant.reward_milestones
      .map((m) => `Sello #${m.stamp_number}: ${m.reward}`)
      .join(' | ');
    textModules.push({
      id: 'escalera_premios',
      header: 'Escalera de Premios',
      body: milestonesText,
    });
  }

  const loyaltyObject: Record<string, unknown> = {
    id: objectId,
    classId,
    state: pass.status === 'active' ? 'ACTIVE' : 'INACTIVE',
    accountId: pass.pass_serial_number,
    accountName: customer.full_name,
    heroImage: {
      sourceUri: { uri: dynamicHeroUrl },
      contentDescription: {
        defaultValue: { language: 'es-CO', value: `${merchant.name} Tarjeta Oficial` },
      },
    },
    loyaltyPoints: points.loyaltyPoints,
    secondaryLoyaltyPoints: points.secondaryLoyaltyPoints,
    barcode: {
      type: 'QR_CODE',
      value: pass.pass_serial_number,
      alternateText: pass.pass_serial_number,
    },
    textModulesData: textModules,
    ...(mappedLocations.length > 0 ? { locations: mappedLocations } : {}),
  };

  const loyaltyClass = buildLoyaltyClassPayload(merchant, locations, true, requestOrigin);
  const origins = buildAllowedOrigins(requestOrigin);

  const claims = {
    iss: getGoogleServiceAccountEmail(),
    aud: 'google',
    origins,
    typ: 'savetowallet',
    payload: {
      loyaltyClasses: [loyaltyClass],
      loyaltyObjects: [loyaltyObject],
    },
  };

  try {
    const token = jwt.sign(claims, getGooglePrivateKey(), { algorithm: 'RS256' });
    return `https://pay.google.com/gp/v/save/${token}`;
  } catch (signErr: unknown) {
    const detail = signErr instanceof Error ? signErr.message : 'Error de firma RS256';
    throw new Error(
      `No se pudo firmar el enlace de Google Wallet: verifica que GOOGLE_PRIVATE_KEY tenga formato PEM válido (${detail}).`
    );
  }
}

/**
 * Actualiza puntos/sellos en Google Wallet usando notifyPreference='NOTIFY_ON_UPDATE'
 * sin sobrescribir ni destruir el historial de mensajes del usuario.
 */
export async function syncGooglePassStamps(
  pass: WalletPass,
  merchant: Merchant,
  options?: { customer?: Customer; notify?: boolean; requestOrigin?: string }
): Promise<GoogleWalletResult> {
  if (!isGoogleWalletConfigured()) {
    return {
      success: false,
      simulated: true,
      error: 'Credenciales de Google Wallet no configuradas en el servidor.',
    };
  }

  const objectId = getGoogleObjectId(pass.pass_serial_number);
  const points = buildPointsFields(pass, merchant, options?.customer);
  const shouldNotify = options?.notify !== false;
  const dynamicHeroUrl = resolveHeroImageUrl(merchant, {
    stamps: points.currentStamps,
    needed: points.totalStamps,
    tier: options?.customer?.loyalty_tier || 'bronze',
    requestOrigin: options?.requestOrigin,
  });
  const url = `${WALLETOBJECTS_BASE}/loyaltyObject/${encodeURIComponent(objectId)}?updateMask=loyaltyPoints,secondaryLoyaltyPoints,heroImage,state`;

  const patchPayload: Record<string, unknown> = {
    state: pass.status === 'active' ? 'ACTIVE' : 'INACTIVE',
    heroImage: {
      sourceUri: { uri: dynamicHeroUrl },
      contentDescription: {
        defaultValue: { language: 'es-CO', value: `${merchant.name} Tarjeta Oficial` },
      },
    },
    loyaltyPoints: points.loyaltyPoints,
    secondaryLoyaltyPoints: points.secondaryLoyaltyPoints,
    ...(shouldNotify ? { notifyPreference: 'NOTIFY_ON_UPDATE' } : {}),
  };

  try {
    const auth = getGoogleAuth();
    const client = await auth.getClient();
    await client.request({
      url,
      method: 'PATCH',
      data: patchPayload,
    });
    return { success: true, status: 200 };
  } catch (err: unknown) {
    const parsed = extractGoogleError(err);
    return {
      success: false,
      status: parsed.status,
      notSavedYet: parsed.status === 404,
      error: formatGoogleApiError(parsed, {
        serialNumber: pass.pass_serial_number,
        operation: 'sync',
      }),
    };
  }
}

/**
 * Envía una notificación push nativa en pantalla de bloqueo de Google Wallet usando
 * el endpoint oficial POST /loyaltyObject/{id}/addMessage con TEXT_AND_NOTIFY.
 * Controla la cuota de 3 notificaciones push por cada 24 horas haciendo fallback seguro a TEXT.
 */
export async function sendGoogleWalletNotification(
  pass: WalletPass,
  merchant: Merchant,
  title: string,
  body: string,
  options?: { displayDurationHours?: number }
): Promise<GoogleWalletResult> {
  if (!isGoogleWalletConfigured()) {
    return {
      success: false,
      simulated: true,
      error: 'Credenciales de Google Wallet no configuradas en el servidor.',
    };
  }

  const objectId = getGoogleObjectId(pass.pass_serial_number);
  const addMessageUrl = `${WALLETOBJECTS_BASE}/loyaltyObject/${encodeURIComponent(objectId)}/addMessage`;

  const nowMs = Date.now();
  const durationHours = Math.max(1, Math.min(72, options?.displayDurationHours ?? 24));
  const startIso = new Date(nowMs).toISOString();
  const endIso = new Date(nowMs + durationHours * 60 * 60 * 1000).toISOString();

  const windowActive =
    Boolean(pass.push_window_reset_at) &&
    new Date(pass.push_window_reset_at as string).getTime() > nowMs;
  const quotaReached = windowActive && (pass.push_count_24h ?? 0) >= GOOGLE_PUSH_24H_LIMIT;

  const buildMessagePayload = (messageType: 'TEXT_AND_NOTIFY' | 'TEXT') => ({
    message: {
      id: `msg-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      header: title.trim() || merchant.name,
      body: body.trim(),
      messageType,
      displayInterval: {
        start: { date: startIso },
        end: { date: endIso },
      },
    },
  });

  const auth = getGoogleAuth();
  const client = await auth.getClient();

  if (quotaReached) {
    try {
      await client.request({
        url: addMessageUrl,
        method: 'POST',
        data: buildMessagePayload('TEXT'),
      });
      return {
        success: true,
        status: 200,
        quotaFallback: true,
        incrementedQuota: false,
        warning: 'Cuota de 3 notificaciones push/24h alcanzada: mensaje guardado silenciosamente en el pase (TEXT).',
      };
    } catch (fallbackErr: unknown) {
      const parsed = extractGoogleError(fallbackErr);
      return {
        success: false,
        status: parsed.status,
        notSavedYet: parsed.status === 404,
        error: formatGoogleApiError(parsed, {
          serialNumber: pass.pass_serial_number,
          operation: 'push',
        }),
      };
    }
  }

  try {
    await client.request({
      url: addMessageUrl,
      method: 'POST',
      data: buildMessagePayload('TEXT_AND_NOTIFY'),
    });
    return {
      success: true,
      status: 200,
      quotaFallback: false,
      incrementedQuota: true,
    };
  } catch (err: unknown) {
    const parsed = extractGoogleError(err);
    if (parsed.isQuotaError) {
      try {
        await client.request({
          url: addMessageUrl,
          method: 'POST',
          data: buildMessagePayload('TEXT'),
        });
        return {
          success: true,
          status: 200,
          quotaFallback: true,
          incrementedQuota: false,
          warning:
            'Límite de 3 notificaciones push/24h de Google Wallet alcanzado (HTTP 429): mensaje agregado como TEXT silencioso en el pase.',
        };
      } catch (retryErr: unknown) {
        const retryParsed = extractGoogleError(retryErr);
        return {
          success: false,
          status: retryParsed.status,
          notSavedYet: retryParsed.status === 404,
          error: formatGoogleApiError(retryParsed, {
            serialNumber: pass.pass_serial_number,
            operation: 'push',
          }),
        };
      }
    }

    return {
      success: false,
      status: parsed.status,
      notSavedYet: parsed.status === 404,
      error: formatGoogleApiError(parsed, {
        serialNumber: pass.pass_serial_number,
        operation: 'push',
      }),
    };
  }
}
