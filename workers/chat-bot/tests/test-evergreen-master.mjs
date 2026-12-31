// Automated tests for Evergreen Master v2 ingestion:
// - All 6 multi_turn_test_chains (local + cacheable/usedHistory semantics)
// - All 8 do_not_hijack_guardrails
// - Coverage across 45 concepts, 20 comparisons, 70 new acronyms, 18 NSU presets, 10 lab Q&As
// - Faculty-initial priority guard (0 collisions, RtK wins)
// Run: node workers/chat-bot/tests/test-evergreen-master.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchIntentEngine } from '../src/intent-engine.ts';
import { matchPreset } from '../src/matcher.ts';
import { matchFacultyQuery } from '../src/faculty.ts';
import { analyzeQuery } from '../src/normalize.ts';
import { isPersonalMultiConditionDilemma } from '../src/situational.ts';
import { checkCacheEligibility } from '../src/cache.ts';
import { ALL_FACULTY } from '../src/faculty-data.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const index = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../src/generated/preset-index.json'), 'utf8'));
const TODAY = '2027-01-01';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

function runLocal(q, history = []) {
  const fac = matchFacultyQuery(q, analyzeQuery(q, history).isBanglish);
  if (fac) return { kind: 'faculty', id: fac.matchedId, usedHistory: false, reply: fac.rendered.text };
  const ie = matchIntentEngine(q, history);
  if (ie) return { kind: 'intent', id: ie.id, usedHistory: ie.usedHistory, reply: ie.reply };
  const pr = matchPreset(q, index, { approvedOnly: true, history, todayDhaka: TODAY });
  if (pr.action === 'preset_match') return { kind: 'preset', id: pr.matchedId, usedHistory: pr.signals.usedHistoryContext, reply: pr.rendered.text };
  if (pr.action === 'clarify') return { kind: 'clarify', id: null, usedHistory: pr.signals.usedHistoryContext, reply: pr.rendered.text };
  return null;
}

// 1. All 6 multi_turn_test_chains
check('Chain 1: nsu_curriculum_to_trails_chain', () => {
  const t1q = 'NSU EEE te total koto credit?';
  const r1 = runLocal(t1q, []);
  assert.ok(r1 && r1.usedHistory === false, JSON.stringify(r1));
  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'kon kon trail ache?';
  const r2 = runLocal(t2q, h1);
  assert.ok(r2 && r2.usedHistory === true && r2.id.includes('eg-nsu-bseee-elective-trails'), JSON.stringify(r2));
});

check('Chain 2: nsu_baete_to_ieb_chain', () => {
  const t1q = 'Is NSU EEE BAETE Washington Accord accredited?';
  const r1 = runLocal(t1q, []);
  assert.ok(r1 && r1.usedHistory === false && r1.id === 'eg-nsu-baete-washington-accord', JSON.stringify(r1));
  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'IEB membership kivabe pabo?';
  const r2 = runLocal(t2q, h1);
  assert.ok(r2 && r2.usedHistory === true && r2.id.includes('eg-bd-ieb-membership-engr-title'), JSON.stringify(r2));
});

check('Chain 3: nsu_library_to_turnitin_chain', () => {
  const t1q = 'NSU library kokhon khola thake?';
  const r1 = runLocal(t1q, []);
  assert.ok(r1 && r1.usedHistory === false && r1.id === 'eg-nsu-library-hours-services', JSON.stringify(r1));
  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const t2q = 'turnitin account pawa jay?';
  const r2 = runLocal(t2q, h1);
  assert.ok(r2 && r2.usedHistory === true && r2.id.includes('eg-nsu-library-turnitin-plagiarism'), JSON.stringify(r2));
});

check('Chain 4: eee_concept_v2_followup_chain (buck converter -> formula? -> kothay use hoy?)', () => {
  const t1q = 'What is a buck converter?';
  const r1 = runLocal(t1q, []);
  assert.ok(r1 && r1.usedHistory === false && r1.id === 'eee:buck_converter_what', JSON.stringify(r1));
  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const r2 = runLocal('formula?', h1);
  assert.ok(r2 && r2.usedHistory === true && r2.id === 'followup:eee:buck_converter_formula', JSON.stringify(r2));
  const h2 = [...h1, { role: 'user', text: 'formula?' }, { role: 'model', text: r2.reply }];
  const r3 = runLocal('kothay use hoy?', h2);
  assert.ok(r3 && r3.usedHistory === true && r3.id === 'followup:eee:use_buck_converter', JSON.stringify(r3));
});

check('Chain 5: eee_acronym_v2_to_formula_chain (VSWR er full form ki? -> formula?)', () => {
  const t1q = 'VSWR er full form ki?';
  const r1 = runLocal(t1q, []);
  assert.ok(r1 && r1.usedHistory === false && r1.id === 'eee:acronym:vswr', JSON.stringify(r1));
  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const r2 = runLocal('formula?', h1);
  assert.ok(r2 && r2.usedHistory === true && r2.id === 'followup:eee:transmission_line_vswr_formula', JSON.stringify(r2));
});

check('Chain 6: eee_concept_to_comparison_v2_chain (What is an FIR filter? -> vs IIR)', () => {
  const t1q = 'What is an FIR filter?';
  const r1 = runLocal(t1q, []);
  assert.ok(r1 && r1.usedHistory === false && r1.id === 'eee:fir_iir_filters_what', JSON.stringify(r1));
  const h1 = [{ role: 'user', text: t1q }, { role: 'model', text: r1.reply }];
  const r2 = runLocal('vs IIR', h1);
  assert.ok(r2 && r2.usedHistory === true && r2.id === 'followup:eee:diff_fir_iir', JSON.stringify(r2));
});

// 2. All 8 do_not_hijack_guardrails
check('Guardrails 1-8: subjective, dilemma, volatile, multi-q, faculty, bare follow-ups, personal CGPA calc', () => {
  for (const q of [
    'Which trail in NSU EEE is easiest to get a high CGPA in?',
    'Should I choose VLSI trail or Power trail if my CGPA is 3.10 and I want a job in Dhaka?',
    'What is the current UGA salary in BDT for Spring 2027 and when is the form deadline?',
    'What is the credit breakdown of NSU EEE and also what is a buck converter?',
    'Calculate my CGPA if I got A in EEE 141, B+ in MAT 120, and C in ENG 102.'
  ]) {
    const a = analyzeQuery(q, []);
    assert.equal(matchIntentEngine(q, []), null, `Intent engine must NOT hijack: ${q}`);
    const pr = matchPreset(q, index, { approvedOnly: true, history: [], todayDhaka: TODAY });
    const blockedByDilemma = isPersonalMultiConditionDilemma(q, a);
    assert.ok(blockedByDilemma || pr.action === 'use_gemini', `Must route to Gemini (got ${pr.action}/${pr.reason}, dilemma=${blockedByDilemma}): ${q}`);
  }

  // Faculty wins
  const rtk = matchFacultyQuery('Who is RtK?', false);
  assert.ok(rtk && rtk.matchedId === 'faculty:RtK', 'RtK must resolve to faculty');

  // Empty-history bare follow-ups must NOT hallucinate or bleed
  assert.equal(matchIntentEngine('kon kon trail?', []), null);
  assert.equal(analyzeQuery('kon kon trail?', []).isFollowUp, true);
  assert.equal(checkCacheEligibility('kon kon trail?', []).eligible, false);

  assert.equal(matchIntentEngine('vs IIR', []), null);
  assert.equal(analyzeQuery('vs IIR', []).isFollowUp, true);
  assert.equal(checkCacheEligibility('vs IIR', []).eligible, false);
});

// 3. Non-colliding acronyms & building codes must NEVER be intercepted as faculty:not_found
check('Non-colliding acronyms/building codes avoid faculty:not_found', () => {
  for (const q of ['What is LDO?', 'What is VSWR?', 'What is SAC?', 'What is BAETE?', 'What is IEB?', 'What is RCCB?']) {
    const fac = matchFacultyQuery(q, false);
    assert.equal(fac, null, `Faculty lookup must NOT intercept "${q}" (got ${fac?.matchedId})`);
  }
  const facSet = new Set(ALL_FACULTY.map((f) => f.initials.toLowerCase()).filter(Boolean));
  for (const k of ['vswr','gbwp','ldo','mppt','vfd','mcb','mccb','rccb','elcb','baete','ieb','amieb','mieb','fieb','pgcb','bpdb','dpdc','desco','breb','nesco','wzpdcl','rds','lms','cgpa','sgpa','seps','ece','coe','fao','sac','nac','lib','audi','lpf','hpf','bpf','fir','iir','sop','pos','uga','ga','opac']) {
    assert.equal(facSet.has(k), false, `Unexpected collision with faculty initial: ${k}`);
  }
});

// 4. Sample lookups across new concepts, comparisons, acronyms, NSU presets, and lab Q&As
check('New concepts sample lookups (define, formula, unit, use, why)', () => {
  assert.equal(matchIntentEngine('what is mesh analysis')?.id, 'eee:mesh_analysis_what');
  assert.equal(matchIntentEngine('nodal analysis formula')?.id, 'eee:nodal_analysis_formula');
  assert.equal(matchIntentEngine('star to delta formula')?.id, 'eee:star_delta_transform_formula');
  assert.equal(matchIntentEngine('low pass filter cutoff frequency formula')?.id, 'eee:passive_filters_formula');
  assert.equal(matchIntentEngine('what is a bode plot')?.id, 'eee:bode_plot_what');
  assert.equal(matchIntentEngine('slew rate unit')?.id, 'eee:unit_slew_rate_gbwp');
  assert.equal(matchIntentEngine('what is barkhausen criterion')?.id, 'eee:barkhausen_oscillator_what');
  assert.equal(matchIntentEngine('what is a schmitt trigger')?.id, 'eee:schmitt_trigger_what');
  assert.equal(matchIntentEngine('boost converter formula')?.id, 'eee:boost_converter_formula');
  assert.equal(matchIntentEngine('what is 2s complement')?.id, 'eee:twos_complement_what');
  assert.equal(matchIntentEngine('routh hurwitz criterion')?.id, 'eee:routh_hurwitz_what');
  assert.equal(matchIntentEngine('shannon capacity formula')?.id, 'eee:shannon_hartley_formula');
  assert.equal(matchIntentEngine('what is per unit system')?.id, 'eee:per_unit_system_what');
  assert.equal(matchIntentEngine('555 timer unit')?.id, 'eee:unit_555_timer');
  assert.equal(matchIntentEngine('z transform use')?.id, 'eee:use_z_transform');
});

check('All 20 new comparisons resolve locally (EN + Banglish + 3/4-way)', () => {
  const cases = [
    ['mesh vs nodal', 'eee:diff_mesh_nodal'],
    ['star vs delta', 'eee:diff_star_delta'],
    ['lpf vs hpf', 'eee:diff_lpf_hpf'],
    ['fir vs iir', 'eee:diff_fir_iir'],
    ['mealy vs moore', 'eee:diff_mealy_moore'],
    ['linear regulator vs smps', 'eee:diff_linear_smps'],
    ['ce vs cb vs cc', 'eee:diff_bjt_ce_cb_cc'],
    ['stepper vs servo vs bldc', 'eee:diff_stepper_servo_bldc'],
    ['arduino vs esp32 vs stm32 vs raspberry pi', 'eee:diff_arduino_esp32_stm32_rpi'],
    ['mcb vs mccb vs rccb', 'eee:diff_mcb_mccb_rccb'],
    ['earthing vs neutral', 'eee:diff_earthing_neutral'],
    ['oc test vs sc test', 'eee:diff_oc_sc_transformer_test'],
    ['igbt vs mosfet', 'eee:diff_igbt_mosfet'],
    ['fpga vs asic vs microcontroller', 'eee:diff_fpga_asic_mcu'],
    ['intrinsic vs extrinsic semiconductor', 'eee:diff_intrinsic_extrinsic'],
    ['synchronous counter vs asynchronous counter', 'eee:diff_sync_async_counter'],
    ['fourier vs laplace vs z transform', 'eee:diff_fourier_laplace_z'],
    ['core loss vs copper loss', 'eee:diff_core_copper_loss'],
    ['single phase vs three phase', 'eee:diff_single_three_phase'],
    ['analog modulation vs digital modulation', 'eee:diff_analog_digital_mod']
  ];
  for (const [q, expectedId] of cases) {
    const r = matchIntentEngine(q, []);
    assert.ok(r && r.id === expectedId, `Expected ${expectedId} for "${q}", got ${r?.id}`);
  }
});

check('Extended acronyms full_form lookups (technical + NSU/BD)', () => {
  for (const [q, sub] of [
    ['full form of VSWR', 'Voltage Standing Wave Ratio'],
    ['full form of LDO', 'Low-Dropout'],
    ['full form of RCCB', 'Residual Current Circuit Breaker'],
    ['full form of BAETE', 'Board of Accreditation'],
    ['full form of IEB', 'Institution of Engineers'],
    ['full form of PGCB', 'Power Grid Company'],
    ['full form of RTOS', 'Real-Time Operating System'],
    ['full form of DMA', 'Direct Memory Access']
  ]) {
    const r = matchIntentEngine(q, []);
    assert.ok(r && r.intent === 'full_form' && r.reply.includes(sub), `Expected "${sub}" for "${q}", got ${JSON.stringify(r)}`);
  }
});

check('All 10 lab viva/debugging Q&As + key NSU evergreen presets resolve locally', () => {
  const presetChecks = [
    ['my breadboard circuit is not working how to troubleshoot', 'lab-breadboard-not-working'],
    ['why does my multimeter show zero when measuring current', 'lab-multimeter-current-fuse'],
    ['difference between 1x and 10x oscilloscope probe', 'lab-oscilloscope-1x-10x-coupling'],
    ['how to calculate current limiting resistor for an led', 'lab-led-resistor-calc'],
    ['why do i need a common ground between arduino and motor driver', 'lab-common-ground-mcu'],
    ['why does my esp32 or arduino reset when the relay or motor turns off', 'lab-flyback-diode-reset'],
    ['why is my push button giving random false triggers on arduino', 'lab-floating-pin-noise'],
    ['why is my op amp output stuck at supply voltage', 'lab-opamp-rail-saturation'],
    ['why does a transformer not work on dc', 'lab-viva-transformer-dc'],
    ['how is power factor improved in industry', 'lab-viva-power-factor-correction'],
    ['what cgpa is needed for summa cum laude at nsu', 'eg-nsu-latin-honors-gold-medal'],
    ['what do sac nac lib and audi stand for at nsu', 'eg-nsu-campus-buildings-codes'],
    ['how do i log in to canvas at nsu', 'eg-nsu-digital-portals-rds-canvas-email'],
    ['what is the eligibility to become a uga or ta in nsu ece', 'eg-nsu-ece-uga-ga-eligibility'],
    ['when was north south university established', 'eg-nsu-history-evergreen-facts'],
    ['what are the transmission and distribution voltage levels in bangladesh', 'eg-bd-power-grid-voltage-levels'],
    ['how to prepare for assistant engineer eee exams in bangladesh', 'eg-bd-eee-govt-ae-job-prep'],
    ['what are the main career tracks after bs in eee', 'eg-eee-career-tracks-higher-studies']
  ];
  for (const [q, expectedId] of presetChecks) {
    const r = matchPreset(q, index, { approvedOnly: true, history: [], todayDhaka: TODAY });
    assert.ok(r.action === 'preset_match' && r.matchedId === expectedId, `Expected ${expectedId} for "${q}", got ${r.action}/${r.matchedId}/${r.reason}`);
  }
});

console.log(`\nALL EVERGREEN MASTER TESTS PASSED (${passed}/${passed}).`);
