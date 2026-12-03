import crypto from 'node:crypto';

export const SCRYPT_N = 16384;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_BYTES = 16;

export interface MasterSecretQuestion {
  id: number;
  prompt: string;
  answerHash: string;
}

export interface ChallengeTokenPayload {
  challengeId: string;
  nonce: string;
  questionIndex: number;
  exp: number;
}

/**
 * Deterministic normalization for 3FA secret answers:
 * trim, lowercase, remove diacritics/accents, collapse consecutive whitespace.
 */
export function normalizeSecretAnswer(answer: string): string {
  if (typeof answer !== 'string') return '';
  return answer
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Hash a master secret (password, PIN, or normalized answer) with scrypt (N=16384, r=8, p=1).
 * Output format: scrypt$16384$8$1$<salt_hex>$<hash_hex>
 */
export function hashMasterSecret(secret: string): string {
  if (!secret || typeof secret !== 'string') {
    throw new Error('[MasterCrypto] Secret must be a non-empty string');
  }

  const saltHex = crypto.randomBytes(SCRYPT_SALT_BYTES).toString('hex');
  const derived = crypto.scryptSync(secret, saltHex, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });

  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${saltHex}$${derived.toString('hex')}`;
}

/**
 * Constant-time scrypt verification using crypto.timingSafeEqual.
 * Returns false on any malformed hash or mismatch without throwing.
 */
export function verifyMasterSecret(
  secret: string | undefined | null,
  storedHash: string | undefined | null
): boolean {
  if (!secret || typeof secret !== 'string' || !storedHash || typeof storedHash !== 'string') {
    return false;
  }

  const parts = storedHash.trim().split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, nStr, rStr, pStr, saltHex, hashHex] = parts;
  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    N > 131072 ||
    r < 1 ||
    r > 32 ||
    p < 1 ||
    p > 8 ||
    !saltHex ||
    !/^[a-fA-F0-9]+$/.test(saltHex) ||
    !hashHex ||
    !/^[a-fA-F0-9]+$/.test(hashHex) ||
    hashHex.length % 2 !== 0
  ) {
    return false;
  }

  try {
    const expectedBuffer = Buffer.from(hashHex, 'hex');
    const derived = crypto.scryptSync(secret, saltHex, expectedBuffer.length, {
      N,
      r,
      p,
      maxmem: 128 * 1024 * 1024,
    });

    if (derived.length !== expectedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(derived, expectedBuffer);
  } catch {
    return false;
  }
}

/**
 * Constant-time string comparison via SHA-256 digests so length differences never leak timing.
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Returns hex-encoded SHA-256 digest of a UTF-8 string.
 */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Hashes telemetry identifiers (IP address, User-Agent, subject keys) with SECURITY_LOG_PEPPER
 * so security logs remain forensically linkable without storing raw client metadata.
 */
export function hashTelemetryIdentifier(
  value: string | null | undefined,
  pepperOverride?: string
): string {
  const normalized = (value ?? '').trim().toLowerCase() || 'unknown';
  const pepper =
    (pepperOverride ??
      process.env.SECURITY_LOG_PEPPER ??
      process.env.MASTER_SESSION_SECRET ??
      'fidelizia-security-pepper-dev').trim();

  return crypto.createHmac('sha256', pepper).update(normalized, 'utf8').digest('hex');
}

/**
 * Parses and validates MASTER_SECRET_QUESTIONS_JSON (expected 5 questions).
 */
export function parseMasterSecretQuestions(rawJson?: string): MasterSecretQuestion[] {
  const source = (rawJson ?? process.env.MASTER_SECRET_QUESTIONS_JSON ?? '').trim();
  if (!source) {
    throw new Error('[MasterCrypto] MASTER_SECRET_QUESTIONS_JSON is not configured');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error('[MasterCrypto] MASTER_SECRET_QUESTIONS_JSON is not valid JSON');
  }

  if (!Array.isArray(parsed) || parsed.length < 5) {
    throw new Error('[MasterCrypto] MASTER_SECRET_QUESTIONS_JSON must contain at least 5 questions');
  }

  const questions: MasterSecretQuestion[] = [];
  for (let idx = 0; idx < parsed.length; idx++) {
    const item = parsed[idx] as Record<string, unknown> | null;
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.prompt !== 'string' ||
      item.prompt.trim().length < 3 ||
      typeof item.answerHash !== 'string' ||
      !item.answerHash.startsWith('scrypt$')
    ) {
      throw new Error(`[MasterCrypto] Invalid secret question entry at index ${idx}`);
    }

    const id = typeof item.id === 'number' && Number.isInteger(item.id) ? item.id : idx + 1;
    questions.push({
      id,
      prompt: item.prompt.trim(),
      answerHash: item.answerHash.trim(),
    });
  }

  return questions;
}

function getChallengeSigningSecret(secretOverride?: string): string {
  const raw = (secretOverride ?? process.env.MASTER_SESSION_SECRET ?? '').trim();
  if (!raw || raw.length < 32) {
    throw new Error('[MasterCrypto] MASTER_SESSION_SECRET must be configured and at least 32 characters');
  }
  return raw;
}

/**
 * Signs a short-lived 3FA challenge token with HMAC-SHA256 using MASTER_SESSION_SECRET.
 */
export function signChallengeToken(
  payload: ChallengeTokenPayload,
  secretOverride?: string
): string {
  const secret = getChallengeSigningSecret(secretOverride);
  const body = `${payload.challengeId}.${payload.nonce}.${payload.questionIndex}.${payload.exp}`;
  const sig = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('base64url');
  return `${body}.${sig}`;
}

/**
 * Verifies a 3FA challenge token signature (constant-time) and expiration.
 */
export function verifyChallengeToken(
  token: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number }
): ChallengeTokenPayload | null {
  if (!token || typeof token !== 'string') return null;

  const parts = token.trim().split('.');
  if (parts.length !== 5) return null;

  const [challengeId, nonce, questionIndexStr, expStr, providedSig] = parts;
  if (!challengeId || !nonce || !questionIndexStr || !expStr || !providedSig) {
    return null;
  }

  const questionIndex = Number(questionIndexStr);
  const exp = Number(expStr);
  if (!Number.isInteger(questionIndex) || questionIndex < 0 || !Number.isFinite(exp)) {
    return null;
  }

  let secret: string;
  try {
    secret = getChallengeSigningSecret(options?.secret);
  } catch {
    return null;
  }

  const body = `${challengeId}.${nonce}.${questionIndex}.${exp}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (exp <= now) {
    return null;
  }

  return {
    challengeId,
    nonce,
    questionIndex,
    exp,
  };
}
