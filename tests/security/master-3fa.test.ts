import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as challengePost } from '@/app/api/v1/master/auth/challenge/route';
import { POST as verifyPost } from '@/app/api/v1/master/auth/verify/route';
import {
  POST as employeesPost,
  PATCH as employeesPatch,
  DELETE as employeesDelete,
} from '@/app/api/v1/admin/employees/route';
import { middleware } from '@/middleware';
import {
  hashMasterSecret,
  normalizeSecretAnswer,
} from '@/lib/auth/master-crypto';
import {
  MASTER_SESSION_COOKIE_NAME,
  requireMasterAuth,
  signMasterSessionToken,
} from '@/lib/auth/master-session';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/token';
import { resetRateLimiterForTests } from '@/lib/api/rate-limit';
import {
  computeLockoutDurationMs,
  resetMemoryLockoutsForTests,
} from '@/lib/security/lockout';
import {
  MASTER_CHALLENGE_TTL_SECONDS,
  resetMemoryChallengesForTests,
} from '@/lib/security/master-challenges';
import {
  resetSupabaseAdmin,
  setSupabaseAdminForTests,
  type SupabaseAdminClient,
} from '@/lib/supabase/server';

const MERCHANT_AUTH_SECRET = 'merchant-secret-fidelizia-32-chars-minimum!!';
const MASTER_AUTH_SECRET = 'master-secret-fidelizia-completely-different-64!!';
const MASTER_IDENTIFIER = 'root@fidelizia.co';
const MASTER_PASSWORD = 'Master#StrongPassword2026!';
const MASTER_PIN = '739184';

const RAW_QUESTIONS = [
  { id: 1, prompt: '¿Ciudad de nacimiento de tu madre?', answer: 'Bogotá D.C.' },
  { id: 2, prompt: '¿Nombre de tu primera mascota?', answer: 'Café Canelo' },
  { id: 3, prompt: '¿Colegio de primaria?', answer: 'San José' },
  { id: 4, prompt: '¿Plato típico favorito?', answer: 'Bandeja Paisa' },
  { id: 5, prompt: '¿Calle donde creciste?', answer: 'Avenida Boyacá' },
];

let passwordHash = '';
let pinHash = '';
let questionsJson = '';
const answerByQuestionId = new Map<number, string>();

async function requestChallenge(ip: string, ua = 'VitestAgent/1.0') {
  const req = new NextRequest('http://localhost/api/v1/master/auth/challenge', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
      'user-agent': ua,
    },
    body: JSON.stringify({ identifier: MASTER_IDENTIFIER }),
  });
  return challengePost(req);
}

async function submitVerify(
  ip: string,
  payload: Record<string, unknown>,
  ua = 'VitestAgent/1.0'
) {
  const req = new NextRequest('http://localhost/api/v1/master/auth/verify', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
      'user-agent': ua,
    },
    body: JSON.stringify(payload),
  });
  return verifyPost(req);
}

describe('Master 3FA, Progressive Lockout, Session Isolation & Employee RBAC', () => {
  const envBackup: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    'AUTH_SESSION_SECRET',
    'MASTER_SESSION_SECRET',
    'MASTER_ADMIN_IDENTIFIER',
    'MASTER_PASSWORD_HASH',
    'MASTER_PIN_HASH',
    'MASTER_SECRET_QUESTIONS_JSON',
    'SECURITY_LOG_PEPPER',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ];

  beforeAll(() => {
    passwordHash = hashMasterSecret(MASTER_PASSWORD);
    pinHash = hashMasterSecret(MASTER_PIN);
    const questions = RAW_QUESTIONS.map((q) => {
      answerByQuestionId.set(q.id, q.answer);
      return {
        id: q.id,
        prompt: q.prompt,
        answerHash: hashMasterSecret(normalizeSecretAnswer(q.answer)),
      };
    });
    questionsJson = JSON.stringify(questions);
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      envBackup[key] = process.env[key];
    }
    process.env.AUTH_SESSION_SECRET = MERCHANT_AUTH_SECRET;
    process.env.MASTER_SESSION_SECRET = MASTER_AUTH_SECRET;
    process.env.MASTER_ADMIN_IDENTIFIER = MASTER_IDENTIFIER;
    process.env.MASTER_PASSWORD_HASH = passwordHash;
    process.env.MASTER_PIN_HASH = pinHash;
    process.env.MASTER_SECRET_QUESTIONS_JSON = questionsJson;
    process.env.SECURITY_LOG_PEPPER = 'test-pepper-fidelizia-security';
    // Leave Supabase env unset so lockout & challenge stores use deterministic in-memory fallback
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    resetSupabaseAdmin();
    resetRateLimiterForTests();
    resetMemoryChallengesForTests();
    resetMemoryLockoutsForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetSupabaseAdmin();
    resetRateLimiterForTests();
    resetMemoryChallengesForTests();
    resetMemoryLockoutsForTests();
    for (const key of ENV_KEYS) {
      if (envBackup[key] === undefined) delete process.env[key];
      else process.env[key] = envBackup[key];
    }
  });

  it('expires challenges after 120s TTL and rejects single-use replay', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T12:00:00.000Z'));

    // 1. Challenge expiration (>120s)
    const expChalRes = await requestChallenge('198.51.100.1');
    expect(expChalRes.status).toBe(200);
    const expChal = await expChalRes.json();
    expect(expChal.ttlSeconds).toBe(MASTER_CHALLENGE_TTL_SECONDS);

    // Advance 121 seconds past TTL
    vi.advanceTimersByTime((MASTER_CHALLENGE_TTL_SECONDS + 1) * 1000);

    const expiredAnswer = answerByQuestionId.get(expChal.questionId)!;
    const expiredVerifyRes = await submitVerify('198.51.100.1', {
      challengeId: expChal.challengeId,
      nonce: expChal.nonce,
      challengeToken: expChal.challengeToken,
      identifier: MASTER_IDENTIFIER,
      password: MASTER_PASSWORD,
      pin: MASTER_PIN,
      answer: expiredAnswer,
    });
    expect(expiredVerifyRes.status).toBe(401);

    // 2. Anti-replay: first use succeeds (200), immediate reuse fails (401)
    const replayChalRes = await requestChallenge('198.51.100.2');
    expect(replayChalRes.status).toBe(200);
    const replayChal = await replayChalRes.json();
    const validAnswer = answerByQuestionId.get(replayChal.questionId)!;

    const firstVerifyRes = await submitVerify('198.51.100.2', {
      challengeId: replayChal.challengeId,
      nonce: replayChal.nonce,
      challengeToken: replayChal.challengeToken,
      identifier: MASTER_IDENTIFIER,
      password: MASTER_PASSWORD,
      pin: MASTER_PIN,
      answer: validAnswer,
    });
    expect(firstVerifyRes.status).toBe(200);
    const setCookie = firstVerifyRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${MASTER_SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=strict');

    const secondVerifyRes = await submitVerify('198.51.100.2', {
      challengeId: replayChal.challengeId,
      nonce: replayChal.nonce,
      challengeToken: replayChal.challengeToken,
      identifier: MASTER_IDENTIFIER,
      password: MASTER_PASSWORD,
      pin: MASTER_PIN,
      answer: validAnswer,
    });
    expect(secondVerifyRes.status).toBe(401);
  });

  it('rejects if any of the 3 factors (password, PIN, answer) is wrong and normalizes accents/case/spaces', async () => {
    expect(normalizeSecretAnswer('  BÓGOTÁ   d.c.  ')).toBe('bogota d.c.');
    expect(normalizeSecretAnswer('  Avenida   Boyacá ')).toBe('avenida boyaca');

    // Wrong password
    const c1 = await (await requestChallenge('198.51.100.10')).json();
    const r1 = await submitVerify('198.51.100.10', {
      challengeId: c1.challengeId,
      nonce: c1.nonce,
      challengeToken: c1.challengeToken,
      identifier: MASTER_IDENTIFIER,
      password: 'WrongPassword!',
      pin: MASTER_PIN,
      answer: answerByQuestionId.get(c1.questionId)!,
    });
    expect(r1.status).toBe(401);

    // Wrong PIN
    const c2 = await (await requestChallenge('198.51.100.11')).json();
    const r2 = await submitVerify('198.51.100.11', {
      challengeId: c2.challengeId,
      nonce: c2.nonce,
      challengeToken: c2.challengeToken,
      identifier: MASTER_IDENTIFIER,
      password: MASTER_PASSWORD,
      pin: '000000',
      answer: answerByQuestionId.get(c2.questionId)!,
    });
    expect(r2.status).toBe(401);

    // Wrong secret answer
    const c3 = await (await requestChallenge('198.51.100.12')).json();
    const r3 = await submitVerify('198.51.100.12', {
      challengeId: c3.challengeId,
      nonce: c3.nonce,
      challengeToken: c3.challengeToken,
      identifier: MASTER_IDENTIFIER,
      password: MASTER_PASSWORD,
      pin: MASTER_PIN,
      answer: 'respuesta completamente incorrecta',
    });
    expect(r3.status).toBe(401);

    // Valid with uppercase, extra spaces, and stripped/added accents
    const c4 = await (await requestChallenge('198.51.100.13')).json();
    const rawExpected = answerByQuestionId.get(c4.questionId)!;
    const mangledAnswer = `   ${normalizeSecretAnswer(rawExpected).toUpperCase().replace(/\s+/g, '    ')}   `;
    const r4 = await submitVerify('198.51.100.13', {
      challengeId: c4.challengeId,
      nonce: c4.nonce,
      challengeToken: c4.challengeToken,
      identifier: `  ${MASTER_IDENTIFIER.toUpperCase()}  `,
      password: MASTER_PASSWORD,
      pin: MASTER_PIN,
      answer: mangledAnswer,
    });
    expect(r4.status).toBe(200);
    const body4 = await r4.json();
    expect(body4.authenticated).toBe(true);
    expect(body4.session.role).toBe('superadmin');
  });

  it('enforces progressive master_auth lockout: 3 failures -> 429 (15m), 6 failures -> 429 (24h)', async () => {
    expect(computeLockoutDurationMs('master_auth', 2)).toBe(0);
    expect(computeLockoutDurationMs('master_auth', 3)).toBe(15 * 60 * 1000);
    expect(computeLockoutDurationMs('master_auth', 6)).toBe(24 * 60 * 60 * 1000);

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'));

    const attackerIp = '203.0.113.99';

    const runFailedAttempt = async () => {
      const cRes = await requestChallenge(attackerIp);
      expect(cRes.status).toBe(200);
      const c = await cRes.json();
      return submitVerify(attackerIp, {
        challengeId: c.challengeId,
        nonce: c.nonce,
        challengeToken: c.challengeToken,
        identifier: MASTER_IDENTIFIER,
        password: 'wrong-password',
        pin: MASTER_PIN,
        answer: answerByQuestionId.get(c.questionId)!,
      });
    };

    // Failure 1 -> 401
    expect((await runFailedAttempt()).status).toBe(401);
    // Failure 2 -> 401
    expect((await runFailedAttempt()).status).toBe(401);
    // Failure 3 -> 429 (15 minutes = 900s)
    const thirdRes = await runFailedAttempt();
    expect(thirdRes.status).toBe(429);
    const thirdBody = await thirdRes.json();
    expect(thirdBody.error).toBe('MASTER_LOCKED_OUT');
    expect(thirdBody.retryAfterSeconds).toBeGreaterThanOrEqual(895);
    expect(thirdBody.retryAfterSeconds).toBeLessThanOrEqual(900);

    // While locked out, even /challenge must return 429
    const blockedChallenge = await requestChallenge(attackerIp);
    expect(blockedChallenge.status).toBe(429);

    // Advance 15 minutes + 1 second so lockout expires, then trigger failures 4, 5, 6
    vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
    const fourthRes = await runFailedAttempt();
    expect(fourthRes.status).toBe(429);
    expect((await fourthRes.json()).retryAfterSeconds).toBeLessThanOrEqual(900);

    vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
    const fifthRes = await runFailedAttempt();
    expect(fifthRes.status).toBe(429);
    expect((await fifthRes.json()).retryAfterSeconds).toBeLessThanOrEqual(900);

    vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
    const sixthRes = await runFailedAttempt();
    expect(sixthRes.status).toBe(429);
    const sixthBody = await sixthRes.json();
    expect(sixthBody.error).toBe('MASTER_LOCKED_OUT');
    expect(sixthBody.retryAfterSeconds).toBeGreaterThanOrEqual(86_395);
    expect(sixthBody.retryAfterSeconds).toBeLessThanOrEqual(86_400);
  });

  it('enforces session isolation, /superadmin 404 decoy, and strips spoofed x-fidelizia-* headers', async () => {
    const merchantAdminToken = await signSessionToken({
      userId: 'emp-admin-1',
      merchantId: 'merch-1',
      merchantSlug: 'cafe-canelo',
      role: 'admin',
      name: 'Dueño Comercio',
    });

    // 1. Merchant cookie rejected on /api/v1/master/* by middleware AND requireMasterAuth
    const masterApiWithMerchantCookie = new NextRequest(
      'http://localhost/api/v1/master/merchants',
      {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${merchantAdminToken}`,
        },
      }
    );
    const mwRes = await middleware(masterApiWithMerchantCookie);
    expect(mwRes.status).toBe(401);
    expect((await mwRes.json()).error).toBe('MASTER_UNAUTHORIZED');

    const guardRes = await requireMasterAuth(masterApiWithMerchantCookie);
    expect(guardRes.session).toBeNull();
    expect(guardRes.response?.status).toBe(401);

    // 1b. Valid master token accepted on /api/v1/master/merchants
    const masterToken = await signMasterSessionToken({
      identifier: MASTER_IDENTIFIER,
      ipHash: 'hashed-ip',
    });
    const validMasterReq = new NextRequest('http://localhost/api/v1/master/merchants', {
      headers: {
        cookie: `${MASTER_SESSION_COOKIE_NAME}=${masterToken}`,
      },
    });
    const validMwRes = await middleware(validMasterReq);
    expect(validMwRes.status).toBe(200);
    expect(validMwRes.headers.get('x-middleware-request-x-fidelizia-master-role')).toBe('superadmin');

    // 2. /superadmin and /superadmin/* always return 404
    const superadminRes = await middleware(new NextRequest('http://localhost/superadmin'));
    expect(superadminRes.status).toBe(404);
    const superadminSubRes = await middleware(
      new NextRequest('http://localhost/superadmin/merchants')
    );
    expect(superadminSubRes.status).toBe(404);

    // 3. Spoofed x-fidelizia-* headers are stripped on public routes
    const spoofedReq = new NextRequest('http://localhost/api/v1/merchant/settings', {
      method: 'GET',
      headers: {
        'x-fidelizia-role': 'admin',
        'x-fidelizia-user-id': 'spoofed-user',
        'x-fidelizia-master-role': 'superadmin',
      },
    });
    const spoofedRes = await middleware(spoofedReq);
    expect(spoofedRes.status).toBe(200);
    expect(spoofedRes.headers.get('x-middleware-request-x-fidelizia-role')).toBeNull();
    expect(spoofedRes.headers.get('x-middleware-request-x-fidelizia-user-id')).toBeNull();
    expect(spoofedRes.headers.get('x-middleware-request-x-fidelizia-master-role')).toBeNull();
  });

  it('prevents manager role from creating, promoting, modifying, or deactivating admin employees (403)', async () => {
    const managerToken = await signSessionToken({
      userId: '00000000-0000-0000-0000-000000000010',
      merchantId: '00000000-0000-0000-0000-000000000001',
      merchantSlug: 'cafe-canelo',
      role: 'manager',
      name: 'Laura Gerente',
    });

    const targetAdminId = '00000000-0000-0000-0000-000000000099';
    const targetCashierId = '00000000-0000-0000-0000-000000000088';

    // Mock Supabase for employeeRepo.getById
    const mockClient = {
      from: (table: string) => {
        if (table !== 'employees') {
          throw new Error(`Unexpected table ${table}`);
        }
        let queriedId: string | null = null;
        const chain = {
          select: () => chain,
          eq: (col: string, val: string) => {
            if (col === 'id') queriedId = val;
            return chain;
          },
          maybeSingle: async () => {
            if (queriedId === targetAdminId) {
              return {
                data: {
                  id: targetAdminId,
                  merchant_id: '00000000-0000-0000-0000-000000000001',
                  name: 'Dueño Admin',
                  role: 'admin',
                  is_active: true,
                },
                error: null,
              };
            }
            return {
              data: {
                id: targetCashierId,
                merchant_id: '00000000-0000-0000-0000-000000000001',
                name: 'Cajero',
                role: 'cashier',
                is_active: true,
              },
              error: null,
            };
          },
        };
        return chain;
      },
    } as unknown as SupabaseAdminClient;
    setSupabaseAdminForTests(mockClient);

    // 1. Manager attempting to CREATE an admin -> 403
    const createAdminRes = await employeesPost(
      new NextRequest('http://localhost/api/v1/admin/employees', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${managerToken}`,
        },
        body: JSON.stringify({
          name: 'Rogue Admin',
          pin: '1234',
          role: 'admin',
        }),
      })
    );
    expect(createAdminRes.status).toBe(403);
    expect((await createAdminRes.json()).error).toBe('FORBIDDEN_ROLE_ESCALATION');

    // 2. Manager attempting to PROMOTE a cashier to admin -> 403
    const promoteRes = await employeesPatch(
      new NextRequest('http://localhost/api/v1/admin/employees', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${managerToken}`,
        },
        body: JSON.stringify({
          employeeId: targetCashierId,
          role: 'admin',
        }),
      })
    );
    expect(promoteRes.status).toBe(403);
    expect((await promoteRes.json()).error).toBe('FORBIDDEN_ROLE_ESCALATION');

    // 3. Manager attempting to MODIFY an existing admin -> 403
    const modifyAdminRes = await employeesPatch(
      new NextRequest('http://localhost/api/v1/admin/employees', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${managerToken}`,
        },
        body: JSON.stringify({
          employeeId: targetAdminId,
          name: 'Hacked Name',
        }),
      })
    );
    expect(modifyAdminRes.status).toBe(403);
    expect((await modifyAdminRes.json()).error).toBe('FORBIDDEN_ROLE_ESCALATION');

    // 4. Manager attempting to DEACTIVATE an existing admin -> 403
    const deleteAdminRes = await employeesDelete(
      new NextRequest('http://localhost/api/v1/admin/employees', {
        method: 'DELETE',
        headers: {
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${managerToken}`,
        },
        body: JSON.stringify({
          employeeId: targetAdminId,
        }),
      })
    );
    expect(deleteAdminRes.status).toBe(403);
    expect((await deleteAdminRes.json()).error).toBe('FORBIDDEN_ROLE_ESCALATION');
  });
});
