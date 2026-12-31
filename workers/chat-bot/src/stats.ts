// Free-tier daily answer-source counter (counts only — ZERO question text, ZERO PII).
// Key format: stats:v1:YYYY-MM-DD (Asia/Dhaka), 90-day auto-expiry.
// Cloudflare Workers KV free-tier limits: 1,000 writes/day, 100,000 reads/day, 1,000 lists/day.

export const STATS_KEY_PREFIX = 'stats:v1:';
export const STATS_TTL_SECONDS = 90 * 24 * 60 * 60;

export type StatBucket = 'local' | 'cache' | 'gemini' | 'fallback';

export interface DailyStatsRecord {
  v: 1;
  date: string;
  local: number;
  cache: number;
  gemini: number;
  fallback: number;
}

interface MinimalStatsKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export async function recordDailyStat(
  kv: MinimalStatsKV | undefined,
  bucket: StatBucket,
  dateDhaka: string
): Promise<void> {
  if (!kv) return;
  const key = `${STATS_KEY_PREFIX}${dateDhaka}`;
  let record: DailyStatsRecord = {
    v: 1,
    date: dateDhaka,
    local: 0,
    cache: 0,
    gemini: 0,
    fallback: 0
  };
  try {
    const existing = await kv.get(key);
    if (existing) {
      const parsed = JSON.parse(existing) as Partial<DailyStatsRecord>;
      record.local = Number(parsed.local) || 0;
      record.cache = Number(parsed.cache) || 0;
      record.gemini = Number(parsed.gemini) || 0;
      record.fallback = Number(parsed.fallback) || 0;
    }
    record[bucket] += 1;
    await kv.put(key, JSON.stringify(record), { expirationTtl: STATS_TTL_SECONDS });
  } catch {
    // Best-effort counter: never break a student's chat response if KV hits a limit.
  }
}
