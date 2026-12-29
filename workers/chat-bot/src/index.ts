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
import { buildKnowledgeAllowlist } from './allowlist';
import { buildSystemInstruction, sanitizePlainTextReplyWithStats, type ChatTurn } from './prompt';

export interface Env {
  ALLOWED_ORIGINS: string;
  GEMINI_MODEL: string;
  MAX_OUTPUT_TOKENS: string;
  MAX_INPUT_CHARS: string;
  MAX_CONTEXT_CHARS: string;
  RATE_LIMIT_PER_MIN: string;
  RATE_LIMIT_GLOBAL_PER_MIN: string;
  COOLDOWN_MS: string;
  // Set privately via `npx wrangler secret put GEMINI_API_KEY` or Cloudflare Dashboard
  GEMINI_API_KEY: string;
}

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
  { file: '12-notices-events.txt', content: doc12 }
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
  // NSU-style 7–10 digit student IDs, email addresses, or BD mobile numbers
  return (
    /\b\d{7,10}\b/.test(text) ||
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
  async fetch(request: Request, env: Env): Promise<Response> {
    const startMs = Date.now();
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);

    if (url.pathname === '/health' && request.method === 'GET') {
      return new Response(JSON.stringify({ ok: true, service: 'nsueee-chat' }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff'
        }
      });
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

    if (!env.GEMINI_API_KEY) {
      logEvent({ event: 'chat_missing_secret', status: 503 });
      return jsonResponse(
        { error: 'TIPOLI is still being set up. Please check the Course Map, Notices, or Infos pages for now.', code: 'not_configured' },
        503,
        origin,
        allowedOrigins
      );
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

    let parsed: { message?: unknown; history?: unknown };
    try {
      parsed = JSON.parse(bodyRead.text) as { message?: unknown; history?: unknown };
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
    const rate = checkAndRecordRateLimit(ipHash, Date.now(), perIpLimit, globalLimit, cooldownMs);
    if (!rate.allowed) {
      logEvent({ event: 'chat_rate_limited', reason: rate.reason, status: 429 });
      return jsonResponse(
        {
          error: 'TIPOLI is a little busy right now. Please wait a few seconds and try again, or browse Course Map, Notices, and Infos.',
          code: 'busy'
        },
        429,
        origin,
        allowedOrigins,
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    const history = normalizeHistory(parsed.history);
    const routed = selectKnowledge(message, KNOWLEDGE_INDEX, maxContextChars);
    const systemText = buildSystemInstruction(routed.contextText, new Date(), routed.detectedBanglish);

    const contents = [
      ...history.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }]
      })),
      { role: 'user', parts: [{ text: message }] }
    ];

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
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

      if (apiResp.status === 429 || apiResp.status === 503) {
        logEvent({ event: 'chat_gemini_busy', status: apiResp.status, durationMs: Date.now() - startMs });
        return jsonResponse(
          {
            error: 'TIPOLI is busy right now. Please try again in a minute, or check Course Map, Notices, and Infos.',
            code: 'busy'
          },
          429,
          origin,
          allowedOrigins,
          { 'Retry-After': '30' }
        );
      }

      if (!apiResp.ok) {
        logEvent({ event: 'chat_gemini_error', status: apiResp.status, durationMs: Date.now() - startMs });
        return jsonResponse(
          {
            error: 'TIPOLI could not answer right now. Please try again shortly or check the site pages.',
            code: 'upstream_error'
          },
          502,
          origin,
          allowedOrigins
        );
      }

      const data = await apiResp.json();
      const rawReply = extractGeminiText(data);
      const cleaned = sanitizePlainTextReplyWithStats(rawReply, KNOWLEDGE_ALLOWLIST);
      let reply = cleaned.text;

      if (!reply) {
        reply = 'I could not generate an answer from our verified notes. Please rephrase your question or check Course Map, Notices, and Infos.';
      }

      const privacyWarning = hasLikelyPersonalInfo(message);
      logEvent({
        event: 'chat_ok',
        status: 200,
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

      return jsonResponse({ reply, privacyWarning }, 200, origin, allowedOrigins);
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      logEvent({ event: isAbort ? 'chat_timeout' : 'chat_fetch_error', durationMs: Date.now() - startMs });
      return jsonResponse(
        {
          error: 'TIPOLI took too long to respond or is busy right now. Please try again in a moment.',
          code: 'busy'
        },
        503,
        origin,
        allowedOrigins
      );
    }
  }
};
