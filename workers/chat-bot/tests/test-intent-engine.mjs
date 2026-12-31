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

// --- Phase 7 Coverage & Multi-turn Follow-up Tests ---
check('Course unlocks (dynamic from courses.json)', () => {
  const r = matchIntentEngine('what does EEE 141 unlock?', []);
  assert.ok(r && r.matched && r.intent === 'course_unlocks', JSON.stringify(r));
  assert.ok(r.reply.includes('EEE 141'));
  assert.equal(r.usedHistory, false);

  const bn = matchIntentEngine('EEE 141 er por ki', []);
  assert.ok(bn && bn.matched && bn.intent === 'course_unlocks', JSON.stringify(bn));
});

check('Reverse lab link (which theory course is EEE 141L for)', () => {
  const r = matchIntentEngine('which theory course is EEE 141L for?', []);
  assert.ok(r && r.matched && r.intent === 'course_lab', JSON.stringify(r));
  assert.ok(r.reply.includes('EEE 141'));
});

check('Direct lab lookup (labs.json)', () => {
  const r = matchIntentEngine('electrical circuits lab', []);
  assert.ok(r && r.matched && r.id === 'nsu:lab:electrical-circuits', JSON.stringify(r));
  const vlsi = matchIntentEngine('vlsi lab', []);
  assert.ok(vlsi && vlsi.matched && vlsi.id === 'nsu:lab:vlsi-verilog', JSON.stringify(vlsi));
});

check('Direct grade, score, passing grade, W/I meaning (grading-policy.json)', () => {
  const bp = matchIntentEngine('what is B+ grade point', []);
  assert.ok(bp && bp.matched && bp.reply.includes('3.3'), JSON.stringify(bp));
  const am = matchIntentEngine('A- koto point', []);
  assert.ok(am && am.matched && am.reply.includes('3.7'), JSON.stringify(am));
  const sc = matchIntentEngine('85% kon grade', []);
  assert.ok(sc && sc.matched && sc.reply.includes('B'), JSON.stringify(sc));
  const pg = matchIntentEngine('passing grade', []);
  assert.ok(pg && pg.matched && pg.reply.includes('D'), JSON.stringify(pg));
  const wg = matchIntentEngine('what does W grade mean', []);
  assert.ok(wg && wg.matched && wg.reply.includes('Withdrawal'), JSON.stringify(wg));
  const ig = matchIntentEngine('I grade meaning', []);
  assert.ok(ig && ig.matched && ig.reply.includes('Incomplete'), JSON.stringify(ig));
});

check('Multi-turn course chain (EEE 141 -> prereq -> lab ache? -> er por ki?)', () => {
  const t1 = matchIntentEngine('EEE 141', []);
  assert.ok(t1 && t1.matched && t1.entities[0] === 'EEE 141');
  const h1 = [{ role: 'user', text: 'EEE 141' }, { role: 'model', text: t1.reply }];

  const t2 = matchIntentEngine('prereq', h1);
  assert.ok(t2 && t2.matched && t2.usedHistory && t2.intent === 'course_prereq', JSON.stringify(t2));
  const h2 = [...h1, { role: 'user', text: 'prereq' }, { role: 'model', text: t2.reply }];

  const t3 = matchIntentEngine('lab ache?', h2);
  assert.ok(t3 && t3.matched && t3.usedHistory && t3.intent === 'course_lab', JSON.stringify(t3));
  const h3 = [...h2, { role: 'user', text: 'lab ache?' }, { role: 'model', text: t3.reply }];

  const t4 = matchIntentEngine('er por ki?', h3);
  assert.ok(t4 && t4.matched && t4.usedHistory && t4.intent === 'course_unlocks', JSON.stringify(t4));
});

check('Multi-turn EEE concept chain (Ohm law -> formula, Capacitor -> unit, BJT -> vs MOSFET)', () => {
  const ohm = matchIntentEngine("What is Ohm's law?", []);
  assert.ok(ohm && ohm.matched);
  const f = matchIntentEngine('formula', [{ role: 'user', text: "What is Ohm's law?" }, { role: 'model', text: ohm.reply }]);
  assert.ok(f && f.matched && f.usedHistory && f.intent === 'formula', JSON.stringify(f));

  const cap = matchIntentEngine('What is a capacitor?', []);
  assert.ok(cap && cap.matched);
  const u = matchIntentEngine('unit', [{ role: 'user', text: 'What is a capacitor?' }, { role: 'model', text: cap.reply }]);
  assert.ok(u && u.matched && u.usedHistory && u.intent === 'unit', JSON.stringify(u));

  const bjt = matchIntentEngine('What is a BJT?', []);
  assert.ok(bjt && bjt.matched);
  const diff = matchIntentEngine('vs MOSFET', [{ role: 'user', text: 'What is a BJT?' }, { role: 'model', text: bjt.reply }]);
  assert.ok(diff && diff.matched && diff.usedHistory && diff.intent === 'difference', JSON.stringify(diff));
});

check('Entity switching: EEE 141 -> prereq of EEE 241 answers EEE 241', () => {
  const t1 = matchIntentEngine('EEE 141', []);
  const h = [{ role: 'user', text: 'EEE 141' }, { role: 'model', text: t1.reply }];
  const t2 = matchIntentEngine('prereq of EEE 241', h);
  assert.ok(t2 && t2.matched && !t2.usedHistory && t2.entities[0] === 'EEE 241', JSON.stringify(t2));
});

check('Empty history: bare follow-ups do not hallucinate or leak', () => {
  for (const bare of ['prereq', 'formula', 'unit', 'details', 'er por ki']) {
    assert.equal(matchIntentEngine(bare, []), null, `Expected null for empty-history "${bare}"`);
  }
});

check('Precision check: personal advice & multi-question fall through to Gemini', () => {
  const q = 'I got 2.1 CGPA and failed EEE 141, should I drop or retake?';
  assert.equal(matchIntentEngine(q, []), null);
});

console.log(`\nALL INTENT ENGINE TESTS PASSED (${passed}/${passed}).`);
