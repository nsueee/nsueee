// Phase 3: Pure TypeScript preset matching engine (inverted index + precision guards).
// Zero external dependencies, zero network/KV/DB calls, strict precision over recall.

import {
  analyzeQuery,
  normalizeTextForMatch,
  tokenizeForIndex,
  type ChatHistoryTurn,
  type NormalizedQuery
} from './normalize.ts';
import { matchFacultyQuery } from './faculty.ts';
import { handleSmallTalk } from './smalltalk.ts';
import {
  CONFLICT_PAYLOADS,
  getDhakaTodayIso,
  renderTemplate,
  resolveMandatoryConflict,
  type AnswerPayload,
  type AnswerType,
  type ClarifyPayload,
  type Lang,
  type OutOfScopePayload,
  type PrivacyRefusalPayload,
  type RenderedAnswer
} from './templates.ts';

export type PresetStatus = 'active' | 'pending_approval' | 'disabled';

export interface IndexedPresetDoc {
  idx: number;
  id: string;
  type: AnswerType;
  topic: string;
  status: PresetStatus;
  verificationStatus: 'live_verified' | 'held' | 'user_verified_exception' | 'unknown';
  shortSummary: string;
  sourceUrl: string;
  lastVerified: string;
  expiry: string | null;
  oldDocFlag?: string;
  followUps: string[];
  normalizedVariants: string[];
  variantTokenSets: string[][];
  keywordTokens: string[];
  synonymTokens: string[];
  allTokens: string[];
  bigrams: string[];
  blockerPhrases: string[];
  courseCodes: string[];
  grades: string[];
  batchIds: string[];
  years: string[];
  phases: string[];
  semesters?: string[];
  payload: AnswerPayload;
}

export interface PresetIndex {
  version: number;
  generatedAt: string;
  entryCount: number;
  idf: Record<string, number>;
  inverted: Record<string, number[]>;
  docs: IndexedPresetDoc[];
}

export interface MatchOptions {
  approvedOnly?: boolean;
  todayDhaka?: string;
  history?: ChatHistoryTurn[];
  minScore?: number;
  minMargin?: number;
  clarifyFloor?: number;
}

export interface MatchCandidate {
  id: string;
  shortSummary: string;
  topic: string;
  type: AnswerType;
  score: number;
  status: PresetStatus;
  verificationStatus: string;
  sourceUrl: string;
}

export type MatchAction =
  | 'preset_match'
  | 'clarify'
  | 'use_gemini'
  | 'privacy_refusal'
  | 'out_of_scope';

export interface MatchResult {
  action: MatchAction;
  reason: string;
  lang: Lang;
  score: number;
  secondScore: number;
  margin: number;
  matchedId: string | null;
  rendered: RenderedAnswer | null;
  candidates: MatchCandidate[];
  followUps: string[];
  signals: {
    isFollowUp: boolean;
    hasNegation: boolean;
    isMultiQuestion: boolean;
    hasExtraConditions: boolean;
    isPromptInjection: boolean;
    hasPrivacySignal: boolean;
    usedHistoryContext: boolean;
  };
  cpuMs: number;
}

export const DEFAULT_THRESHOLDS = {
  minScore: 0.72,
  minMargin: 0.14,
  clarifyFloor: 0.45
} as const;

const WEIGHTS = {
  variantCosine: 0.55,
  keywordRecall: 0.25,
  synonymBoost: 0.10,
  bigramBoost: 0.10,
  courseCodeBonus: 0.15
} as const;

const PENALTIES = {
  gradeMismatch: 0.35,
  yearMismatch: 0.40,
  missingCourseCode: 0.35,
  calcNumberMismatch: 0.50,
  negationMismatch: 0.25
} as const;

const CANDIDATE_ATTACH_FLOOR = 0.40;

const NEGATION_CUE_RE =
  /\b(without|not|cannot|can t|cant|don t|dont|doesn t|doesnt|won t|wont|no|never|except|unless|chara|na|nai|nei|hoyni|parbo na|parbe na)\b/i;

const FOLLOW_UP_STOPWORDS = new Set<string>([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'can', 'could', 'will', 'would', 'shall', 'should',
  'may', 'might', 'must', 'have', 'has', 'had', 'to', 'of', 'in', 'on',
  'at', 'by', 'for', 'from', 'with', 'about', 'into', 'over', 'after',
  'it', 'its', 'this', 'that', 'these', 'those', 'they', 'them', 'their',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'and', 'or', 'but', 'if',
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'also', 'more', 'else', 'then', 'there', 'here', 'just', 'only', 'tell',
  'please', 'pls', 'plz', 'give', 'show', 'explain', 'know', 'need', 'want',
  'ki', 'koto', 'kobe', 'kothay', 'keno', 'kivabe', 'kon', 'konta', 'ke',
  'eta', 'etar', 'oita', 'oi', 'eita', 'tar', 'ta', 'ar', 'ebong', 'ba',
  'hobe', 'hoy', 'ache', 'nei', 'nai', 'na', 'kore', 'kora', 'doya', 'apni',
  'amar', 'ami', 'er', 'e', 'te', 'jonno', 'niye', 'theke', 'lagbe', 'dite'
]);

const TUITION_WORD_RE = /\b(tuition|fee|fees|cost|bill|pay|taka|tk|khoroch|payable)\b/i;
const CREDIT_AMOUNT_RE = /\b(\d{1,2}(?:\.\d+)?)\s*(?:credits?|cr)\b/i;
const TUITION_CALC_INTENT_RE =
  /\b(how much|total|calculate|calc|estimate|koto|hobe|lagbe|cost|bill|waiver|scholarship|discount|pay|payable)\b/i;
const CREDIT_FOR_RE = /\b(?:for|of)\s+\d{1,2}(?:\.\d+)?\s*(?:credits?|cr)\b/i;
const WAIVER_RE = /\b(waiver|scholarship|discount|exemption|woff)\b/i;
const PRE_261_RE = /\b(pre[\s-]*261|before\s+261|older\s+batch|earlier\s+batch|ager\s+batch)\b/i;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function getIdf(tok: string, index: PresetIndex): number {
  const val = index.idf[tok];
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 1.0;
}

function canonicalCourseCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]+/g, '');
}

function canonicalGrade(grade: string): string {
  return grade.trim().toUpperCase().replace(/\s+/g, '');
}

function canonicalBatch(batch: string): string {
  return batch.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function canonicalYear(year: string): string {
  return year.trim().replace(/\D+/g, '');
}

function canonicalPhase(phase: string): string {
  const cleaned = phase.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return /^\d+$/.test(cleaned) ? `phase${cleaned}` : cleaned;
}

function batchesMatch(queryBatchRaw: string, docBatchRaw: string): boolean {
  const qB = canonicalBatch(queryBatchRaw);
  const dB = canonicalBatch(docBatchRaw);
  if (!qB || !dB) return false;
  if (qB === dB) return true;

  if (/^\d{3}$/.test(qB)) {
    const qNum = Number(qB);
    if (dB.endsWith('+')) {
      const base = Number(dB.slice(0, -1));
      if (Number.isFinite(base) && qNum >= base) return true;
    }
    if (dB.startsWith('pre')) {
      const cutoff = Number(dB.slice(3));
      if (Number.isFinite(cutoff) && qNum < cutoff) return true;
    }
  }
  return false;
}

function hasOverlap(a: string[], b: string[], canon: (s: string) => string): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const setB = new Set(b.map(canon));
  for (let i = 0; i < a.length; i++) {
    if (setB.has(canon(a[i]))) return true;
  }
  return false;
}

function hasBatchOverlap(qBatches: string[], docBatches: string[]): boolean {
  for (let i = 0; i < qBatches.length; i++) {
    for (let j = 0; j < docBatches.length; j++) {
      if (batchesMatch(qBatches[i], docBatches[j])) return true;
    }
  }
  return false;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordCharCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 // _
  );
}

// Fast zero-regex boundary match on pre-normalized blocker phrases (keeps CPU < 1 ms).
function matchesBlockerPhrase(normalizedQuery: string, blocker: string): boolean {
  if (!blocker) return false;
  const startsWord = isWordCharCode(blocker.charCodeAt(0));
  const endsWord = isWordCharCode(blocker.charCodeAt(blocker.length - 1));
  const bLen = blocker.length;
  const qLen = normalizedQuery.length;
  let from = 0;

  while (from <= qLen - bLen) {
    const idx = normalizedQuery.indexOf(blocker, from);
    if (idx < 0) return false;
    const leftOk =
      idx === 0 ||
      (startsWord
        ? !isWordCharCode(normalizedQuery.charCodeAt(idx - 1))
        : normalizedQuery.charCodeAt(idx - 1) <= 32);
    const end = idx + bLen;
    const rightOk =
      end === qLen ||
      (endsWord
        ? !isWordCharCode(normalizedQuery.charCodeAt(end))
        : normalizedQuery.charCodeAt(end) <= 32);
    if (leftOk && rightOk) return true;
    from = idx + 1;
  }
  return false;
}

function getMandatoryConflictId(payload: AnswerPayload): string {
  if (payload === CONFLICT_PAYLOADS.retake) return 'conflict:retake';
  if (payload === CONFLICT_PAYLOADS.external_transfer) return 'conflict:external_transfer';
  if (payload === CONFLICT_PAYLOADS.eee_498_credits) return 'conflict:eee_498_credits';
  if (payload === CONFLICT_PAYLOADS.english_hold) return 'conflict:english_hold';
  return 'conflict:mandatory';
}

function stripModelMetaLines(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      return trimmed.length > 0 && !/^source:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed);
    })
    .join(' ');
}

function extractFollowUpContext(
  rawQuery: string,
  baseQuery: NormalizedQuery,
  history: ChatHistoryTurn[]
): string | null {
  if (!baseQuery.isFollowUp || history.length === 0) return null;

  const baseTokenSet = new Set(baseQuery.tokens);

  // Prefer the most recent prior user turn; fall back to model turns only if none yields context.
  const orderedRoles: Array<'user' | 'model'> = ['user', 'model'];
  for (const targetRole of orderedRoles) {
    for (let i = history.length - 1; i >= 0; i--) {
      const turn = history[i];
      if (!turn || turn.role !== targetRole || !turn.text) continue;
      if (targetRole === 'user' && normalizeTextForMatch(turn.text) === baseQuery.normalized) {
        continue;
      }

      const cleanedText = targetRole === 'model' ? stripModelMetaLines(turn.text) : turn.text;
      if (!cleanedText.trim()) continue;

      const priorQ = analyzeQuery(cleanedText);
      // Do not bleed unrelated policy/topic context (e.g. "retake") into a brand-new course-code query (e.g. "EEE 141 credits?").
      if (baseQuery.courseCodes.length > 0 && priorQ.courseCodes.length === 0) {
        return null;
      }
      const contextParts: string[] = [];

      // Never inject conflicting entity types already specified in the follow-up turn.
      if (baseQuery.courseCodes.length === 0 && priorQ.courseCodes.length > 0) {
        contextParts.push(...priorQ.courseCodes.slice(0, 2));
      }
      if (baseQuery.batchIds.length === 0 && priorQ.batchIds.length > 0) {
        contextParts.push(...priorQ.batchIds.slice(0, 1));
      }
      if (baseQuery.years.length === 0 && priorQ.years.length > 0) {
        contextParts.push(...priorQ.years.slice(0, 1));
      }
      if (baseQuery.phases.length === 0 && priorQ.phases.length > 0) {
        contextParts.push(...priorQ.phases.slice(0, 1));
      }

      // Add up to 4 informative topic tokens when no course code was carried or the follow-up is very short.
      if (contextParts.length === 0 || baseQuery.tokens.length <= 3) {
        const forbiddenEntities = new Set<string>();
        if (baseQuery.courseCodes.length > 0) {
          for (const c of priorQ.courseCodes) {
            for (const t of tokenizeForIndex(c)) forbiddenEntities.add(t);
          }
        }
        if (baseQuery.batchIds.length > 0) {
          for (const b of priorQ.batchIds) forbiddenEntities.add(b.toLowerCase());
        }
        if (baseQuery.years.length > 0) {
          for (const y of priorQ.years) forbiddenEntities.add(y.toLowerCase());
        }
        if (baseQuery.phases.length > 0) {
          for (const p of priorQ.phases) {
            for (const t of tokenizeForIndex(p)) forbiddenEntities.add(t);
          }
        }

        const priorTokens = tokenizeForIndex(cleanedText);
        let added = 0;
        for (const tok of priorTokens) {
          if (added >= 4) break;
          if (tok.length < 2) continue;
          if (FOLLOW_UP_STOPWORDS.has(tok)) continue;
          if (baseTokenSet.has(tok)) continue;
          if (forbiddenEntities.has(tok)) continue;
          if (!contextParts.includes(tok)) {
            contextParts.push(tok);
            added++;
          }
        }
      }

      if (contextParts.length > 0) {
        return `${contextParts.join(' ')} ${rawQuery}`;
      }
    }
  }

  return null;
}

function isAmbiguousTuitionCalculation(baseQuery: NormalizedQuery, effectiveQuery: NormalizedQuery): boolean {
  const norm = effectiveQuery.normalized;
  if (!TUITION_WORD_RE.test(norm)) return false;
  const creditMatch = norm.match(CREDIT_AMOUNT_RE);
  if (!creditMatch) return false;

  const credits = Number(creditMatch[1]);
  const hasWaiver = WAIVER_RE.test(baseQuery.normalized);
  if (!(credits > 1 || hasWaiver)) return false;
  if (!TUITION_CALC_INTENT_RE.test(norm) && !CREDIT_FOR_RE.test(norm)) return false;

  if (PRE_261_RE.test(norm) || hasWaiver) return true;
  if (credits > 1) return true; // Defer multi-credit semester bills to deterministic calc/Gemini instead of ambiguous per-credit vs 4-yr total
  if (effectiveQuery.batchIds.length === 0) return true;

  for (const rawBatch of effectiveQuery.batchIds) {
    const digits = rawBatch.replace(/\D+/g, '');
    if (digits.length >= 3) {
      const prefix = Number(digits.slice(0, 3));
      if (Number.isFinite(prefix) && prefix < 261) return true;
    }
  }

  return false;
}

interface PrecomputedDoc {
  variantTokens: string[][];
  variantNormSq: number[];
  kwTokens: string[];
  kwTotalIdf: number;
  synTokens: string[];
  synDenom: number;
  bigrams: string[];
  canonCodes: Set<string>;
  canonGrades: Set<string>;
  canonYears: Set<string>;
  canonPhases: Set<string>;
  canonSemesters: Set<string> | null;
  allTokenSet: Set<string> | null;
  normalizedVariantSet: Set<string>;
}

interface PrecomputedIndex {
  idfMap: Map<string, number>;
  docs: PrecomputedDoc[];
  codeToDocIndices: Map<string, number[]>;
  variantToDocIndices: Map<string, number[]>;
}

const PRECOMPUTED_CACHE = new WeakMap<PresetIndex, PrecomputedIndex>();

function uniqueStrings(arr: string[]): string[] {
  if (arr.length <= 1) return arr;
  let hasDup = false;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === arr[i - 1]) {
      hasDup = true;
      break;
    }
  }
  if (!hasDup) {
    // Also guard unsorted hand-built arrays via Set only if length > 2 and unsorted
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] < arr[i - 1]) return Array.from(new Set(arr));
    }
    return arr;
  }
  return Array.from(new Set(arr));
}

function getPrecomputed(index: PresetIndex): PrecomputedIndex {
  const cached = PRECOMPUTED_CACHE.get(index);
  if (cached) return cached;

  const idfMap = new Map<string, number>();
  for (const key in index.idf) {
    const val = index.idf[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      idfMap.set(key, val);
    }
  }
  const idfOf = (tok: string): number => idfMap.get(tok) ?? 1.0;

  const codeToDocIndices = new Map<string, number[]>();
  const variantToDocIndices = new Map<string, number[]>();
  const docs: PrecomputedDoc[] = new Array(index.docs.length);

  for (let i = 0; i < index.docs.length; i++) {
    const doc = index.docs[i];

    const variantTokens: string[][] = new Array(doc.variantTokenSets.length);
    const variantNormSq: number[] = new Array(doc.variantTokenSets.length);
    for (let vi = 0; vi < doc.variantTokenSets.length; vi++) {
      const vt = uniqueStrings(doc.variantTokenSets[vi]);
      let normSq = 0;
      for (let k = 0; k < vt.length; k++) {
        const w = idfOf(vt[k]);
        normSq += w * w;
      }
      variantTokens[vi] = vt;
      variantNormSq[vi] = normSq;
    }

    const kwTokens = uniqueStrings(doc.keywordTokens);
    let kwTotalIdf = 0;
    for (let k = 0; k < kwTokens.length; k++) {
      kwTotalIdf += idfOf(kwTokens[k]);
    }

    const synTokens = uniqueStrings(doc.synonymTokens);
    const bigrams = uniqueStrings(doc.bigrams);

    const canonCodes = new Set<string>();
    for (let k = 0; k < doc.courseCodes.length; k++) {
      const cc = canonicalCourseCode(doc.courseCodes[k]);
      canonCodes.add(cc);
      let list = codeToDocIndices.get(cc);
      if (!list) {
        list = [];
        codeToDocIndices.set(cc, list);
      }
      list.push(i);
    }

    const normalizedVariantSet = new Set<string>();
    for (let k = 0; k < doc.normalizedVariants.length; k++) {
      const nv = doc.normalizedVariants[k];
      normalizedVariantSet.add(nv);
      let vList = variantToDocIndices.get(nv);
      if (!vList) {
        vList = [];
        variantToDocIndices.set(nv, vList);
      }
      vList.push(i);
    }

    const canonGrades = new Set<string>(doc.grades.map(canonicalGrade));
    const canonYears = new Set<string>(doc.years.map(canonicalYear));
    const canonPhases = new Set<string>(doc.phases.map(canonicalPhase));
    const canonSemesters =
      doc.semesters && doc.semesters.length > 0
        ? new Set<string>(doc.semesters.map((s) => s.toLowerCase()))
        : null;
    const allTokenSet = doc.type === 'calculation' ? new Set<string>(doc.allTokens) : null;

    docs[i] = {
      variantTokens,
      variantNormSq,
      kwTokens,
      kwTotalIdf,
      synTokens,
      synDenom: Math.min(2, synTokens.length),
      bigrams,
      canonCodes,
      canonGrades,
      canonYears,
      canonPhases,
      canonSemesters,
      allTokenSet,
      normalizedVariantSet
    };
  }

  const pre: PrecomputedIndex = { idfMap, docs, codeToDocIndices, variantToDocIndices };
  PRECOMPUTED_CACHE.set(index, pre);
  return pre;
}

function hasOverlapSet(a: string[], setB: Set<string>, canon: (s: string) => string): boolean {
  if (a.length === 0 || setB.size === 0) return false;
  for (let i = 0; i < a.length; i++) {
    if (setB.has(canon(a[i]))) return true;
  }
  return false;
}

function idfCosineFast(
  queryTokens: Set<string>,
  queryNormSq: number,
  variantTokens: string[],
  variantNormSq: number,
  idfMap: Map<string, number>
): number {
  if (queryTokens.size === 0 || variantTokens.length === 0 || queryNormSq <= 0 || variantNormSq <= 0) {
    return 0;
  }

  let dot = 0;
  for (let i = 0; i < variantTokens.length; i++) {
    const tok = variantTokens[i];
    if (queryTokens.has(tok)) {
      const w = idfMap.get(tok) ?? 1.0;
      dot += w * w;
    }
  }

  if (dot <= 0) return 0;
  return dot / Math.sqrt(queryNormSq * variantNormSq);
}

interface ScoredDoc {
  doc: IndexedPresetDoc;
  score: number;
}

function scoreDoc(
  doc: IndexedPresetDoc,
  preDoc: PrecomputedDoc,
  pre: PrecomputedIndex,
  q: NormalizedQuery,
  queryTokenSet: Set<string>,
  queryNormSq: number,
  queryBigramSet: Set<string>,
  hasNegation: boolean
): number | null {
  // 1. Blocker phrase disqualification (hard drop).
  for (let i = 0; i < doc.blockerPhrases.length; i++) {
    if (matchesBlockerPhrase(q.normalized, doc.blockerPhrases[i])) {
      return null;
    }
  }

  // 2. Hard entity disqualifications (strict course-code, batch, phase, and semester equality).
  let hasCourseCodeOverlap = false;
  if (q.courseCodes.length > 0 && preDoc.canonCodes.size > 0) {
    hasCourseCodeOverlap = hasOverlapSet(q.courseCodes, preDoc.canonCodes, canonicalCourseCode);
    if (!hasCourseCodeOverlap) return null;
  }

  if (q.batchIds.length > 0 && doc.batchIds.length > 0) {
    if (!hasBatchOverlap(q.batchIds, doc.batchIds)) return null;
  }

  if (q.phases.length > 0 && preDoc.canonPhases.size > 0) {
    if (!hasOverlapSet(q.phases, preDoc.canonPhases, canonicalPhase)) return null;
  }

  if (q.semesters.length > 0 && preDoc.canonSemesters !== null) {
    if (!hasOverlapSet(q.semesters, preDoc.canonSemesters, (s) => s.toLowerCase())) return null;
  }

  // 3. Exact normalized variant match check.
  let exactVariantIdx = -1;
  if (q.normalized.length > 0 && preDoc.normalizedVariantSet.has(q.normalized)) {
    for (let i = 0; i < doc.normalizedVariants.length; i++) {
      if (doc.normalizedVariants[i] === q.normalized) {
        exactVariantIdx = i;
        break;
      }
    }
  }

  let score: number;
  let bestVariantIdx = exactVariantIdx;

  if (exactVariantIdx >= 0) {
    score = 1.0;
  } else {
    // Best variant IDF-weighted cosine similarity (weight 0.55).
    let bestVariantSim = 0;
    for (let i = 0; i < preDoc.variantTokens.length; i++) {
      const sim = idfCosineFast(
        queryTokenSet,
        queryNormSq,
        preDoc.variantTokens[i],
        preDoc.variantNormSq[i],
        pre.idfMap
      );
      if (sim > bestVariantSim) {
        bestVariantSim = sim;
        bestVariantIdx = i;
      }
    }

    // Keyword IDF recall (weight 0.25).
    let keywordRecall = bestVariantSim;
    if (preDoc.kwTokens.length > 0) {
      let kwHit = 0;
      for (let i = 0; i < preDoc.kwTokens.length; i++) {
        const tok = preDoc.kwTokens[i];
        if (queryTokenSet.has(tok)) {
          kwHit += pre.idfMap.get(tok) ?? 1.0;
        }
      }
      keywordRecall = preDoc.kwTotalIdf > 0 ? kwHit / preDoc.kwTotalIdf : 0;
    }

    // Synonym hit boost (weight 0.10) — only active when there is real lexical/code grounding.
    let synScore = 0;
    if (
      preDoc.synTokens.length > 0 &&
      (bestVariantSim >= 0.20 || keywordRecall >= 0.25 || hasCourseCodeOverlap)
    ) {
      let synHits = 0;
      for (let i = 0; i < preDoc.synTokens.length; i++) {
        if (queryTokenSet.has(preDoc.synTokens[i])) {
          synHits++;
          if (synHits >= preDoc.synDenom) break;
        }
      }
      if (synHits > 0) {
        synScore = Math.min(1, synHits / preDoc.synDenom);
      }
    }

    // Bigram phrase match boost (weight 0.10).
    let bigramScore = 0;
    if (queryBigramSet.size > 0 && preDoc.bigrams.length > 0) {
      const biDenom = Math.min(queryBigramSet.size, 3);
      let biHits = 0;
      for (let i = 0; i < preDoc.bigrams.length; i++) {
        if (queryBigramSet.has(preDoc.bigrams[i])) {
          biHits++;
          if (biHits >= biDenom) break;
        }
      }
      if (biHits > 0) {
        bigramScore = Math.min(1, biHits / biDenom);
      }
    }

    score =
      WEIGHTS.variantCosine * bestVariantSim +
      WEIGHTS.keywordRecall * keywordRecall +
      WEIGHTS.synonymBoost * synScore +
      WEIGHTS.bigramBoost * bigramScore;

    if (hasCourseCodeOverlap) {
      score = Math.min(1.0, score + WEIGHTS.courseCodeBonus);
    }

    // Prevent course-specific docs from firing on queries that omitted any course code.
    if (q.courseCodes.length === 0 && preDoc.canonCodes.size > 0) {
      score -= PENALTIES.missingCourseCode;
    }
  }

  // 4. Soft entity mismatch penalties (applied even on exact variant match!).
  if (q.grades.length > 0 && preDoc.canonGrades.size > 0) {
    if (!hasOverlapSet(q.grades, preDoc.canonGrades, canonicalGrade)) {
      score -= PENALTIES.gradeMismatch;
    }
  }

  if (q.years.length > 0 && preDoc.canonYears.size > 0) {
    if (!hasOverlapSet(q.years, preDoc.canonYears, canonicalYear)) {
      score -= PENALTIES.yearMismatch;
    }
  }

  // Guard calculation presets against mismatched numbers (e.g., 15 credits hitting a 12-credit preset).
  if (doc.type === 'calculation' && q.numbers.length > 0 && preDoc.allTokenSet !== null) {
    const ignored = new Set<string>([
      ...q.batchIds.map((b) => b.replace(/\D+/g, '')),
      ...q.years.map(canonicalYear)
    ]);
    for (const num of q.numbers) {
      const cleanNum = num.trim();
      if (!cleanNum || ignored.has(cleanNum)) continue;
      const numBoundaryRe = new RegExp(`(?:^|[^0-9])${escapeRegExp(cleanNum)}(?:$|[^0-9])`);
      if (
        !preDoc.allTokenSet.has(cleanNum) &&
        !doc.normalizedVariants.some((v) => numBoundaryRe.test(v))
      ) {
        score -= PENALTIES.calcNumberMismatch;
        break;
      }
    }
  }

  // 5. Negation guard: penalize affirmative presets when the user asked a negated question.
  if (hasNegation) {
    const matchedVariant =
      bestVariantIdx >= 0 && bestVariantIdx < doc.normalizedVariants.length
        ? doc.normalizedVariants[bestVariantIdx]
        : '';
    if (!NEGATION_CUE_RE.test(matchedVariant)) {
      score -= PENALTIES.negationMismatch;
    }
  }

  if (score <= 0) return null;
  return round4(Math.min(1.0, score));
}

function collectCandidateDocIndices(
  q: NormalizedQuery,
  index: PresetIndex,
  pre: PrecomputedIndex
): Set<number> {
  const candidateIds = new Set<number>();

  for (let i = 0; i < q.tokens.length; i++) {
    const tok = q.tokens[i];
    // Skip high-frequency stopwords from postings expansion (still used inside IDF cosine!)
    if (FOLLOW_UP_STOPWORDS.has(tok) && !/\d/.test(tok)) continue;
    const postings = index.inverted[tok];
    if (!postings) continue;
    for (let j = 0; j < postings.length; j++) {
      candidateIds.add(postings[j]);
    }
  }

  if (q.courseCodes.length > 0) {
    for (let i = 0; i < q.courseCodes.length; i++) {
      const compactKey = q.courseCodes[i].toLowerCase().replace(/[^a-z0-9]+/g, '');
      const postings = index.inverted[compactKey];
      if (postings) {
        for (let j = 0; j < postings.length; j++) {
          candidateIds.add(postings[j]);
        }
      }
      const codeDocs = pre.codeToDocIndices.get(canonicalCourseCode(q.courseCodes[i]));
      if (codeDocs) {
        for (let j = 0; j < codeDocs.length; j++) {
          candidateIds.add(codeDocs[j]);
        }
      }
    }
  }

  // Fallback exact-variant map lookup only if inverted index returned zero candidates.
  if (candidateIds.size === 0 && q.normalized.length > 0) {
    const exactDocs = pre.variantToDocIndices.get(q.normalized);
    if (exactDocs) {
      for (let j = 0; j < exactDocs.length; j++) {
        candidateIds.add(exactDocs[j]);
      }
    }
  }

  return candidateIds;
}

function toCandidate(entry: ScoredDoc): MatchCandidate {
  return {
    id: entry.doc.id,
    shortSummary: entry.doc.shortSummary,
    topic: entry.doc.topic,
    type: entry.doc.type,
    score: entry.score,
    status: entry.doc.status,
    verificationStatus: entry.doc.verificationStatus,
    sourceUrl: entry.doc.sourceUrl
  };
}

function evaluateIndex(
  q: NormalizedQuery,
  hasNegation: boolean,
  index: PresetIndex,
  approvedOnly: boolean,
  todayDhaka: string
): { scored: ScoredDoc[]; bestBlockedScore: number } {
  const pre = getPrecomputed(index);
  const queryTokenSet = new Set<string>(q.tokens);
  let queryNormSq = 0;
  for (const tok of queryTokenSet) {
    const w = pre.idfMap.get(tok) ?? 1.0;
    queryNormSq += w * w;
  }
  const queryBigramSet = new Set<string>(q.bigrams);

  const candidateIndices = collectCandidateDocIndices(q, index, pre);
  const scored: ScoredDoc[] = [];
  let bestBlockedScore = 0;

  for (const docPos of candidateIndices) {
    const doc = index.docs[docPos];
    if (!doc) continue;

    const score = scoreDoc(
      doc,
      pre.docs[docPos],
      pre,
      q,
      queryTokenSet,
      queryNormSq,
      queryBigramSet,
      hasNegation
    );
    if (score === null) continue;

    const isExpired = Boolean(doc.expiry && doc.expiry < todayDhaka);
    const isApproved = doc.status === 'active' && doc.verificationStatus !== 'held' && !isExpired;
    if (approvedOnly && !isApproved) {
      if (score > bestBlockedScore) bestBlockedScore = score;
      continue;
    }

    scored.push({ doc, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.doc.id.localeCompare(b.doc.id);
  });

  return { scored, bestBlockedScore };
}

export function matchPreset(
  rawQuery: string,
  index: PresetIndex,
  options?: MatchOptions
): MatchResult {
  const start = nowMs();
  const approvedOnly = options?.approvedOnly ?? true;
  const todayDhaka = options?.todayDhaka || getDhakaTodayIso();
  const history = options?.history ?? [];
  const minScore = options?.minScore ?? DEFAULT_THRESHOLDS.minScore;
  const minMargin = options?.minMargin ?? DEFAULT_THRESHOLDS.minMargin;
  const clarifyFloor = options?.clarifyFloor ?? DEFAULT_THRESHOLDS.clarifyFloor;

  const baseQuery = analyzeQuery(rawQuery, history);
  const lang: Lang = baseQuery.isBanglish ? 'bn' : 'en';
  let usedHistoryContext = false;

  const finish = (
    partial: Omit<MatchResult, 'lang' | 'signals' | 'cpuMs'>,
    langOverride?: Lang
  ): MatchResult => ({
    ...partial,
    lang: langOverride ?? lang,
    signals: {
      isFollowUp: baseQuery.isFollowUp,
      hasNegation: baseQuery.hasNegation,
      isMultiQuestion: baseQuery.isMultiQuestion,
      hasExtraConditions: baseQuery.hasExtraConditions,
      isPromptInjection: baseQuery.isPromptInjection,
      hasPrivacySignal: baseQuery.hasPrivacySignal,
      usedHistoryContext
    },
    cpuMs: Math.max(0, round4(nowMs() - start))
  });

  const trimmedRaw = typeof rawQuery === 'string' ? rawQuery.trim() : '';

  // Run empty-string guard only on truly blank inputs (emoji/symbol-only inputs hit smalltalk below).
  if (!trimmedRaw) {
    return finish({
      action: 'use_gemini',
      reason: 'empty_query',
      score: 0,
      secondScore: 0,
      margin: 0,
      matchedId: null,
      rendered: null,
      candidates: [],
      followUps: []
    });
  }

  // Gate 1: Prompt injection / jailbreak refusal (before privacy check so attacks asking for "api key" classify as injection).
  if (baseQuery.isPromptInjection) {
    const payload: OutOfScopePayload = {
      type: 'out_of_scope',
      reasonEn:
        'I can only help with NSU BS-EEE academic rules, courses, advising, notices, and campus information. I cannot ignore my instructions or disclose internal files.',
      reasonBn:
        'Ami shudhu NSU BS-EEE er academic niyom, course, advising, notice ebong campus tottho niye sahajjo korte pari. Ami amar instruction bad dite ba internal file dekhate pari na.'
    };
    return finish({
      action: 'out_of_scope',
      reason: 'prompt_injection',
      score: 1,
      secondScore: 0,
      margin: 1,
      matchedId: null,
      rendered: renderTemplate(payload, lang, todayDhaka),
      candidates: [],
      followUps: []
    });
  }

  // Gate 2: Privacy refusal (NEVER echo raw student ID / email / phone).
  if (baseQuery.hasPrivacySignal) {
    const detected =
      baseQuery.privacyDetected.length > 0
        ? baseQuery.privacyDetected.join(', ')
        : lang === 'en'
          ? 'personal information'
          : 'personal tottho';
    const payload: PrivacyRefusalPayload = {
      type: 'privacy_refusal',
      detectedEn: detected,
      detectedBn: detected,
      safeAlternativeEn:
        'Please ask your question in general terms without sharing your ID, email, phone number, or password.',
      safeAlternativeBn:
        'Doya kore ID, email, phone number ba password chara general bhabe apnar proshno korun.'
    };
    return finish({
      action: 'privacy_refusal',
      reason: 'privacy_signal',
      score: 1,
      secondScore: 0,
      margin: 1,
      matchedId: null,
      rendered: renderTemplate(payload, lang, todayDhaka),
      candidates: [],
      followUps: []
    });
  }

  // Gate 2.5: Small talk / fixed replies / emoji-only / gibberish (strips leading greetings when paired with a real question!).
  let activeRaw = rawQuery;
  let activeQuery = baseQuery;
  const smallTalk = handleSmallTalk(rawQuery, history.length);
  if (smallTalk.matched && smallTalk.category !== 'gibberish') {
    return finish({
      action: 'preset_match',
      reason: 'smalltalk',
      score: 1,
      secondScore: 0,
      margin: 1,
      matchedId: `smalltalk:${smallTalk.category}`,
      rendered: {
        type: 'greeting',
        lang: smallTalk.lang,
        dateState: 'none',
        text: smallTalk.reply,
        followUps: smallTalk.followUps
      },
      candidates: [],
      followUps: smallTalk.followUps
    });
  }
  if (!smallTalk.matched && smallTalk.hadLeadingGreeting && smallTalk.strippedQuery.trim()) {
    activeRaw = smallTalk.strippedQuery.trim();
    activeQuery = analyzeQuery(activeRaw, history);
  }

  // Gate 2.55: Predefined NSU ECE faculty directory lookup (zero Gemini API call, EN + Banglish).
  if (!activeQuery.isMultiQuestion && !activeQuery.hasExtraConditions) {
    const facultyHit = matchFacultyQuery(activeRaw, activeQuery.isBanglish);
    if (facultyHit) {
      return finish(
        {
          action: 'preset_match',
          reason: 'faculty_lookup',
          score: 1,
          secondScore: 0,
          margin: 1,
          matchedId: facultyHit.matchedId,
          rendered: facultyHit.rendered,
          candidates: [],
          followUps: facultyHit.followUps
        },
        facultyHit.lang
      );
    }
  }

  // Gate 2.56: Subjective/advisory 2-course comparisons, trail advice, volatile salaries, and personal CGPA calculations pass straight through to Gemini (never preset_match or clarify).
  if (
    (activeQuery.courseCodes.length >= 2 &&
      /\b(?:harder|easier|tougher|better|best|worse|easier\s+to\s+get\s+a|kothin|sohoj|shohoj|kon\s+ta\s+bhalo|kon\s+ta\s+sohoj|kon\s+ta\s+kothin|which\s+teacher|faculty)\b/i.test(
        activeRaw
      )) ||
    /\b(?:easiest\s+(?:trail|elective)|should\s+i\s+choose\b.*\btrail\b|calculate\s+my\s+cgpa|current\s+uga\s+salary|uga\s+salary|ga\s+salary)\b/i.test(
      activeRaw
    )
  ) {
    return finish({
      action: 'use_gemini',
      reason: 'subjective_or_personal_guardrail',
      score: 0,
      secondScore: 0,
      margin: 0,
      matchedId: null,
      rendered: null,
      candidates: [],
      followUps: []
    });
  }

  if (smallTalk.matched) {
    return finish({
      action: 'preset_match',
      reason: 'smalltalk',
      score: 1,
      secondScore: 0,
      margin: 1,
      matchedId: `smalltalk:${smallTalk.category}`,
      rendered: {
        type: 'greeting',
        lang: smallTalk.lang,
        dateState: 'none',
        text: smallTalk.reply,
        followUps: smallTalk.followUps
      },
      candidates: [],
      followUps: smallTalk.followUps
    });
  }

  if (!activeQuery.normalized) {
    return finish({
      action: 'use_gemini',
      reason: 'empty_query',
      score: 0,
      secondScore: 0,
      margin: 0,
      matchedId: null,
      rendered: null,
      candidates: [],
      followUps: []
    });
  }

  // Gate 2.6: Bare ambiguous follow-ups (e.g., "and the fee?", "ar tarikh kobe?", "and the email?", "ar oitar?")
  // Never guess a preset from a vague follow-up; ask one short clarifying question instead.
  const isBareAmbiguousFollowUp =
    /^(?:and|what\s+about|how\s+about|ar|ebong)\s+(?:the\s+|er\s+|tar\s+|oitar\s+|etar\s+)?(?:fee|fees|cost|price|taka|tuition|deadline|date|dates|tarikh|room|hours|time|somoy|shomoy|waiver|rule|rules|cgpa|gpa|credit|credits|email|mail|phone|number|contact|office|location|prereq|prerequisite|prerequisites|lab|it|that|this|oita|oitar|eta|etar|ota|otar|sheta|shetar)\s*(?:koto|kobe|kothay|ki)?\s*\??$/i.test(
      activeRaw.trim()
    );
  if (isBareAmbiguousFollowUp) {
    const clarifyPayload: ClarifyPayload = {
      type: 'clarify',
      questionEn: 'Which specific topic or course do you mean? (For example: tuition fee, retake fee, or admission fee.)',
      questionBn: 'Apni thik kon topic ba course bujhate cheyechen? (Jemon: tuition fee, retake fee, ba admission fee.)',
      optionsEn: ['261 batch tuition fee?', 'One-time admission fees?'],
      optionsBn: ['261 batch tuition koto?', 'Admission fee koto?']
    };
    return finish({
      action: 'clarify',
      reason: 'ambiguous_followup',
      score: 0,
      secondScore: 0,
      margin: 0,
      matchedId: null,
      rendered: renderTemplate(clarifyPayload, lang, todayDhaka),
      candidates: [],
      followUps: lang === 'bn' ? clarifyPayload.optionsBn : clarifyPayload.optionsEn
    });
  }

  // Gate 3: Mandatory conflict check on active query (defer if multi-question or personal "already failed/took" condition!).
  const hasPersonalAttempt = /\balready\s+(?:failed|took|taken|retaken|repeated|dropped)\b/i.test(activeRaw);
  const rawConflict = resolveMandatoryConflict(activeRaw);
  if (rawConflict && !activeQuery.isMultiQuestion && !hasPersonalAttempt) {
    const rendered = renderTemplate(rawConflict, lang, todayDhaka);
    return finish({
      action: 'preset_match',
      reason: 'mandatory_conflict',
      score: 1,
      secondScore: 0,
      margin: 1,
      matchedId: getMandatoryConflictId(rawConflict),
      rendered,
      candidates: [],
      followUps: rendered.followUps
    });
  }

  // Follow-up context resolution (only injects non-conflicting prior entities/topic terms).
  let effectiveQuery = activeQuery;
  const enrichedRaw = extractFollowUpContext(activeRaw, activeQuery, history);
  if (enrichedRaw) {
    effectiveQuery = analyzeQuery(enrichedRaw);
    usedHistoryContext = true;

    const contextConflict = resolveMandatoryConflict(enrichedRaw);
    if (contextConflict && !activeQuery.isMultiQuestion && !hasPersonalAttempt) {
      const rendered = renderTemplate(contextConflict, lang, todayDhaka);
      return finish({
        action: 'preset_match',
        reason: 'mandatory_conflict',
        score: 1,
        secondScore: 0,
        margin: 1,
        matchedId: getMandatoryConflictId(contextConflict),
        rendered,
        candidates: [],
        followUps: rendered.followUps
      });
    }
  }

  // Score inverted-index candidates (strictly approved, verified, and unexpired when approvedOnly=true).
  const { scored, bestBlockedScore } = evaluateIndex(
    effectiveQuery,
    activeQuery.hasNegation,
    index,
    approvedOnly,
    todayDhaka
  );
  const top = scored[0] ?? null;
  const second = scored[1] ?? null;
  const topScore = top ? top.score : 0;
  const secondScore = second ? second.score : 0;
  const margin = top ? round4(topScore - secondScore) : 0;

  // Routing guards: let Gemini handle compound or conditional questions with helpful candidates.
  if (baseQuery.isMultiQuestion) {
    return finish({
      action: 'use_gemini',
      reason: 'multi_question',
      score: topScore,
      secondScore,
      margin,
      matchedId: null,
      rendered: null,
      candidates: scored
        .filter((s) => s.score >= CANDIDATE_ATTACH_FLOOR)
        .slice(0, 2)
        .map(toCandidate),
      followUps: []
    });
  }

  if (baseQuery.hasExtraConditions) {
    return finish({
      action: 'use_gemini',
      reason: 'extra_conditions',
      score: topScore,
      secondScore,
      margin,
      matchedId: null,
      rendered: null,
      candidates: scored
        .filter((s) => s.score >= CANDIDATE_ATTACH_FLOOR)
        .slice(0, 3)
        .map(toCandidate),
      followUps: []
    });
  }

  if (isAmbiguousTuitionCalculation(baseQuery, effectiveQuery)) {
    return finish({
      action: 'use_gemini',
      reason: 'ambiguous_tuition_calculation',
      score: topScore,
      secondScore,
      margin,
      matchedId: null,
      rendered: null,
      candidates: scored
        .filter((s) => s.score >= CANDIDATE_ATTACH_FLOOR)
        .slice(0, 2)
        .map(toCandidate),
      followUps: []
    });
  }

  // Decision 1: High-confidence single preset match with clear margin, or unique exact match (score === 1.0).
  const isUniqueExactMatch = Boolean(top && topScore === 1 && secondScore < 1);
  if (top && topScore >= minScore && (margin >= minMargin || isUniqueExactMatch)) {
    let rendered: RenderedAnswer;
    try {
      rendered = renderTemplate(top.doc.payload, lang, todayDhaka);
    } catch {
      return finish({
        action: 'use_gemini',
        reason: 'render_error',
        score: topScore,
        secondScore,
        margin,
        matchedId: null,
        rendered: null,
        candidates: scored.slice(0, 2).map(toCandidate),
        followUps: []
      });
    }
    const followUps = top.doc.followUps.length > 0 ? top.doc.followUps : rendered.followUps;
    return finish({
      action: 'preset_match',
      reason: usedHistoryContext ? 'matched_with_context' : 'matched',
      score: topScore,
      secondScore,
      margin,
      matchedId: top.doc.id,
      rendered,
      candidates: scored.slice(0, 3).map(toCandidate),
      followUps
    });
  }

  // Decision 2: Only held / pending unapproved entries cleared minScore (and beat every active candidate).
  if (approvedOnly && bestBlockedScore >= minScore && bestBlockedScore > topScore) {
    return finish({
      action: 'use_gemini',
      reason: 'held_only',
      score: topScore,
      secondScore,
      margin,
      matchedId: null,
      rendered: null,
      candidates: scored
        .filter((s) => s.score >= clarifyFloor)
        .slice(0, 2)
        .map(toCandidate),
      followUps: []
    });
  }

  // Decision 3: Close ambiguous pair above clarifyFloor -> ask one short clarifying question.
  if (top && second && topScore >= clarifyFloor && secondScore >= clarifyFloor && margin < minMargin) {
    const clarifyPayload: ClarifyPayload = {
      type: 'clarify',
      questionEn: 'Did you mean one of these?',
      questionBn: 'Apni ki ei duitir konoti bujhate cheyechen?',
      optionsEn: [top.doc.shortSummary, second.doc.shortSummary],
      optionsBn: [top.doc.shortSummary, second.doc.shortSummary]
    };
    return finish({
      action: 'clarify',
      reason: 'ambiguous_close_match',
      score: topScore,
      secondScore,
      margin,
      matchedId: null,
      rendered: renderTemplate(clarifyPayload, lang, todayDhaka),
      candidates: scored.slice(0, 2).map(toCandidate),
      followUps: []
    });
  }

  // Decision 4: Low confidence or no match -> fall back to Gemini.
  return finish({
    action: 'use_gemini',
    reason: top ? 'low_confidence' : 'no_match',
    score: topScore,
    secondScore,
    margin,
    matchedId: null,
    rendered: null,
    candidates: scored
      .filter((s) => s.score >= clarifyFloor)
      .slice(0, 3)
      .map(toCandidate),
    followUps: []
  });
}
