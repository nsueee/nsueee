// Free-tier Cloudflare Workers KV Q&A cache + live approved preset manifest.
// Ask #1 -> Gemini runs, saves count=1 (pending) with smart TTL (14d changing / 90d evergreen).
// Ask #2 -> Gemini runs, saves clean answer + scrubbed question in KV (14d / 90d) for both
//           instant reuse (Ask #3+: 0 Gemini calls, 0 KV writes) and main-admin approval.
// Approved via Admin Dashboard (4 main-admin emails only) -> saved atomically to GitHub
//           `workers/chat-bot/presets/cms-custom-presets.json` AND `approved:manifest:v1` in KV
//           so nsueee-chat answers it immediately with 0 Gemini calls.
// Bump CACHE_VERSION whenever knowledge files change significantly to invalidate temporary entries.

import {
  analyzeQuery,
  extractCourseCodes,
  normalizeTextForMatch,
  type ChatHistoryTurn,
  type NormalizedQuery
} from './normalize.ts';
import type { SanitizeStats } from './allowlist.ts';
import { stripPersonalInfoForReport } from './reports.ts';

export const CACHE_VERSION = 'v1';
export const CACHE_KEY_PREFIX = `qa:${CACHE_VERSION}:`;
export const APPROVED_MANIFEST_KEY = 'approved:manifest:v1';
export const APPROVED_MANIFEST_CACHE_MS = 60_000;

export const CACHE_SHORT_TTL_SECONDS = 14 * 24 * 60 * 60; // 14 days (dates, fees, advising, notices)
export const CACHE_EVERGREEN_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days (general evergreen Q&As)
export const CACHE_MIN_PROMOTE_COUNT = 2;
export const MIN_CACHE_QUESTION_CHARS = 8;
export const MAX_CACHE_QUESTION_CHARS = 260;
export const MIN_CACHE_TOKENS = 3;
export const MAX_CACHE_TOKENS = 32;
export const MIN_CACHED_REPLY_CHARS = 25;
export const MAX_CACHED_REPLY_CHARS = 1800;

export type CacheExpiryKind = 'short' | 'evergreen';

export interface MinimalCacheKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface CacheRecord {
  v: 1;
  status: 'pending' | 'cached';
  count: number;
  lang: 'en' | 'bn';
  expiryKind: CacheExpiryKind;
  question?: string;
  firstSeenAt: string;
  cachedAt?: string;
  expiresAt?: string;
  reply?: string;
  model?: string;
}

export interface ApprovedQaEntry {
  id: string;
  lang: 'en' | 'bn';
  topic: string;
  variants: string[];
  answer: string;
  sourceLabel: string;
  sourceUrl: string;
  lastVerified: string;
  expiry: string | null;
}

export interface ApprovedManifest {
  v: 1;
  updatedAt: string;
  entries: ApprovedQaEntry[];
}

export type CacheEligibility =
  | { eligible: true; analysis: NormalizedQuery; lang: 'en' | 'bn'; expiryKind: CacheExpiryKind }
  | { eligible: false; reason: string };

const NON_LATIN_SCRIPT_RE = /[\u0980-\u09FF\u0900-\u097F]/;

const PERSONAL_PHRASING_RE =
  /\b(?:my\s+(?:\w+\s+)?(?:id|cgpa|gpa|grade|grades|result|results|marks?|score|phone|number|email|address|password|account|section|advisor|transcript|bill|dues|waiver|scholarship|name|probation|status)|amar\s+(?:\w+\s+)?(?:id|cgpa|gpa|grade|grades|result|results|marks?|score|phone|number|email|address|password|account|section|advisor|transcript|bill|dues|waiver|scholarship|name|naam|probation|status))\b/i;

const TIME_SENSITIVE_RE =
  /\b(?:today|tonight|tomorrow|yesterday|this\s+(?:week|month|morning|afternoon|evening)|right\s+now|currently|ajke|kalke|gotokal|ekhon|latest|ongoing|upcoming|live\s+now)\b/i;

const SHORT_EXPIRY_TOPIC_RE =
  /\b(?:202\d|2030|spring|summer|fall|phase|deadline|deadlines|schedule|date|dates|tarikh|exam|exams|midterm|final|advising|registration|fee|fees|tuition|taka|bdt|cost|waiver|scholarship|notice|notices|circular|memo|calendar|convocation|holiday|holidays|chair|chairman|room|rooms|hours|slot|slots|drop|submission|kobe|kokhon|koto)\b/i;

const UNCACHEABLE_REPLY_PATTERNS: ReadonlyArray<RegExp> = [
  /could not generate an answer/i,
  /temporarily busy/i,
  /free ai limit/i,
  /try again later/i,
  /please rephrase/i,
  /unable to (?:verify|confirm|answer|find)/i,
  /\bi\s+(?:don'?t|do\s+not)\s+(?:know|have)\b/i,
  /\bcannot\s+(?:verify|confirm|answer)\b/i,
  /\bdon'?t\s+share\s+personal/i,
  /\bdo\s+not\s+share\s+personal/i
];

export function classifyCacheExpiry(rawMessage: string, analysis: NormalizedQuery): CacheExpiryKind {
  if (
    analysis.years.length > 0 ||
    analysis.semesters.length > 0 ||
    analysis.phases.length > 0 ||
    SHORT_EXPIRY_TOPIC_RE.test(rawMessage) ||
    SHORT_EXPIRY_TOPIC_RE.test(analysis.normalized)
  ) {
    return 'short';
  }
  return 'evergreen';
}

export function ttlSecondsForKind(kind: CacheExpiryKind): number {
  return kind === 'evergreen' ? CACHE_EVERGREEN_TTL_SECONDS : CACHE_SHORT_TTL_SECONDS;
}

export function checkCacheEligibility(
  rawMessage: string,
  history: ChatHistoryTurn[]
): CacheEligibility {
  if (history.length > 0) {
    return { eligible: false, reason: 'has_history' };
  }
  const trimmed = rawMessage.trim();
  if (trimmed.length < MIN_CACHE_QUESTION_CHARS || trimmed.length > MAX_CACHE_QUESTION_CHARS) {
    return { eligible: false, reason: 'length_out_of_range' };
  }
  if (NON_LATIN_SCRIPT_RE.test(trimmed)) {
    return { eligible: false, reason: 'non_latin_script' };
  }

  const analysis = analyzeQuery(trimmed, history);
  if (analysis.hasPrivacySignal) {
    return { eligible: false, reason: 'privacy_signal' };
  }
  if (analysis.isPromptInjection) {
    return { eligible: false, reason: 'prompt_injection' };
  }
  if (analysis.isFollowUp) {
    return { eligible: false, reason: 'follow_up' };
  }
  if (analysis.hasExtraConditions) {
    return { eligible: false, reason: 'personal_condition' };
  }
  if (PERSONAL_PHRASING_RE.test(trimmed) || PERSONAL_PHRASING_RE.test(analysis.normalized)) {
    return { eligible: false, reason: 'personal_phrasing' };
  }
  if (TIME_SENSITIVE_RE.test(trimmed) || TIME_SENSITIVE_RE.test(analysis.normalized)) {
    return { eligible: false, reason: 'time_sensitive' };
  }
  if (analysis.tokens.length < MIN_CACHE_TOKENS || analysis.tokens.length > MAX_CACHE_TOKENS) {
    return { eligible: false, reason: 'token_count' };
  }
  if (!analysis.normalized) {
    return { eligible: false, reason: 'empty_normalized' };
  }

  return {
    eligible: true,
    analysis,
    lang: analysis.isBanglish ? 'bn' : 'en',
    expiryKind: classifyCacheExpiry(trimmed, analysis)
  };
}

export async function makeCacheKey(analysis: NormalizedQuery, lang: 'en' | 'bn'): Promise<string> {
  const negFlag = analysis.hasNegation ? '1' : '0';
  const payload = `${CACHE_VERSION}|${lang}|neg:${negFlag}|${analysis.normalized}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const hex = [...new Uint8Array(digest).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${CACHE_KEY_PREFIX}${lang}:${hex}`;
}

export function isCacheableReply(reply: string, stats: SanitizeStats): boolean {
  const trimmed = reply.trim();
  if (trimmed.length < MIN_CACHED_REPLY_CHARS || trimmed.length > MAX_CACHED_REPLY_CHARS) {
    return false;
  }
  // Never cache replies where Gemini tried to output unverified URLs, emails, or times.
  if (stats.strippedUrls.length > 0 || stats.strippedEmails.length > 0 || stats.flaggedTimes.length > 0) {
    return false;
  }
  if (UNCACHEABLE_REPLY_PATTERNS.some((re) => re.test(trimmed))) {
    return false;
  }
  return true;
}

export function formatDhakaDate(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(ms));
}

export function isCacheRecordFresh(record: CacheRecord, nowMs: number = Date.now()): boolean {
  if (record.v !== 1 || record.status !== 'cached' || !record.reply) {
    return false;
  }
  if (!record.expiresAt) return true;
  return formatDhakaDate(nowMs) <= record.expiresAt;
}

export async function readCacheRecord(
  kv: MinimalCacheKV,
  key: string
): Promise<{ record: CacheRecord | null; error: boolean }> {
  try {
    const raw = await kv.get(key);
    if (!raw) return { record: null, error: false };
    const parsed = JSON.parse(raw) as Partial<CacheRecord>;
    if (parsed.v !== 1 || (parsed.status !== 'pending' && parsed.status !== 'cached')) {
      return { record: null, error: false };
    }
    if (typeof parsed.count !== 'number' || !Number.isFinite(parsed.count) || parsed.count < 1) {
      return { record: null, error: false };
    }
    if (parsed.lang !== 'en' && parsed.lang !== 'bn') {
      return { record: null, error: false };
    }
    if (typeof parsed.firstSeenAt !== 'string') {
      return { record: null, error: false };
    }
    const expiryKind: CacheExpiryKind = parsed.expiryKind === 'evergreen' ? 'evergreen' : 'short';
    return { record: { ...(parsed as CacheRecord), expiryKind }, error: false };
  } catch {
    return { record: null, error: true };
  }
}

export type CacheWriteOutcome = 'saved_pending' | 'promoted_cached' | 'skipped' | 'error';

export async function recordAnswerForCache(
  kv: MinimalCacheKV,
  key: string,
  lang: 'en' | 'bn',
  expiryKind: CacheExpiryKind,
  scrubbedQuestion: string,
  existing: CacheRecord | null,
  reply: string,
  model: string,
  nowMs: number = Date.now()
): Promise<CacheWriteOutcome> {
  // Never overwrite an already-fresh cached entry (saves free KV daily writes).
  if (existing && isCacheRecordFresh(existing, nowMs)) {
    return 'skipped';
  }

  const safeQuestion = stripPersonalInfoForReport(scrubbedQuestion).slice(0, MAX_CACHE_QUESTION_CHARS);
  const ttl = ttlSecondsForKind(expiryKind);
  const nowIso = new Date(nowMs).toISOString();
  const nextCount = existing && existing.status === 'pending' ? existing.count + 1 : 1;

  try {
    if (nextCount >= CACHE_MIN_PROMOTE_COUNT) {
      const expiresAt = formatDhakaDate(nowMs + ttl * 1000);
      const promoted: CacheRecord = {
        v: 1,
        status: 'cached',
        count: nextCount,
        lang,
        expiryKind,
        question: safeQuestion || existing?.question,
        firstSeenAt: existing?.firstSeenAt ?? nowIso,
        cachedAt: nowIso,
        expiresAt,
        reply,
        model
      };
      await kv.put(key, JSON.stringify(promoted), { expirationTtl: ttl });
      return 'promoted_cached';
    }

    const pending: CacheRecord = {
      v: 1,
      status: 'pending',
      count: 1,
      lang,
      expiryKind,
      question: safeQuestion,
      firstSeenAt: nowIso
    };
    await kv.put(key, JSON.stringify(pending), { expirationTtl: ttl });
    return 'saved_pending';
  } catch {
    return 'error';
  }
}

// Per-isolate 60s cache of the live admin-approved Q&A manifest (keeps KV reads tiny).
let cachedManifest: { data: ApprovedManifest; loadedAt: number; kvRef: MinimalCacheKV } | null = null;

export function clearApprovedManifestMemo(): void {
  cachedManifest = null;
}

export async function readApprovedManifest(
  kv: MinimalCacheKV,
  nowMs: number = Date.now()
): Promise<ApprovedManifest | null> {
  if (
    cachedManifest &&
    cachedManifest.kvRef === kv &&
    nowMs - cachedManifest.loadedAt < APPROVED_MANIFEST_CACHE_MS
  ) {
    return cachedManifest.data;
  }
  try {
    const raw = await kv.get(APPROVED_MANIFEST_KEY);
    if (!raw) {
      const empty: ApprovedManifest = { v: 1, updatedAt: '', entries: [] };
      cachedManifest = { data: empty, loadedAt: nowMs, kvRef: kv };
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<ApprovedManifest>;
    if (parsed.v !== 1 || !Array.isArray(parsed.entries)) {
      return null;
    }
    const manifest: ApprovedManifest = {
      v: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      entries: parsed.entries.filter(
        (e): e is ApprovedQaEntry =>
          Boolean(e) &&
          typeof e.id === 'string' &&
          typeof e.answer === 'string' &&
          Array.isArray(e.variants) &&
          e.variants.length > 0
      )
    };
    cachedManifest = { data: manifest, loadedAt: nowMs, kvRef: kv };
    return manifest;
  } catch {
    return null;
  }
}

function sameCodeSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((c) => setB.has(c));
}

export function matchApprovedManifest(
  rawMessage: string,
  history: ChatHistoryTurn[],
  manifest: ApprovedManifest | null,
  nowMs: number = Date.now()
): ApprovedQaEntry | null {
  if (!manifest || manifest.entries.length === 0 || history.length > 0) return null;
  const trimmed = rawMessage.trim();
  if (!trimmed || NON_LATIN_SCRIPT_RE.test(trimmed)) return null;

  const query = analyzeQuery(trimmed, history);
  if (query.hasPrivacySignal || query.isPromptInjection || query.isFollowUp || query.hasExtraConditions) {
    return null;
  }
  if (!query.normalized) return null;
  const today = formatDhakaDate(nowMs);

  for (const entry of manifest.entries) {
    if (entry.expiry && today > entry.expiry) continue;
    for (const variant of entry.variants) {
      if (typeof variant !== 'string' || !variant.trim()) continue;
      const vNorm = normalizeTextForMatch(variant);
      if (!vNorm || vNorm !== query.normalized) continue;
      const vAnalysis = analyzeQuery(variant, []);
      if (vAnalysis.hasNegation !== query.hasNegation) continue;
      if (!sameCodeSet(extractCourseCodes(variant), query.courseCodes)) continue;
      return entry;
    }
  }
  return null;
}
