// Local basic EEE Q&A database loader and matcher (zero Gemini API call).
// Reads editable data/tipoli_eee_database.json + generated data/nsu_generated_entries.json directly —
// add manual entries or patterns to tipoli_eee_database.json without changing any code in this file.

import eeeDbRaw from '../data/tipoli_eee_database.json' with { type: 'json' };
import nsuGeneratedRaw from '../data/nsu_generated_entries.json' with { type: 'json' };

export interface EeeDbNormalization {
  phrases: Record<string, string>;
  words: Record<string, string>;
  leading_fillers?: string[];
  trailing_fillers: string[];
}

export interface EeeDbEntry {
  id: string;
  patterns: string[];
  answer_en: string;
  answer_bn: string;
}

export interface EeeDbFile {
  normalization: EeeDbNormalization;
  entries: EeeDbEntry[];
}

export interface NsuGeneratedFile {
  generatedAt?: string;
  entries: EeeDbEntry[];
}

export type EeeDbLang = 'en' | 'bn';

export interface EeeDbMatchResult {
  matched: true;
  id: string;
  lang: EeeDbLang;
  matchType: 'exact' | 'typo';
  normalizedQuery: string;
  reply: string;
}

// Banglish cue words specified for selecting answer_bn vs answer_en.
const BANGLISH_ANSWER_WORDS: ReadonlySet<string> = new Set([
  'ki',
  'er',
  'ke',
  'mane',
  'bolo',
  'bujhao',
  'bujhiye',
  'dao',
  'koto',
  'keno',
  'naki',
  'porte',
  'pore',
  'pora',
  'ache',
  'tumi',
  'kore',
  'kaj',
  'kothin',
  'bhalo',
  'niye',
  'somporke',
  'jinish',
  'sutro',
  'lagbe'
]);

const NON_ALLOWED_CHARS_RE = /[^a-z0-9'\-\s]/g;
const MULTI_SPACE_RE = /\s+/g;
const DIGIT_RE = /\d/;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > 1) return false;

  if (lenA === lenB) {
    let diffs = 0;
    for (let i = 0; i < lenA; i++) {
      if (a.charCodeAt(i) !== b.charCodeAt(i)) {
        diffs += 1;
        if (diffs > 1) return false;
      }
    }
    return diffs === 1;
  }

  // Ensure `short` is strictly 1 character shorter than `long`.
  const shortStr = lenA < lenB ? a : b;
  const longStr = lenA < lenB ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shortStr.length && j < longStr.length) {
    if (shortStr.charCodeAt(i) === longStr.charCodeAt(j)) {
      i += 1;
      j += 1;
    } else if (!skipped) {
      skipped = true;
      j += 1;
    } else {
      return false;
    }
  }
  return true;
}

interface CompiledEeeDb {
  phraseRules: Array<{ regex: RegExp; replacement: string }>;
  words: Record<string, string>;
  leadingFillers: string[][];
  trailingFillers: Set<string>;
  exactMap: Map<string, EeeDbEntry>;
  patternsByLen: Map<number, Array<{ pattern: string; entry: EeeDbEntry }>>;
}

function buildCompiledDb(norm: EeeDbNormalization, allEntries: EeeDbEntry[]): CompiledEeeDb {
  const safeNorm = norm || { phrases: {}, words: {}, leading_fillers: [], trailing_fillers: [] };
  const phraseEntries = Object.entries(safeNorm.phrases || {}).sort((a, b) => b[0].length - a[0].length);
  const phraseRules = phraseEntries.map(([rawPhrase, replacement]) => {
    const phrase = rawPhrase.toLowerCase().replace(/’/g, "'");
    const regex = new RegExp(`(?<![a-z0-9])${escapeRegExp(phrase)}(?![a-z0-9])`, 'g');
    return { regex, replacement: replacement.toLowerCase() };
  });

  const words: Record<string, string> = Object.create(null);
  for (const [k, v] of Object.entries(safeNorm.words || {})) {
    words[k.toLowerCase().replace(/’/g, "'")] = v.toLowerCase();
  }

  // Sort leading fillers longest-first (by token count, then character length).
  const leadingFillers = (safeNorm.leading_fillers || [])
    .map((f) =>
      f
        .toLowerCase()
        .replace(/’/g, "'")
        .replace(NON_ALLOWED_CHARS_RE, ' ')
        .split(MULTI_SPACE_RE)
        .filter(Boolean)
    )
    .filter((toks) => toks.length > 0)
    .sort((a, b) => b.length - a.length || b.join(' ').length - a.join(' ').length);

  const trailingFillers = new Set(
    (safeNorm.trailing_fillers || []).map((w) => w.toLowerCase().trim()).filter(Boolean)
  );

  const compiled: CompiledEeeDb = {
    phraseRules,
    words,
    leadingFillers,
    trailingFillers,
    exactMap: new Map(),
    patternsByLen: new Map()
  };

  for (const entry of allEntries || []) {
    if (!entry || typeof entry.id !== 'string' || !Array.isArray(entry.patterns)) continue;
    for (const rawPattern of entry.patterns) {
      if (typeof rawPattern !== 'string') continue;
      const key = normalizeWithCompiled(rawPattern, compiled);
      if (!key) continue;
      if (!compiled.exactMap.has(key)) {
        compiled.exactMap.set(key, entry);
        const bucket = compiled.patternsByLen.get(key.length);
        if (bucket) bucket.push({ pattern: key, entry });
        else compiled.patternsByLen.set(key.length, [{ pattern: key, entry }]);
      }
    }
  }

  return compiled;
}

function normalizeWithCompiled(raw: string, compiled: CompiledEeeDb): string {
  // a. lowercase and turn ’ into '
  let text = raw.toLowerCase().replace(/’/g, "'");
  // b. apply phrases as whole words
  for (const rule of compiled.phraseRules) {
    text = text.replace(rule.regex, rule.replacement);
  }
  // c. replace every character except a-z, 0-9, apostrophe, hyphen and space with a space
  text = text.replace(NON_ALLOWED_CHARS_RE, ' ');
  // d. split on spaces, apply words, drop empty words
  const tokens: string[] = [];
  for (const part of text.split(MULTI_SPACE_RE)) {
    if (!part) continue;
    const mapped = Object.prototype.hasOwnProperty.call(compiled.words, part)
      ? compiled.words[part]
      : part;
    if (!mapped) continue;
    for (const sub of mapped.split(MULTI_SPACE_RE)) {
      if (sub) tokens.push(sub);
    }
  }
  // e. remove trailing fillers
  while (tokens.length > 0 && compiled.trailingFillers.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  // f. repeatedly remove a leading filler if more text follows it
  let removed = true;
  while (removed && tokens.length > 1) {
    removed = false;
    for (const filler of compiled.leadingFillers) {
      if (tokens.length <= filler.length) continue;
      let matches = true;
      for (let i = 0; i < filler.length; i++) {
        if (tokens[i] !== filler[i]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        tokens.splice(0, filler.length);
        removed = true;
        break;
      }
    }
  }
  return tokens.join(' ');
}

function detectEeeLang(normalizedQuery: string): EeeDbLang {
  for (const tok of normalizedQuery.split(' ')) {
    if (BANGLISH_ANSWER_WORDS.has(tok)) return 'bn';
  }
  return 'en';
}

// Build ONE lookup map once at module/server start.
export const EEE_DB_DATA = eeeDbRaw as unknown as EeeDbFile;
export const NSU_GENERATED_DATA = nsuGeneratedRaw as unknown as NsuGeneratedFile;
export const EEE_ALL_ENTRIES: EeeDbEntry[] = [
  ...(EEE_DB_DATA.entries || []),
  ...(NSU_GENERATED_DATA.entries || [])
];
const COMPILED_EEE_DB = buildCompiledDb(EEE_DB_DATA.normalization, EEE_ALL_ENTRIES);

export function normalizeEeeQuestion(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return normalizeWithCompiled(raw, COMPILED_EEE_DB);
}

export function matchEeeDatabase(raw: string): EeeDbMatchResult | null {
  if (!raw || typeof raw !== 'string') return null;
  const normalized = normalizeWithCompiled(raw, COMPILED_EEE_DB);
  if (!normalized) return null;

  // Step 3: Exact match in lookup map (no Gemini call).
  const exactEntry = COMPILED_EEE_DB.exactMap.get(normalized);
  if (exactEntry) {
    const lang = detectEeeLang(normalized);
    return {
      matched: true,
      id: exactEntry.id,
      lang,
      matchType: 'exact',
      normalizedQuery: normalized,
      reply: lang === 'bn' ? exactEntry.answer_bn : exactEntry.answer_en
    };
  }

  // Step 4: One typo (edit distance 1), only for questions >= 10 chars,
  // never when containing digits, and only when EXACTLY ONE entry matches.
  if (normalized.length >= 10 && !DIGIT_RE.test(normalized)) {
    const matchedEntries = new Map<string, EeeDbEntry>();
    for (const targetLen of [normalized.length - 1, normalized.length, normalized.length + 1]) {
      const bucket = COMPILED_EEE_DB.patternsByLen.get(targetLen);
      if (!bucket) continue;
      for (const item of bucket) {
        if (matchedEntries.has(item.entry.id)) continue;
        if (editDistanceAtMostOne(normalized, item.pattern)) {
          matchedEntries.set(item.entry.id, item.entry);
          if (matchedEntries.size > 1) {
            return null; // Ambiguous — do not guess!
          }
        }
      }
    }
    if (matchedEntries.size === 1) {
      const entry = matchedEntries.values().next().value as EeeDbEntry;
      const lang = detectEeeLang(normalized);
      return {
        matched: true,
        id: entry.id,
        lang,
        matchType: 'typo',
        normalizedQuery: normalized,
        reply: lang === 'bn' ? entry.answer_bn : entry.answer_en
      };
    }
  }

  return null;
}

export function getEeeDbStats(): { entryCount: number; baseEntryCount: number; generatedEntryCount: number; uniquePatterns: number } {
  return {
    entryCount: EEE_ALL_ENTRIES.length,
    baseEntryCount: EEE_DB_DATA.entries.length,
    generatedEntryCount: NSU_GENERATED_DATA.entries.length,
    uniquePatterns: COMPILED_EEE_DB.exactMap.size
  };
}
