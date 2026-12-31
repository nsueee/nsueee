// Unit tests for Round 2/3 intent-engine.ts, offtopic.ts, and widened distress detection.
// Run with: node workers/chat-bot/tests/test-intent-engine.mjs

import assert from 'node:assert/strict';
import { matchIntentEngine } from '../src/intent-engine.ts';
import { checkOffTopic } from '../src/offtopic.ts';
import { checkDistress } from '../src/moderation.ts';
import { analyzeQuery } from '../src/normalize.ts';
import { matchPreset } from '../src/matcher.ts';
import presetIndexRaw from '../src/generated/preset-index.json' with { type: 'json' };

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

// --- Phase 8 EEE Enrichment Pack Tests ---
check('Enrichment concepts across circuits, electronics, digital, embedded, power, lab', () => {
  // New concept: CMRR
  const cmrrDef = matchIntentEngine('What is CMRR?', []);
  assert.ok(cmrrDef && cmrrDef.id === 'eee:cmrr_what', JSON.stringify(cmrrDef));
  const cmrrForm = matchIntentEngine('CMRR formula', []);
  assert.ok(cmrrForm && cmrrForm.id === 'eee:cmrr_formula', JSON.stringify(cmrrForm));
  const cmrrUnit = matchIntentEngine('CMRR unit', []);
  assert.ok(cmrrUnit && cmrrUnit.id === 'eee:unit_cmrr', JSON.stringify(cmrrUnit));
  const cmrrUse = matchIntentEngine('CMRR use', []);
  assert.ok(cmrrUse && cmrrUse.id === 'eee:use_cmrr', JSON.stringify(cmrrUse));
  const cmrrWhy = matchIntentEngine('why CMRR', []);
  assert.ok(cmrrWhy && cmrrWhy.id === 'eee:why_cmrr', JSON.stringify(cmrrWhy));

  // Merged missing fields: circuits, digital, embedded, power, lab
  assert.ok(matchIntentEngine('KCL unit', [])?.id === 'eee:unit_kcl');
  assert.ok(matchIntentEngine('Thevenin use', [])?.id === 'eee:use_thevenin');
  assert.ok(matchIntentEngine('why KVL', [])?.id === 'eee:why_kvl');
  assert.ok(matchIntentEngine('what is a multiplexer', [])?.id === 'eee:multiplexer_what');
  assert.ok(matchIntentEngine('multiplexer formula', [])?.id === 'eee:multiplexer_formula');
  assert.ok(matchIntentEngine('flip flop formula', [])?.id === 'eee:flip_flop_formula');
  assert.ok(matchIntentEngine('PWM use', [])?.id === 'eee:use_pwm');
  assert.ok(matchIntentEngine('induction motor formula', [])?.id === 'eee:induction_motor_formula');
  assert.ok(matchIntentEngine('breadboard formula', [])?.id === 'eee:breadboard_formula');
  assert.ok(matchIntentEngine('resistor color code formula', [])?.id === 'eee:color_code_formula');
  assert.ok(matchIntentEngine('oscilloscope unit', [])?.id === 'eee:unit_oscilloscope');
  assert.ok(matchIntentEngine('multimeter why', [])?.id === 'eee:why_multimeter');
});

check('X-vs-Y comparisons in English and Banglish', () => {
  const bjtMosfet = matchIntentEngine('BJT vs MOSFET', []);
  assert.ok(bjtMosfet && bjtMosfet.intent === 'difference' && bjtMosfet.id === 'eee:diff_0', JSON.stringify(bjtMosfet));

  const i2cSpi = matchIntentEngine('I2C vs SPI', []);
  assert.ok(i2cSpi && i2cSpi.intent === 'difference' && i2cSpi.id === 'eee:diff_uart_spi_i2c', JSON.stringify(i2cSpi));

  const threeWay = matchIntentEngine('I2C vs SPI vs UART', []);
  assert.ok(threeWay && threeWay.intent === 'difference' && threeWay.id === 'eee:diff_uart_spi_i2c', JSON.stringify(threeWay));

  const kvlKclBn = matchIntentEngine('KVL ar KCL er parthokko', []);
  assert.ok(kvlKclBn && kvlKclBn.intent === 'difference' && kvlKclBn.lang === 'bn' && kvlKclBn.id === 'eee:diff_kcl_kvl', JSON.stringify(kvlKclBn));

  const ramRom = matchIntentEngine('RAM vs ROM', []);
  assert.ok(ramRom && ramRom.intent === 'difference' && ramRom.id === 'eee:diff_ram_rom', JSON.stringify(ramRom));

  const combSeq = matchIntentEngine('combinational vs sequential', []);
  assert.ok(combSeq && combSeq.intent === 'difference' && combSeq.id === 'eee:diff_7', JSON.stringify(combSeq));

  const actPass = matchIntentEngine('active vs passive components', []);
  assert.ok(actPass && actPass.intent === 'difference' && actPass.id === 'eee:diff_6', JSON.stringify(actPass));
});

check('Acronym full_form intent and guardrails (no course code or faculty collision)', () => {
  const cmrr = matchIntentEngine('full form of CMRR', []);
  assert.ok(cmrr && cmrr.intent === 'full_form' && cmrr.reply.includes('Common-Mode Rejection Ratio'), JSON.stringify(cmrr));

  const pwmBn = matchIntentEngine('PWM er full form ki?', []);
  assert.ok(pwmBn && pwmBn.intent === 'full_form' && pwmBn.lang === 'bn' && pwmBn.reply.includes('Pulse Width Modulation'), JSON.stringify(pwmBn));

  const pllBn = matchIntentEngine('PLL mane ki', []);
  assert.ok(pllBn && pllBn.intent === 'full_form' && pllBn.reply.includes('Phase-Locked Loop'), JSON.stringify(pllBn));

  const dso = matchIntentEngine('what does DSO stand for', []);
  assert.ok(dso && dso.intent === 'full_form' && dso.reply.includes('Digital Storage Oscilloscope'), JSON.stringify(dso));

  // Guardrails: never hijack course codes or faculty initials
  const ffCourse = matchIntentEngine('full form of EEE 141', []);
  assert.ok(ffCourse && ffCourse.intent === 'course_info' && ffCourse.entities[0] === 'EEE 141', JSON.stringify(ffCourse));
  assert.equal(matchIntentEngine('full form of RtK', []), null);
  assert.equal(matchIntentEngine('full form of SVS', []), null);
  const eee141 = matchIntentEngine('EEE 141', []);
  assert.ok(eee141 && eee141.intent === 'course_info');
  assert.equal(matchIntentEngine('Who is RtK?', []), null);
});

check('Multi-turn enrichment chains (usedHistory=true -> cacheable=false)', () => {
  // What is BJT? -> vs MOSFET / MOSFET er sathe parthokko?
  const bjt = matchIntentEngine('What is BJT?', []);
  assert.ok(bjt && bjt.matched);
  const bjtHist = [{ role: 'user', text: 'What is BJT?' }, { role: 'model', text: bjt.reply }];
  const vsMosfet = matchIntentEngine('vs MOSFET', bjtHist);
  assert.ok(vsMosfet && vsMosfet.matched && vsMosfet.usedHistory === true && vsMosfet.intent === 'difference', JSON.stringify(vsMosfet));
  const bnDiff = matchIntentEngine('MOSFET er sathe parthokko?', bjtHist);
  assert.ok(bnDiff && bnDiff.matched && bnDiff.usedHistory === true && bnDiff.intent === 'difference', JSON.stringify(bnDiff));

  // full form of PWM -> formula
  const pwmFF = matchIntentEngine('full form of PWM', []);
  assert.ok(pwmFF && pwmFF.intent === 'full_form');
  const pwmHist = [{ role: 'user', text: 'full form of PWM' }, { role: 'model', text: pwmFF.reply }];
  const pwmFormula = matchIntentEngine('formula', pwmHist);
  assert.ok(pwmFormula && pwmFormula.matched && pwmFormula.usedHistory === true && pwmFormula.intent === 'formula', JSON.stringify(pwmFormula));

  // What is a transformer? -> formula -> unit
  const tx = matchIntentEngine('What is a transformer?', []);
  assert.ok(tx && tx.matched);
  const txH1 = [{ role: 'user', text: 'What is a transformer?' }, { role: 'model', text: tx.reply }];
  const txF = matchIntentEngine('formula', txH1);
  assert.ok(txF && txF.matched && txF.usedHistory === true && txF.intent === 'formula', JSON.stringify(txF));
  const txH2 = [...txH1, { role: 'user', text: 'formula' }, { role: 'model', text: txF.reply }];
  const txU = matchIntentEngine('unit', txH2);
  assert.ok(txU && txU.matched && txU.usedHistory === true && txU.intent === 'unit', JSON.stringify(txU));
});

check('Empty history guardrails and cache-exclusion follow-up flags', () => {
  for (const bare of ['vs MOSFET', 'full form', 'full form ki', 'parthokko', 'compare with MOSFET', 'difference with MOSFET']) {
    assert.equal(matchIntentEngine(bare, []), null, `Expected null for empty-history "${bare}"`);
  }
  for (const trig of ['full form', 'full form ki', 'parthokko', 'compare with MOSFET', 'difference with MOSFET', 'MOSFET er sathe parthokko', 'vs 241', 'vs EEE 241', 'compare with 241', 'difference with EEE 241', '241 er sathe compare koro']) {
    assert.equal(analyzeQuery(trig, []).isFollowUp, true, `Expected isFollowUp=true for "${trig}"`);
  }
});

// --- Dynamic 2-Course Comparison Tests ---
check('Course compare: explicit codes, shorthand, and lab pair', () => {
  const r1 = matchIntentEngine('EEE 141 vs EEE 241', []);
  assert.ok(r1 && r1.intent === 'course_compare' && r1.id === 'course:compare:EEE141:EEE241' && r1.lang === 'en' && !r1.usedHistory, JSON.stringify(r1));
  assert.ok(r1.reply.includes('Electrical Circuits I') && r1.reply.includes('Electrical Circuits II') && r1.reply.includes('direct prerequisite'), r1.reply);

  const r2 = matchIntentEngine('difference between EEE 141 and CSE 115', []);
  assert.ok(r2 && r2.intent === 'course_compare' && r2.id === 'course:compare:EEE141:CSE115', JSON.stringify(r2));

  const r3 = matchIntentEngine('compare 141 and 241', []);
  assert.ok(r3 && r3.intent === 'course_compare' && r3.id === 'course:compare:EEE141:EEE241', JSON.stringify(r3));

  const r4 = matchIntentEngine('EEE 141 vs 241', []);
  assert.ok(r4 && r4.intent === 'course_compare' && r4.id === 'course:compare:EEE141:EEE241', JSON.stringify(r4));

  const r5 = matchIntentEngine('EEE 141 vs 141L', []);
  assert.ok(r5 && r5.intent === 'course_compare' && r5.id === 'course:compare:EEE141:EEE141L', JSON.stringify(r5));
});

check('Course compare: Banglish and transitive prerequisite ordering', () => {
  const bn1 = matchIntentEngine('EEE 141 ar EEE 241 er parthokko ki?', []);
  assert.ok(bn1 && bn1.intent === 'course_compare' && bn1.lang === 'bn' && bn1.id === 'course:compare:EEE141:EEE241', JSON.stringify(bn1));
  assert.ok(bn1.reply.includes('direct prerequisite'), bn1.reply);

  const bn2 = matchIntentEngine('141 vs 241 kon ta age nibo?', []);
  assert.ok(bn2 && bn2.intent === 'course_compare' && bn2.lang === 'bn' && bn2.id === 'course:compare:EEE141:EEE241', JSON.stringify(bn2));

  // Transitive prereq chain: EEE 141 -> EEE 241 -> EEE 311 (or EEE 141 -> ... -> EEE 211)
  const trans = matchIntentEngine('EEE 141 vs EEE 312', []);
  assert.ok(trans && trans.intent === 'course_compare' && /earlier prerequisite|direct prerequisite/i.test(trans.reply), JSON.stringify(trans));
});

check('Course compare: multi-turn follow-up (usedHistory=true)', () => {
  const t1 = matchIntentEngine('EEE 141', []);
  assert.ok(t1 && t1.matched);
  const h = [{ role: 'user', text: 'EEE 141' }, { role: 'model', text: t1.reply }];

  const f1 = matchIntentEngine('vs 241', h);
  assert.ok(f1 && f1.intent === 'course_compare' && f1.usedHistory === true && f1.id === 'course:compare:EEE141:EEE241', JSON.stringify(f1));

  const f2 = matchIntentEngine('compare with EEE 241', h);
  assert.ok(f2 && f2.intent === 'course_compare' && f2.usedHistory === true && f2.id === 'course:compare:EEE141:EEE241', JSON.stringify(f2));

  const f3 = matchIntentEngine('241 er sathe compare koro', h);
  assert.ok(f3 && f3.intent === 'course_compare' && f3.usedHistory === true && f3.id === 'course:compare:EEE141:EEE241', JSON.stringify(f3));
});

check('Course compare: strict anti-hijack guardrails', () => {
  assert.equal(matchIntentEngine('Which is harder, EEE 141 or EEE 241?', []), null);
  assert.equal(matchIntentEngine('EEE 141 ar EEE 241 er moddhe kon ta kothin?', []), null);
  assert.equal(matchIntentEngine('vs EEE 241', []), null);
  assert.equal(matchIntentEngine('vs 241', []), null);
  assert.equal(matchIntentEngine('EEE 141 vs EEE 999', []), null);
  assert.equal(matchIntentEngine('EEE 141 vs EEE 141', []), null);
  assert.equal(matchIntentEngine('EEE 141 vs BJT', []), null);
  assert.equal(matchIntentEngine('101 vs 102', []), null); // ambiguous non-EEE bare numbers

  // Also confirm matcher.ts bypasses subjective 2-course comparisons straight to use_gemini (never preset or clarify)
  for (const subj of [
    'Which is harder, EEE 141 or EEE 241?',
    'EEE 141 ar EEE 241 er moddhe kon ta kothin?'
  ]) {
    const mRes = matchPreset(subj, presetIndexRaw, { approvedOnly: true, history: [] });
    assert.equal(mRes.action, 'use_gemini', `Expected matcher use_gemini for "${subj}", got ${mRes.action} (${mRes.reason})`);
  }
});

console.log(`\nALL INTENT ENGINE TESTS PASSED (${passed}/${passed}).`);
