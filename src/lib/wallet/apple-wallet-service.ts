import crypto from 'node:crypto';
import http2 from 'node:http2';
import { PKPass } from 'passkit-generator';
import { getVerticalPreset, inferMerchantVertical } from '@/lib/presets/business-verticals';
import { appleDeviceRepo, passRepo } from '@/lib/repositories';
import type { SupabaseAdminClient } from '@/lib/supabase/server';
import type { Customer, Location, Merchant, WalletPass } from '@/types/domain';
import {
  renderAppleIconPng,
  renderAppleLogoPng,
  renderAppleStripPng,
} from './wallet-image-renderer';

const DEFAULT_APNS_HOST = 'https://api.push.apple.com';

export interface AppleCertificates {
  wwdr: Buffer;
  signerCert: Buffer;
  signerKey: Buffer;
  signerKeyPassphrase?: string;
}

export interface ApplePushResult {
  success: boolean;
  simulated?: boolean;
  status?: number;
  apnsId?: string;
  reason?: string;
  unregistered?: boolean;
  error?: string;
}

export function getApplePassTypeId(): string {
  return (process.env.APPLE_PASS_TYPE_ID || 'pass.com.dynamind.canelo').trim();
}

export function getAppleTeamId(): string {
  return (process.env.APPLE_TEAM_ID || 'DYNAMIND20').trim();
}

export function getAppleWebServiceUrl(): string | undefined {
  const override = process.env.APPLE_WEB_SERVICE_URL?.trim();
  if (override) {
    return override.replace(/\/+$/, '');
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!appUrl) return undefined;
  return `${appUrl.replace(/\/+$/, '')}/api/v1/apple`;
}

export function getAppleCertificates(): AppleCertificates {
  const wwdrBase64 = (process.env.APPLE_WWDR_CERT_BASE64 || '').trim();
  const signerCertBase64 = (process.env.APPLE_SIGNER_CERT_BASE64 || '').trim();
  const signerKeyBase64 = (process.env.APPLE_SIGNER_KEY_BASE64 || '').trim();

  const decodePem = (b64: string): Buffer => {
    if (!b64) return Buffer.alloc(0);
    // Support raw PEM passed directly or Base64-encoded PEM
    if (b64.includes('-----BEGIN ')) {
      return Buffer.from(b64.replace(/\\n/g, '\n'), 'utf8');
    }
    return Buffer.from(b64, 'base64');
  };

  return {
    wwdr: decodePem(wwdrBase64),
    signerCert: decodePem(signerCertBase64),
    signerKey: decodePem(signerKeyBase64),
    signerKeyPassphrase: process.env.APPLE_CERT_PASSWORD || undefined,
  };
}

export function isAppleWalletConfigured(): boolean {
  const certs = getAppleCertificates();
  return (
    certs.wwdr.length > 50 &&
    certs.signerCert.length > 50 &&
    certs.signerKey.length > 50 &&
    Boolean(getApplePassTypeId()) &&
    Boolean(getAppleTeamId())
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

export function getAppleWalletDiagnostics() {
  const certs = getAppleCertificates();
  const webServiceURL = getAppleWebServiceUrl() || '';
  const isHttpsWebService = isPublicHttpsUrl(webServiceURL);
  const hasPassTypeId = Boolean(process.env.APPLE_PASS_TYPE_ID?.trim());
  const hasTeamId = Boolean(process.env.APPLE_TEAM_ID?.trim());
  const hasWwdrCert = certs.wwdr.length > 50;
  const hasSignerCert = certs.signerCert.length > 50;
  const hasSignerKey = certs.signerKey.length > 50;

  const warnings: string[] = [];
  if (!hasPassTypeId) {
    warnings.push('APPLE_PASS_TYPE_ID no está definido en el servidor (usando identificador por defecto).');
  }
  if (!hasTeamId) {
    warnings.push('APPLE_TEAM_ID no está definido en el servidor (usando Team ID por defecto).');
  }

  const missingCerts: string[] = [];
  if (!hasWwdrCert) missingCerts.push('APPLE_WWDR_CERT_BASE64');
  if (!hasSignerCert) missingCerts.push('APPLE_SIGNER_CERT_BASE64');
  if (!hasSignerKey) missingCerts.push('APPLE_SIGNER_KEY_BASE64');
  if (missingCerts.length > 0) {
    warnings.push(
      `Faltan certificados de firma Apple Wallet / APNs (${missingCerts.join(', ')}). Sin ellos no se pueden firmar archivos .pkpass ni enviar push a iPhone.`
    );
  }

  if (!webServiceURL) {
    warnings.push(
      'Falta configurar APPLE_WEB_SERVICE_URL o NEXT_PUBLIC_APP_URL; iOS no podrá registrar dispositivos ni recibir actualizaciones push.'
    );
  } else if (!isHttpsWebService) {
    warnings.push(
      `Apple Wallet exige un webServiceURL público con HTTPS válido (actual: "${webServiceURL}"). iOS rechaza localhost y HTTP sin TLS para actualizaciones push.`
    );
  }

  return {
    configured: isAppleWalletConfigured(),
    hasPassTypeId,
    hasTeamId,
    hasWwdrCert,
    hasSignerCert,
    hasSignerKey,
    hasWebServiceUrl: Boolean(webServiceURL),
    webServiceUrl: webServiceURL,
    isHttpsWebService,
    warnings,
  };
}

/**
 * Verificación en tiempo constante para cabecera `Authorization: ApplePass <authenticationToken>`.
 */
export function verifyAppleAuthHeader(
  authHeader: string | null | undefined,
  expectedToken: string | null | undefined
): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = /^ApplePass\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;

  const provided = match[1].trim();
  const expected = expectedToken.trim();
  if (!provided || !expected) return false;

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function hexToPassKitRgb(hex: string | null | undefined, fallback: string): string {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Ensambla y firma el paquete binario .pkpass usando datos multi-tenant reales y changeMessage dinámico.
 */
export async function generateApplePassBuffer(
  customer: Customer,
  pass: WalletPass,
  merchant: Merchant,
  locations: Location[] = [],
  customAlertMessage?: string
): Promise<Buffer> {
  const certs = getAppleCertificates();
  if (certs.wwdr.length < 50 || certs.signerCert.length < 50 || certs.signerKey.length < 50) {
    throw new Error(
      'Certificados de Apple Wallet no configurados (APPLE_WWDR_CERT_BASE64, APPLE_SIGNER_CERT_BASE64, APPLE_SIGNER_KEY_BASE64).'
    );
  }

  const webServiceURL = getAppleWebServiceUrl();
  const stampsNeeded = Math.max(1, merchant.stamps_needed || 10);
  const rewardLabel = customer.custom_reward || merchant.reward_description || 'Premio de Autor';
  const primaryLoc = locations.find((l) => l.is_active) || locations[0];
  const verticalPreset = getVerticalPreset(inferMerchantVertical(merchant));
  const bgColor = hexToPassKitRgb(
    merchant.card_gradient?.from || merchant.brand_color || verticalPreset.defaultBrandColor,
    'rgb(20, 15, 12)'
  );
  const labelColor = hexToPassKitRgb(
    merchant.secondary_color || verticalPreset.defaultSecondaryColor,
    'rgb(212, 163, 115)'
  );

  const iconBuffer = renderAppleIconPng(merchant, 1);
  const icon2xBuffer = renderAppleIconPng(merchant, 2);
  const logoBuffer = renderAppleLogoPng(merchant, 1);
  const logo2xBuffer = renderAppleLogoPng(merchant, 2);
  const stripOptions = {
    stamps: pass.current_stamps,
    needed: stampsNeeded,
    tier: customer.loyalty_tier || 'bronze',
    reward: rewardLabel,
  };
  const stripBuffer = renderAppleStripPng(merchant, stripOptions, 1);
  const strip2xBuffer = renderAppleStripPng(merchant, stripOptions, 2);

  const passOverrides: Record<string, unknown> = {
    formatVersion: 1,
    passTypeIdentifier: getApplePassTypeId(),
    teamIdentifier: getAppleTeamId(),
    organizationName: merchant.name,
    description: `Tarjeta de Fidelidad · ${merchant.name}`,
    serialNumber: pass.pass_serial_number,
    backgroundColor: bgColor,
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor,
    logoText: merchant.name,
    authenticationToken: pass.authentication_token,
  };

  if (webServiceURL) {
    passOverrides.webServiceURL = webServiceURL;
  }

  const pkPass = new PKPass(
    {
      'icon.png': iconBuffer,
      'icon@2x.png': icon2xBuffer,
      'logo.png': logoBuffer,
      'logo@2x.png': logo2xBuffer,
      'strip.png': stripBuffer,
      'strip@2x.png': strip2xBuffer,
    },
    certs,
    passOverrides as ConstructorParameters<typeof PKPass>[2]
  );

  pkPass.type = 'storeCard';

  const tierLabel = (customer.loyalty_tier || 'bronze').toUpperCase();
  const isRewardReady = pass.current_stamps >= stampsNeeded;
  const stampsChangeMsg = isRewardReady
    ? `¡Completaste tus sellos (%@) en ${merchant.name}! Reclama: ${rewardLabel}`
    : `Tu tarjeta ${merchant.name} se actualizó a %@ sellos.`;

  pkPass.headerFields.push({
    key: 'tier',
    label: 'NIVEL',
    value: tierLabel,
  });

  pkPass.primaryFields.push({
    key: 'stamps',
    label: isRewardReady ? 'PREMIO LISTO' : 'SELLOS',
    value: `${pass.current_stamps} / ${stampsNeeded}`,
    changeMessage: stampsChangeMsg,
  });

  pkPass.auxiliaryFields.push(
    {
      key: 'reward',
      label: 'RECOMPENSA',
      value: rewardLabel,
    },
    {
      key: 'customer',
      label: 'TITULAR',
      value: customer.full_name,
    }
  );

  const latestPromoText =
    customAlertMessage?.trim() ||
    (pass.last_push_message
      ? `${pass.last_push_title ? `${pass.last_push_title}: ` : ''}${pass.last_push_message}`
      : 'Sin avisos recientes');

  pkPass.backFields.push(
    {
      key: 'latest_update',
      label: pass.last_push_title || 'ÚLTIMA NOVEDAD',
      value: latestPromoText,
      changeMessage: '%@',
    },
    {
      key: 'terms',
      label: `Beneficio · ${verticalPreset.label}`,
      value: `Acumula ${stampsNeeded} sellos${primaryLoc ? ` en ${primaryLoc.address}` : ''} y reclama: ${rewardLabel}.`,
    }
  );

  if (customer.discount_percentage && customer.discount_percentage > 0) {
    pkPass.backFields.push({
      key: 'vip_discount',
      label: 'Descuento VIP Activo',
      value: `${customer.discount_percentage}% de descuento permanente en ${merchant.name}.`,
    });
  }

  pkPass.setBarcodes({
    format: 'PKBarcodeFormatQR',
    message: pass.pass_serial_number,
    messageEncoding: 'iso-8859-1',
    altText: pass.pass_serial_number,
  });

  const activeLocations = locations
    .filter((l) => l.is_active && Number.isFinite(l.latitude) && Number.isFinite(l.longitude))
    .slice(0, 10)
    .map((l) => ({
      latitude: l.latitude,
      longitude: l.longitude,
      relevantText: l.relevant_text || `¡Estás en ${merchant.name}! Presenta tu tarjeta para acumular sellos.`,
    }));

  if (activeLocations.length > 0) {
    pkPass.setLocations(...activeLocations);
  }

  return pkPass.getAsBuffer();
}

/**
 * Envía un push vacío "{}" vía HTTP/2 a APNs de producción (api.push.apple.com) con timeout,
 * lectura obligatoria de `:status` y cierre garantizado de sesión para evitar fugas.
 */
export async function sendApplePushNotification(
  pushToken: string,
  options?: { apnsHost?: string; timeoutMs?: number }
): Promise<ApplePushResult> {
  const cleanToken = pushToken.trim();
  if (!cleanToken) {
    return { success: false, error: 'Push token vacío' };
  }

  const certs = getAppleCertificates();
  if (!certs.signerCert || certs.signerCert.length < 50 || !certs.signerKey || certs.signerKey.length < 50) {
    return {
      success: false,
      simulated: true,
      error: 'Certificados de Apple APNs no configurados en el servidor.',
    };
  }

  const apnsHost = (options?.apnsHost || process.env.APPLE_APNS_HOST || DEFAULT_APNS_HOST).trim();
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const passTypeId = getApplePassTypeId();

  return new Promise((resolve) => {
    let settled = false;
    let client: http2.ClientHttp2Session | null = null;
    let req: http2.ClientHttp2Stream | null = null;
    let timeoutHandle: NodeJS.Timeout | null = null;

    const finish = (result: ApplePushResult) => {
      if (settled) return;
      settled = true;
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      if (req && !req.destroyed) {
        try {
          req.close();
        } catch {
          // ignore cleanup failure
        }
      }
      if (client && !client.destroyed) {
        try {
          client.close();
        } catch {
          // ignore
        }
        try {
          if (!client.closed) client.destroy();
        } catch {
          // ignore
        }
      }
      resolve(result);
    };

    timeoutHandle = setTimeout(() => {
      finish({
        success: false,
        status: 504,
        error: `Timeout (${timeoutMs}ms) conectando con Apple APNs`,
      });
    }, timeoutMs);

    try {
      client = http2.connect(apnsHost, {
        cert: certs.signerCert,
        key: certs.signerKey,
        passphrase: certs.signerKeyPassphrase,
      });

      client.on('error', (err) => {
        finish({
          success: false,
          error: `Error de conexión HTTP/2 APNs: ${err.message}`,
        });
      });

      req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${encodeURIComponent(cleanToken)}`,
        'apns-topic': passTypeId,
        'apns-push-type': 'background',
        'apns-priority': '5',
      });

      let statusCode = 0;
      let apnsId: string | undefined;
      let responseBody = '';

      req.on('response', (headers) => {
        const rawStatus = headers[':status'];
        statusCode = typeof rawStatus === 'number' ? rawStatus : Number(rawStatus || 0);
        const rawApnsId = headers['apns-id'];
        apnsId = typeof rawApnsId === 'string' ? rawApnsId : undefined;
      });

      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        responseBody += chunk;
      });

      req.on('error', (err) => {
        finish({
          success: false,
          status: statusCode || undefined,
          error: `Error en stream APNs: ${err.message}`,
        });
      });

      req.on('end', () => {
        let reason: string | undefined;
        if (responseBody) {
          try {
            const parsed = JSON.parse(responseBody) as { reason?: string };
            reason = parsed.reason;
          } catch {
            reason = responseBody;
          }
        }

        if (statusCode >= 200 && statusCode < 300) {
          finish({
            success: true,
            status: statusCode,
            apnsId,
          });
          return;
        }

        finish({
          success: false,
          status: statusCode || 500,
          apnsId,
          reason,
          unregistered: statusCode === 410,
          error: reason
            ? `APNs rechazó el push (${statusCode}): ${reason}`
            : `APNs respondió con estado HTTP ${statusCode || 'desconocido'}`,
        });
      });

      req.write(JSON.stringify({}));
      req.end();
    } catch (err) {
      finish({
        success: false,
        error: err instanceof Error ? err.message : 'Fallo inesperado enviando push APNs',
      });
    }
  });
}

/**
 * Orquesta la actualización de un pase Apple Wallet:
 * 1) Persiste alerta opcional (title/message/updated_at) en `wallet_passes` para `changeMessage`.
 * 2) Envía APNs a todos los dispositivos registrados en `apple_device_registrations`.
 * 3) Purga tokens vencidos con estado 410 Unregistered.
 */
export async function triggerApplePassUpdate(
  supabase: SupabaseAdminClient,
  merchantId: string,
  pass: WalletPass,
  alert?: { title: string; message: string; incrementQuota?: boolean }
): Promise<{
  success: boolean;
  sentCount: number;
  failedCount: number;
  cleanedTokens: number;
  errors: string[];
}> {
  if (alert) {
    await passRepo.recordPushNotification(
      supabase,
      merchantId,
      [pass.id],
      alert.title,
      alert.message,
      Boolean(alert.incrementQuota)
    );
  }

  const registeredTokens = await appleDeviceRepo.getPushTokensBySerial(supabase, pass.pass_serial_number);
  const allTokens = [...registeredTokens];
  if (pass.push_token && !allTokens.includes(pass.push_token)) {
    allTokens.push(pass.push_token);
  }

  if (allTokens.length === 0) {
    return {
      success: false,
      sentCount: 0,
      failedCount: 0,
      cleanedTokens: 0,
      errors: [`El pase Apple (${pass.pass_serial_number}) no tiene dispositivos registrados.`],
    };
  }

  let sentCount = 0;
  let failedCount = 0;
  const deadTokens: string[] = [];
  const errors: string[] = [];

  for (const token of allTokens) {
    const result = await sendApplePushNotification(token);
    if (result.success) {
      sentCount += 1;
    } else {
      failedCount += 1;
      if (result.error) errors.push(result.error);
      if (result.unregistered) {
        deadTokens.push(token);
      }
    }
  }

  if (deadTokens.length > 0) {
    await appleDeviceRepo.deleteByPushTokens(supabase, deadTokens);
    if (pass.push_token && deadTokens.includes(pass.push_token)) {
      await supabase
        .from('wallet_passes')
        .update({ push_token: null, updated_at: new Date().toISOString() })
        .eq('id', pass.id)
        .eq('merchant_id', merchantId);
    }
  }

  return {
    success: sentCount > 0,
    sentCount,
    failedCount,
    cleanedTokens: deadTokens.length,
    errors,
  };
}
