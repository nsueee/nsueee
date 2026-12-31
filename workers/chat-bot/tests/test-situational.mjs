// Tests for situational English/Banglish matching, multi-turn follow-up chains,
// no-cache follow-up triggers, and anti-hijack guardrails.
// Run with: node workers/chat-bot/tests/test-situational.mjs

import assert from 'node:assert/strict';
import { matchIntentEngine } from '../src/intent-engine.ts';
import { analyzeQuery } from '../src/normalize.ts';
import { isPersonalMultiConditionDilemma } from '../src/situational.ts';
import { resolveMandatoryConflict } from '../src/templates.ts';
import { checkCacheEligibility } from '../src/cache.ts';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

// --- 4 Multi-turn test chains from nsu_banglish_situational_qa.json ---
check('Chain 1: banglish_probation_chain (3 turns, local, follow-ups uncacheable)', () => {
  const t1q = 'CGPA 2.00 er niche gele ki hoy?';
  const r1 = matchIntentEngine(t1q, []);
  assert.ok(r1 && r1.id === 'sit:probation_low_cgpa' && r1.usedHistory === false && r1.lang === 'bn');
  assert.ok(/3 term/i.test(r1.reply) && /2\.00/.test(r1.reply));

  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'koto semester time pabo?';
  const r2 = matchIntentEngine(t2q, h1);
  assert.ok(r2 && r2.id === 'sit:followup:probation_duration' && r2.usedHistory === true && r2.lang === 'bn');
  assert.equal(analyzeQuery(t2q, []).isFollowUp, true, 't2 must be flagged follow-up even with empty history');
  assert.equal(checkCacheEligibility(t2q, []).eligible, false, 't2 must not be cacheable');

  const h2 = [...h1, { role: 'user', text: t2q }, { role: 'model', text: r2.reply }];
  const t3q = 'probation 3 te ki parents lagbe?';
  const r3 = matchIntentEngine(t3q, h2);
  assert.ok(r3 && r3.id === 'sit:followup:probation_levels' && r3.usedHistory === true && r3.lang === 'bn');
  // Must NOT invent unverified undertaking color or parent rule
  assert.ok(!/yellow|light red/i.test(r3.reply), 'must not invent unverified undertaking colors');
  assert.ok(/ECE Advising|verified notes e nei/i.test(r3.reply));
});

check('Chain 2: banglish_fail_retake_chain (3 turns, local, follow-ups uncacheable)', () => {
  const t1q = 'F ashle ki korbo?';
  const r1 = matchIntentEngine(t1q, []);
  assert.ok(r1 && r1.id === 'sit:fail_f_grade' && r1.usedHistory === false && r1.lang === 'bn');

  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'best grade count hoy naki average?';
  const r2 = matchIntentEngine(t2q, h1);
  assert.ok(r2 && r2.id === 'sit:followup:retake_grade_calculation' && r2.usedHistory === true);
  assert.ok(/best grade/i.test(r2.reply));

  const t3q = 'kotobar retake dewa jay?';
  const c3 = resolveMandatoryConflict(t3q);
  assert.ok(c3 && c3.type === 'conflict', 't3 must hit mandatory retake conflict');
  assert.equal(analyzeQuery(t3q, h1).isFollowUp, true, 't3 must be flagged follow-up in worker');
});

check('Chain 3: banglish_course_drop_chain (3 turns, local, follow-ups uncacheable)', () => {
  const t1q = 'course charle ki hoy?';
  const r1 = matchIntentEngine(t1q, []);
  assert.ok(r1 && r1.id === 'sit:course_drop_w_grade' && r1.usedHistory === false && r1.lang === 'bn');

  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'W ashle ki CGPA kome?';
  const r2 = matchIntentEngine(t2q, h1);
  assert.ok(r2 && r2.id === 'sit:followup:w_grade_cgpa_impact' && r2.usedHistory === true);
  assert.ok(/kome na|excluded/i.test(r2.reply));

  const h2 = [...h1, { role: 'user', text: t2q }, { role: 'model', text: r2.reply }];
  const t3q = 'taka ferot pabo?';
  const r3 = matchIntentEngine(t3q, h2);
  assert.ok(r3 && r3.id === 'sit:followup:drop_refund_policy' && r3.usedHistory === true);
  assert.ok(/100%/.test(r3.reply) && /50%/.test(r3.reply));
  assert.equal(analyzeQuery(t3q, []).isFollowUp, true, 't3 must be flagged follow-up even with empty history');
});

check('Chain 4: banglish_waiver_chain (2 turns, local, follow-up uncacheable)', () => {
  const t1q = 'CGPA 3.5 thakle ki pabo?';
  const r1 = matchIntentEngine(t1q, []);
  assert.ok(r1 && r1.id === 'sit:merit_waiver_cgpa_35' && r1.usedHistory === false && r1.lang === 'bn');
  assert.ok(/3\.50/.test(r1.reply) && /15 credit/i.test(r1.reply));

  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'waiver rakhte koto CGPA lage?';
  const r2 = matchIntentEngine(t2q, h1);
  assert.ok(r2 && r2.id === 'sit:followup:waiver_maintenance' && r2.usedHistory === true);
  assert.ok(/3\.25/.test(r2.reply) && /3\.00/.test(r2.reply));
  assert.equal(analyzeQuery(t2q, h1).isFollowUp, true);
});

// --- All 5 do_not_hijack_guardrails cases ---
check('Guardrail 1: personal multi-condition dilemma routes to Gemini (not hijacked by conflict or situational)', () => {
  const q = 'Amar CGPA 1.85 ar EEE 141 e F ashche, ekhon ki semester drop dibo naki retake nibo?';
  const a = analyzeQuery(q, []);
  assert.equal(isPersonalMultiConditionDilemma(q, a), true, 'index.ts guard must block conflict & preset hijack');
  assert.equal(matchIntentEngine(q, []), null);
});

check('Guardrail 2: multi-topic personal strategy routes to Gemini', () => {
  const q = 'I failed two courses and my waiver might get cancelled, what should I plan for next semester?';
  const a = analyzeQuery(q, []);
  assert.equal(isPersonalMultiConditionDilemma(q, a), true);
  assert.equal(matchIntentEngine(q, []), null);
});

check('Guardrail 3: multi-question prompt routes to Gemini', () => {
  const q = 'What is the prerequisite of EEE 211 and also what happens if CGPA drops below 2.00?';
  const a = analyzeQuery(q, []);
  assert.equal(a.isMultiQuestion, true);
  assert.equal(matchIntentEngine(q, []), null);
});

check('Guardrail 4: ambiguous "koto semester?" with empty history returns null', () => {
  assert.equal(matchIntentEngine('koto semester?', []), null);
  assert.equal(analyzeQuery('koto semester?', []).isFollowUp, true);
});

check('Guardrail 5: "taka ferot pabo?" with empty history returns null', () => {
  assert.equal(matchIntentEngine('taka ferot pabo?', []), null);
  assert.equal(analyzeQuery('taka ferot pabo?', []).isFollowUp, true);
});

// --- Representative coverage across remaining scenarios ---
check('Remaining situational scenarios match locally with verified facts only', () => {
  assert.equal(matchIntentEngine('excluded hoye gele ki abar bhorti howa jay')?.id, 'sit:dismissal_exclusion');
  assert.equal(matchIntentEngine('puro semester drop dite chai')?.id, 'sit:semester_drop_withdrawal');
  assert.equal(matchIntentEngine('i grade ashle ki hoy')?.id, 'sit:incomplete_i_grade');
  assert.equal(matchIntentEngine('3 ta class miss korle ki hoy')?.id, 'sit:attendance_absence_drop');
  assert.equal(matchIntentEngine('ek semester e highest koto credit nite parbo')?.id, 'sit:credit_limit_advising');
  assert.equal(matchIntentEngine('phase 1 ar phase 2 advising er parthokko ki')?.id, 'sit:advising_phases');
  assert.equal(matchIntentEngine('taka dite deri hole ki hoy')?.id, 'sit:tuition_payment_late_fee');
  assert.equal(matchIntentEngine('kharap grade wala course ki exclude kora jay')?.id, 'sit:course_exclusion');
  assert.equal(matchIntentEngine('exam e copy korle ki hoy')?.id, 'sit:academic_honesty');
  // Course exclusion must NOT claim unverified 80% rule
  const excl = matchIntentEngine('what is course exclusion policy at nsu');
  assert.ok(excl && !/80%/.test(excl.reply));
});

console.log(`\nALL ${passed} SITUATIONAL TESTS PASSED!`);
