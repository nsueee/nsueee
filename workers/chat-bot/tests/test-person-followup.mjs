// Tests for creator & faculty third-person follow-up resolution, privacy guards,
// and non-caching guarantees in both browser replyCache and KV cache.
// Zero Gemini API calls. Run: node workers/chat-bot/tests/test-person-followup.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CREATOR_ANSWERS,
  CREATOR_FACTS,
  CREATOR_FOLLOWUP_ANSWERS,
  isCreatorHistoryText,
  matchCreatorQuery,
  resetCreatorRandomState
} from '../src/creator.ts';
import {
  isPersonFollowUpQuery,
  matchPersonFollowUp,
  resolveLastPersonInHistory
} from '../src/person-followup.ts';
import { checkCacheEligibility, matchApprovedManifest } from '../src/cache.ts';
import { analyzeQuery } from '../src/normalize.ts';
import { matchFacultyQuery } from '../src/faculty.ts';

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

const FORBIDDEN_PRIVATE_RE = /\b\d{7,10}\b|01[3-9]\d{8}|@/;
const CHAIR_LEAK_RE = /\b(?:sifat\s+momen|sfm1|abdul\s+matin|mtn|ece\s+(?:department\s+)?chair|chairman)\b/i;

// 1. Creator facts & follow-up answer hygiene (no ID/birthday/phone/email, Banglish ASCII hygiene)
check('creator follow-up pools contain only verified facts and zero private details', () => {
  assert.equal(CREATOR_FACTS.length, 5);
  const allFollowUps = Object.values(CREATOR_FOLLOWUP_ANSWERS).flatMap((g) => [...g.en, ...g.bn]);
  for (const ans of allFollowUps) {
    assert.ok(!FORBIDDEN_PRIVATE_RE.test(ans), `Unexpected private info in: ${ans}`);
    assert.ok(!/[\u0980-\u09FF\u0900-\u097F]/.test(ans), `Unexpected non-Latin script in: ${ans}`);
    assert.ok(!/\b(?:birthday|born|dob|199\d|200[0-9])\b/i.test(ans) || ans.includes('lock') || ans.includes('don’t share') || ans.includes('can’t share') || ans.includes('amar kache nei') || ans.includes('ami dei na'), `Unexpected birthday detail in: ${ans}`);
  }
  for (const ans of [...CREATOR_FOLLOWUP_ANSWERS.details.en, ...CREATOR_FOLLOWUP_ANSWERS.details.bn]) {
    for (const token of ['Mahathir', 'TIPOLI', 'Sep 2025', 'IEEE NSU', 'logistics/operations', 'PR/membership development', 'MATLAB', 'EasyEDA', 'Multisim', 'ESP32', 'STM32', 'Arduino', 'Python', 'robotics', 'https://mahathirjneloy.github.io/']) {
      assert.ok(ans.toLowerCase().includes(token.toLowerCase()), `Creator details reply missing "${token}": ${ans}`);
    }
    assert.ok(!ans.toLowerCase().includes('nsueee.com'), `Creator details reply must NOT link nsueee.com: ${ans}`);
  }
  for (const ans of [...CREATOR_FOLLOWUP_ANSWERS.website.en, ...CREATOR_FOLLOWUP_ANSWERS.website.bn]) {
    assert.ok(ans.includes('https://mahathirjneloy.github.io/'), `Creator website reply missing personal site URL: ${ans}`);
    assert.ok(!ans.toLowerCase().includes('nsueee.com'), `Creator website reply must NOT link nsueee.com: ${ans}`);
  }
});

// 2. General follow-up detection (not just the 6 example phrases)
check('general third-person follow-up phrases match across EN, Banglish, and Bengali', () => {
  const creatorHist = [
    { role: 'user', text: 'who made you' },
    { role: 'model', text: CREATOR_ANSWERS.en[0] }
  ];
  const queries = [
    ['details about him', 'en', 'details'],
    ['tell me about his details', 'en', 'details'],
    ['who is he', 'en', 'details'],
    ['what does he do', 'en', 'activity'],
    ['his skills', 'en', 'skills'],
    ['onar somporke bolo', 'bn', 'details'],
    ['tell me more about him', 'en', 'details'],
    ['give me his bio', 'en', 'details'],
    ['what tools does he use?', 'en', 'skills'],
    ['does he know python?', 'en', 'skills'],
    ['is he interested in robotics?', 'en', 'skills'],
    ['where does he study?', 'en', 'activity'],
    ['his ieee volunteer role', 'en', 'activity'],
    ['what is his background', 'en', 'details'],
    ['uni ke?', 'bn', 'details'],
    ['onar details dao', 'bn', 'details'],
    ['tar porichoy ki', 'bn', 'details'],
    ['uni ki poren?', 'bn', 'activity'],
    ['onar skill ki?', 'bn', 'skills'],
    ['ওনার সম্পর্কে বলো', 'bn', 'details'],
    ['his phone number', 'en', 'private'],
    ['when is his birthday?', 'en', 'private'],
    ['what is his student id?', 'en', 'private'],
    ['onar id ki?', 'bn', 'private']
  ];
  for (const [q, expectedLang, expectedKind] of queries) {
    const res = matchPersonFollowUp(q, creatorHist);
    assert.ok(res && res.matched, `Expected follow-up match for: "${q}"`);
    assert.equal(res.target, 'creator', `Expected target=creator for: "${q}"`);
    assert.equal(res.lang, expectedLang, `Wrong lang for: "${q}"`);
    assert.equal(res.matchedId, `creator:followup:${expectedKind}`, `Wrong kind for: "${q}"`);
    assert.ok(!FORBIDDEN_PRIVATE_RE.test(res.reply), `Private leak in reply for "${q}": ${res.reply}`);
  }

  // Short pronoun-less follow-ups after "Who is Mahathir Neloy"
  const mahathirFirst = matchCreatorQuery('Who is Mahathir Neloy');
  assert.ok(mahathirFirst && mahathirFirst.matched);
  const mahathirHist = [
    { role: 'user', text: 'Who is Mahathir Neloy' },
    { role: 'model', text: mahathirFirst.reply }
  ];
  const pronounLessCreatorCases = [
    ['details', 'en', 'details', true],
    ['more', 'en', 'details', true],
    ['more details', 'en', 'details', true],
    ['tell me more', 'en', 'details', true],
    ['info', 'en', 'details', true],
    ['bio', 'en', 'details', true],
    ['skills', 'en', 'skills', false],
    ['website', 'en', 'website', true],
    ['portfolio', 'en', 'website', true],
    ['aro bolo', 'bn', 'details', true],
    ['bistarito', 'bn', 'details', true]
  ];
  for (const [q, expectedLang, expectedKind, mustHaveSite] of pronounLessCreatorCases) {
    const res = matchPersonFollowUp(q, mahathirHist);
    assert.ok(res && res.matched, `Expected pronoun-less creator follow-up match for: "${q}"`);
    assert.equal(res.target, 'creator', `Expected target=creator for: "${q}"`);
    assert.equal(res.lang, expectedLang, `Wrong lang for: "${q}"`);
    assert.equal(res.matchedId, `creator:followup:${expectedKind}`, `Wrong kind for: "${q}"`);
    assert.ok(!/nsueee\.com/i.test(res.reply), `Must NOT link nsueee.com for "${q}": ${res.reply}`);
    if (mustHaveSite) {
      assert.ok(res.reply.includes('https://mahathirjneloy.github.io/'), `Must include personal site for "${q}": ${res.reply}`);
    }
    assert.ok(!FORBIDDEN_PRIVATE_RE.test(res.reply), `Private leak in reply for "${q}": ${res.reply}`);
  }
});

// 2b. Pronoun-less follow-ups with empty or non-person history MUST return null (never creator details!)
check('pronoun-less follow-ups with empty or non-person history do not trigger', () => {
  const bareFollowUps = ['details', 'more', 'more details', 'info', 'bio', 'skills', 'website', 'portfolio', 'aro bolo', 'bistarito', 'email', 'office', 'room', 'designation', 'department'];
  for (const q of bareFollowUps) {
    assert.equal(matchPersonFollowUp(q, []), null, `Empty history must NOT match pronoun-less "${q}"`);
    const courseHist = [
      { role: 'user', text: 'What is the prerequisite for EEE 141?' },
      { role: 'model', text: 'EEE 141 requires EEE 111.' }
    ];
    assert.equal(matchPersonFollowUp(q, courseHist), null, `Course history must NOT match pronoun-less "${q}"`);
  }
});

// 3. No-person history asks who they mean and NEVER suggests the ECE Chair
check('follow-up with no person in history asks who they mean and never mentions ECE Chair', () => {
  const noPersonCases = [
    ['details about him', 'en'],
    ['tell me about his details', 'en'],
    ['who is he', 'en'],
    ['what does he do', 'en'],
    ['his skills', 'en'],
    ['his designation', 'en'],
    ['onar somporke bolo', 'bn'],
    ['uni ke', 'bn']
  ];
  for (const [q, expectedLang] of noPersonCases) {
    const res = matchPersonFollowUp(q, []);
    assert.ok(res && res.matched, `Expected no_person match for: "${q}"`);
    assert.equal(res.target, 'no_person', `Expected no_person for: "${q}"`);
    assert.equal(res.matchedId, 'followup:no_person');
    assert.equal(res.lang, expectedLang, `Wrong lang for: "${q}"`);
    assert.equal(res.followUps.length, 0, 'Must not attach followUp chips suggesting ECE Chair');
    assert.ok(!CHAIR_LEAK_RE.test(res.reply), `Must NOT suggest ECE Chair for "${q}": ${res.reply}`);
    assert.ok(!/mahathir|neloy|niloy/i.test(res.reply), `Must NOT assume creator when no person in history: ${res.reply}`);
  }

  // Non-person history (e.g., course question) still has NO person -> no_person
  const courseHist = [
    { role: 'user', text: 'What is the prerequisite for EEE 141?' },
    { role: 'model', text: 'EEE 141 requires EEE 111.' }
  ];
  const r = matchPersonFollowUp('details about him', courseHist);
  assert.equal(r?.target, 'no_person');
  assert.ok(!CHAIR_LEAK_RE.test(r?.reply || ''));
});

// 4. Faculty follow-ups resolve to the LAST person in history (including mtn vs SfM1 note trap!)
check('faculty follow-ups resolve accurately to the last faculty member', () => {
  const rtkCard = matchFacultyQuery('Who is RtK?', false);
  assert.ok(rtkCard);
  const rtkHist = [
    { role: 'user', text: 'Who is RtK?' },
    { role: 'model', text: rtkCard.rendered.text }
  ];

  const desig = matchPersonFollowUp('his designation', rtkHist);
  assert.ok(desig && desig.target === 'faculty');
  assert.equal(desig.matchedId, 'faculty:followup:RtK');
  assert.ok(desig.reply.includes('Dr. Riasat Khan'), desig.reply);
  assert.ok(desig.reply.includes('Associate Professor'), desig.reply);

  const dept = matchPersonFollowUp('which department is he in?', rtkHist);
  assert.ok(dept && dept.target === 'faculty');
  assert.ok(dept.reply.includes('Dr. Riasat Khan'));
  assert.ok(dept.reply.includes('ECE'));

  const priv = matchPersonFollowUp('his phone number', rtkHist);
  assert.ok(priv && priv.target === 'faculty');
  assert.ok(/don't have .*private contact details/i.test(priv.reply));

  const skills = matchPersonFollowUp('his skills', rtkHist);
  assert.ok(skills && skills.target === 'faculty');
  assert.ok(/don't have skills/i.test(skills.reply));
  assert.ok(!/MATLAB.*EasyEDA/i.test(skills.reply), 'Must NOT leak creator skills for a faculty member');

  // Short pronoun-less follow-ups after a faculty question ("details", "email", "room", "office", "designation", "department")
  const facDetails = matchPersonFollowUp('details', rtkHist);
  assert.ok(facDetails && facDetails.target === 'faculty');
  assert.equal(facDetails.matchedId, 'faculty:followup:RtK');
  assert.ok(facDetails.reply.includes('Dr. Riasat Khan'));

  const facEmail = matchPersonFollowUp('email', rtkHist);
  assert.ok(facEmail && facEmail.target === 'faculty');
  assert.equal(facEmail.matchedId, 'faculty:followup:RtK');
  assert.ok(/don't have/i.test(facEmail.reply), facEmail.reply);

  const facRoom = matchPersonFollowUp('room', rtkHist);
  assert.ok(facRoom && facRoom.target === 'faculty');
  assert.equal(facRoom.matchedId, 'faculty:followup:RtK');
  assert.ok(/office\/room/i.test(facRoom.reply), facRoom.reply);

  const facOffice = matchPersonFollowUp('office', rtkHist);
  assert.ok(facOffice && facOffice.target === 'faculty');
  assert.ok(/office\/room/i.test(facOffice.reply), facOffice.reply);

  const facDesigBare = matchPersonFollowUp('designation', rtkHist);
  assert.ok(facDesigBare && facDesigBare.target === 'faculty');
  assert.ok(facDesigBare.reply.includes('Associate Professor'));

  const facDeptBare = matchPersonFollowUp('department', rtkHist);
  assert.ok(facDeptBare && facDeptBare.target === 'faculty');
  assert.ok(facDeptBare.reply.includes('ECE'));

  const facAdj = matchPersonFollowUp('adjunct?', rtkHist);
  assert.ok(facAdj && facAdj.target === 'faculty');
  assert.ok(/status/i.test(facAdj.reply), facAdj.reply);

  const facLeave = matchPersonFollowUp('on leave?', rtkHist);
  assert.ok(facLeave && facLeave.target === 'faculty');
  assert.ok(/status/i.test(facLeave.reply), facLeave.reply);

  const facCourses = matchPersonFollowUp('which courses do they teach?', rtkHist);
  assert.ok(facCourses && facCourses.target === 'faculty');
  assert.ok(/don't have teaching assignments/i.test(facCourses.reply), facCourses.reply);

  // mtn card contains Note mentioning SfM1 -> must resolve to mtn, NOT SfM1!
  const mtnCard = matchFacultyQuery('mtn ke?', true);
  assert.ok(mtnCard);
  const mtnHist = [
    { role: 'user', text: 'mtn ke?' },
    { role: 'model', text: mtnCard.rendered.text }
  ];
  const mtnFollow = matchPersonFollowUp('his designation', mtnHist);
  assert.ok(mtnFollow && mtnFollow.target === 'faculty');
  assert.equal(mtnFollow.matchedId, 'faculty:followup:mtn');
  assert.ok(mtnFollow.reply.includes('Dr. Mohammad Abdul Matin'), mtnFollow.reply);
  assert.ok(mtnFollow.reply.includes('Professor & Chair'), mtnFollow.reply);

  // Switch person: faculty -> creator -> "details about him" must answer about creator!
  const switchedToCreator = [
    ...rtkHist,
    { role: 'user', text: 'who made you' },
    { role: 'model', text: CREATOR_ANSWERS.en[1] }
  ];
  const backToCreator = matchPersonFollowUp('details about him', switchedToCreator);
  assert.equal(backToCreator?.target, 'creator');
  assert.ok(backToCreator?.reply.includes('Mahathir'));

  // Switch person: creator -> faculty -> "his designation" must answer about faculty!
  const switchedToFaculty = [
    { role: 'user', text: 'who is Mahathir' },
    { role: 'model', text: CREATOR_ANSWERS.en[0] },
    { role: 'user', text: 'Who is Mla?' },
    { role: 'model', text: matchFacultyQuery('Who is Mla?', false).rendered.text }
  ];
  const dmpFollow = matchPersonFollowUp('his designation', switchedToFaculty);
  assert.equal(dmpFollow?.target, 'faculty');
  assert.equal(dmpFollow?.matchedId, 'faculty:followup:Mla');
  assert.ok(dmpFollow?.reply.includes('Mathematics & Physics'));
});

// 5. No-hijack guards: HIS 101/102/103 courses, Mahathir Mohamad, and academic policy questions
check('HIS course codes, Mahathir Mohamad, and generic policy questions are never hijacked', () => {
  const skip = [
    'What is the prerequisite for HIS 101?',
    'HIS 103 credits?',
    'Who is Mahathir Mohamad?',
    'Can he retake a B+?',
    'If he gets probation what happens?',
    'What is his tuition fee waiver?'
  ];
  for (const q of skip) {
    assert.equal(isPersonFollowUpQuery(q), null, `Should NOT treat as person follow-up: "${q}"`);
  }
  assert.equal(isCreatorHistoryText('Who is Mahathir Mohamad?'), false);
  assert.equal(isCreatorHistoryText('Tun Mahathir bin Mohamad was Malaysian PM.'), false);
  assert.equal(resolveLastPersonInHistory([{ role: 'user', text: 'Who is Mahathir Mohamad?' }]), null);
});

// 6. Caching guard: KV cache (normalize.ts + cache.ts) AND browser replyCache (ask-ai.ts)
check('follow-ups are never cacheable in KV (even with empty history)', () => {
  const followUps = [
    'details about him',
    'tell me about his details',
    'who is he',
    'what does he do',
    'his skills',
    'onar somporke bolo',
    'his designation',
    'uni ki koren',
    'ওনার সম্পর্কে বলো',
    'details',
    'more',
    'more details',
    'tell me more',
    'info',
    'bio',
    'skills',
    'website',
    'portfolio',
    'aro bolo',
    'bistarito',
    'email',
    'office',
    'room',
    'designation',
    'department'
  ];
  for (const q of followUps) {
    const a = analyzeQuery(q, []);
    assert.equal(a.isFollowUp, true, `Expected isFollowUp=true for: "${q}"`);
    const elig = checkCacheEligibility(q, []);
    assert.equal(elig.eligible, false, `KV cache MUST reject follow-up: "${q}"`);
    const manifest = {
      v: 1,
      updatedAt: '2026-12-31T00:00:00Z',
      entries: [
        {
          id: 'test-entry',
          lang: 'en',
          topic: 'general',
          variants: [q],
          answer: 'wrong cached answer',
          sourceLabel: 'Test',
          sourceUrl: 'https://www.northsouth.edu/',
          lastVerified: '2026-12-31',
          expiry: null
        }
      ]
    };
    assert.equal(matchApprovedManifest(q, [], manifest), null, `Approved manifest MUST NOT match follow-up: "${q}"`);
  }

  // HIS 103 course question must NOT be misclassified as follow-up
  assert.equal(analyzeQuery('What is the prerequisite for HIS 103?', []).isFollowUp, false);
});

check('browser ask-ai.ts and worker index.ts prevent caching follow-ups and keep creator in history', () => {
  const askAiSrc = fs.readFileSync(new URL('../../../src/scripts/ask-ai.ts', import.meta.url), 'utf8');
  assert.ok(askAiSrc.includes('isFollowUpForClientCache'), 'ask-ai.ts must guard replyCache against follow-ups');
  assert.ok(askAiSrc.includes('PRONOUN_LESS_FOLLOWUP_CLIENT_RE'), 'ask-ai.ts must guard replyCache against pronoun-less follow-ups');
  assert.ok(askAiSrc.includes("'mahathirjneloy.github.io'"), 'ask-ai.ts ALLOWED_LINK_HOSTS must allow mahathirjneloy.github.io');
  assert.ok(askAiSrc.includes('data.cacheable !== false'), 'ask-ai.ts must respect server cacheable: false');
  assert.ok(askAiSrc.includes('const isFollowUpMessage = history.length > 0 || isFollowUpForClientCache(question)'), 'ask-ai.ts must bypass replyCache for follow-ups');
  assert.ok(!askAiSrc.includes("sourceStr !== 'creator'"), 'creator replies must still be saved into chat history');
  assert.ok(askAiSrc.includes("'creator'") && askAiSrc.includes("'followup'"), 'creator & followup must be excluded from feedback buttons');

  const indexSrc = fs.readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  assert.ok(indexSrc.includes("source: 'creator'"), 'index.ts must emit source: creator so browser saves history');
  assert.ok(indexSrc.includes("source: 'followup'"), 'index.ts must emit source: followup');
  assert.ok(indexSrc.includes('cacheable: false'), 'index.ts must emit cacheable: false');
  const posFaculty = indexSrc.indexOf('matchFacultyQuery(');
  const posFollowUp = indexSrc.indexOf('matchPersonFollowUp(');
  const posPreset = indexSrc.indexOf('matchPreset(message,');
  const posCache = indexSrc.indexOf('checkCacheEligibility(');
  assert.ok(posFaculty > 0 && posFollowUp > posFaculty, 'matchPersonFollowUp must run after explicit matchFacultyQuery');
  assert.ok(posFollowUp < posPreset && posFollowUp < posCache, 'matchPersonFollowUp must run before presets and KV cache');
});

// 7. Print required scenario outputs
resetCreatorRandomState();
const creatorFirst = matchCreatorQuery('who made you');
assert.ok(creatorFirst);
const creatorDetail = matchPersonFollowUp('details about him', [
  { role: 'user', text: 'who made you' },
  { role: 'model', text: creatorFirst.reply }
]);
console.log('  [TEST 1: creator -> details about him]');
console.log('    Q1: who made you ->', creatorFirst.reply);
console.log('    Q2: details about him ->', creatorDetail.reply);

const facFirst = matchFacultyQuery('Who is RtK?', false);
const facDetail = matchPersonFollowUp('his designation', [
  { role: 'user', text: 'Who is RtK?' },
  { role: 'model', text: facFirst.rendered.text }
]);
console.log('  [TEST 2: faculty -> his designation]');
console.log('    Q1: Who is RtK? ->', facFirst.rendered.text.split('\n')[0]);
console.log('    Q2: his designation ->', facDetail.reply.split('\n')[0]);

const noHist = matchPersonFollowUp('details about him', []);
console.log('  [TEST 3: no history -> details about him]');
console.log('    Q1: details about him ->', noHist.reply);

console.log(`ALL PERSON FOLLOW-UP TESTS PASSED (${passed}/${passed}).`);
