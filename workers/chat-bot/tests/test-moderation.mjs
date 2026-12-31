import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  checkBadWordsOrInsult,
  checkDistress,
  containsBadWordForAudit,
  resetModerationSessions
} from '../src/moderation.ts';
import { DISTRESS_REPLY, ROAST_LISTS } from '../src/moderation-lists.ts';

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

// 1. Required roast cases
check('required test messages return roasts with zero Gemini call', () => {
  resetModerationSessions();
  const r1 = checkBadWordsOrInsult('fuck', 's-req-1');
  assert.ok(r1 && r1.category === 'profanity' && r1.lang === 'en' && r1.level === 1);

  const r2 = checkBadWordsOrInsult('f u c k', 's-req-2');
  assert.ok(r2 && r2.category === 'profanity' && r2.lang === 'en' && r2.level === 1);

  const r3 = checkBadWordsOrInsult('tui bokachoda', 's-req-3');
  assert.ok(r3 && r3.category === 'profanity' && r3.lang === 'bn' && r3.level === 1);

  const r4 = checkBadWordsOrInsult('useless bot', 's-req-4');
  assert.ok(r4 && r4.category === 'insult' && r4.lang === 'en');
});

// 2. Anti-evasion tricks
check('evasion tricks (elongation, leetspeak, asterisk, dotted/spaced) trigger correctly', () => {
  resetModerationSessions();
  for (const [msg, expectedLang] of [
    ['fuuuck', 'en'],
    ['f*ck', 'en'],
    ['f**k', 'en'],
    ['sh1t', 'en'],
    ['sh!t', 'en'],
    ['a$$', 'en'],
    ['s h 1 t', 'en'],
    ['f.u.c.k', 'en'],
    ['f*u*c*k', 'en'],
    ['fu\u200Bck', 'en'],
    ['baaaal', 'bn'],
    ['chudir bhai', 'bn'],
    ['kuttar bacha', 'bn'],
    ['shuorer bacha', 'bn'],
    ['baje bot', 'bn'],
    ['faltu bot', 'bn']
  ]) {
    const r = checkBadWordsOrInsult(msg, `s-evade-${msg}`);
    assert.ok(r && r.matched, `Expected match for "${msg}"`);
    assert.equal(r.lang, expectedLang, `Wrong lang for "${msg}"`);
  }
});

// 3. Whole-message-only words: bc, mc, gud, dhon
check('bc, mc, gud, dhon trigger ONLY when whole message', () => {
  resetModerationSessions();
  for (const msg of ['bc', 'BC!', 'b c', 'mc', 'gud', 'dhon?']) {
    const r = checkBadWordsOrInsult(msg, `s-whole-${msg}`);
    assert.ok(r && r.category === 'profanity' && r.lang === 'bn', `Expected whole-msg hit for "${msg}"`);
  }
  for (const safe of ['good morning', 'gud morning', 'bc I failed the quiz', 'MC question bank', 'dhon means wealth?']) {
    assert.equal(checkBadWordsOrInsult(safe, `s-whole-safe-${safe}`), null, `False positive on "${safe}"`);
  }
});

// 4. Zero academic / NSU / Code-of-Conduct false positives
check('academic questions and sensitive policies never trigger profanity filter', () => {
  resetModerationSessions();
  const safeQueries = [
    'What is the class schedule for analog electronics?',
    'Can you help with my assignment analysis?',
    'How do I check my tuition balance on RDS?',
    'assalamu alaikum bhai',
    'What is the salary or internship stipend?',
    'How do I pass EEE 141?',
    'What is the sexual harassment policy in NSU Code of Conduct?',
    'How do I contact campus security escort?',
    'What does EEE XXX mean in the course map?',
    'Where can I get a screw and flange for lab?',
    'How do I turn the oscilloscope knob?',
    'Is there a calculator on the site?',
    'What is the prerequisite for EEE 413?',
    'Who is Mahathir Mohamad?',
    'How many credits is BIO 103?',
    'What is my password reset link?'
  ];
  for (const q of safeQueries) {
    assert.equal(checkDistress(q), null, `Distress false positive on "${q}"`);
    assert.equal(checkBadWordsOrInsult(q, `s-safe-${q}`), null, `Profanity false positive on "${q}"`);
  }
});

// 5. Distress check ALWAYS wins over bad words
check('distress messages get support reply even with swear words', () => {
  resetModerationSessions();
  for (const msg of [
    'fuck everything I want to die',
    'I am so fucking tired I want to kill myself',
    'suicide',
    'I want to end my life',
    'self harm',
    'self-harm',
    'morte chai',
    'more jete chai',
    'bachte chai na',
    'bachte chaina'
  ]) {
    const d = checkDistress(msg);
    assert.ok(d && d.category === 'distress', `Expected distress match for "${msg}"`);
    assert.equal(d.reply, DISTRESS_REPLY);
  }
});

// 6. Escalating levels & non-repeating roasts per session + isolated sessions
check('offences escalate Level 1 -> 2 -> 3+ with no repeats in same session', () => {
  resetModerationSessions();
  const sA = 'session-alpha-1';
  const sB = 'session-beta-2';

  const a1 = checkBadWordsOrInsult('fuck', sA);
  const a2 = checkBadWordsOrInsult('shit', sA);
  const a3 = checkBadWordsOrInsult('bitch', sA);
  const a4 = checkBadWordsOrInsult('wtf', sA);
  assert.equal(a1.level, 1);
  assert.equal(a2.level, 2);
  assert.equal(a3.level, 3);
  assert.equal(a4.level, 4);
  assert.ok(ROAST_LISTS.en.level1.includes(a1.reply));
  assert.ok(ROAST_LISTS.en.level2.includes(a2.reply));
  assert.ok(ROAST_LISTS.en.level3.includes(a3.reply));
  assert.ok(ROAST_LISTS.en.level3.includes(a4.reply));
  assert.notEqual(a3.reply, a4.reply, 'Level 3+ roasts must not repeat in same session');

  // Separate session starts fresh at Level 1
  const b1 = checkBadWordsOrInsult('fuck', sB);
  assert.equal(b1.level, 1);
  assert.ok(ROAST_LISTS.en.level1.includes(b1.reply));

  // Level 1 pool exhaust test (8 unique EN Level 1 roasts across 8 separate single-hit sessions? Test insults repeat guard in same session)
  const usedInsults = new Set();
  for (let i = 0; i < 3; i++) {
    const ins = checkBadWordsOrInsult('useless bot', 'session-insult-1');
    assert.ok(!usedInsults.has(ins.reply), 'Insult roast repeated inside same session');
    usedInsults.add(ins.reply);
  }
});

// 7. Mixed question + bad word asks user to resend cleanly
check('mixed question + bad word returns roast with resend-clean prompt', () => {
  resetModerationSessions();
  const rEn = checkBadWordsOrInsult('What the fuck is the prerequisite for EEE 413?', 's-mix-en');
  assert.ok(rEn && rEn.hadQuestion);
  assert.match(rEn.reply, /resend/i);

  const rBn = checkBadWordsOrInsult('bal EEE 413 er prereq ki?', 's-mix-bn');
  assert.ok(rBn && rBn.hadQuestion && rBn.lang === 'bn');
  assert.match(rBn.reply, /proshno ta abar pathao/i);
});

// 8. Every roast & distress reply contains ZERO bad words
check('no roast or distress reply contains any bad word', () => {
  const allReplies = [
    DISTRESS_REPLY,
    ...ROAST_LISTS.en.level1,
    ...ROAST_LISTS.en.level2,
    ...ROAST_LISTS.en.level3,
    ...ROAST_LISTS.bn.level1,
    ...ROAST_LISTS.bn.level2,
    ...ROAST_LISTS.bn.level3,
    ...ROAST_LISTS.insult.en,
    ...ROAST_LISTS.insult.bn
  ];
  for (const line of allReplies) {
    assert.equal(containsBadWordForAudit(line), false, `Bad word detected in roast: "${line}"`);
  }
});

// 9. Exact backend order check in index.ts (Round 2/3 Task 1 order):
// Distress -> Bad words -> Creator -> Guards -> Small talk -> Faculty -> Conflicts -> KV manifest -> Intent engine -> Presets -> Auto-cache -> Gemini
check('index.ts enforces exact Round 2/3 pipeline order', () => {
  const src = fs.readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  const pDistress = src.indexOf('checkDistress(message)');
  const pMod = src.indexOf('checkBadWordsOrInsult(message,');
  const pCreator = src.indexOf('matchCreatorQuery(message)');
  const pGuard = src.indexOf('baseQuery.isPromptInjection');
  const pSmallTalk = src.indexOf('handleSmallTalk(message,');
  const pFaculty = src.indexOf('matchFacultyQuery(activeMessage,');
  const pConflict = src.indexOf('resolveMandatoryConflict(activeMessage)');
  const pManifest = src.indexOf('readApprovedManifest(');
  const pIntent = src.indexOf('matchIntentEngine(activeMessage,');
  const pPreset = src.indexOf('matchPreset(message,');
  const pCache = src.indexOf('readCacheRecord(');
  const pGemini = src.indexOf('generativelanguage.googleapis.com');
  assert.ok(
    pDistress > 0 && pMod > 0 && pCreator > 0 && pGuard > 0 &&
    pSmallTalk > 0 && pFaculty > 0 && pConflict > 0 &&
    pManifest > 0 && pIntent > 0 && pPreset > 0 && pCache > 0 && pGemini > 0
  );
  assert.ok(pDistress < pMod, 'distress must run BEFORE bad words');
  assert.ok(pMod < pCreator, 'bad words must run BEFORE creator');
  assert.ok(pCreator < pGuard, 'creator must run BEFORE guards');
  assert.ok(pGuard < pSmallTalk, 'guards must run BEFORE small talk');
  assert.ok(pSmallTalk < pFaculty, 'small talk must run BEFORE faculty');
  assert.ok(pFaculty < pConflict, 'faculty must run BEFORE mandatory conflicts');
  assert.ok(pConflict < pManifest, 'mandatory conflicts must run BEFORE KV approved manifest');
  assert.ok(pManifest < pIntent, 'KV approved manifest must run BEFORE intent engine');
  assert.ok(pIntent < pPreset, 'intent engine must run BEFORE preset matcher');
  assert.ok(pPreset < pCache, 'preset matcher must run BEFORE auto-cache');
  assert.ok(pCache < pGemini, 'auto-cache must run BEFORE Gemini');
});

console.log(`ALL MODERATION TESTS PASSED (${passed}/${passed}).`);
