import assert from 'node:assert/strict';
import {
  CONFLICT_PAYLOADS,
  buildTuitionCalculationPayload,
  renderTemplate,
  resolveDateState,
  resolveMandatoryConflict
} from '../src/templates.ts';

const TODAY = '2026-12-30';

// 1. Date-state classification tests (including past + unconfirmed!)
assert.equal(resolveDateState({ startDate: '2026-12-22', endDate: '2026-12-28', label: '22-28 Dec 2026', confirmed: true }, TODAY), 'past');
assert.equal(resolveDateState({ startDate: '2026-12-30', endDate: '2026-12-30', label: '30 Dec 2026', confirmed: true }, TODAY), 'ongoing');
assert.equal(resolveDateState({ startDate: '2027-01-05', endDate: '2027-01-07', label: '5-7 Jan 2027', confirmed: true }, TODAY), 'upcoming');
assert.equal(resolveDateState({ startDate: '2027-01-17', label: '17 Jan 2027', confirmed: false }, TODAY), 'unconfirmed');
assert.equal(resolveDateState({ startDate: '2026-12-11', endDate: '2026-12-11', label: '11 Dec 2026', confirmed: false }, TODAY), 'past_unconfirmed');

// Verify past+unconfirmed wording never claims the event happened
const pastUnconf = {
  type: 'fact',
  dateWindow: {
    startDate: '2026-12-11',
    endDate: '2026-12-11',
    label: '11 December 2026',
    confirmed: false,
    verificationNote: 'tentative listing',
    eventEn: 'Sample tentative session',
    eventBn: 'Sample tentative session'
  },
  statementEn: 'Check the official notice archive for confirmation.',
  statementBn: 'Confirm hote official notice archive check korun.'
};
const pastUnconfEn = renderTemplate(pastUnconf, 'en', TODAY);
const pastUnconfBn = renderTemplate(pastUnconf, 'bn', TODAY);
assert.equal(pastUnconfEn.dateState, 'past_unconfirmed');
assert.ok(/was listed as tentative/i.test(pastUnconfEn.text));
assert.ok(!/Already ended|ran 11/i.test(pastUnconfEn.text));
assert.ok(/tentative hishebe.*dekhano chilo/i.test(pastUnconfBn.text));
assert.ok(!/Shesh hoye geche/i.test(pastUnconfBn.text));

// 2. Conflict template guards: >= 2 versions AND per-version https:// sourceUrl
assert.throws(() => {
  renderTemplate(
    {
      type: 'conflict',
      topicEn: 'test',
      topicBn: 'test',
      versions: [{ sourceLabel: 'Only one', sourceUrl: 'https://www.northsouth.edu/', valueEn: 'x', valueBn: 'x' }],
      confirmWithEn: 'office',
      confirmWithBn: 'office'
    },
    'en',
    TODAY
  );
});
assert.throws(() => {
  renderTemplate(
    {
      type: 'conflict',
      topicEn: 'test',
      topicBn: 'test',
      versions: [
        { sourceLabel: 'A', sourceUrl: '', valueEn: 'x', valueBn: 'x' },
        { sourceLabel: 'B', sourceUrl: 'https://www.northsouth.edu/', valueEn: 'y', valueBn: 'y' }
      ],
      confirmWithEn: 'office',
      confirmWithBn: 'office'
    },
    'en',
    TODAY
  );
});

// 3. Mandatory conflict routing tests (EN + Banglish + negative internal transfer guard)
const mustRoute = [
  ['Can I retake a B+ at NSU?', CONFLICT_PAYLOADS.retake],
  ['Kono course e B- paile ki retake newa jabe, ar koybar retake kora jay?', CONFLICT_PAYLOADS.retake],
  ['ECE website e ekbar retake lekha ar NSU policy te tinbar — konta thik?', CONFLICT_PAYLOADS.retake],
  ['How many credits can I transfer from another university into BS-EEE?', CONFLICT_PAYLOADS.external_transfer],
  ['Onno private university theke NSU EEE te credit transfer korte gele kon grade lagbe?', CONFLICT_PAYLOADS.external_transfer],
  ['External transfer minimum grade koto?', CONFLICT_PAYLOADS.external_transfer],
  ['EEE 498R internship korte minimum koy credit lagbe?', CONFLICT_PAYLOADS.eee_498_credits],
  ['Is EEE 498R a 0-credit or 1-credit course?', CONFLICT_PAYLOADS.eee_498_credits],
  ['How many credits are required for EEE 498 internship?', CONFLICT_PAYLOADS.eee_498_credits],
  ['By which semester must I finish English courses before a registration hold?', CONFLICT_PAYLOADS.english_hold],
  ['Is the English deadline 4th term or 5th semester for BS-EEE?', CONFLICT_PAYLOADS.english_hold],
  ['Why does central policy say ENG 105 by 4th term?', CONFLICT_PAYLOADS.english_hold],
  ['Kon semester er moddhe English sesh na korle registration block hoy?', CONFLICT_PAYLOADS.english_hold],
  ['English course baki thakle kobe hold lagbe?', CONFLICT_PAYLOADS.english_hold]
];
for (const [q, expected] of mustRoute) {
  const got = resolveMandatoryConflict(q);
  assert.equal(got, expected, `Expected conflict route for: ${q}`);
}
// Negative cases (must NOT misroute to external transfer conflict)
assert.equal(resolveMandatoryConflict('CSE ba ETE theke EEE te department change korle ki 27 credit lage?'), null);
assert.equal(resolveMandatoryConflict('Ami ekhon NSU te onno department e achi, major change korte ki lagbe?'), null);
assert.equal(resolveMandatoryConflict('What is the tuition fee per credit for batch 261?'), null);
assert.equal(resolveMandatoryConflict('Does BS-EEE require ENG 105?'), null);

// Verify no "Tab 5" internal wording appears in any conflict output
for (const [key, payload] of Object.entries(CONFLICT_PAYLOADS)) {
  for (const lang of ['en', 'bn']) {
    const out = renderTemplate(payload, lang, TODAY);
    assert.ok(!/Tab\s*5/i.test(out.text), `Internal "Tab 5" leaked in ${key} (${lang})`);
    for (const v of payload.versions) {
      assert.ok(out.text.includes(v.sourceUrl), `Missing source URL ${v.sourceUrl} in ${key} (${lang})`);
    }
  }
}

// 4. Changed answers only — verify & print EN + BN
const CHANGED = [
  {
    name: '1a. Advising Fact (verified 5-7 Jan 2027 dates only)',
    payload: {
      type: 'fact',
      dateWindow: {
        startDate: '2027-01-05',
        endDate: '2027-01-07',
        label: '5-7 January 2027',
        confirmed: true,
        verificationNote: 'verified on RDS, 30 December 2026',
        eventEn: 'Spring 2027 Phase-2 Advising',
        eventBn: 'Spring 2027 Phase-2 Advising'
      },
      statementEn: 'Check RDS for your advising slot and eligibility.',
      statementBn: 'Apnar advising slot ar eligibility dekhte RDS check korun.',
      caveatEn: 'This verification covers the 5-7 January 2027 Phase-2 dates only (not Phase-3 or class start).',
      caveatBn: 'Ei verification shudhu 5-7 January 2027 Phase-2 tarikh er jonno (Phase-3 ba class start er jonno na).',
      source: { label: 'NSU RDS (checked by maintainer)', url: 'https://rds3.northsouth.edu/', lastVerified: '2026-12-30' }
    }
  },
  {
    name: '1d. Fact (past + unconfirmed date test)',
    payload: pastUnconf
  },
  {
    name: '4. Eligibility (asks once, no duplicate)',
    payload: {
      type: 'eligibility',
      knownRuleEn: 'This rate check depends on your batch ID prefix (8,000 BDT/credit applies to ID #261 and onwards).',
      knownRuleBn: 'Ei calculation apnar batch ID prefix er upor nirvor kore (8,000 BDT/credit shudhu ID #261+ er jonno).',
      missingDetailsEn: ['Your 3-digit batch prefix', 'Any active waiver percentage'],
      missingDetailsBn: ['Apnar 3-digit batch prefix', 'Kono active waiver percentage'],
      askEn: 'What is your 3-digit batch ID prefix (261+ or earlier), and do you have a tuition waiver?',
      askBn: 'Apnar 3-digit batch ID prefix koto (261+ naki ager), ar kono tuition waiver ache kina?'
    }
  },
  { name: '6a. Conflict — Retake', payload: CONFLICT_PAYLOADS.retake },
  { name: '6b. Conflict — External Credit Transfer', payload: CONFLICT_PAYLOADS.external_transfer },
  { name: '6c. Conflict — EEE 498 / 498R Credits', payload: CONFLICT_PAYLOADS.eee_498_credits },
  {
    name: '11. Privacy refusal (honest Worker -> Gemini note)',
    payload: {
      type: 'privacy_refusal',
      detectedEn: 'student ID, email, phone number, or password',
      detectedBn: 'student ID, email, phone number ba password',
      safeAlternativeEn: 'To check your own grades, holds, or billing, sign in directly at https://rds3.northsouth.edu/.',
      safeAlternativeBn: 'Apnar nijer grade, hold ba billing dekhte sorasori https://rds3.northsouth.edu/ e login korun.'
    }
  }
];

for (const ex of CHANGED) {
  const en = renderTemplate(ex.payload, 'en', TODAY);
  const bn = renderTemplate(ex.payload, 'bn', TODAY);
  assert.ok(!/[\u0900-\u097F\u0980-\u09FF]/.test(en.text));
  assert.ok(!/[\u0900-\u097F\u0980-\u09FF]/.test(bn.text));
  assert.ok(!/\b(apni|apnar|korun|jogajog|tottho|ekhono|hoyni|shudhu)\b/i.test(en.text));
  assert.ok(!/\b(aur|karo|hai|bhi|nahi|kuch|matlab|agar|ya|madhyam)\b/i.test(bn.text));
  assert.ok(!/\b(tumi|tora|tomar|tomake|koro|paro|nio|niyo|rekho|dekho|nibe)\b/i.test(bn.text));
  assert.ok(!/cannot read, check, or store/i.test(en.text));

  // Verify eligibility asks strictly one question mark
  if (ex.payload.type === 'eligibility') {
    assert.equal((en.text.match(/\?/g) || []).length, 1);
    assert.equal((bn.text.match(/\?/g) || []).length, 1);
    assert.ok(!/please share:|ei tottho din:/i.test(en.text + bn.text));
  }

  console.log(`\n=== ${ex.name} [dateState=${en.dateState}] ===`);
  console.log('[EN]\n' + en.text);
  console.log('\n[BN]\n' + bn.text);
}

// Verify tuition calc uses maintainer-verified batch 253 cutoff (<=253: 6,500 BDT, >253 / 261+: 8,000 BDT)
const calc = buildTuitionCalculationPayload({ credits: 12, batchIdPrefix: 261 });
assert.equal(calc.type, 'calculation');
assert.ok(renderTemplate(calc, 'en', TODAY).text.includes('106,500 BDT'));
const calc253 = buildTuitionCalculationPayload({ credits: 12, batchIdPrefix: 253 });
assert.equal(calc253.type, 'calculation');
assert.ok(renderTemplate(calc253, 'en', TODAY).text.includes('78,000 BDT'));
const calc242 = buildTuitionCalculationPayload({ credits: 12, batchIdPrefix: 242 });
assert.equal(calc242.type, 'calculation');
assert.ok(renderTemplate(calc242, 'en', TODAY).text.includes('78,000 BDT'));
const gapCalc = buildTuitionCalculationPayload({ credits: 12, batchIdPrefix: 255 });
assert.equal(gapCalc.type, 'eligibility');
assert.ok(!/please share:|ei tottho din:/i.test(renderTemplate(gapCalc, 'en', TODAY).text));
const nullCalc = buildTuitionCalculationPayload({ credits: 12, batchIdPrefix: null });
assert.equal(nullCalc.type, 'eligibility');
assert.ok(renderTemplate(nullCalc, 'en', TODAY).text.includes('253'));
assert.ok(renderTemplate(nullCalc, 'en', TODAY).text.includes('6,500'));

console.log('\nALL PHASE 1 REVIEW TESTS PASSED.');
