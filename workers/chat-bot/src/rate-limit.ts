// Two-tier in-memory rate limiter for campus Wi-Fi friendliness + free Gemini quota protection.
// Pure TypeScript (zero external deps, zero KV writes, $0 permanently).
//
// Tier 1 (local / free answers — small talk, moderation, creator, faculty, conflicts, intent engine, presets, cache):
//   - Per session: 750 ms cooldown, 30 / min
//   - Per IP flood backstop: 120 / min (protects Worker from bots while allowing dozens of students on shared Wi-Fi)
//   - Distress check ALWAYS runs before Tier 1 and Tier 2.
//
// Tier 2 (Gemini AI calls ONLY):
//   - Per session: 2,500 ms cooldown, 6 / min
//   - Per IP: 10 / min (prevents faking random sessionIds from one IP to drain quota)
//   - Global: 12 / min (protects free-tier Gemini RPM)

export interface LocalLimitConfig {
  sessionCooldownMs: number;
  perSessionPerMin: number;
  perIpBackstopPerMin: number;
}

export interface GeminiLimitConfig {
  sessionCooldownMs: number;
  perSessionPerMin: number;
  perIpPerMin: number;
  globalPerMin: number;
}

export const DEFAULT_LOCAL_LIMITS: LocalLimitConfig = {
  sessionCooldownMs: 750,
  perSessionPerMin: 30,
  perIpBackstopPerMin: 120
};

export const DEFAULT_GEMINI_LIMITS: GeminiLimitConfig = {
  sessionCooldownMs: 2500,
  perSessionPerMin: 6,
  perIpPerMin: 10,
  globalPerMin: 12
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSec: number; reason: string };

export class TwoTierRateLimiter {
  private localSessionWindows = new Map<string, number[]>();
  private localSessionLastSeen = new Map<string, number>();
  private localIpWindows = new Map<string, number[]>();

  private geminiSessionWindows = new Map<string, number[]>();
  private geminiSessionLastSeen = new Map<string, number>();
  private geminiIpWindows = new Map<string, number[]>();
  private geminiGlobalWindow: number[] = [];

  private pruneMap(map: Map<string, number[]>, lastSeen: Map<string, number> | null, cutoff: number): void {
    if (map.size <= 500) return;
    for (const [k, list] of map.entries()) {
      const pruned = list.filter((t) => t > cutoff);
      if (pruned.length === 0) {
        map.delete(k);
        if (lastSeen) lastSeen.delete(k);
      } else {
        map.set(k, pruned);
      }
    }
  }

  checkLocal(
    sessionKey: string,
    ipHash: string,
    nowMs: number,
    cfg: LocalLimitConfig = DEFAULT_LOCAL_LIMITS
  ): RateLimitDecision {
    const cutoff = nowMs - 60_000;
    this.pruneMap(this.localSessionWindows, this.localSessionLastSeen, cutoff);
    this.pruneMap(this.localIpWindows, null, cutoff);

    const last = this.localSessionLastSeen.get(sessionKey) || 0;
    if (last && nowMs - last < cfg.sessionCooldownMs) {
      const waitMs = cfg.sessionCooldownMs - (nowMs - last);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)), reason: 'local_cooldown' };
    }

    const sList = (this.localSessionWindows.get(sessionKey) || []).filter((t) => t > cutoff);
    if (sList.length >= cfg.perSessionPerMin) {
      const oldest = sList[0];
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'local_session_minute' };
    }

    const ipList = (this.localIpWindows.get(ipHash) || []).filter((t) => t > cutoff);
    if (ipList.length >= cfg.perIpBackstopPerMin) {
      const oldest = ipList[0];
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'local_ip_backstop' };
    }

    sList.push(nowMs);
    ipList.push(nowMs);
    this.localSessionWindows.set(sessionKey, sList);
    this.localSessionLastSeen.set(sessionKey, nowMs);
    this.localIpWindows.set(ipHash, ipList);
    return { allowed: true };
  }

  checkGemini(
    sessionKey: string,
    ipHash: string,
    nowMs: number,
    cfg: GeminiLimitConfig = DEFAULT_GEMINI_LIMITS
  ): RateLimitDecision {
    const cutoff = nowMs - 60_000;
    this.pruneMap(this.geminiSessionWindows, this.geminiSessionLastSeen, cutoff);
    this.pruneMap(this.geminiIpWindows, null, cutoff);

    const last = this.geminiSessionLastSeen.get(sessionKey) || 0;
    if (last && nowMs - last < cfg.sessionCooldownMs) {
      const waitMs = cfg.sessionCooldownMs - (nowMs - last);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)), reason: 'gemini_cooldown' };
    }

    const sList = (this.geminiSessionWindows.get(sessionKey) || []).filter((t) => t > cutoff);
    if (sList.length >= cfg.perSessionPerMin) {
      const oldest = sList[0];
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'gemini_session_minute' };
    }

    const ipList = (this.geminiIpWindows.get(ipHash) || []).filter((t) => t > cutoff);
    if (ipList.length >= cfg.perIpPerMin) {
      const oldest = ipList[0];
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'gemini_ip_minute' };
    }

    this.geminiGlobalWindow = this.geminiGlobalWindow.filter((t) => t > cutoff);
    if (this.geminiGlobalWindow.length >= cfg.globalPerMin) {
      const oldest = this.geminiGlobalWindow[0];
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'gemini_global_minute' };
    }

    sList.push(nowMs);
    ipList.push(nowMs);
    this.geminiSessionWindows.set(sessionKey, sList);
    this.geminiSessionLastSeen.set(sessionKey, nowMs);
    this.geminiIpWindows.set(ipHash, ipList);
    this.geminiGlobalWindow.push(nowMs);
    return { allowed: true };
  }
}

export function buildGeminiBusyReply(isBanglish: boolean): string {
  return isBanglish
    ? 'Ekhon AI uttor ektu busy ache. Doya kore ek minute por abar cheshta korun — ba nicher page link gulo theke tottho dekhun.'
    : 'AI answers are a little busy right now. Please try again in a minute, or browse the useful pages below.';
}
