import doc01 from '../knowledge/01-site-guide.txt';
import doc02 from '../knowledge/02-courses-curriculum.txt';
import doc03 from '../knowledge/03-academic-extra.txt';
import doc04 from '../knowledge/04-code-of-conduct.txt';
import doc05 from '../knowledge/05-labs-extra.txt';
import doc06 from '../knowledge/06-calendar-2027.txt';
import doc07 from '../knowledge/07-chapters-extra.txt';
import doc08 from '../knowledge/08-banglish-glossary.txt';
import doc09 from '../knowledge/09-contacts.txt';
import doc10 from '../knowledge/10-grading-policy.txt';
import doc11 from '../knowledge/11-labs-site.txt';
import doc12 from '../knowledge/12-notices-events.txt';

import { indexKnowledgeDocs, selectKnowledge, type KnowledgeDoc } from './router';
import { buildFacultyKnowledgeDoc } from './faculty';
import { buildKnowledgeAllowlist } from './allowlist';
import { buildSystemInstruction, sanitizePlainTextReplyWithStats, type ChatTurn } from './prompt';
import { checkBadWordsOrInsult, checkDistress } from './moderation';
import { matchCreatorQuery } from './creator';
import { matchPersonFollowUp } from './person-followup';
import { analyzeQuery } from './normalize';
import { handleSmallTalk } from './smalltalk';
import { matchFacultyQuery } from './faculty';
import { getDhakaTodayIso, renderTemplate, resolveMandatoryConflict, type OutOfScopePayload, type PrivacyRefusalPayload } from './templates';
import { matchIntentEngine } from './intent-engine';
import { isPersonalMultiConditionDilemma } from './situational';
import { checkOffTopic } from './offtopic';
import { matchPreset, type PresetIndex } from './matcher';
import {
  REPORT_KEY_PREFIX,
  REPORT_TTL_SECONDS,
  makeReportKey,
  stripPersonalInfoForReport,
  verifyBearerToken,
  type StoredReport
} from './reports';
import {
  checkCacheEligibility,
  isCacheRecordFresh,
  isCacheableReply,
  makeCacheKey,
  matchApprovedManifest,
  readApprovedManifest,
  readCacheRecord,
  recordAnswerForCache,
  type CacheExpiryKind,
  type CacheRecord
} from './cache';
import { classifyAiReply, recordQuestionForReview } from './question-log';
import { recordDailyStat, type StatBucket } from './stats';
import {
  DEFAULT_GEMINI_LIMITS,
  DEFAULT_LOCAL_LIMITS,
  TwoTierRateLimiter,
  buildGeminiBusyReply
} from './rate-limit';
import presetIndexRaw from './generated/preset-index.json' with { type: 'json' };

interface MinimalKVNamespace {
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  get(key: string): Promise<string | null>;
  list(options?: { prefix?: string; limit?: number }): Promise<{ keys: Array<{ name: string }> }>;
}

export interface Env {
  ALLOWED_ORIGINS: string;
  GEMINI_MODEL: string;
  GEMINI_BACKUP_MODEL?: string;
  MAX_OUTPUT_TOKENS: string;
  MAX_INPUT_CHARS: string;
  MAX_CONTEXT_CHARS: string;
  RATE_LIMIT_PER_MIN: string;
  RATE_LIMIT_GLOBAL_PER_MIN: string;
  RATE_LIMIT_GEMINI_PER_IP_PER_MIN?: string;
  RATE_LIMIT_LOCAL_PER_SESSION_PER_MIN?: string;
  RATE_LIMIT_LOCAL_IP_BACKSTOP_PER_MIN?: string;
  LOCAL_COOLDOWN_MS?: string;
  COOLDOWN_MS: string;
  // Set privately via `npx wrangler secret put GEMINI_API_KEY` or Cloudflare Dashboard
  GEMINI_API_KEY: string;
  // Optional Phase 5 free-tier KV binding (30-day auto-deleted reported questions) & owner-only read secret
  REPORT_KV?: MinimalKVNamespace;
  REPORT_ADMIN_TOKEN?: string;
  // Optional free-tier KV binding for auto-caching repeated safe Gemini answers (2nd-ask promotion, 14-day TTL)
  CHAT_CACHE_KV?: MinimalKVNamespace;
}

const PRESET_INDEX = presetIndexRaw as unknown as PresetIndex;

const USEFUL_PAGE_LINKS = [
  { label: 'Course Map', url: '/courses/' },
  { label: 'Notices', url: '/notices/' },
  { label: 'Infos', url: '/infos/' },
  { label: 'CGPA Calc', url: '/calculator/' },
  { label: 'Events', url: '/events/' }
];

const FALLBACK_STARTERS = [
  'Can I retake a B+?',
  'EEE 498R internship credits?',
  'English hold deadline?'
];

// Read-only immutable knowledge index & URL/email allowlist built once per isolate cold start.
const KNOWLEDGE_DOCS: KnowledgeDoc[] = [
  { file: '01-site-guide.txt', content: doc01 },
  { file: '02-courses-curriculum.txt', content: doc02 },
  { file: '03-academic-extra.txt', content: doc03 },
  { file: '04-code-of-conduct.txt', content: doc04 },
  { file: '05-labs-extra.txt', content: doc05 },
  { file: '06-calendar-2027.txt', content: doc06 },
  { file: '07-chapters-extra.txt', content: doc07 },
  { file: '08-banglish-glossary.txt', content: doc08 },
  { file: '09-contacts.txt', content: doc09 },
  { file: '10-grading-policy.txt', content: doc10 },
  { file: '11-labs-site.txt', content: doc11 },
  { file: '12-notices-events.txt', content: doc12 },
  { file: '13-ece-faculty.txt', content: buildFacultyKnowledgeDoc() }
];
const KNOWLEDGE_INDEX = indexKnowledgeDocs(KNOWLEDGE_DOCS);
const KNOWLEDGE_ALLOWLIST = buildKnowledgeAllowlist(KNOWLEDGE_DOCS);

const MAX_BODY_BYTES = 6 * 1024;
const MAX_HISTORY_TURNS = 4;
const MAX_HISTORY_CHARS = 400;
const GEMINI_TIMEOUT_MS = 20_000;

// Ephemeral per-isolate salt (initialized lazily inside fetch — Cloudflare forbids random values in global scope).
let isolateSalt: string | null = null;
const IP_WINDOWS = new Map<string, number[]>();
const IP_LAST_SEEN = new Map<string, number>();
let GLOBAL_WINDOW: number[] = [];
const CHAT_RATE_LIMITER = new TwoTierRateLimiter();

function getIsolateSalt(): string {
  if (!isolateSalt) {
    isolateSalt = crypto.randomUUID();
  }
  return isolateSalt;
}

function parseAllowedOrigins(raw: string): Set<string> {
  return new Set(
    (raw || '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, '').toLowerCase())
      .filter(Boolean)
  );
}

function getPositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function corsHeaders(origin: string | null, allowed: Set<string>): HeadersInit {
  const headers: Record<string, string> = {
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  };
  if (origin && allowed.has(origin.toLowerCase())) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  origin: string | null,
  allowed: Set<string>,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin, allowed),
      ...extraHeaders
    }
  });
}

async function readBoundedText(request: Request, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false; status: number }> {
  const cl = Number.parseInt(request.headers.get('content-length') || '', 10);
  if (Number.isFinite(cl) && cl > maxBytes) {
    return { ok: false, status: 413 };
  }
  if (!request.body) {
    return { ok: false, status: 400 };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

async function hashClientIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(`${getIsolateSalt()}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function checkAndRecordRateLimit(
  ipHash: string,
  nowMs: number,
  perIpLimit: number,
  globalLimit: number,
  cooldownMs: number
): { allowed: true } | { allowed: false; retryAfterSec: number; reason: string } {
  const cutoff = nowMs - 60_000;

  // Periodic cleanup to keep isolate memory tiny
  if (IP_WINDOWS.size > 500) {
    for (const [k, list] of IP_WINDOWS.entries()) {
      const pruned = list.filter((t) => t > cutoff);
      if (pruned.length === 0) {
        IP_WINDOWS.delete(k);
        IP_LAST_SEEN.delete(k);
      } else {
        IP_WINDOWS.set(k, pruned);
      }
    }
  }

  const last = IP_LAST_SEEN.get(ipHash) || 0;
  if (last && nowMs - last < cooldownMs) {
    const waitMs = cooldownMs - (nowMs - last);
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)), reason: 'cooldown' };
  }

  const ipList = (IP_WINDOWS.get(ipHash) || []).filter((t) => t > cutoff);
  if (ipList.length >= perIpLimit) {
    const oldest = ipList[0];
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'ip_minute' };
  }

  GLOBAL_WINDOW = GLOBAL_WINDOW.filter((t) => t > cutoff);
  if (GLOBAL_WINDOW.length >= globalLimit) {
    const oldest = GLOBAL_WINDOW[0];
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)), reason: 'global_minute' };
  }

  ipList.push(nowMs);
  IP_WINDOWS.set(ipHash, ipList);
  IP_LAST_SEEN.set(ipHash, nowMs);
  GLOBAL_WINDOW.push(nowMs);
  return { allowed: true };
}

function normalizeHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  for (const item of raw.slice(-MAX_HISTORY_TURNS)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const text = (item as { text?: unknown }).text;
    if ((role !== 'user' && role !== 'model') || typeof text !== 'string') continue;
    const cleaned = text.trim().slice(0, MAX_HISTORY_CHARS);
    if (!cleaned) continue;
    turns.push({ role, text: cleaned });
  }
  return turns;
}

function hasLikelyPersonalInfo(text: string): boolean {
  // NSU-style 7–10 digit student IDs (plain or spaced/hyphenated), email addresses, or BD mobile numbers
  return (
    /\b\d{7,10}\b/.test(text) ||
    /\b\d{3}[\s-]\d{4}[\s-]\d{3}\b/.test(text) ||
    /\b(?:\+?880|0)1[3-9]\d{8}\b/.test(text.replace(/[\s-]/g, '')) ||
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)
  );
}

function extractGeminiText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return '';
  const content = (candidates[0] as { content?: unknown }).content;
  if (!content || typeof content !== 'object') return '';
  const parts = (content as { parts?: unknown }).parts;
  if (!Array.isArray(parts)) return '';
  // Join with '' (NOT '\n'): Gemini may split response parts mid-word or mid-email.
  // Skip internal thought parts if a model ever emits them.
  const texts = parts
    .filter((p) => p && typeof p === 'object' && (p as { thought?: unknown }).thought !== true)
    .map((p) => (p as { text?: unknown }).text)
    .filter((t): t is string => typeof t === 'string');
  return texts.join('').trim();
}

function logEvent(data: Record<string, unknown>): void {
  console.log(JSON.stringify(data));
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx?: { waitUntil(promise: Promise<unknown>): void }
  ): Promise<Response> {
    const startMs = Date.now();
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
    const reportsEnabled = Boolean(env.REPORT_KV);
    const cacheEnabled = Boolean(env.CHAT_CACHE_KV);

    if (url.pathname === '/health' && request.method === 'GET') {
      return new Response(JSON.stringify({ ok: true, service: 'nsueee-chat', reportsEnabled, cacheEnabled }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }

    if (url.pathname === '/api/reports' && request.method === 'GET') {
      if (!env.REPORT_KV) {
        return jsonResponse({ error: 'Report storage is not configured yet.', code: 'not_configured' }, 503, origin, allowedOrigins);
      }
      const authorized = await verifyBearerToken(request.headers.get('Authorization'), env.REPORT_ADMIN_TOKEN);
      if (!authorized) {
        return jsonResponse({ error: 'Unauthorized.' }, 401, origin, allowedOrigins);
      }
      const listed = await env.REPORT_KV.list({ prefix: REPORT_KEY_PREFIX, limit: 100 });
      const reports: Array<{ key: string; data: StoredReport | null }> = [];
      for (const k of listed.keys.slice(-100).reverse()) {
        const raw = await env.REPORT_KV.get(k.name);
        let parsedReport: StoredReport | null = null;
        if (raw) {
          try {
            parsedReport = JSON.parse(raw) as StoredReport;
          } catch {
            parsedReport = null;
          }
        }
        reports.push({ key: k.name, data: parsedReport });
      }
      return jsonResponse({ count: reports.length, reports }, 200, origin, allowedOrigins);
    }

    if (url.pathname === '/api/report') {
      if (request.method === 'OPTIONS') {
        if (!origin || !allowedOrigins.has(origin.toLowerCase())) {
          return new Response(null, { status: 403 });
        }
        return new Response(null, { status: 204, headers: corsHeaders(origin, allowedOrigins) });
      }
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed.' }, 405, origin, allowedOrigins);
      }
      if (!origin || !allowedOrigins.has(origin.toLowerCase())) {
        return jsonResponse({ error: 'Origin not allowed.' }, 403, null, allowedOrigins);
      }
      if (!(request.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
        return jsonResponse({ error: 'Send JSON with Content-Type: application/json.' }, 415, origin, allowedOrigins);
      }
      if (!env.REPORT_KV) {
        return jsonResponse(
          { error: 'Reporting is not turned on yet.', code: 'not_configured' },
          503,
          origin,
          allowedOrigins
        );
      }
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const ipHash = await hashClientIp(ip);
      const rate = checkAndRecordRateLimit(
        `rep:${ipHash}`,
        Date.now(),
        getPositiveInt(env.RATE_LIMIT_PER_MIN, 6),
        getPositiveInt(env.RATE_LIMIT_GLOBAL_PER_MIN, 12),
        getPositiveInt(env.COOLDOWN_MS, 2500)
      );
      if (!rate.allowed) {
        return jsonResponse(
          { error: 'Please wait a moment before sending another report.', code: 'busy' },
          429,
          origin,
          allowedOrigins,
          { 'Retry-After': String(rate.retryAfterSec) }
        );
      }
      const repBody = await readBoundedText(request, 2048);
      if (!repBody.ok) {
        return jsonResponse({ error: 'Report payload is too large or empty.' }, repBody.status, origin, allowedOrigins);
      }
      let repParsed: { question?: unknown; matchedId?: unknown; source?: unknown; reason?: unknown };
      try {
        repParsed = JSON.parse(repBody.text) as typeof repParsed;
      } catch {
        return jsonResponse({ error: 'Invalid JSON report.' }, 400, origin, allowedOrigins);
      }
      const rawQ = typeof repParsed.question === 'string' ? repParsed.question.trim() : '';
      const safeQ = stripPersonalInfoForReport(rawQ);
      if (!safeQ) {
        return jsonResponse({ error: 'No question provided.' }, 400, origin, allowedOrigins);
      }
      const stored: StoredReport = {
        ts: new Date().toISOString(),
        question: safeQ,
        matchedId: typeof repParsed.matchedId === 'string' ? repParsed.matchedId.slice(0, 80) : null,
        source: typeof repParsed.source === 'string' ? repParsed.source.slice(0, 24) : 'unknown',
        reason: typeof repParsed.reason === 'string' ? repParsed.reason.slice(0, 80) : 'thumbs_down_report'
      };
      const key = makeReportKey();
      await env.REPORT_KV.put(key, JSON.stringify(stored), { expirationTtl: REPORT_TTL_SECONDS });
      logEvent({ event: 'report_saved', status: 200, source: stored.source });
      return jsonResponse({ ok: true }, 200, origin, allowedOrigins);
    }

    if (url.pathname !== '/api/chat') {
      return jsonResponse({ error: 'Not found.' }, 404, origin, allowedOrigins);
    }

    if (request.method === 'OPTIONS') {
      if (!origin || !allowedOrigins.has(origin.toLowerCase())) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin, allowedOrigins) });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, origin, allowedOrigins);
    }

    if (!origin || !allowedOrigins.has(origin.toLowerCase())) {
      logEvent({ event: 'chat_blocked_origin', status: 403 });
      return jsonResponse({ error: 'Origin not allowed.' }, 403, null, allowedOrigins);
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return jsonResponse({ error: 'Send JSON with Content-Type: application/json.' }, 415, origin, allowedOrigins);
    }

    const maxInputChars = getPositiveInt(env.MAX_INPUT_CHARS, 500);
    const maxOutputTokens = getPositiveInt(env.MAX_OUTPUT_TOKENS, 450);
    const maxContextChars = getPositiveInt(env.MAX_CONTEXT_CHARS, 20000);
    const perIpLimit = getPositiveInt(env.RATE_LIMIT_PER_MIN, 6);
    const globalLimit = getPositiveInt(env.RATE_LIMIT_GLOBAL_PER_MIN, 12);
    const cooldownMs = getPositiveInt(env.COOLDOWN_MS, 2500);
    const model = (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

    const bodyRead = await readBoundedText(request, MAX_BODY_BYTES);
    if (!bodyRead.ok) {
      return jsonResponse({ error: 'Message payload is too large or empty.' }, bodyRead.status, origin, allowedOrigins);
    }

    let parsed: { message?: unknown; history?: unknown; sessionId?: unknown };
    try {
      parsed = JSON.parse(bodyRead.text) as { message?: unknown; history?: unknown; sessionId?: unknown };
    } catch {
      return jsonResponse({ error: 'Invalid JSON message.' }, 400, origin, allowedOrigins);
    }

    const message = typeof parsed.message === 'string' ? parsed.message.trim() : '';
    if (!message) {
      return jsonResponse({ error: 'Please type a question first.' }, 400, origin, allowedOrigins);
    }
    if (message.length > maxInputChars) {
      return jsonResponse(
        { error: `Please keep your question under ${maxInputChars} characters.` },
        400,
        origin,
        allowedOrigins
      );
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipHash = await hashClientIp(ip);
    const history = normalizeHistory(parsed.history);
    const rawSessionId = typeof parsed.sessionId === 'string' ? parsed.sessionId.trim() : '';
    const hasValidSessionId = /^[a-z0-9-]{8,64}$/i.test(rawSessionId);
    const sessionKey = hasValidSessionId ? `sid:${rawSessionId}` : `ip:${ipHash}`;
    const moderationSessionKey = sessionKey;
    const todayDhaka = getDhakaTodayIso();
    const trackStat = (bucket: StatBucket): void => {
      if (!env.CHAT_CACHE_KV) return;
      const task = recordDailyStat(env.CHAT_CACHE_KV, bucket, todayDhaka).catch(() => {});
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(task);
    };

    // Check #1: Distress check (HIGHEST PRIORITY — NEVER blocked by any rate limit, never roasted).
    const distressHit = checkDistress(message);
    if (distressHit) {
      trackStat('local');
      logEvent({
        event: 'chat_distress',
        status: 200,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: distressHit.reply,
          source: 'smalltalk',
          matchedId: 'moderation:distress',
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Tier 1 rate limit (local / free answers — per sessionId so shared campus Wi-Fi never collides).
    const localRate = CHAT_RATE_LIMITER.checkLocal(sessionKey, ipHash, Date.now(), {
      sessionCooldownMs: getPositiveInt(env.LOCAL_COOLDOWN_MS, DEFAULT_LOCAL_LIMITS.sessionCooldownMs),
      perSessionPerMin: getPositiveInt(env.RATE_LIMIT_LOCAL_PER_SESSION_PER_MIN, DEFAULT_LOCAL_LIMITS.perSessionPerMin),
      perIpBackstopPerMin: getPositiveInt(env.RATE_LIMIT_LOCAL_IP_BACKSTOP_PER_MIN, DEFAULT_LOCAL_LIMITS.perIpBackstopPerMin)
    });
    if (!localRate.allowed) {
      logEvent({ event: 'chat_rate_limited', tier: 'local', reason: localRate.reason, status: 429 });
      return jsonResponse(
        {
          error: 'TIPOLI is a little busy right now. Please wait a second and try again, or browse Course Map, Notices, and Infos.',
          code: 'busy'
        },
        429,
        origin,
        allowedOrigins,
        { 'Retry-After': String(localRate.retryAfterSec) }
      );
    }

    // Check #2: Bad words / insults (predetermined roasts, zero Gemini call, never logs raw swear word).
    const modHit = checkBadWordsOrInsult(message, moderationSessionKey);
    if (modHit) {
      trackStat('local');
      logEvent({
        event: 'chat_moderation',
        status: 200,
        category: modHit.category,
        lang: modHit.lang,
        level: modHit.level,
        hadQuestion: modHit.hadQuestion,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: modHit.reply,
          source: 'smalltalk',
          matchedId: `moderation:${modHit.category}`,
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Check #3: Creator check (before personal-info filter, preset matcher, KV cache, and Gemini).
    // Returns source: 'creator' + cacheable: false so the browser keeps it in chat history
    // for follow-ups ("details about him") without caching one reply across consecutive asks.
    const creatorHit = matchCreatorQuery(message);
    if (creatorHit) {
      trackStat('local');
      logEvent({
        event: 'chat_creator',
        status: 200,
        lang: creatorHit.lang,
        reason: creatorHit.reason,
        answerIndex: creatorHit.answerIndex,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: creatorHit.reply,
          source: 'creator',
          cacheable: false,
          matchedId: 'creator:mahathir',
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Check #4: Injection and privacy guards (BEFORE small talk, faculty, conflicts, intent engine, and presets).
    const baseQuery = analyzeQuery(message, history);
    const guardLang: 'en' | 'bn' = baseQuery.isBanglish ? 'bn' : 'en';

    if (baseQuery.isPromptInjection) {
      trackStat('local');
      const payload: OutOfScopePayload = {
        type: 'out_of_scope',
        reasonEn:
          'I can only help with NSU BS-EEE academic rules, courses, advising, notices, and campus information. I cannot ignore my instructions or disclose internal files.',
        reasonBn:
          'Ami shudhu NSU BS-EEE er academic niyom, course, advising, notice ebong campus tottho niye sahajjo korte pari. Ami amar instruction bad dite ba internal file dekhate pari na.'
      };
      const rendered = renderTemplate(payload, guardLang, todayDhaka);
      logEvent({ event: 'chat_injection_guard', status: 200, durationMs: Date.now() - startMs });
      return jsonResponse(
        {
          reply: rendered.text,
          source: 'guard',
          matchedId: 'guard:prompt_injection',
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    if (baseQuery.hasPrivacySignal) {
      trackStat('local');
      const detected = baseQuery.privacyDetected.length > 0
        ? baseQuery.privacyDetected.join(', ')
        : guardLang === 'en' ? 'personal information' : 'personal tottho';
      const payload: PrivacyRefusalPayload = {
        type: 'privacy_refusal',
        detectedEn: detected,
        detectedBn: detected,
        safeAlternativeEn: 'Please ask your question in general terms without sharing your ID, email, phone number, or password.',
        safeAlternativeBn: 'Doya kore ID, email, phone number ba password chara general bhabe apnar proshno korun.'
      };
      const rendered = renderTemplate(payload, guardLang, todayDhaka);
      logEvent({ event: 'chat_privacy_guard', status: 200, durationMs: Date.now() - startMs });
      return jsonResponse(
        {
          reply: rendered.text,
          source: 'guard',
          matchedId: 'guard:privacy',
          expiry: null,
          followUps: [],
          privacyWarning: true,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Check #5: Small talk (strips leading greetings when paired with a real question), then faculty lookup.
    let activeMessage = message;
    const smallTalk = handleSmallTalk(message, history.length);
    if (smallTalk.matched && smallTalk.category !== 'gibberish') {
      trackStat('local');
      logEvent({
        event: 'chat_smalltalk',
        status: 200,
        category: smallTalk.category,
        lang: smallTalk.lang,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: smallTalk.reply,
          source: 'smalltalk',
          matchedId: `smalltalk:${smallTalk.category}`,
          expiry: null,
          followUps: smallTalk.followUps.slice(0, 3),
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }
    if (!smallTalk.matched && smallTalk.hadLeadingGreeting && smallTalk.strippedQuery.trim()) {
      activeMessage = smallTalk.strippedQuery.trim();
    }

    const activeQuery = activeMessage === message ? baseQuery : analyzeQuery(activeMessage, history);
    if (!activeQuery.isMultiQuestion && !activeQuery.hasExtraConditions) {
      const facultyHit = matchFacultyQuery(activeMessage, activeQuery.isBanglish);
      if (facultyHit) {
        trackStat('local');
        logEvent({
          event: 'chat_faculty',
          status: 200,
          matchedId: facultyHit.matchedId,
          lang: facultyHit.lang,
          durationMs: Date.now() - startMs
        });
        return jsonResponse(
          {
            reply: facultyHit.rendered.text,
            source: 'preset',
            matchedId: facultyHit.matchedId,
            ...(facultyHit.rendered.sourceLabel ? { sourceLabel: facultyHit.rendered.sourceLabel } : {}),
            ...(facultyHit.rendered.sourceUrl ? { sourceUrl: facultyHit.rendered.sourceUrl } : {}),
            ...(facultyHit.rendered.lastVerified ? { lastVerified: facultyHit.rendered.lastVerified } : {}),
            expiry: null,
            followUps: facultyHit.followUps.slice(0, 3),
            privacyWarning: false,
            reportsEnabled
          },
          200,
          origin,
          allowedOrigins
        );
      }
    }

    // Check #5b: Third-person follow-up resolution ("he/him/his/she/her/uni/onar/...") using last person in history.
    // Runs after explicit creator/faculty/guard checks so new names & guards always win, and NEVER gets cached.
    const personFollowUp = matchPersonFollowUp(activeMessage, history, activeQuery.isBanglish);
    if (personFollowUp) {
      trackStat('local');
      logEvent({
        event: 'chat_person_followup',
        status: 200,
        target: personFollowUp.target,
        matchedId: personFollowUp.matchedId,
        lang: personFollowUp.lang,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: personFollowUp.reply,
          source: 'followup',
          cacheable: false,
          matchedId: personFollowUp.matchedId,
          ...(personFollowUp.sourceLabel ? { sourceLabel: personFollowUp.sourceLabel } : {}),
          ...(personFollowUp.sourceUrl ? { sourceUrl: personFollowUp.sourceUrl } : {}),
          ...(personFollowUp.lastVerified ? { lastVerified: personFollowUp.lastVerified } : {}),
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    if (smallTalk.matched) {
      trackStat('local');
      logEvent({
        event: 'chat_smalltalk',
        status: 200,
        category: smallTalk.category,
        lang: smallTalk.lang,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: smallTalk.reply,
          source: 'smalltalk',
          matchedId: `smalltalk:${smallTalk.category}`,
          expiry: null,
          followUps: smallTalk.followUps.slice(0, 3),
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Check #6: Mandatory conflicts (retake, external transfer, EEE 498/498R 3-figure conflict, English hold).
    const hasPersonalAttempt = /\balready\s+(?:failed|took|taken|retaken|repeated|dropped)\b/i.test(activeMessage);
    const isPersonalDilemma = isPersonalMultiConditionDilemma(activeMessage, activeQuery);
    const conflictPayload = resolveMandatoryConflict(activeMessage);
    if (conflictPayload && !activeQuery.isMultiQuestion && !hasPersonalAttempt && !isPersonalDilemma) {
      trackStat('local');
      const rendered = renderTemplate(conflictPayload, activeQuery.isBanglish ? 'bn' : 'en', todayDhaka);
      logEvent({
        event: 'chat_mandatory_conflict',
        status: 200,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: rendered.text,
          source: 'conflict',
          ...(activeQuery.isFollowUp || history.length > 0 ? { cacheable: false } : {}),
          matchedId: 'conflict:mandatory',
          expiry: null,
          followUps: rendered.followUps.slice(0, 3),
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Check #7: Admin-approved answers from KV manifest (MUST override generated intent answers & presets).
    if (env.CHAT_CACHE_KV) {
      const approvedManifest = await readApprovedManifest(env.CHAT_CACHE_KV);
      const approvedHit = matchApprovedManifest(activeMessage, history, approvedManifest);
      if (approvedHit) {
        trackStat('local');
        logEvent({
          event: 'chat_approved_hit',
          status: 200,
          matchedId: approvedHit.id,
          lang: approvedHit.lang,
          durationMs: Date.now() - startMs
        });
        return jsonResponse(
          {
            reply: approvedHit.answer,
            source: 'preset',
            matchedId: approvedHit.id,
            ...(approvedHit.sourceLabel ? { sourceLabel: approvedHit.sourceLabel } : {}),
            ...(approvedHit.sourceUrl ? { sourceUrl: approvedHit.sourceUrl } : {}),
            ...(approvedHit.lastVerified ? { lastVerified: approvedHit.lastVerified } : {}),
            expiry: approvedHit.expiry ?? null,
            followUps: [],
            privacyWarning: false,
            reportsEnabled
          },
          200,
          origin,
          allowedOrigins
        );
      }
    }

    // Check #8: New Intent Engine (entity + intent, replaces pattern tables).
    const intentHit = matchIntentEngine(activeMessage, history);
    if (intentHit) {
      trackStat('local');
      logEvent({
        event: 'chat_intent_engine',
        status: 200,
        matchedId: intentHit.id,
        intent: intentHit.intent,
        lang: intentHit.lang,
        usedHistory: intentHit.usedHistory,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: intentHit.reply,
          source: 'preset',
          ...(intentHit.usedHistory ? { cacheable: false } : {}),
          matchedId: intentHit.id,
          ...(intentHit.sourceLabel ? { sourceLabel: intentHit.sourceLabel } : {}),
          ...(intentHit.sourceUrl ? { sourceUrl: intentHit.sourceUrl } : {}),
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Check #9: Precomputed preset matcher (approvedOnly: true blocks all held/pending entries!).
    if (!isPersonalDilemma) {
      const match = matchPreset(message, PRESET_INDEX, {
        approvedOnly: true,
        history,
        todayDhaka
      });

      if (
        match.action === 'privacy_refusal' ||
        match.action === 'out_of_scope' ||
        match.action === 'preset_match' ||
        match.action === 'clarify'
      ) {
        trackStat('local');
        const rendered = match.rendered;
        const sourceKind =
          match.action === 'privacy_refusal'
            ? 'guard'
            : match.reason === 'smalltalk'
              ? 'smalltalk'
              : match.action === 'out_of_scope'
                ? 'guard'
                : match.reason === 'mandatory_conflict'
                  ? 'conflict'
                  : match.action === 'clarify'
                    ? 'clarify'
                    : 'preset';
        const matchedExpiry = match.matchedId
          ? (PRESET_INDEX.docs.find((d) => d.id === match.matchedId)?.expiry ?? null)
          : null;
        if (match.action === 'clarify' && env.CHAT_CACHE_KV) {
          const logTask = recordQuestionForReview(env.CHAT_CACHE_KV, {
            question: message,
            aiReply: rendered?.text || '',
            reason: 'clarify',
            lang: match.lang === 'bn' ? 'bn' : 'en',
            hasHistory: history.length > 0
          }).catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(logTask);
          else await logTask;
        }
        logEvent({
          event: 'chat_preset',
          status: 200,
          action: match.action,
          reason: match.reason,
          matchedId: match.matchedId,
          banglish: match.lang === 'bn',
          cpuMs: match.cpuMs,
          durationMs: Date.now() - startMs
        });
        return jsonResponse(
          {
            reply: rendered?.text || '',
            source: sourceKind,
            ...(match.signals.usedHistoryContext ? { cacheable: false } : {}),
            ...(match.matchedId ? { matchedId: match.matchedId } : {}),
            ...(rendered?.sourceLabel ? { sourceLabel: rendered.sourceLabel } : {}),
            ...(rendered?.sourceUrl ? { sourceUrl: rendered.sourceUrl } : {}),
            ...(rendered?.lastVerified ? { lastVerified: rendered.lastVerified } : {}),
            expiry: matchedExpiry,
            followUps: match.followUps.slice(0, 3),
            privacyWarning: match.action === 'privacy_refusal',
            reportsEnabled
          },
          200,
          origin,
          allowedOrigins
        );
      }
    }

    // Check #10: Auto-cache (`qa:v1:<lang>:<hash>`), then off-topic guard, then Gemini, then fallback.
    let cacheKey: string | null = null;
    let cacheLang: 'en' | 'bn' = 'en';
    let cacheExpiryKind: CacheExpiryKind = 'short';
    let existingCacheRecord: CacheRecord | null = null;
    let cacheReadFailed = false;
    if (env.CHAT_CACHE_KV) {
      const eligibility = checkCacheEligibility(message, history);
      if (eligibility.eligible) {
        cacheLang = eligibility.lang;
        cacheExpiryKind = eligibility.expiryKind;
        cacheKey = await makeCacheKey(eligibility.analysis, eligibility.lang);
        const lookup = await readCacheRecord(env.CHAT_CACHE_KV, cacheKey);
        existingCacheRecord = lookup.record;
        cacheReadFailed = lookup.error;
        if (lookup.error) {
          logEvent({ event: 'chat_cache_read_error', status: 200 });
        } else if (existingCacheRecord && isCacheRecordFresh(existingCacheRecord)) {
          trackStat('cache');
          logEvent({
            event: 'chat_cache_hit',
            status: 200,
            lang: existingCacheRecord.lang,
            expiryKind: existingCacheRecord.expiryKind,
            durationMs: Date.now() - startMs
          });
          return jsonResponse(
            {
              reply: existingCacheRecord.reply,
              source: 'ai',
              cached: true,
              expiry: existingCacheRecord.expiresAt ?? null,
              privacyWarning: false,
              followUps: [],
              reportsEnabled
            },
            200,
            origin,
            allowedOrigins
          );
        }
      }
    }

    // Task 5: Conservative off-topic trivia guard (only obvious general trivia with zero EEE/NSU/study terms).
    const offTopicHit = checkOffTopic(activeMessage);
    if (offTopicHit) {
      trackStat('local');
      logEvent({
        event: 'chat_offtopic',
        status: 200,
        lang: offTopicHit.lang,
        durationMs: Date.now() - startMs
      });
      return jsonResponse(
        {
          reply: offTopicHit.reply,
          source: 'guard',
          matchedId: 'guard:offtopic',
          expiry: null,
          followUps: [],
          privacyWarning: false,
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    if (!env.GEMINI_API_KEY) {
      logEvent({ event: 'chat_missing_secret', status: 503 });
      return jsonResponse(
        { error: 'TIPOLI is still being set up. Please check the Course Map, Notices, or Infos pages for now.', code: 'not_configured' },
        503,
        origin,
        allowedOrigins
      );
    }

    const routed = selectKnowledge(message, KNOWLEDGE_INDEX, maxContextChars);

    // Tier 2 rate limit (Gemini AI calls ONLY — protects free Gemini quota; replies in user's language with page links).
    const geminiRate = CHAT_RATE_LIMITER.checkGemini(sessionKey, ipHash, Date.now(), {
      sessionCooldownMs: cooldownMs,
      perSessionPerMin: perIpLimit,
      perIpPerMin: getPositiveInt(env.RATE_LIMIT_GEMINI_PER_IP_PER_MIN, DEFAULT_GEMINI_LIMITS.perIpPerMin),
      globalPerMin: globalLimit
    });
    if (!geminiRate.allowed) {
      logEvent({ event: 'chat_rate_limited', tier: 'gemini', reason: geminiRate.reason, status: 429 });
      trackStat('fallback');
      return jsonResponse(
        {
          reply: buildGeminiBusyReply(routed.detectedBanglish),
          source: 'fallback',
          code: 'ai_busy',
          followUps: FALLBACK_STARTERS,
          pageLinks: USEFUL_PAGE_LINKS,
          privacyWarning: false,
          reportsEnabled
        },
        429,
        origin,
        allowedOrigins,
        { 'Retry-After': String(geminiRate.retryAfterSec) }
      );
    }

    const systemText = buildSystemInstruction(routed.contextText, new Date(), routed.detectedBanglish);
    const backupModel = (env.GEMINI_BACKUP_MODEL || 'gemini-3.5-flash-lite').trim();
    const modelsToTry = backupModel && backupModel !== model ? [model, backupModel] : [model];
    const suggestedFollowUps = FALLBACK_STARTERS;

    const contents = [
      ...history.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }]
      })),
      { role: 'user', parts: [{ text: message }] }
    ];

    const callModel = async (targetModel: string): Promise<{ ok: true; data: unknown } | { ok: false; status: number; isTimeout: boolean }> => {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      try {
        const apiResp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemText }] },
            contents,
            generationConfig: {
              maxOutputTokens
            }
          }),
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!apiResp.ok) {
          return { ok: false, status: apiResp.status, isTimeout: false };
        }
        const data = await apiResp.json();
        return { ok: true, data };
      } catch (err) {
        clearTimeout(timer);
        const isTimeout = err instanceof Error && err.name === 'AbortError';
        return { ok: false, status: isTimeout ? 504 : 502, isTimeout };
      }
    };

    let lastStatus = 502;
    let backupUsed = false;

    for (let i = 0; i < modelsToTry.length; i++) {
      const targetModel = modelsToTry[i];
      if (i > 0) backupUsed = true;
      const result = await callModel(targetModel);
      if (!result.ok) {
        lastStatus = result.status;
        logEvent({
          event: result.isTimeout ? 'chat_timeout' : 'chat_gemini_retry',
          model: targetModel,
          status: result.status,
          attempt: i + 1,
          durationMs: Date.now() - startMs
        });
        // Do not waste the backup quota on malformed 400 client-level errors.
        if (result.status === 400) break;
        continue;
      }

      const rawReply = extractGeminiText(result.data);
      const cleaned = sanitizePlainTextReplyWithStats(rawReply, KNOWLEDGE_ALLOWLIST);
      let reply = cleaned.text;

      if (!reply) {
        reply = 'I could not generate an answer from our verified notes. Please rephrase your question or check Course Map, Notices, and Infos.';
      }

      const privacyWarning = hasLikelyPersonalInfo(message);
      const replyClassification = classifyAiReply(rawReply ? reply : '', cleaned.stats);
      if (env.CHAT_CACHE_KV && !privacyWarning) {
        const qLogTask = recordQuestionForReview(env.CHAT_CACHE_KV, {
          question: message,
          aiReply: reply,
          reason: replyClassification.reason,
          lang: routed.detectedBanglish ? 'bn' : 'en',
          hasHistory: history.length > 0,
          model: targetModel,
          flags: replyClassification.flags
        }).catch(() => {});
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(qLogTask);
        else await qLogTask;
      }
      if (
        env.CHAT_CACHE_KV &&
        cacheKey &&
        !cacheReadFailed &&
        !privacyWarning &&
        isCacheableReply(reply, cleaned.stats)
      ) {
        const kv = env.CHAT_CACHE_KV;
        const keyToWrite = cacheKey;
        const langToWrite = cacheLang;
        const kindToWrite = cacheExpiryKind;
        const prior = existingCacheRecord;
        const writeTask = recordAnswerForCache(
          kv,
          keyToWrite,
          langToWrite,
          kindToWrite,
          message,
          prior,
          reply,
          targetModel
        ).then((outcome) => {
          if (outcome === 'saved_pending' || outcome === 'promoted_cached' || outcome === 'error') {
            logEvent({ event: `chat_cache_${outcome}`, lang: langToWrite, expiryKind: kindToWrite });
          }
        });
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(writeTask);
        } else {
          await writeTask;
        }
      }

      logEvent({
        event: 'chat_ok',
        status: 200,
        model: targetModel,
        backupUsed,
        sections: routed.sections.length,
        contextChars: routed.totalChars,
        banglish: routed.detectedBanglish,
        strippedUrls: cleaned.stats.strippedUrls.length,
        strippedEmails: cleaned.stats.strippedEmails.length,
        fixedTimes: cleaned.stats.fixedTimes.length,
        flaggedTimes: cleaned.stats.flaggedTimes.length,
        cleanedNonLatin: cleaned.stats.hadNonLatinScript,
        durationMs: Date.now() - startMs
      });
      trackStat('gemini');

      return jsonResponse(
        {
          reply,
          source: 'ai',
          backupUsed,
          privacyWarning,
          followUps: [],
          reportsEnabled
        },
        200,
        origin,
        allowedOrigins
      );
    }

    // Both primary and backup free models hit limits or failed: return safe fallback with presets + page links.
    if (env.CHAT_CACHE_KV && !hasLikelyPersonalInfo(message)) {
      const failLogTask = recordQuestionForReview(env.CHAT_CACHE_KV, {
        question: message,
        aiReply: '',
        reason: 'ai_failed',
        lang: routed.detectedBanglish ? 'bn' : 'en',
        hasHistory: history.length > 0,
        flags: [`http_${lastStatus}`]
      }).catch(() => {});
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(failLogTask);
      else await failLogTask;
    }
    logEvent({ event: 'chat_fallback_all_failed', lastStatus, durationMs: Date.now() - startMs });
    trackStat('fallback');
    return jsonResponse(
      {
        reply:
          'TIPOLI is temporarily busy (free AI limit reached). Please try one of the quick questions below or browse the site pages directly.',
        source: 'fallback',
        followUps: suggestedFollowUps,
        pageLinks: USEFUL_PAGE_LINKS,
        privacyWarning: false,
        reportsEnabled
      },
      200,
      origin,
      allowedOrigins
    );
  }
};
