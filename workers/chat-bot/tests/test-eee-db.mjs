import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EEE_ALL_ENTRIES,
  EEE_DB_DATA,
  getEeeDbStats,
  matchEeeDatabase,
  normalizeEeeQuestion
} from '../src/eee-db.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.resolve(__dirname, '../src/index.ts');

let passed = 0;
let failed = 0;

function check(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${label}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${label}: ${err.message}`);
  }
}

const stats = getEeeDbStats();
console.log(
  `\nLoaded EEE DB: ${stats.entryCount} entries (${stats.baseEntryCount} base + ${stats.generatedEntryCount} generated), ${stats.uniquePatterns} unique normalized patterns.\n`
);

// 1. Check cross-entry collisions across ALL entries (base + generated).
check('Zero cross-entry normalized pattern collisions (base + generated)', () => {
  const seen = new Map();
  const collisions = [];
  let sameEntryDupes = 0;

  for (const entry of EEE_ALL_ENTRIES) {
    for (const rawPattern of entry.patterns) {
      const key = normalizeEeeQuestion(rawPattern);
      if (!key) continue;
      if (!seen.has(key)) {
        seen.set(key, { id: entry.id, rawPattern });
      } else {
        const prev = seen.get(key);
        if (prev.id === entry.id) {
          sameEntryDupes += 1;
        } else {
          collisions.push({ key, first: prev, second: { id: entry.id, rawPattern } });
        }
      }
    }
  }

  console.log(`      (same-entry normalized duplicates skipped cleanly: ${sameEntryDupes})`);
  if (collisions.length > 0) {
    const sample = collisions.slice(0, 10).map((c) => `"${c.key}" (${c.first.id} vs ${c.second.id})`).join('; ');
    throw new Error(`Found ${collisions.length} cross-entry collisions: ${sample}`);
  }
});

// 2. Automated test: run EVERY pattern in BOTH JSON files and verify it returns its own entry.
check('Every pattern in tipoli_eee_database.json + nsu_generated_entries.json returns its own entry', () => {
  let totalChecked = 0;
  const mismatches = [];
  for (const entry of EEE_ALL_ENTRIES) {
    assert.ok(entry.answer_en && entry.answer_en.length > 0, `Missing answer_en for ${entry.id}`);
    assert.ok(entry.answer_bn && entry.answer_bn.length > 0, `Missing answer_bn for ${entry.id}`);
    for (const rawPattern of entry.patterns) {
      totalChecked += 1;
      const res = matchEeeDatabase(rawPattern);
      if (!res || res.id !== entry.id || res.matchType !== 'exact') {
        mismatches.push({
          expectedId: entry.id,
          rawPattern,
          normalized: normalizeEeeQuestion(rawPattern),
          got: res ? `${res.id} (${res.matchType})` : 'null'
        });
      }
    }
  }
  console.log(`      (checked all ${totalChecked} patterns across ${EEE_ALL_ENTRIES.length} entries)`);
  if (mismatches.length > 0) {
    const sample = mismatches
      .slice(0, 10)
      .map((m) => `[${m.expectedId}] "${m.rawPattern}" -> "${m.normalized}" got ${m.got}`)
      .join('; ');
    throw new Error(`${mismatches.length} mismatches: ${sample}`);
  }
});

// 3. Required local answers (full 11-query list from spec).
console.log('\n--- Required Local Answer Samples (11) ---');
const requiredLocal = [
  { query: 'What is Tripoli?', expectedId: 'eee_what', expectedLang: 'en' },
  { query: 'What is Tripoli full meaning?', expectedId: 'eee_full_form', expectedLang: 'en' },
  { query: 'What does EEE do?', expectedId: 'eee_work', expectedLang: 'en' },
  { query: 'Tell me about some Tripoli formulas', expectedId: 'eee_formula', expectedLang: 'en' },
  { query: "ohm's law er formula ki", expectedId: 'ohm_formula', expectedLang: 'bn' },
  { query: 'capacitor ki kaj kore', expectedId: 'capacitor_what', expectedLang: 'bn' },
  { query: 'mosfet bujhao', expectedId: 'mosfet_what', expectedLang: 'bn' },
  { query: 'eee vs cse', expectedId: 'eee_vs_cse', expectedLang: 'en' },
  { query: 'bhai can you tell me what is a capasitor', expectedId: 'capacitor_what', expectedLang: 'en' },
  { query: 'BJT vs MOSFET', expectedId: 'diff_0', expectedLang: 'en' },
  { query: 'PWM kivabe kaj kore', expectedId: 'pwm_what', expectedLang: 'bn' }
];

for (const tc of requiredLocal) {
  check(`Local match: "${tc.query}" -> ${tc.expectedId} (${tc.expectedLang})`, () => {
    const res = matchEeeDatabase(tc.query);
    assert.ok(res, `Expected local match for "${tc.query}", got null`);
    assert.equal(res.id, tc.expectedId);
    assert.equal(res.lang, tc.expectedLang);
  });
}

// 4. Required non-general queries (must NOT get eee_what; course queries answered from NSU data).
console.log('\n--- Required Course / Specific Queries (3) ---');
check('Course match: "what is EEE141" -> course_eee_141_info (not eee_what)', () => {
  const res = matchEeeDatabase('what is EEE141');
  assert.ok(res, 'Expected course_eee_141_info');
  assert.equal(res.id, 'course_eee_141_info');
  assert.ok(res.reply.includes('Electrical Circuits I'));
});

check('Pass-through (not general EEE): "eee credit koto" -> null', () => {
  const res = matchEeeDatabase('eee credit koto');
  assert.equal(res, null);
});

check('Course match: "what is the prerequisite of eee 241" -> course_eee_241_prereq (not eee_what)', () => {
  const res = matchEeeDatabase('what is the prerequisite of eee 241');
  assert.ok(res, 'Expected course_eee_241_prereq');
  assert.equal(res.id, 'course_eee_241_prereq');
  assert.ok(res.reply.includes('EEE141'));
});

// 5. Course code forms & title variants, policy, lab, notice.
console.log('\n--- NSU Generated Data Checks ---');
check('Course code forms: eee141, eee 141, eee-141, title all match', () => {
  for (const q of ['what is eee141', 'what is eee 141', 'what is eee-141', 'what is electrical circuits i']) {
    const res = matchEeeDatabase(q);
    assert.ok(res && res.id === 'course_eee_141_info', `Failed for "${q}": got ${res?.id}`);
  }
});

check('Course credit & lab entries work', () => {
  const cr = matchEeeDatabase('eee 141 er credit koto');
  assert.ok(cr && cr.id === 'course_eee_141_credit' && cr.lang === 'bn');
  const lab = matchEeeDatabase('does eee 141 have a lab');
  assert.ok(lab && lab.id === 'course_eee_141_lab' && lab.reply.includes('EEE 141L'));
});

check('Policy, lab, and notice entries work', () => {
  const pol = matchEeeDatabase('can i retake a b+');
  assert.ok(pol && pol.id === 'policy_retake');
  const lab = matchEeeDatabase('what is electrical machines lab');
  assert.ok(lab && lab.id === 'lab_electrical_machines');
  const notice = matchEeeDatabase('spring 2027 phase 2 advising');
  assert.ok(notice && notice.id.startsWith('notice_'));
});

// 6. Verify formula UTF-8 symbols and line breaks survive intact.
check('Formulas preserve UTF-8 symbols (Ω, √, π, ², Σ) and newlines', () => {
  const eeeFormula = matchEeeDatabase('Tell me about some Tripoli formulas');
  assert.ok(eeeFormula && eeeFormula.reply.includes('\n'));
  const serialized = JSON.stringify(EEE_DB_DATA);
  assert.ok(!serialized.includes('\uFFFD'), 'Found U+FFFD replacement character in database');
  for (const sym of ['Ω', '√', 'π', '²', 'Σ']) {
    assert.ok(serialized.includes(sym), `Expected ${sym} in DB`);
  }
});

// 7. Normalization & leading/trailing filler & typo-matching rules.
console.log('\n--- Normalization & Typo Rules ---');
check('Repeated leading fillers removed only when more text follows', () => {
  const res = matchEeeDatabase('hey tipoli ok can you tell me what is tripoli bhai please');
  assert.ok(res);
  assert.equal(res.id, 'eee_what');
  assert.equal(res.matchType, 'exact');
});

check('Standalone greeting "hi" is NOT stripped to empty (matches greet)', () => {
  const res = matchEeeDatabase('hi');
  assert.ok(res);
  assert.equal(res.id, 'greet');
});

check('Curly apostrophe & word/phrase normalization', () => {
  const res = matchEeeDatabase('wht is ohm’s law fomula plz');
  assert.ok(res);
  assert.equal(res.id, 'ohm_formula');
  assert.equal(res.matchType, 'exact');
});

check('Edit distance 1 typo allowed when len >= 10 and no digits and unique', () => {
  const res = matchEeeDatabase('what is capacitxr');
  assert.ok(res);
  assert.equal(res.id, 'capacitor_what');
  assert.equal(res.matchType, 'typo');
});

check('Edit distance 1 typo rejected when normalized length < 10', () => {
  assert.equal(matchEeeDatabase('ohm lwx'), null);
});

check('Typo match rejected when query contains digits', () => {
  assert.equal(matchEeeDatabase('what is capacit0r'), null);
});

check('Edit distance 2 rejected', () => {
  assert.equal(matchEeeDatabase('what is capxxitor'), null);
});

// 8. Backend check order verification in workers/chat-bot/src/index.ts.
check('Backend check order: distress < moderation < creator < eee-db < preset < manifest < Gemini', () => {
  const src = fs.readFileSync(INDEX_PATH, 'utf8');
  const posDistress = src.indexOf('checkDistress(message)');
  const posMod = src.indexOf('checkBadWordsOrInsult(message');
  const posCreator = src.indexOf('matchCreatorQuery(message)');
  const posEee = src.indexOf('matchEeeDatabase(message)');
  const posPreset = src.indexOf('matchPreset(message');
  const posManifest = src.indexOf('readApprovedManifest(');
  const posGemini = src.indexOf('generativelanguage.googleapis.com');

  assert.ok(posDistress > 0, 'checkDistress missing');
  assert.ok(posMod > posDistress, 'moderation must be after distress');
  assert.ok(posCreator > posMod, 'creator must be after moderation');
  assert.ok(posEee > posCreator, 'eee-db must be after creator');
  assert.ok(posPreset > posEee, 'preset must be after eee-db');
  assert.ok(posManifest > posPreset, 'approved manifest must be after preset');
  assert.ok(posGemini > posManifest, 'Gemini must be after approved manifest');
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
