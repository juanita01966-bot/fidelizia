import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { extractClientIp } from '@/lib/api/rate-limit';
import { parseJsonBody } from '@/lib/api/validation';
import {
  hashTelemetryIdentifier,
  normalizeSecretAnswer,
  parseMasterSecretQuestions,
  sha256Hex,
  timingSafeEqualString,
  verifyChallengeToken,
  verifyMasterSecret,
} from '@/lib/auth/master-crypto';
import {
  setMasterSessionCookie,
  signMasterSessionToken,
} from '@/lib/auth/master-session';
import {
  checkLockout,
  clearLockout,
  recordFailedAttempt,
  writeSecurityAuditLog,
} from '@/lib/security/lockout';
import { consumeMasterChallenge } from '@/lib/security/master-challenges';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

const GENERIC_AUTH_ERROR = 'Credenciales inválidas o reto expirado.';

const VerifyRequestSchema = z.object({
  challengeId: z.string().uuid('Reto inválido'),
  nonce: z.string().trim().min(16).max(256).optional(),
  challengeToken: z.string().trim().min(20).max(512).optional(),
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(256),
  pin: z.string().trim().min(1).max(32),
  answer: z.string().min(1).max(256),
});

export async function POST(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const userAgent = req.headers.get('user-agent') ?? 'unknown';
  const ipHash = hashTelemetryIdentifier(clientIp);
  const uaHash = hashTelemetryIdentifier(userAgent);

  // 1. Verify progressive lockout before doing expensive crypto work
  const [ipLockout, globalLockout] = await Promise.all([
    checkLockout('master_auth', ipHash),
    checkLockout('master_auth', 'global'),
  ]);

  const activeLockout = ipLockout.locked ? ipLockout : globalLockout.locked ? globalLockout : null;
  if (activeLockout) {
    await writeSecurityAuditLog({
      actorType: 'anonymous',
      action: 'master_verify_blocked_lockout',
      severity: 'warn',
      ipHash,
      uaHash,
      details: {
        failedAttempts: activeLockout.failedAttempts,
        retryAfterSeconds: activeLockout.retryAfterSeconds,
      },
    });

    return NextResponse.json(
      {
        error: 'MASTER_LOCKED_OUT',
        message: 'Acceso bloqueado temporalmente por múltiples intentos fallidos.',
        retryAfterSeconds: activeLockout.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          'Retry-After': String(activeLockout.retryAfterSeconds),
        },
      }
    );
  }

  const parsed = await parseJsonBody(req, VerifyRequestSchema);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'MASTER_AUTH_FAILED', message: GENERIC_AUTH_ERROR },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { challengeId, nonce: rawNonce, challengeToken, identifier, password, pin, answer } =
    parsed.data;

  const failAndLockout = async (reason: string) => {
    const nextLockout = await recordFailedAttempt('master_auth', ipHash);
    await writeSecurityAuditLog({
      actorType: 'anonymous',
      action: 'master_login_failed',
      severity: nextLockout.locked ? 'critical' : 'warn',
      ipHash,
      uaHash,
      details: {
        reason,
        failedAttempts: nextLockout.failedAttempts,
        locked: nextLockout.locked,
        retryAfterSeconds: nextLockout.retryAfterSeconds,
      },
    });

    if (nextLockout.locked) {
      return NextResponse.json(
        {
          error: 'MASTER_LOCKED_OUT',
          message: 'Acceso bloqueado temporalmente por múltiples intentos fallidos.',
          retryAfterSeconds: nextLockout.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            'Retry-After': String(nextLockout.retryAfterSeconds),
          },
        }
      );
    }

    return NextResponse.json(
      { error: 'MASTER_AUTH_FAILED', message: GENERIC_AUTH_ERROR },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  };

  // 2. Validate challengeToken (if provided) and resolve nonce
  let resolvedNonce = rawNonce ?? '';
  if (challengeToken) {
    const verifiedToken = verifyChallengeToken(challengeToken);
    if (!verifiedToken || verifiedToken.challengeId !== challengeId) {
      return failAndLockout('challenge_token_invalid');
    }
    if (resolvedNonce && !timingSafeEqualString(resolvedNonce, verifiedToken.nonce)) {
      return failAndLockout('challenge_nonce_mismatch');
    }
    resolvedNonce = verifiedToken.nonce;
  }

  if (!resolvedNonce) {
    return failAndLockout('missing_nonce');
  }

  // 3. Load master config
  let questions;
  try {
    questions = parseMasterSecretQuestions();
  } catch {
    return NextResponse.json(
      { error: 'MASTER_AUTH_NOT_CONFIGURED', message: 'Control Maestro no configurado.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  // 4. Atomic single-use challenge consumption (anti-replay + TTL 120s)
  const nonceHash = sha256Hex(resolvedNonce);
  const consumed = await consumeMasterChallenge(challengeId, nonceHash);
  if (!consumed) {
    return failAndLockout('challenge_expired_or_replayed');
  }

  if (consumed.ipHash && !timingSafeEqualString(consumed.ipHash, ipHash)) {
    return failAndLockout('challenge_ip_mismatch');
  }

  // 5. Evaluate ALL 3FA factors simultaneously (constant-time, no short-circuit)
  const expectedIdentifier = (process.env.MASTER_ADMIN_IDENTIFIER ?? '').trim().toLowerCase();
  const expectedQuestion = questions[consumed.questionIndex];

  const okIdentifier =
    expectedIdentifier.length > 0 &&
    timingSafeEqualString(identifier.trim().toLowerCase(), expectedIdentifier);
  const okPassword = verifyMasterSecret(password, process.env.MASTER_PASSWORD_HASH);
  const okPin = verifyMasterSecret(pin.trim(), process.env.MASTER_PIN_HASH);
  const okAnswer = verifyMasterSecret(
    normalizeSecretAnswer(answer),
    expectedQuestion?.answerHash
  );

  const allValid = okIdentifier && okPassword && okPin && okAnswer;

  if (!allValid) {
    return failAndLockout('invalid_3fa_factors');
  }

  // 6. Success: clear lockout, issue isolated master session cookie, record audit log
  await clearLockout('master_auth', ipHash);

  let sessionToken: string;
  try {
    sessionToken = await signMasterSessionToken({
      identifier: expectedIdentifier,
      ipHash,
    });
  } catch {
    return NextResponse.json(
      { error: 'MASTER_AUTH_NOT_CONFIGURED', message: 'Sesión maestra no configurada.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  await writeSecurityAuditLog({
    actorType: 'master',
    actorId: expectedIdentifier,
    action: 'master_login_success',
    severity: 'info',
    ipHash,
    uaHash,
    details: {
      challengeId,
      questionIndex: consumed.questionIndex,
    },
  });

  const response = NextResponse.json(
    {
      success: true,
      authenticated: true,
      session: {
        identifier: expectedIdentifier,
        role: 'superadmin',
      },
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );

  setMasterSessionCookie(response, sessionToken, req);
  return response;
}
