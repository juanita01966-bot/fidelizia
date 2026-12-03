import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { extractClientIp } from '@/lib/api/rate-limit';
import {
  hashTelemetryIdentifier,
  parseMasterSecretQuestions,
  sha256Hex,
  signChallengeToken,
} from '@/lib/auth/master-crypto';
import { checkLockout, writeSecurityAuditLog } from '@/lib/security/lockout';
import {
  MASTER_CHALLENGE_TTL_SECONDS,
  storeMasterChallenge,
} from '@/lib/security/master-challenges';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

const ChallengeRequestSchema = z
  .object({
    identifier: z.string().trim().max(160).optional(),
  })
  .optional();

export async function POST(req: NextRequest) {
  let rawBody: unknown = undefined;
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { error: 'INVALID_JSON', message: 'Solicitud inválida' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = ChallengeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Datos de solicitud inválidos' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const clientIp = extractClientIp(req);
  const userAgent = req.headers.get('user-agent') ?? 'unknown';
  const ipHash = hashTelemetryIdentifier(clientIp);
  const uaHash = hashTelemetryIdentifier(userAgent);

  // 1. Check progressive lockout (per-IP and global)
  const [ipLockout, globalLockout] = await Promise.all([
    checkLockout('master_auth', ipHash),
    checkLockout('master_auth', 'global'),
  ]);

  const activeLockout = ipLockout.locked ? ipLockout : globalLockout.locked ? globalLockout : null;
  if (activeLockout) {
    await writeSecurityAuditLog({
      actorType: 'anonymous',
      action: 'master_challenge_blocked_lockout',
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

  // 2. Load 5 server-side secret questions
  let questions;
  try {
    questions = parseMasterSecretQuestions();
  } catch {
    return NextResponse.json(
      {
        error: 'MASTER_AUTH_NOT_CONFIGURED',
        message: 'Control Maestro no configurado en el servidor.',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  // 3. Pick 1 random question and persist single-use challenge (TTL 120s)
  const questionIndex = crypto.randomInt(0, questions.length);
  const selectedQuestion = questions[questionIndex];
  const challengeId = crypto.randomUUID();
  const nonce = crypto.randomBytes(32).toString('hex');
  const nonceHash = sha256Hex(nonce);
  const nowMs = Date.now();
  const expiresAtMs = nowMs + MASTER_CHALLENGE_TTL_SECONDS * 1000;
  const expiresAtIso = new Date(expiresAtMs).toISOString();
  const expSeconds = Math.floor(expiresAtMs / 1000);

  let challengeToken: string;
  try {
    challengeToken = signChallengeToken({
      challengeId,
      nonce,
      questionIndex,
      exp: expSeconds,
    });

    await storeMasterChallenge(
      {
        id: challengeId,
        nonceHash,
        questionIndex,
        ipHash,
        uaHash,
        expiresAtIso,
      },
      { nowMs }
    );
  } catch {
    return NextResponse.json(
      {
        error: 'MASTER_CHALLENGE_ERROR',
        message: 'No se pudo generar el reto de autenticación.',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      success: true,
      challengeId,
      nonce,
      challengeToken,
      questionId: selectedQuestion.id,
      questionPrompt: selectedQuestion.prompt,
      expiresAt: expiresAtIso,
      ttlSeconds: MASTER_CHALLENGE_TTL_SECONDS,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
