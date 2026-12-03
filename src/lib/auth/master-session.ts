import { NextResponse, type NextRequest } from 'next/server';

export const MASTER_SESSION_COOKIE_NAME = 'fidelizia_master_session';
export const MASTER_SESSION_TTL_SECONDS = 60 * 60 * 2; // 2 hours

export interface MasterSession {
  sub: 'master';
  role: 'superadmin';
  identifier: string;
  jti: string;
  ipHash: string;
  iat: number;
  exp: number;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  try {
    const padded =
      value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      const rawValue = pair.slice(idx + 1).trim();
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return undefined;
}

async function importMasterHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

/**
 * Reads MASTER_SESSION_SECRET and enforces strict isolation from AUTH_SESSION_SECRET.
 */
export function getMasterSessionSecret(secretOverride?: string): string {
  const raw = secretOverride ?? process.env.MASTER_SESSION_SECRET ?? '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 32) {
    throw new Error(
      '[MasterAuth] MASTER_SESSION_SECRET must be configured and at least 32 characters'
    );
  }

  const merchantSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (!secretOverride && merchantSecret && merchantSecret === trimmed) {
    throw new Error(
      '[MasterAuth] MASTER_SESSION_SECRET must be strictly different from AUTH_SESSION_SECRET'
    );
  }

  return trimmed;
}

/**
 * Signs a dedicated master session token with HMAC-SHA256 (WebCrypto, Edge + Node compatible).
 */
export async function signMasterSessionToken(
  input: {
    identifier: string;
    ipHash: string;
    jti?: string;
  },
  options?: { ttlSeconds?: number; secret?: string; nowSeconds?: number }
): Promise<string> {
  const secret = getMasterSessionSecret(options?.secret);
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? MASTER_SESSION_TTL_SECONDS;
  const jti =
    input.jti ??
    (typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${now}-${Math.random().toString(36).slice(2)}`);

  const payload: MasterSession = {
    sub: 'master',
    role: 'superadmin',
    identifier: input.identifier.trim().toLowerCase(),
    jti,
    ipHash: input.ipHash,
    iat: now,
    exp: now + ttl,
  };

  const encoder = new TextEncoder();
  const payloadB64 = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importMasterHmacKey(secret, ['sign']);
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = encodeBase64Url(new Uint8Array(sigBuffer));

  return `${payloadB64}.${sigB64}`;
}

/**
 * Verifies a `fidelizia_master_session` token using WebCrypto (safe for Next.js Edge middleware).
 */
export async function verifyMasterTokenEdge(
  token: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number }
): Promise<MasterSession | null> {
  if (!token || typeof token !== 'string') return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const sigBytes = decodeBase64Url(sigB64);
  const payloadBytes = decodeBase64Url(payloadB64);
  if (!sigBytes || !payloadBytes) return null;

  let secret: string;
  try {
    secret = getMasterSessionSecret(options?.secret);
  } catch {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const key = await importMasterHmacKey(secret, ['verify']);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      Uint8Array.from(sigBytes),
      encoder.encode(payloadB64)
    );
    if (!isValid) return null;

    const decodedText = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(decodedText) as Partial<MasterSession>;

    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= now ||
      typeof parsed.iat !== 'number' ||
      !Number.isFinite(parsed.iat)
    ) {
      return null;
    }

    if (
      parsed.sub !== 'master' ||
      parsed.role !== 'superadmin' ||
      typeof parsed.identifier !== 'string' ||
      parsed.identifier.trim().length === 0 ||
      typeof parsed.jti !== 'string' ||
      parsed.jti.trim().length === 0 ||
      typeof parsed.ipHash !== 'string' ||
      parsed.ipHash.trim().length === 0
    ) {
      return null;
    }

    return {
      sub: 'master',
      role: 'superadmin',
      identifier: parsed.identifier,
      jti: parsed.jti,
      ipHash: parsed.ipHash,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export const verifyMasterSessionToken = verifyMasterTokenEdge;

export async function getMasterSession(
  req: NextRequest | Request,
  options?: { secret?: string; nowSeconds?: number }
): Promise<MasterSession | null> {
  let rawToken: string | undefined;
  const maybeNextReq = req as NextRequest;

  if (maybeNextReq.cookies && typeof maybeNextReq.cookies.get === 'function') {
    rawToken = maybeNextReq.cookies.get(MASTER_SESSION_COOKIE_NAME)?.value;
  } else {
    rawToken = parseCookieHeader(req.headers.get('cookie'), MASTER_SESSION_COOKIE_NAME);
  }

  return verifyMasterTokenEdge(rawToken, options);
}

/**
 * Server-side route guard for `/api/v1/master/*` endpoints.
 * Rejects merchant sessions (`fidelizia_session`) and unauthenticated callers with 401.
 */
export async function requireMasterAuth(
  req: NextRequest | Request,
  options?: { secret?: string; nowSeconds?: number }
): Promise<
  | { session: MasterSession; response: null }
  | { session: null; response: NextResponse }
> {
  const session = await getMasterSession(req, options);
  if (!session) {
    return {
      session: null,
      response: NextResponse.json(
        {
          error: 'MASTER_UNAUTHORIZED',
          message: 'Sesión de Control Maestro requerida o expirada',
        },
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          },
        }
      ),
    };
  }

  return { session, response: null };
}

function resolveMasterCookieSecure(req?: NextRequest | Request): boolean {
  if (process.env.NODE_ENV === 'production') {
    return true;
  }
  if (req) {
    return req.url.toLowerCase().startsWith('https://');
  }
  return false;
}

export function setMasterSessionCookie(
  res: NextResponse,
  token: string,
  req?: NextRequest | Request
): void {
  res.cookies.set(MASTER_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: resolveMasterCookieSecure(req),
    path: '/',
    maxAge: MASTER_SESSION_TTL_SECONDS,
  });
}

export function clearMasterSessionCookie(res: NextResponse, req?: NextRequest | Request): void {
  res.cookies.set(MASTER_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: resolveMasterCookieSecure(req),
    path: '/',
    maxAge: 0,
  });
}
