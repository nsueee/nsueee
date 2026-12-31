import assert from 'node:assert/strict';
import {
  CREATOR_ANSWERS,
  CREATOR_FACTS,
  matchCreatorQuery,
  resetCreatorRandomState
} from '../src/creator.ts';

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

const enSet = new Set(CREATOR_ANSWERS.en);
const bnSet = new Set(CREATOR_ANSWERS.bn);

// 1. Answer list integrity & privacy guard
check('answer lists match requested counts and contain no private details', () => {
  assert.equal(CREATOR_ANSWERS.en.length, 7);
  assert.equal(CREATOR_ANSWERS.bn.length, 2);
  assert.equal(CREATOR_FACTS.length, 5);
  assert.ok(CREATOR_FACTS[0].includes('https://mahathirjneloy.github.io/'), 'CREATOR_FACTS must reference personal website');
  for (const ans of [...CREATOR_ANSWERS.en, ...CREATOR_ANSWERS.bn]) {
    assert.ok(!/\b\d{7,10}\b/.test(ans), `Unexpected ID-like digits in: ${ans}`);
    assert.ok(!/01[3-9]\d{8}/.test(ans), `Unexpected phone number in: ${ans}`);
    assert.ok(!/@/.test(ans), `Unexpected email in: ${ans}`);
  }
});

// 2. All required English names & styles
check('English name variations and styles match EN answers', () => {
  const cases = [
    'Mahathir',
    'Neloy',
    'Niloy',
    'Mahathir Neloy',
    'Mahathir Niloy',
    'Mahathir J Neloy',
    'Mahathir Jaman',
    'Mahathir Jaman Neloy',
    'Md Mahathir Jaman Neloy',
    'Md. Mahathir Jaman Neloy',
    'who is Mahathir',
    'Who is  Mahathir???',
    'about Neloy',
    'tell me about Mahathir J. Neloy',
    'do you know Niloy?',
    'who made you',
    'who created you',
    'who is your creator',
    'who is your developer',
    'who built this website',
    'who is Mahatir',
    'Mah\u200Bathir',
    'who creatd tipoli',
    'tell me about NeeloY',
    'who is Mahathir 2111234042'
  ];
  for (const q of cases) {
    const res = matchCreatorQuery(q);
    assert.ok(res && res.matched, `Expected creator match for: "${q}"`);
    assert.equal(res.lang, 'en', `Expected EN lang for: "${q}"`);
    assert.ok(enSet.has(res.reply), `Unexpected reply for: "${q}" -> ${res.reply}`);
  }
});

// 3. Bangla & Banglish names & styles (incl. decomposed nukta form)
check('Bangla and Banglish queries match BN answers', () => {
  const cases = [
    'Neloy ke?',
    'Mahathir ke',
    'tomake ke banaise',
    'tomake ke bnaise?',
    'Niloy somporke bolo',
    'মাহাথির',
    'নিলয়',
    'নিলয়',
    'মাহাথির কে',
    'নিলয় কে?',
    'তোমাকে কে বানাইছে'
  ];
  for (const q of cases) {
    const res = matchCreatorQuery(q);
    assert.ok(res && res.matched, `Expected creator match for: "${q}"`);
    assert.equal(res.lang, 'bn', `Expected BN lang for: "${q}"`);
    assert.ok(bnSet.has(res.reply), `Unexpected BN reply for: "${q}" -> ${res.reply}`);
  }
});

// 4. Exclusions — Mahathir Mohamad / Malaysia PM & normal course questions must NOT match
check('Mahathir Mohamad and normal questions pass through to normal flow', () => {
  const skipCases = [
    'Who is Mahathir Mohamad',
    'Who is Mahathir Mohammad?',
    'Tell me about Tun Mahathir bin Mohamad',
    'Who was Malaysian PM Mahathir',
    'who is Mahathir Muhamad',
    'মাহাথির মোহাম্মদ কে?',
    'What is the prerequisite for EEE 413?',
    'How much is the tuition fee per credit for batch 261?',
    'Who is the ECE Department Chair?',
    'Can I retake a B+?',
    'Who built NSU campus?',
    'Who created this PDF?'
  ];
  for (const q of skipCases) {
    const res = matchCreatorQuery(q);
    assert.equal(res, null, `Should NOT match creator for: "${q}"`);
  }
});

// 5. Never repeats previous consecutive answer
check('random selection never repeats immediately previous answer', () => {
  resetCreatorRandomState();
  let prevEn = '';
  for (let i = 0; i < 40; i++) {
    const r = matchCreatorQuery('who made you');
    assert.ok(r);
    assert.notEqual(r.reply, prevEn, `Repeated EN reply on iteration ${i}`);
    prevEn = r.reply;
  }
  let prevBn = '';
  for (let i = 0; i < 20; i++) {
    const r = matchCreatorQuery('tomake ke banaise');
    assert.ok(r);
    assert.notEqual(r.reply, prevBn, `Repeated BN reply on iteration ${i}`);
    prevBn = r.reply;
  }
});

// 6. Verify index.ts executes matchCreatorQuery BEFORE matchPreset (privacy filter), KV cache, and Gemini
import fs from 'node:fs';
import { matchPreset } from '../src/matcher.ts';

check('index.ts runs creator check before privacy filter, presets, KV cache, and Gemini', () => {
  const src = fs.readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  const creatorPos = src.indexOf('matchCreatorQuery(message)');
  const presetPos = src.indexOf('matchPreset(message,');
  const kvPos = src.indexOf('readApprovedManifest(');
  const geminiPos = src.indexOf('generativelanguage.googleapis.com');
  assert.ok(creatorPos > 0, 'matchCreatorQuery must be wired in index.ts');
  assert.ok(creatorPos < presetPos, 'matchCreatorQuery must run BEFORE matchPreset (privacy filter)');
  assert.ok(creatorPos < kvPos, 'matchCreatorQuery must run BEFORE KV cache');
  assert.ok(creatorPos < geminiPos, 'matchCreatorQuery must run BEFORE Gemini API');
});

// 7. Verify exact required test queries (pass-throughs behave normally in preset matcher)
check('required pass-through queries behave normally in matcher', () => {
  const presetIndex = JSON.parse(
    fs.readFileSync(new URL('../src/generated/preset-index.json', import.meta.url), 'utf8')
  );
  // "Who is Mahathir Mohamad" skips creator and goes to normal flow (not creator)
  assert.equal(matchCreatorQuery('Who is Mahathir Mohamad'), null);
  const pmMatch = matchPreset('Who is Mahathir Mohamad', presetIndex, { approvedOnly: true });
  assert.notEqual(pmMatch.matchedId, 'creator:mahathir');

  // Normal course question skips creator and hits normal preset flow
  assert.equal(matchCreatorQuery('What is the prerequisite for EEE 413?'), null);
  const courseMatch = matchPreset('What is the prerequisite for EEE 413?', presetIndex, { approvedOnly: true });
  assert.equal(courseMatch.action, 'preset_match');
  assert.equal(courseMatch.matchedId, 'course-eee-413');
});

// 8. Check exact required creator test inputs & print sample outputs
const sampleInputs = ['who is Mahathir', 'Neloy ke?', 'who made you', 'Md. Mahathir Jaman Neloy'];
for (const q of sampleInputs) {
  const r = matchCreatorQuery(q);
  assert.ok(r && r.matched, `Expected hit for "${q}"`);
  console.log(`  [HIT ${r.lang}/${r.reason}] "${q}" -> ${r.reply}`);
}

console.log(`ALL CREATOR TESTS PASSED (${passed}/${passed}).`);
