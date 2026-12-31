// Free-tier KV logger for the Admin Dashboard "All Questions" review queue.
// Captures ONLY scrubbed non-sensitive student questions that:
// - failed (timeout / limit / fallback / empty),
// - got a generic "no info / sorry / cannot verify" AI reply,
// - got a flagged/mismatched AI reply (stripped URL/email or flagged time),
// - got a "clarify" prompt (bot wasn't sure), or
// - are completely new questions sent to Gemini.
// Never logs distress, profanity, insults, creator, smalltalk, privacy refusals, or prompt injections.

import { normalizeTextForMatch } from './normalize.ts';
import type { SanitizeStats } from './allowlist.ts';
import { stripPersonalInfoForReport } from './reports.ts';

export const QLOG_VERSION = 'v1';
export const QLOG_KEY_PREFIX = `qlog:${QLOG_VERSION}:`;
export const QLOG_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const MAX_QLOG_QUESTION_CHARS = 300;
export const MAX_QLOG_REPLY_CHARS = 1200;
export const MAX_QLOG_COUNT_UPDATES = 20;

export type QuestionLogReason =
  | 'ai_failed'
  | 'no_info'
  | 'flagged_reply'
  | 'clarify'
  | 'new_question';

export interface MinimalLogKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface QuestionLogRecord {
  v: 1;
  key: string;
  question: string;
  aiReply: string;
  reason: QuestionLogReason;
  lang: 'en' | 'bn';
  hasHistory: boolean;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  expiresAt: string;
  model?: string;
  flags?: string[];
}

const REASON_PRIORITY: Readonly<Record<QuestionLogReason, number>> = {
  ai_failed: 5,
  no_info: 4,
  flagged_reply: 3,
  clarify: 2,
  new_question: 1
};

const NO_INFO_REPLY_RE =
  /\b(?:could not generate an answer|not available in (?:our |the )?verified notes|no verified info|don'?t have (?:enough |that |this |verified )?(?:info|information|details|data)|do not have (?:enough |that |this |verified )?(?:info|information|details|data)|no (?:info|information|details) (?:about|on|for|available)|not (?:mentioned|listed|specified|found|provided|included) in (?:our |the |these )?(?:notes|excerpts|verified|provided|context)|(?:does|do) not (?:mention|specify|include|list|contain)|doesn'?t (?:mention|specify|include|list|contain)|is not in the provided|cannot (?:verify|confirm|answer|find)|unable to (?:verify|confirm|answer|find)|not sure|please rephrase|sorry[,.\s]+(?:i|we) (?:couldn'?t|could not|can'?t|cannot|don'?t|do not)|ei tottho ekhono prokash|verified note e ei tottho nei|amader kache ei tottho nei|ei bishoye kono tottho nei|deya nei|ullekh nei|confirm kora jacche na|nishchit bhabe bola jacche na)\b/i;

export function classifyAiReply(
  reply: string,
  stats: SanitizeStats
): { reason: QuestionLogReason; flags: string[] } {
  const flags: string[] = [];
  if (stats.strippedUrls.length > 0) flags.push('stripped_url');
  if (stats.strippedEmails.length > 0) flags.push('stripped_email');
  if (stats.flaggedTimes.length > 0) flags.push('flagged_time');

  if (!reply || !reply.trim()) {
    return { reason: 'ai_failed', flags: [...flags, 'empty_reply'] };
  }
  if (NO_INFO_REPLY_RE.test(reply)) {
    return { reason: 'no_info', flags };
  }
  if (flags.length > 0) {
    return { reason: 'flagged_reply', flags };
  }
  return { reason: 'new_question', flags };
}

function formatDhakaDate(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(ms));
}

export async function makeQuestionLogKey(rawQuestion: string): Promise<string> {
  const scrubbed = stripPersonalInfoForReport(rawQuestion);
  const norm = normalizeTextForMatch(scrubbed) || scrubbed.toLowerCase().trim();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${QLOG_VERSION}|${norm}`)
  );
  const hex = [...new Uint8Array(digest).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${QLOG_KEY_PREFIX}${hex}`;
}

const REPLY_PHONE_RE = /(?<!\d)(?:\+?88[\s-]?)?01[3-9](?:[\s-]?\d{4}[\s-]?\d{4}|\d{2}[\s-]?\d{6})(?!\d)/g;
const REPLY_SPACED_ID_RE = /(?<![A-Za-z0-9])\d{3}[\s-]\d{4}[\s-]\d{3}(?![A-Za-z0-9])/g;
const REPLY_PLAIN_ID_RE = /(?<![A-Za-z0-9])\d{7,10}(?![A-Za-z0-9]|\s*(?:tk|taka|bdt)\b)/gi;
const REPLY_CRED_RE =
  /\b(password|passwd|passcode|otp|pin\s*code|api[\s-]*key|secret[\s-]*key|token)\s*[:=is]?\s*([^\s,;]+)/gi;

function scrubReplyForPreview(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(REPLY_PHONE_RE, '[phone]')
    .replace(REPLY_SPACED_ID_RE, '[id]')
    .replace(REPLY_PLAIN_ID_RE, '[id]')
    .replace(REPLY_CRED_RE, '$1 [redacted]')
    .trim()
    .slice(0, MAX_QLOG_REPLY_CHARS);
}

export async function recordQuestionForReview(
  kv: MinimalLogKV,
  input: {
    question: string;
    aiReply?: string;
    reason: QuestionLogReason;
    lang: 'en' | 'bn';
    hasHistory: boolean;
    model?: string;
    flags?: string[];
  },
  nowMs: number = Date.now()
): Promise<'created' | 'updated' | 'skipped' | 'error'> {
  const safeQ = stripPersonalInfoForReport(input.question).slice(0, MAX_QLOG_QUESTION_CHARS);
  if (!safeQ || safeQ.length < 5) return 'skipped';

  const wordCount = safeQ.split(/\s+/).filter(Boolean).length;
  if (wordCount < 2 && safeQ.length < 10) return 'skipped';

  const safeReply = scrubReplyForPreview(input.aiReply || '');

  try {
    const key = await makeQuestionLogKey(safeQ);
    const existingRaw = await kv.get(key);
    let existing: Partial<QuestionLogRecord> | null = null;
    if (existingRaw) {
      try {
        existing = JSON.parse(existingRaw) as Partial<QuestionLogRecord>;
      } catch {
        existing = null;
      }
    }

    // Stop burning free-tier KV writes on an already heavily repeated question.
    if (existing && typeof existing.count === 'number' && existing.count >= MAX_QLOG_COUNT_UPDATES) {
      return 'skipped';
    }

    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = formatDhakaDate(nowMs + QLOG_TTL_SECONDS * 1000);
    const prevReason =
      existing && typeof existing.reason === 'string' && existing.reason in REASON_PRIORITY
        ? (existing.reason as QuestionLogReason)
        : null;
    const keepNewReason =
      !prevReason || REASON_PRIORITY[input.reason] >= REASON_PRIORITY[prevReason];

    const record: QuestionLogRecord = {
      v: 1,
      key,
      question: safeQ,
      aiReply: keepNewReason ? safeReply : String(existing?.aiReply || safeReply),
      reason: keepNewReason ? input.reason : (prevReason as QuestionLogReason),
      lang: input.lang,
      hasHistory: input.hasHistory,
      count: existing && typeof existing.count === 'number' ? existing.count + 1 : 1,
      firstSeenAt: typeof existing?.firstSeenAt === 'string' ? existing.firstSeenAt : nowIso,
      lastSeenAt: nowIso,
      expiresAt,
      ...(input.model ? { model: input.model } : existing?.model ? { model: existing.model } : {}),
      ...(keepNewReason && input.flags?.length
        ? { flags: input.flags }
        : Array.isArray(existing?.flags) && existing.flags.length
          ? { flags: existing.flags }
          : {})
    };

    await kv.put(key, JSON.stringify(record), { expirationTtl: QLOG_TTL_SECONDS });
    return existing ? 'updated' : 'created';
  } catch {
    return 'error';
  }
}
