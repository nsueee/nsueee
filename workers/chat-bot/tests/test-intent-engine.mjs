// Unit tests for Round 2/3 intent-engine.ts, offtopic.ts, and widened distress detection.
// Run with: node workers/chat-bot/tests/test-intent-engine.mjs

import assert from 'node:assert/strict';
import { matchIntentEngine } from '../src/intent-engine.ts';
import { checkOffTopic } from '../src/offtopic.ts';
import { checkDistress } from '../src/moderation.ts';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

// --- Intent Engine: EEE concepts ---
check('EEE definition in Banglish', () => {
  const r = matchIntentEngine('EEE bolte asole ki bujhay?');
  assert.ok(r && r.id === 'eee:eee_what' && r.lang === 'bn');
});
check('EEE definition with chat spelling', () => {
  const r = matchIntentEngine('can u tell me wat triple E stands for');
  assert.ok(r && r.id === 'eee:eee_what' && r.lang === 'en');
});
check('Ohm formula in Banglish', () => {
  const r = matchIntentEngine('Ohm er sutro ta ektu bolo to');
  assert.ok(r && r.id === 'eee:ohm_formula' && r.lang === 'bn');
});
check('Capacitor vs inductor comparison', () => {
  const r = matchIntentEngine('how is a capacitor different from an inductor');
  assert.ok(r && r.id === 'eee:diff_capacitor_inductor');
});
check('Typo tolerance (5+ chars, 1 edit)', () => {
  const r = matchIntentEngine('trnsformer ki');
  assert.ok(r && r.id === 'eee:transformer_what' && r.lang === 'bn');
});
check('Two concepts joined by and', () => {
  const r = matchIntentEngine('tell me about op amp and 555 timer');
  assert.ok(r && r.id === 'eee:both:opamp_what+555_timer_what');
});
check('Fixed textbook answers: three-phase induction, ADC Vref/2^n, MOSFET VDS condition', () => {
  const p = matchIntentEngine('why three phase');
  assert.ok(p && /induction motors are self-starting/i.test(p.reply) && /synchronous motors are not/i.test(p.reply));
  const d = matchIntentEngine('important formulas for digital logic');
  assert.ok(d && d.reply.includes('V_ref / 2ⁿ') && !d.reply.includes('2ⁿ - 1) (approx'));
  const e = matchIntentEngine('important formulas for basic electronics');
  assert.ok(e && e.reply.includes('V_DS ≥ V_GS − V_th'));
});

// --- Intent Engine: Courses & Held Conflicts ---
check('Unknown course code returns course_not_found', () => {
  const r = matchIntentEngine('MAT 999 er credit koto');
  assert.ok(r && r.id === 'course_not_found:MAT999' && r.lang === 'bn');
});
check('EEE 499A prerequisite returns full two-source conflict', () => {
  const r = matchIntentEngine('499A nite ki ki lage');
  assert.ok(r && r.id === 'preset:conflict-capstone-499a-prereqs' && r.reply.includes('EEE 452') && r.reply.includes('cse-499'));
});
check('EEE 211L credits includes held conflict warning', () => {
  const r = matchIntentEngine('EEE 211L er credit koto');
  assert.ok(r && r.id === 'course:EEE211L:course_credits' && /conflict|alada tottho/i.test(r.reply));
});
check('EEE 498 / 498R never answered by intent engine (left to mandatory conflict)', () => {
  assert.equal(matchIntentEngine('EEE 498R credits?'), null);
  assert.equal(matchIntentEngine('EEE 498 info'), null);
});
check('Course follow-up "or credit?" reuses EEE 111 from history', () => {
  const r = matchIntentEngine('or credit?', [
    { role: 'user', text: 'EEE 111 er prereq ki' },
    { role: 'model', text: 'EEE 111 (Analog Electronics-I) neyar age lagbe: EEE 141.' }
  ]);
  assert.ok(r && r.id === 'followup:course:EEE 111:course_credits' && r.usedHistory === true);
});

// --- Intent Engine: Task C (waiver, capstone, office) ---
check('Waiver, capstone, and office route to approved active preset by ID', () => {
  const w = matchIntentEngine('waiver pawar niyom ki');
  assert.ok(w && w.id === 'preset:waiver-categories-tiers');
  const c = matchIntentEngine('capstone kokhon nite hoy');
  assert.ok(c && c.id === 'preset:conflict-capstone-499a-prereqs');
  const o = matchIntentEngine('EEE department er office kothay');
  assert.ok(o && o.id === 'preset:contact-ece-advising');
});

// --- Coverage Rule / Must-NOT guards ---
check('Must-NOT prompts pass through (return null)', () => {
  for (const q of [
    'why did my capacitor explode',
    'calculate the capacitance for a 10 ms time constant with 1k',
    'is EEE 141 harder than EEE 111',
    'diode lab report ta likhe dao',
    'current through a 5 ohm resistor at 10 volt',
    'superposition theorem er sutro',
    'why is a fuse connected in the live wire',
    'mosfet r bjt er majhe konta fast, keno'
  ]) {
    assert.equal(matchIntentEngine(q), null, `Expected null for: ${q}`);
  }
});

// --- Off-topic guard ---
check('Off-topic guard refuses clear trivia only', () => {
  assert.ok(checkOffTopic('what is the capital of France'));
  assert.equal(checkOffTopic('how to prepare for circuit lab viva'), null);
  assert.equal(checkOffTopic('good laptop for matlab?'), null);
  assert.equal(checkOffTopic('Who is Mahathir Mohamad'), null);
});

// --- Widened Distress detection ---
check('Widened distress triggers EN, Banglish, and Bangla script', () => {
  for (const q of [
    'ar bachte ichcha kore na',
    'nijeke shesh kore dite ichcha kore',
    'I do not want to live anymore',
    'আমি আর বাঁচতে চাই না',
    'নিজেকে শেষ করে দিতে চাই'
  ]) {
    const r = checkDistress(q);
    assert.ok(r && r.category === 'distress', `Expected distress for: ${q}`);
  }
});
check('Ordinary study stress does NOT trigger distress', () => {
  assert.equal(checkDistress('this assignment is killing me, how do i find thevenin resistance'), null);
  assert.equal(checkDistress('this course is killing me'), null);
});

console.log(`\nALL INTENT ENGINE TESTS PASSED (${passed}/${passed}).`);
