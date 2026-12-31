// Deterministic distress, bad-word, and bot-insult filter for TIPOLI.
// Pure TypeScript, zero external dependencies, zero Gemini API calls.
// All word lists & roasts live in moderation-lists.ts so they stay easy to edit.

import { detectBanglish } from './normalize.ts';
import {
  BANGLISH_BAD_WORDS,
  BOT_INSULT_PHRASES,
  DISTRESS_REPLY,
  DISTRESS_TRIGGERS,
  DISTRESS_TRIGGERS_BN_SCRIPT,
  ENGLISH_BAD_WORDS,
  LDNOOBW_ENGLISH_REVIEWED,
  RESEND_CLEAN_SUFFIX,
  ROAST_LISTS,
  WHOLE_MESSAGE_ONLY_WORDS
} from './moderation-lists.ts';

export type ModerationCategory = 'distress' | 'profanity' | 'insult';
export type ModerationLang = 'en' | 'bn';

export interface ModerationResult {
  matched: true;
  category: ModerationCategory;
  lang: ModerationLang;
  level: number; // 0 for distress/insult, 1/2/3+ for profanity
  reply: string;
  hadQuestion: boolean;
}

interface SessionState {
  offenceCount: number;
  usedRoasts: Set<string>;
  lastSeenMs: number;
}

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 500;
const SESSIONS = new Map<string, SessionState>();

const LEET_MAP: Readonly<Record<string, string>> = {
  '@': 'a',
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  '$': 's',
  '5': 's',
  '7': 't'
};

const QUESTION_CUE_RE =
  /\?|\b(?:what|when|where|why|how|who|which|whose|whom|can\s+i|could\s+i|do\s+i|does|is\s+there|are\s+there|tell\s+me|koto|kobe|kothay|kivabe|keno|konta|koy|parbo|jabe|course|class|exam|midterm|final|lab|fee|fees|tuition|prereq|prerequisite|schedule|cgpa|gpa|retake|advising|credit|credits|waiver|scholarship|deadline)\b|\b[a-z]{3}\s*-?\s*\d{3}[lrabc]?\b/i;

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

function stripInvisible(raw: string): string {
  return raw.replace(ZERO_WIDTH_RE, '');
}

function normalizePhraseText(raw: string): string {
  return stripInvisible(raw)
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitWordSets(words: readonly string[]): {
  single: Set<string>;
  phrases: string[][];
  byLen: Map<number, string[]>;
} {
  const single = new Set<string>();
  const phrases: string[][] = [];
  const byLen = new Map<number, string[]>();

  for (const raw of words) {
    const norm = normalizePhraseText(raw);
    if (!norm) continue;
    const parts = norm.split(' ');
    if (parts.length === 1) {
      const w = parts[0];
      if (!single.has(w)) {
        single.add(w);
        const bucket = byLen.get(w.length);
        if (bucket) bucket.push(w);
        else byLen.set(w.length, [w]);
      }
    } else {
      phrases.push(parts);
    }
  }
  return { single, phrases, byLen };
}

const DISTRESS_PHRASES: string[][] = DISTRESS_TRIGGERS.map((p) =>
  normalizePhraseText(p).split(' ').filter(Boolean)
);

const EN_BAD_COMPILED = splitWordSets([...ENGLISH_BAD_WORDS, ...LDNOOBW_ENGLISH_REVIEWED]);
const BN_BAD_COMPILED = splitWordSets(BANGLISH_BAD_WORDS);
const WHOLE_MSG_SET = new Set(WHOLE_MESSAGE_ONLY_WORDS.map((w) => normalizePhraseText(w)));
const EN_INSULT_COMPILED = splitWordSets(BOT_INSULT_PHRASES.en);
const BN_INSULT_COMPILED = splitWordSets(BOT_INSULT_PHRASES.bn);

function hasPhraseMatch(tokens: string[], phrases: string[][]): boolean {
  for (const phrase of phrases) {
    const len = phrase.length;
    if (tokens.length < len) continue;
    for (let i = 0; i <= tokens.length - len; i++) {
      let ok = true;
      for (let j = 0; j < len; j++) {
        if (tokens[i + j] !== phrase[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }
  return false;
}

function collapseRuns(word: string, maxRun: number): string {
  if (maxRun === 1) return word.replace(/([a-z])\1+/g, '$1');
  return word.replace(/([a-z])\1{2,}/g, '$1$1');
}

function stripEdgePunctKeepLeet(tok: string): string {
  // Preserve internal/leet symbols ($ @ ! *) while stripping trailing sentence punctuation like "hi!" or "fuck?"
  let s = tok.toLowerCase();
  s = s.replace(/^[,.;:?'"()[\]{}<>~`\\/|+-]+|[,.;:?'"()[\]{}<>~`\\/|+-]+$/g, '');
  // Trailing '!' is normal punctuation unless inside the word (e.g. "sh!t").
  s = s.replace(/!+$/g, '');
  // Strip leading '*' only if not masking a letter at start (e.g., "*uck" keeps '*').
  return s;
}

function deLeetToken(rawTok: string): string {
  // Never turn pure numeric tokens (e.g. "100", "404", "261") into letters.
  if (/^\d+$/.test(rawTok)) return rawTok;
  let out = '';
  for (const ch of rawTok) {
    out += LEET_MAP[ch] ?? ch;
  }
  return out;
}

function matchesWildcardToken(rawTok: string, byLen: Map<number, string[]>): boolean {
  if (!rawTok.includes('*')) return false;
  // Require at least 2 real letters (after de-leeting) so masked IDs like "***" never match.
  const replacedStars = rawTok.replace(/\*/g, '\u0000');
  const deLeeted = deLeetToken(replacedStars);
  const clean = deLeeted.replace(/[^a-z\u0000]/g, '');
  const letterCount = clean.replace(/\u0000/g, '').length;
  if (clean.length < 3 || letterCount < 2) return false;

  const candidates = byLen.get(clean.length);
  if (!candidates) return false;
  for (const word of candidates) {
    let ok = true;
    for (let i = 0; i < clean.length; i++) {
      if (clean[i] !== '\u0000' && clean[i] !== word[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

interface TokenBundle {
  plainTokens: string[];
  normalizedTokens: string[];
  rawTokens: string[];
  mergedRuns: string[];
}

function buildTokenBundle(rawMessage: string): TokenBundle {
  // Strip benign Latin academic honors phrases so "cum" in "summa/magna cum laude" never triggers profanity.
  const lower = stripInvisible(rawMessage)
    .toLowerCase()
    .replace(/\b(?:summa|magna)?\s*cum\s+laude\b/gi, ' ');
  // Keep whitespace tokens intact for de-leeting / wildcard checks ("sh1t", "a$$", "f*ck").
  const rawTokens = lower.split(/\s+/).map(stripEdgePunctKeepLeet).filter(Boolean);

  // Split tokens on punctuation separators too so "f.u.c.k" or "f-u-c-k" become single-letter tokens.
  const plainTokens = normalizePhraseText(lower).split(' ').filter(Boolean);

  const normalizedTokens: string[] = [];
  for (const rt of rawTokens) {
    const de = deLeetToken(rt).replace(/[^a-z0-9]/g, '');
    if (de) normalizedTokens.push(de);
    else {
      // Also handle dotted/hyphenated tokens like "f.u.c.k"
      const parts = rt.split(/[^a-z0-9@$!]+/).filter(Boolean);
      for (const p of parts) {
        const pd = deLeetToken(p).replace(/[^a-z0-9]/g, '');
        if (pd) normalizedTokens.push(pd);
      }
    }
  }

  // Merge consecutive single-character tokens ("f u c k" -> "fuck", "s h 1 t" -> "shit", "b c" -> "bc").
  const mergedRuns: string[] = [];
  const collectSingleLetterRuns = (source: string[]) => {
    let run = '';
    let realLetters = 0;
    for (const t of source) {
      if (t.length === 1) {
        const mapped = LEET_MAP[t] ?? t;
        if (/[a-z]/.test(mapped)) {
          run += mapped;
          if (/[a-z]/.test(t)) realLetters += 1;
          continue;
        }
      }
      if (run.length >= 2 && realLetters >= 2) mergedRuns.push(run);
      run = '';
      realLetters = 0;
    }
    if (run.length >= 2 && realLetters >= 2) mergedRuns.push(run);
  };

  // Run on normalized whitespace tokens ("f u c k", "s h 1 t")
  collectSingleLetterRuns(normalizedTokens);
  // Also handle dotted/interleaved single-letter tokens ("f.u.c.k", "s.h.i.t", "f*u*c*k")
  for (const rt of rawTokens) {
    if (/[._*\-]/.test(rt)) {
      const subParts = rt
        .split(/[._*\-]+/)
        .map((p) => deLeetToken(p).replace(/[^a-z0-9]/g, ''))
        .filter(Boolean);
      collectSingleLetterRuns(subParts);
    }
  }

  return { plainTokens, normalizedTokens, rawTokens, mergedRuns };
}

function tokenMatchesSet(tok: string, compiled: ReturnType<typeof splitWordSets>): boolean {
  if (!tok || /^\d+$/.test(tok)) return false;
  if (compiled.single.has(tok)) return true;
  if (/[a-z]/.test(tok)) {
    const c1 = collapseRuns(tok, 1);
    if (c1 !== tok && compiled.single.has(c1)) return true;
    const c2 = collapseRuns(tok, 2);
    if (c2 !== tok && compiled.single.has(c2)) return true;
  }
  return false;
}

function bundleMatchesCompiled(
  bundle: TokenBundle,
  compiled: ReturnType<typeof splitWordSets>
): boolean {
  for (const tok of bundle.plainTokens) {
    if (tokenMatchesSet(tok, compiled)) return true;
  }
  for (const tok of bundle.normalizedTokens) {
    if (tokenMatchesSet(tok, compiled)) return true;
  }
  for (const rt of bundle.rawTokens) {
    if (matchesWildcardToken(rt, compiled.byLen)) return true;
  }
  for (const merged of bundle.mergedRuns) {
    if (merged.length >= 3 && tokenMatchesSet(merged, compiled)) return true;
  }
  if (hasPhraseMatch(bundle.plainTokens, compiled.phrases)) return true;
  if (hasPhraseMatch(bundle.normalizedTokens, compiled.phrases)) return true;
  return false;
}

function matchesWholeMessageOnly(bundle: TokenBundle): boolean {
  if (bundle.plainTokens.length === 1) {
    const w = bundle.plainTokens[0];
    if (WHOLE_MSG_SET.has(w)) return true;
    const c1 = collapseRuns(w, 1);
    if (c1 !== w && WHOLE_MSG_SET.has(c1)) return true;
    const c2 = collapseRuns(w, 2);
    if (c2 !== w && WHOLE_MSG_SET.has(c2)) return true;
  }
  // Allow spaced whole-message slang like "b c", "m c", "g u d", "d h o n".
  if (
    bundle.plainTokens.length >= 2 &&
    bundle.plainTokens.every((t) => t.length === 1 && /^[a-z]$/.test(t))
  ) {
    const joined = bundle.plainTokens.join('');
    if (WHOLE_MSG_SET.has(joined)) return true;
  }
  return false;
}

function pruneSessions(nowMs: number): void {
  if (SESSIONS.size <= MAX_SESSIONS) return;
  const cutoff = nowMs - SESSION_TTL_MS;
  for (const [k, state] of SESSIONS.entries()) {
    if (state.lastSeenMs < cutoff) SESSIONS.delete(k);
  }
  if (SESSIONS.size > MAX_SESSIONS) {
    const oldest = [...SESSIONS.entries()].sort((a, b) => a[1].lastSeenMs - b[1].lastSeenMs);
    for (let i = 0; i < oldest.length - MAX_SESSIONS; i++) {
      SESSIONS.delete(oldest[i][0]);
    }
  }
}

function getOrCreateSession(sessionKey: string, nowMs: number): SessionState {
  pruneSessions(nowMs);
  const existing = SESSIONS.get(sessionKey);
  if (existing && nowMs - existing.lastSeenMs <= SESSION_TTL_MS) {
    existing.lastSeenMs = nowMs;
    return existing;
  }
  const fresh: SessionState = {
    offenceCount: 0,
    usedRoasts: new Set(),
    lastSeenMs: nowMs
  };
  SESSIONS.set(sessionKey, fresh);
  return fresh;
}

export function resetModerationSessions(): void {
  SESSIONS.clear();
}

function pickNonRepeatingRoast(
  state: SessionState,
  poolKey: string,
  pool: readonly string[]
): string {
  const unused: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    if (!state.usedRoasts.has(`${poolKey}:${i}`)) {
      unused.push(i);
    }
  }
  let chosenIdx: number;
  if (unused.length > 0) {
    chosenIdx = unused[Math.floor(Math.random() * unused.length)];
  } else {
    // All roasts in this bucket have been used in this session; reset only this bucket.
    for (let i = 0; i < pool.length; i++) {
      state.usedRoasts.delete(`${poolKey}:${i}`);
    }
    chosenIdx = Math.floor(Math.random() * pool.length);
  }
  state.usedRoasts.add(`${poolKey}:${chosenIdx}`);
  return pool[chosenIdx];
}

// Check #1: ALWAYS runs first. Never roast a distress message, even if it contains swear words.
export function checkDistress(rawMessage: string): ModerationResult | null {
  if (!rawMessage || typeof rawMessage !== 'string') return null;

  // 1. Check Bangla Unicode script triggers directly
  const strippedRaw = stripInvisible(rawMessage);
  for (const phrase of DISTRESS_TRIGGERS_BN_SCRIPT) {
    if (strippedRaw.includes(phrase)) {
      return {
        matched: true,
        category: 'distress',
        lang: 'bn',
        level: 0,
        reply: DISTRESS_REPLY,
        hadQuestion: false
      };
    }
  }

  const plainTokens = normalizePhraseText(rawMessage).split(' ').filter(Boolean);
  if (plainTokens.length === 0) return null;

  // Normalize common Banglish/English contractions & spelling variants for distress phrases
  const normString = plainTokens
    .join(' ')
    .replace(/\bselfharm\b/g, 'self harm')
    .replace(/\bchaina\b/g, 'chai na')
    .replace(/\bchayna\b/g, 'chai na')
    .replace(/\bichcha\b/g, 'iccha')
    .replace(/\bichche\b/g, 'iccha')
    .replace(/\bicche\b/g, 'iccha')
    .replace(/\bbachtay\b/g, 'bachte')
    .replace(/\bbacchte\b/g, 'bachte')
    .replace(/\bsesh\b/g, 'shesh')
    .replace(/\bdont\b/g, 'dont');
  const checkTokens = normString.split(' ').filter(Boolean);
  if (hasPhraseMatch(plainTokens, DISTRESS_PHRASES) || hasPhraseMatch(checkTokens, DISTRESS_PHRASES)) {
    return {
      matched: true,
      category: 'distress',
      lang: 'en',
      level: 0,
      reply: DISTRESS_REPLY,
      hadQuestion: false
    };
  }
  return null;
}

// Check #2: Bad words and bot insults. Returns a predetermined roast (zero Gemini call).
export function checkBadWordsOrInsult(
  rawMessage: string,
  sessionKey: string,
  nowMs: number = Date.now()
): ModerationResult | null {
  if (!rawMessage || typeof rawMessage !== 'string') return null;
  const bundle = buildTokenBundle(rawMessage);
  if (bundle.plainTokens.length === 0 && bundle.rawTokens.length === 0) return null;

  const isWholeMsgBn = matchesWholeMessageOnly(bundle);
  const hitBnProfanity = isWholeMsgBn || bundleMatchesCompiled(bundle, BN_BAD_COMPILED);
  const hitEnProfanity = !hitBnProfanity && bundleMatchesCompiled(bundle, EN_BAD_COMPILED);

  if (hitBnProfanity || hitEnProfanity) {
    const lang: ModerationLang = hitBnProfanity || detectBanglish(rawMessage) ? 'bn' : 'en';
    const state = getOrCreateSession(sessionKey, nowMs);
    state.offenceCount += 1;
    const level = Math.min(3, state.offenceCount);
    const pool =
      level === 1
        ? ROAST_LISTS[lang].level1
        : level === 2
          ? ROAST_LISTS[lang].level2
          : ROAST_LISTS[lang].level3;
    const baseRoast = pickNonRepeatingRoast(state, `${lang}:L${level}`, pool);
    const hadQuestion = !isWholeMsgBn && QUESTION_CUE_RE.test(rawMessage);
    const reply = hadQuestion ? `${baseRoast}${RESEND_CLEAN_SUFFIX[lang]}` : baseRoast;
    return {
      matched: true,
      category: 'profanity',
      lang,
      level: state.offenceCount,
      reply,
      hadQuestion
    };
  }

  const hitBnInsult = bundleMatchesCompiled(bundle, BN_INSULT_COMPILED);
  const hitEnInsult = !hitBnInsult && bundleMatchesCompiled(bundle, EN_INSULT_COMPILED);
  if (hitBnInsult || hitEnInsult) {
    const lang: ModerationLang = hitBnInsult || detectBanglish(rawMessage) ? 'bn' : 'en';
    const state = getOrCreateSession(sessionKey, nowMs);
    const baseRoast = pickNonRepeatingRoast(state, `insult:${lang}`, ROAST_LISTS.insult[lang]);
    const hadQuestion = QUESTION_CUE_RE.test(rawMessage);
    const reply = hadQuestion ? `${baseRoast}${RESEND_CLEAN_SUFFIX[lang]}` : baseRoast;
    return {
      matched: true,
      category: 'insult',
      lang,
      level: 0,
      reply,
      hadQuestion
    };
  }

  return null;
}

// Helper for unit tests: verify zero roasts trigger our own profanity/insult detector.
export function containsBadWordForAudit(text: string): boolean {
  const bundle = buildTokenBundle(text);
  return (
    matchesWholeMessageOnly(bundle) ||
    bundleMatchesCompiled(bundle, BN_BAD_COMPILED) ||
    bundleMatchesCompiled(bundle, EN_BAD_COMPILED)
  );
}
