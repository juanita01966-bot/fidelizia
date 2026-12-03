import { getSupabaseAdmin, type SupabaseAdminClient } from '@/lib/supabase/server';

export type LockoutScope = 'master_auth' | 'pos_pin' | 'demo_provision' | string;

export interface LockoutStatus {
  locked: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  retryAfterSeconds: number;
}

export interface AuditLogInput {
  actorType: 'master' | 'merchant_admin' | 'webhook' | 'cron' | 'system' | 'anonymous';
  actorId?: string | null;
  merchantId?: string | null;
  action: string;
  severity?: 'info' | 'warn' | 'critical';
  ipHash?: string | null;
  uaHash?: string | null;
  details?: Record<string, unknown>;
}

interface MemoryLockoutRecord {
  scope: string;
  subjectKey: string;
  failedAttempts: number;
  lockedUntilMs: number | null;
  lastFailedAtMs: number;
}

const memoryLockouts = new Map<string, MemoryLockoutRecord>();

const SENSITIVE_DETAIL_KEY_RE = /(password|pass|pin|secret|answer|token|authorization|cookie|private_key)/i;

function sanitizeAuditDetails(details?: Record<string, unknown>): Record<string, unknown> {
  if (!details || typeof details !== 'object') {
    return {};
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_DETAIL_KEY_RE.test(key)) {
      sanitized[key] = '[REDACTED]';
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeAuditDetails(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

function buildCompositeSubjectKey(scope: string, subjectKey: string): string {
  return subjectKey.startsWith(`${scope}:`) ? subjectKey : `${scope}:${subjectKey}`;
}

/**
 * Progressive lockout duration in milliseconds:
 * - master_auth: 3 failures -> 15 min, 6+ failures -> 24 hours
 * - pos_pin / other: 5+ failures -> 15 min
 */
export function computeLockoutDurationMs(scope: LockoutScope, failedAttempts: number): number {
  if (scope === 'master_auth' || scope.startsWith('master')) {
    if (failedAttempts >= 6) {
      return 24 * 60 * 60 * 1000; // 24 hours
    }
    if (failedAttempts >= 3) {
      return 15 * 60 * 1000; // 15 minutes
    }
    return 0;
  }

  if (scope === 'pos_pin' || scope.startsWith('pos')) {
    if (failedAttempts >= 5) {
      return 15 * 60 * 1000; // 15 minutes
    }
    return 0;
  }

  if (failedAttempts >= 5) {
    return 15 * 60 * 1000;
  }
  return 0;
}

function tryGetSupabaseAdmin(overrideClient?: SupabaseAdminClient): SupabaseAdminClient | null {
  try {
    return getSupabaseAdmin(overrideClient);
  } catch {
    return null;
  }
}

function isFallbackableDbError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message ?? '') : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    /does not exist|schema cache|Could not find the table|fetch failed|Missing required environment variable/i.test(
      message
    )
  );
}

function checkMemoryLockout(compositeKey: string, nowMs: number): LockoutStatus {
  const existing = memoryLockouts.get(compositeKey);
  if (!existing) {
    return { locked: false, failedAttempts: 0, lockedUntil: null, retryAfterSeconds: 0 };
  }

  if (existing.lockedUntilMs && existing.lockedUntilMs > nowMs) {
    return {
      locked: true,
      failedAttempts: existing.failedAttempts,
      lockedUntil: new Date(existing.lockedUntilMs).toISOString(),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.lockedUntilMs - nowMs) / 1000)),
    };
  }

  return {
    locked: false,
    failedAttempts: existing.failedAttempts,
    lockedUntil: null,
    retryAfterSeconds: 0,
  };
}

function recordMemoryFailedAttempt(
  scope: LockoutScope,
  compositeKey: string,
  nowMs: number
): LockoutStatus {
  const existing = memoryLockouts.get(compositeKey);
  const failedAttempts = (existing?.failedAttempts ?? 0) + 1;
  const durationMs = computeLockoutDurationMs(scope, failedAttempts);
  const lockedUntilMs = durationMs > 0 ? nowMs + durationMs : null;

  memoryLockouts.set(compositeKey, {
    scope,
    subjectKey: compositeKey,
    failedAttempts,
    lockedUntilMs,
    lastFailedAtMs: nowMs,
  });

  return {
    locked: lockedUntilMs !== null && lockedUntilMs > nowMs,
    failedAttempts,
    lockedUntil: lockedUntilMs ? new Date(lockedUntilMs).toISOString() : null,
    retryAfterSeconds: lockedUntilMs ? Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)) : 0,
  };
}

/**
 * Checks whether a subject is currently locked out for the given scope.
 * Uses Supabase `auth_lockouts` with safe in-memory fallback when unmigrated/offline.
 */
export async function checkLockout(
  scope: LockoutScope,
  subjectKey: string,
  options?: { client?: SupabaseAdminClient; nowMs?: number }
): Promise<LockoutStatus> {
  const nowMs = options?.nowMs ?? Date.now();
  const compositeKey = buildCompositeSubjectKey(scope, subjectKey);
  const supabase = tryGetSupabaseAdmin(options?.client);

  if (!supabase) {
    return checkMemoryLockout(compositeKey, nowMs);
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('auth_lockouts')
      .select('failed_attempts, locked_until')
      .eq('subject_key', compositeKey)
      .maybeSingle();

    if (error) {
      if (isFallbackableDbError(error)) {
        return checkMemoryLockout(compositeKey, nowMs);
      }
      console.error('[SecurityLockout] checkLockout DB error:', error.message);
      return checkMemoryLockout(compositeKey, nowMs);
    }

    if (!data) {
      return { locked: false, failedAttempts: 0, lockedUntil: null, retryAfterSeconds: 0 };
    }

    const failedAttempts = Number(data.failed_attempts ?? 0);
    const lockedUntilIso = typeof data.locked_until === 'string' ? data.locked_until : null;
    const lockedUntilMs = lockedUntilIso ? Date.parse(lockedUntilIso) : NaN;

    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
      return {
        locked: true,
        failedAttempts,
        lockedUntil: new Date(lockedUntilMs).toISOString(),
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
      };
    }

    return {
      locked: false,
      failedAttempts,
      lockedUntil: null,
      retryAfterSeconds: 0,
    };
  } catch {
    return checkMemoryLockout(compositeKey, nowMs);
  }
}

/**
 * Records a failed authentication attempt and applies progressive lockout thresholds.
 */
export async function recordFailedAttempt(
  scope: LockoutScope,
  subjectKey: string,
  options?: { client?: SupabaseAdminClient; nowMs?: number }
): Promise<LockoutStatus> {
  const nowMs = options?.nowMs ?? Date.now();
  const compositeKey = buildCompositeSubjectKey(scope, subjectKey);
  const supabase = tryGetSupabaseAdmin(options?.client);

  if (!supabase) {
    return recordMemoryFailedAttempt(scope, compositeKey, nowMs);
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const { data: existing, error: selectErr } = await db
      .from('auth_lockouts')
      .select('failed_attempts, locked_until')
      .eq('subject_key', compositeKey)
      .maybeSingle();

    if (selectErr) {
      if (isFallbackableDbError(selectErr)) {
        return recordMemoryFailedAttempt(scope, compositeKey, nowMs);
      }
      console.error('[SecurityLockout] recordFailedAttempt select error:', selectErr.message);
      return recordMemoryFailedAttempt(scope, compositeKey, nowMs);
    }

    const failedAttempts = Number(existing?.failed_attempts ?? 0) + 1;
    const durationMs = computeLockoutDurationMs(scope, failedAttempts);
    const nowIso = new Date(nowMs).toISOString();
    const lockedUntilMs = durationMs > 0 ? nowMs + durationMs : null;
    const lockedUntilIso = lockedUntilMs ? new Date(lockedUntilMs).toISOString() : null;

    const { error: upsertErr } = await db.from('auth_lockouts').upsert(
      {
        scope,
        subject_key: compositeKey,
        failed_attempts: failedAttempts,
        locked_until: lockedUntilIso,
        last_failed_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'subject_key' }
    );

    if (upsertErr) {
      if (isFallbackableDbError(upsertErr)) {
        return recordMemoryFailedAttempt(scope, compositeKey, nowMs);
      }
      console.error('[SecurityLockout] recordFailedAttempt upsert error:', upsertErr.message);
      return recordMemoryFailedAttempt(scope, compositeKey, nowMs);
    }

    return {
      locked: lockedUntilMs !== null && lockedUntilMs > nowMs,
      failedAttempts,
      lockedUntil: lockedUntilIso,
      retryAfterSeconds: lockedUntilMs ? Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)) : 0,
    };
  } catch {
    return recordMemoryFailedAttempt(scope, compositeKey, nowMs);
  }
}

/**
 * Clears lockout counters after a successful authentication.
 */
export async function clearLockout(
  scope: LockoutScope,
  subjectKey: string,
  options?: { client?: SupabaseAdminClient }
): Promise<void> {
  const compositeKey = buildCompositeSubjectKey(scope, subjectKey);
  memoryLockouts.delete(compositeKey);

  const supabase = tryGetSupabaseAdmin(options?.client);
  if (!supabase) return;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from('auth_lockouts').delete().eq('subject_key', compositeKey);
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Writes a structured, secret-free audit log entry into `security_audit_logs`.
 * Never throws so authentication/API paths do not crash if audit table is unmigrated.
 */
export async function writeSecurityAuditLog(
  input: AuditLogInput,
  options?: { client?: SupabaseAdminClient }
): Promise<void> {
  const supabase = tryGetSupabaseAdmin(options?.client);
  if (!supabase) return;

  const payload = {
    actor_type: input.actorType,
    actor_id: input.actorId ?? null,
    merchant_id: input.merchantId ?? null,
    action: input.action,
    severity: input.severity ?? 'info',
    ip_hash: input.ipHash ?? null,
    ua_hash: input.uaHash ?? null,
    details: sanitizeAuditDetails(input.details),
  };

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from('security_audit_logs').insert(payload);
    if (error && !isFallbackableDbError(error)) {
      console.error('[SecurityAudit] insert failed:', error.message);
    }
  } catch {
    // Never fail caller on audit write error
  }
}

export function resetMemoryLockoutsForTests(): void {
  memoryLockouts.clear();
}
