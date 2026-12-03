import { getSupabaseAdmin, type SupabaseAdminClient } from '@/lib/supabase/server';

export const MASTER_CHALLENGE_TTL_SECONDS = 120;

export interface CreateMasterChallengeInput {
  id: string;
  nonceHash: string;
  questionIndex: number;
  ipHash: string;
  uaHash: string;
  expiresAtIso: string;
}

export interface ConsumedMasterChallenge {
  id: string;
  questionIndex: number;
  ipHash: string | null;
}

interface MemoryChallengeRecord {
  id: string;
  nonceHash: string;
  questionIndex: number;
  ipHash: string;
  uaHash: string;
  expiresAtMs: number;
  usedAtMs: number | null;
}

const memoryChallenges = new Map<string, MemoryChallengeRecord>();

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

function pruneMemoryChallenges(nowMs: number): void {
  if (memoryChallenges.size < 200) return;
  for (const [key, item] of memoryChallenges.entries()) {
    if (item.expiresAtMs <= nowMs || item.usedAtMs !== null) {
      memoryChallenges.delete(key);
    }
  }
}

export async function storeMasterChallenge(
  input: CreateMasterChallengeInput,
  options?: { client?: SupabaseAdminClient; nowMs?: number }
): Promise<void> {
  const nowMs = options?.nowMs ?? Date.now();
  const supabase = tryGetSupabaseAdmin(options?.client);

  const saveMemory = () => {
    pruneMemoryChallenges(nowMs);
    memoryChallenges.set(input.id, {
      id: input.id,
      nonceHash: input.nonceHash,
      questionIndex: input.questionIndex,
      ipHash: input.ipHash,
      uaHash: input.uaHash,
      expiresAtMs: Date.parse(input.expiresAtIso),
      usedAtMs: null,
    });
  };

  if (!supabase) {
    saveMemory();
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from('master_auth_challenges').insert({
      id: input.id,
      nonce_hash: input.nonceHash,
      question_index: input.questionIndex,
      ip_hash: input.ipHash,
      ua_hash: input.uaHash,
      expires_at: input.expiresAtIso,
    });

    if (error) {
      if (isFallbackableDbError(error)) {
        saveMemory();
        return;
      }
      throw new Error(`[MasterChallenges] Failed to store challenge: ${error.message}`);
    }
  } catch (err) {
    if (isFallbackableDbError(err)) {
      saveMemory();
      return;
    }
    throw err;
  }
}

/**
 * Atomically consumes a single-use 3FA challenge (anti-replay + TTL enforcement).
 * Returns null if not found, already used, expired, or nonce mismatch.
 */
export async function consumeMasterChallenge(
  challengeId: string,
  nonceHash: string,
  options?: { client?: SupabaseAdminClient; nowMs?: number }
): Promise<ConsumedMasterChallenge | null> {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const supabase = tryGetSupabaseAdmin(options?.client);

  const consumeMemory = (): ConsumedMasterChallenge | null => {
    const entry = memoryChallenges.get(challengeId);
    if (!entry) return null;
    if (entry.usedAtMs !== null) return null;
    if (entry.expiresAtMs <= nowMs) {
      memoryChallenges.delete(challengeId);
      return null;
    }
    if (entry.nonceHash !== nonceHash) return null;
    entry.usedAtMs = nowMs;
    return {
      id: entry.id,
      questionIndex: entry.questionIndex,
      ipHash: entry.ipHash,
    };
  };

  if (!supabase) {
    return consumeMemory();
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from('master_auth_challenges')
      .update({ used_at: nowIso })
      .eq('id', challengeId)
      .eq('nonce_hash', nonceHash)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .select('id, question_index, ip_hash')
      .maybeSingle();

    if (error) {
      if (isFallbackableDbError(error)) {
        return consumeMemory();
      }
      console.error('[MasterChallenges] consume error:', error.message);
      return null;
    }

    if (!data) {
      return null;
    }

    return {
      id: String(data.id),
      questionIndex: Number(data.question_index),
      ipHash: typeof data.ip_hash === 'string' ? data.ip_hash : null,
    };
  } catch (err) {
    if (isFallbackableDbError(err)) {
      return consumeMemory();
    }
    return null;
  }
}

export function resetMemoryChallengesForTests(): void {
  memoryChallenges.clear();
}
