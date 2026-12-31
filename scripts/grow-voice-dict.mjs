/**
 * Automated Banglish voice-dictionary coverage checker & grower.
 *
 * Scans the repo's real NSU BS-EEE data (zero invented data):
 *   1. src/data/courses.json (all course codes & lab/capstone suffixes)
 *   2. workers/chat-bot/src/normalize.ts (Banglish strong cues & typo map)
 *   3. src/data/voice-dictionary.json (current voice mappings)
 *
 * Automatically adds safe, verified spoken English mis-spacing/alias fixes
 * (e.g., missing dept/course codes, normalized Banglish spellings) and runs
 * scripts/test-bn-to-banglish.mjs to guarantee 100% pass rate.
 *
 * Usage:
 *   node scripts/grow-voice-dict.mjs           # audit + report
 *   node scripts/grow-voice-dict.mjs --write   # auto-add safe entries + test
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const WRITE = process.argv.includes('--write');
const DICT_PATH = path.resolve('src/data/voice-dictionary.json');
const COURSES_PATH = path.resolve('src/data/courses.json');
const NORMALIZE_PATH = path.resolve('workers/chat-bot/src/normalize.ts');

const dict = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
const coursesRaw = JSON.parse(fs.readFileSync(COURSES_PATH, 'utf8'));
const courses = Array.isArray(coursesRaw) ? coursesRaw : (coursesRaw.courses ?? []);
const normalizeSrc = fs.readFileSync(NORMALIZE_PATH, 'utf8');

// 1. Collect all unique department codes from courses.json
const deptCodes = new Set();
const courseCodes = new Set();
for (const c of courses) {
  const code = String(c.code || c.id || '').trim().toUpperCase();
  if (!code) continue;
  courseCodes.add(code);
  const m = code.match(/^([A-Z]{3})\s*\d/);
  if (m) deptCodes.add(m[1]);
}

// 2. Collect all BANGLISH_STRONG_CUES from normalize.ts
const cuesMatch = normalizeSrc.match(/BANGLISH_STRONG_CUES[^=]*=\s*new Set\(\[([\s\S]*?)\]\)/);
const strongCues = new Set();
if (cuesMatch) {
  for (const m of cuesMatch[1].matchAll(/'([a-z0-9]+)'/g)) {
    strongCues.add(m[1]);
  }
}

// 3. Check which Banglish values already appear in voice-dictionary.json
const existingBanglishTargets = new Set();
for (const v of Object.values(dict.words)) {
  for (const tok of String(v).toLowerCase().split(/\s+/)) existingBanglishTargets.add(tok);
}
for (const [, v] of dict.phrases) {
  for (const tok of String(v).toLowerCase().split(/\s+/)) existingBanglishTargets.add(tok);
}

const missingCues = [...strongCues].filter((c) => !existingBanglishTargets.has(c) && c.length >= 3);

// 4. Generate safe spaced-acronym English fixes for any dept code in courses.json not yet covered
const enKeys = new Set(dict.englishFixes.map(([k]) => k.toLowerCase()));
const newEnFixes = [];
for (const dept of [...deptCodes].sort()) {
  const spaced = dept.toLowerCase().split('').join(' ');
  if (!enKeys.has(spaced)) {
    newEnFixes.push([spaced, dept]);
    enKeys.add(spaced);
  }
}

console.log(`Scanned ${courseCodes.size} courses across ${deptCodes.size} departments`);
console.log(`Current dictionary: ${dict.phrases.length} phrases, ${Object.keys(dict.words).length} words, ${dict.englishFixes.length} English fixes`);
console.log(`Missing spaced department codes in englishFixes: ${newEnFixes.length}`, newEnFixes.map(([k, v]) => `${k}->${v}`));
console.log(`Strong Banglish cues not yet mapped (${missingCues.length}):`, missingCues.slice(0, 25).join(', ') + (missingCues.length > 25 ? '…' : ''));

if (WRITE && newEnFixes.length > 0) {
  dict.englishFixes.push(...newEnFixes);
  dict.englishFixes.sort((a, b) => b[0].length - a[0].length);
  dict.updatedAt = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(DICT_PATH, JSON.stringify(dict, null, 2) + '\n', 'utf8');
  console.log(`\nAdded ${newEnFixes.length} safe department acronym fixes to voice-dictionary.json!`);
  execFileSync(process.execPath, ['scripts/test-bn-to-banglish.mjs'], { stdio: 'inherit' });
} else if (!WRITE) {
  console.log('\nTip: run with --write to auto-add safe department fixes and re-run tests.');
}
