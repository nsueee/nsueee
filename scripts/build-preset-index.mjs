import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeTextForMatch,
  tokenizeForIndex,
  extractCourseCodes,
  extractGrades,
  extractBatchIds,
  extractYears,
  extractPhases,
  extractSemesters
} from '../workers/chat-bot/src/normalize.ts';
import { COMMON_EXTRA_VARIANTS } from '../workers/chat-bot/src/common-aliases.ts';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPT_DIR, '..');
const PRESETS_DIR = path.join(ROOT, 'workers', 'chat-bot', 'presets');
const OUT_FILE = path.join(ROOT, 'workers', 'chat-bot', 'src', 'generated', 'preset-index.json');

const DHAKA_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortedUnique(iterable) {
  return Array.from(new Set(iterable)).sort(compareStrings);
}

function addAll(targetSet, iterable) {
  if (!iterable) return;
  for (const item of iterable) {
    if (typeof item === 'string' && item.length > 0) {
      targetSet.add(item);
    }
  }
}

function collectTokens(strings) {
  const tokenSet = new Set();
  for (const raw of strings) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    addAll(tokenSet, tokenizeForIndex(raw));
  }
  return Array.from(tokenSet).sort(compareStrings);
}

function collectExtracted(extractor, strings) {
  const out = new Set();
  for (const raw of strings) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    addAll(out, extractor(raw));
  }
  return Array.from(out).sort(compareStrings);
}

function extractBigrams(normText) {
  const parts = normText.split(/\s+/).filter(Boolean);
  const bigrams = [];
  for (let i = 0; i < parts.length - 1; i++) {
    bigrams.push(`${parts[i]} ${parts[i + 1]}`);
  }
  return bigrams;
}

function validateEntry(entry, fileName) {
  if (!entry || typeof entry !== 'object') {
    throw new Error(`Invalid preset entry (not an object) in ${fileName}`);
  }
  for (const field of ['id', 'type', 'topic', 'status', 'sourceUrl', 'lastVerified']) {
    if (typeof entry[field] !== 'string' || !entry[field].trim()) {
      throw new Error(`Missing or invalid "${field}" in ${fileName} (id=${String(entry.id)})`);
    }
  }
  if (!Array.isArray(entry.variants) || entry.variants.length === 0) {
    throw new Error(`Entry "${entry.id}" in ${fileName} must have a non-empty variants array`);
  }
  if (!entry.payload || typeof entry.payload !== 'object') {
    throw new Error(`Entry "${entry.id}" in ${fileName} must have a payload object`);
  }
}

function buildDoc(entry, idx) {
  const idText = entry.id.replace(/[-_]+/g, ' ');
  const baseVariants = entry.variants.filter((v) => typeof v === 'string');
  const extraVariants = Array.isArray(COMMON_EXTRA_VARIANTS[entry.id])
    ? COMMON_EXTRA_VARIANTS[entry.id].filter((v) => typeof v === 'string')
    : [];
  const variants = Array.from(new Set([...baseVariants, ...extraVariants]));
  const keywords = Array.isArray(entry.keywords) ? entry.keywords.filter((k) => typeof k === 'string') : [];
  const synonyms = Array.isArray(entry.synonyms) ? entry.synonyms.filter((s) => typeof s === 'string') : [];
  const blockerWords = Array.isArray(entry.blockerWords) ? entry.blockerWords.filter((b) => typeof b === 'string') : [];
  const followUps = Array.isArray(entry.followUps) ? entry.followUps.filter((f) => typeof f === 'string') : [];
  const shortSummary = typeof entry.shortSummary === 'string' ? entry.shortSummary : '';

  const normalizedVariants = [];
  const variantTokenSets = [];
  const bigramSet = new Set();
  const allTokenSet = new Set();

  for (const rawVariant of variants) {
    const normV = normalizeTextForMatch(rawVariant);
    if (!normV) continue;
    normalizedVariants.push(normV);

    const vTokens = sortedUnique(
      Array.from(tokenizeForIndex(rawVariant) || []).filter((t) => typeof t === 'string' && t.length > 0)
    );
    variantTokenSets.push(vTokens);
    addAll(allTokenSet, vTokens);
    addAll(bigramSet, extractBigrams(normV));
  }

  const keywordTokens = collectTokens(keywords);
  const synonymTokens = collectTokens(synonyms);
  addAll(allTokenSet, keywordTokens);
  addAll(allTokenSet, synonymTokens);

  const allTokens = Array.from(allTokenSet).sort(compareStrings);
  const bigrams = Array.from(bigramSet).sort(compareStrings);
  const blockerPhrases = sortedUnique(
    blockerWords.map((b) => normalizeTextForMatch(b)).filter(Boolean)
  );

  // Never extract courseCodes from blockerWords!
  const courseCodes = collectExtracted(extractCourseCodes, [idText, ...keywords, ...variants, shortSummary]);
  const grades = collectExtracted(extractGrades, [...variants, ...keywords]);
  const idKwVars = [idText, ...keywords, ...variants];
  const batchIds = collectExtracted(extractBatchIds, idKwVars);
  const years = collectExtracted(extractYears, idKwVars);
  const phases = collectExtracted(extractPhases, idKwVars);
  const semesters = collectExtracted(extractSemesters, idKwVars);

  const verificationStatus = entry.verification?.status ?? 'unknown';

  const doc = {
    idx,
    id: entry.id,
    type: entry.type,
    topic: entry.topic,
    status: entry.status,
    verificationStatus,
    shortSummary,
    sourceUrl: entry.sourceUrl,
    lastVerified: entry.lastVerified,
    expiry: entry.expiry ?? null,
    ...(entry.oldDocFlag ? { oldDocFlag: entry.oldDocFlag } : {}),
    followUps,
    normalizedVariants,
    variantTokenSets,
    keywordTokens,
    synonymTokens,
    allTokens,
    bigrams,
    blockerPhrases,
    courseCodes,
    grades,
    batchIds,
    years,
    phases,
    semesters,
    payload: entry.payload
  };

  return doc;
}

async function main() {
  const startMs = performance.now();

  const dirEntries = await fs.readdir(PRESETS_DIR);
  const batchFiles = dirEntries
    .filter((f) => /^batch-.*\.json$/.test(f) || f === 'cms-custom-presets.json')
    .sort(compareStrings);

  if (batchFiles.length === 0) {
    throw new Error(`No preset JSON files found in ${PRESETS_DIR}`);
  }

  const rawEntries = [];
  const seenIds = new Set();

  for (const fileName of batchFiles) {
    const filePath = path.join(PRESETS_DIR, fileName);
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.entries)
        ? parsed.entries
        : null;
    if (!list) {
      throw new Error(`Expected JSON array or { entries: [] } in ${fileName}`);
    }
    for (const rawEntry of list) {
      const entry =
        typeof rawEntry?.payload === 'string'
          ? { ...rawEntry, payload: JSON.parse(rawEntry.payload) }
          : rawEntry;
      validateEntry(entry, fileName);
      if (seenIds.has(entry.id)) {
        throw new Error(`Duplicate preset id "${entry.id}" found in ${fileName}`);
      }
      seenIds.add(entry.id);
      rawEntries.push(entry);
    }
  }

  rawEntries.sort((a, b) => compareStrings(a.id, b.id));

  const docs = rawEntries.map((entry, idx) => buildDoc(entry, idx));
  const N = docs.length;

  const invertedMap = new Map();
  for (const doc of docs) {
    for (const token of doc.allTokens) {
      let postings = invertedMap.get(token);
      if (!postings) {
        postings = [];
        invertedMap.set(token, postings);
      }
      postings.push(doc.idx);
    }
  }

  const sortedTokens = Array.from(invertedMap.keys()).sort(compareStrings);
  const idf = Object.create(null);
  const inverted = Object.create(null);

  for (const token of sortedTokens) {
    const postings = invertedMap.get(token);
    const df = postings.length;
    idf[token] = Math.round((Math.log((N + 1) / (df + 1)) + 1) * 1000) / 1000;
    inverted[token] = postings;
  }

  const index = {
    version: 1,
    generatedAt: DHAKA_DATE_FMT.format(new Date()),
    entryCount: N,
    idf,
    inverted,
    docs
  };

  // Compact single-line JSON for small bundle size & fast cold parse inside Workers Free.
  const json = JSON.stringify(index);

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, json, 'utf8');

  const bytes = Buffer.byteLength(json, 'utf8');
  const elapsedMs = Math.round(performance.now() - startMs);
  console.log(
    `Built preset index: ${N} entries from ${batchFiles.length} batch files, ` +
    `${sortedTokens.length} unique tokens -> ${path.relative(ROOT, OUT_FILE)} ` +
    `(${bytes} bytes / ${(bytes / 1024).toFixed(1)} KB) in ${elapsedMs} ms`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
