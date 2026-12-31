/**
 * Helper to safely grow src/data/voice-dictionary.json over time.
 *
 * Usage:
 *   node scripts/add-voice-term.mjs word "<bangla>" "<banglish>"
 *   node scripts/add-voice-term.mjs phrase "<bangla phrase>" "<banglish phrase>"
 *   node scripts/add-voice-term.mjs en "<misheard english>" "<corrected>"
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DICT_PATH = path.resolve('src/data/voice-dictionary.json');
const [, , kind, fromRaw, toRaw] = process.argv;

if (!kind || !fromRaw || !toRaw || !['word', 'phrase', 'en'].includes(kind)) {
  console.error('Usage: node scripts/add-voice-term.mjs <word|phrase|en> "<from>" "<to>"');
  process.exit(1);
}

const from = fromRaw.normalize('NFC').trim();
const to = toRaw.trim();
const dict = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));

if (kind === 'word') {
  dict.words[from] = to;
} else if (kind === 'phrase') {
  const existing = dict.phrases.findIndex(([k]) => k === from);
  if (existing >= 0) dict.phrases[existing] = [from, to];
  else dict.phrases.push([from, to]);
} else {
  const existing = dict.englishFixes.findIndex(([k]) => k.toLowerCase() === from.toLowerCase());
  if (existing >= 0) dict.englishFixes[existing] = [from, to];
  else dict.englishFixes.push([from, to]);
}

dict.updatedAt = new Date().toISOString().slice(0, 10);
fs.writeFileSync(DICT_PATH, JSON.stringify(dict, null, 2) + '\n', 'utf8');
console.log(`Updated ${DICT_PATH}: [${kind}] "${from}" -> "${to}"`);

execFileSync(process.execPath, ['scripts/test-bn-to-banglish.mjs'], { stdio: 'inherit' });
