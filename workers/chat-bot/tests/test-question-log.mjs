import assert from 'node:assert/strict';
import {
  MAX_QLOG_COUNT_UPDATES,
  QLOG_TTL_SECONDS,
  classifyAiReply,
  makeQuestionLogKey,
  recordQuestionForReview
} from '../src/question-log.ts';

function createMockKV() {
  const store = new Map();
  const puts = [];
  return {
    store,
    puts,
    async get(k) {
      return store.get(k) ?? null;
    },
    async put(k, v, options) {
      puts.push({ k, v, options });
      store.set(k, v);
    }
  };
}

const cleanStats = {
  strippedUrls: [],
  strippedEmails: [],
  fixedTimes: [],
  flaggedTimes: [],
  hadNonLatinScript: false,
  nonLatinFound: []
};

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

await check('classifyAiReply detects ai_failed, no_info, flagged_reply, and new_question', () => {
  assert.equal(classifyAiReply('', cleanStats).reason, 'ai_failed');
  assert.equal(classifyAiReply('I could not generate an answer from our verified notes.', cleanStats).reason, 'no_info');
  assert.equal(classifyAiReply('Sorry, I do not have enough info about that locker policy.', cleanStats).reason, 'no_info');
  assert.equal(classifyAiReply('Ei tottho ekhono prokash kora hoyni.', cleanStats).reason, 'no_info');
  assert.equal(classifyAiReply('That locker rule is not mentioned in the provided excerpts.', cleanStats).reason, 'no_info');
  assert.equal(classifyAiReply('Ei bishoye kono tottho nei amader kache.', cleanStats).reason, 'no_info');
  assert.equal(
    classifyAiReply('Check the official website for details.', {
      ...cleanStats,
      strippedUrls: ['https://fake.example.com']
    }).reason,
    'flagged_reply'
  );
  assert.equal(
    classifyAiReply('Core courses are mandatory while electives specialize by trail.', cleanStats).reason,
    'new_question'
  );
});

await check('recordQuestionForReview scrubs PII, dedups, upgrades severity, keeps >300 char replies, and respects cap', async () => {
  const kv = createMockKV();
  const longReply = 'A'.repeat(450);

  const r1 = await recordQuestionForReview(kv, {
    question: 'What is the locker policy for EEE students?',
    aiReply: longReply,
    reason: 'new_question',
    lang: 'en',
    hasHistory: false,
    model: 'gemini-3.1-flash-lite'
  });
  assert.equal(r1, 'created');
  assert.equal(kv.puts[0].options.expirationTtl, QLOG_TTL_SECONDS);

  const key = await makeQuestionLogKey('What is the locker policy for EEE students?');
  const saved1 = JSON.parse(kv.store.get(key));
  assert.equal(saved1.count, 1);
  assert.equal(saved1.reason, 'new_question');
  assert.equal(saved1.aiReply.length, 450, 'Reply preview must not truncate at 300 chars');

  // Same question failing later should upgrade reason to ai_failed
  const r2 = await recordQuestionForReview(kv, {
    question: 'what is the locker policy for eee students',
    aiReply: '',
    reason: 'ai_failed',
    lang: 'en',
    hasHistory: false,
    flags: ['http_429']
  });
  assert.equal(r2, 'updated');
  const saved2 = JSON.parse(kv.store.get(key));
  assert.equal(saved2.count, 2);
  assert.equal(saved2.reason, 'ai_failed');

  // Scrubs phone/ID inside question & reply
  await recordQuestionForReview(kv, {
    question: 'Call 01712345678 about ID 2111234042 locker?',
    aiReply: 'Do not call 01712345678 or share 2111234042.',
    reason: 'no_info',
    lang: 'en',
    hasHistory: false
  });
  const piiKey = await makeQuestionLogKey('Call 01712345678 about ID 2111234042 locker?');
  const piiRec = JSON.parse(kv.store.get(piiKey));
  assert.ok(!piiRec.question.includes('01712345678'));
  assert.ok(!piiRec.question.includes('2111234042'));
  assert.ok(!piiRec.aiReply.includes('01712345678'));
  assert.ok(!piiRec.aiReply.includes('2111234042'));

  // Stops updating at MAX_QLOG_COUNT_UPDATES
  kv.store.set(key, JSON.stringify({ ...saved2, count: MAX_QLOG_COUNT_UPDATES }));
  const rCap = await recordQuestionForReview(kv, {
    question: 'What is the locker policy for EEE students?',
    aiReply: '',
    reason: 'ai_failed',
    lang: 'en',
    hasHistory: false
  });
  assert.equal(rCap, 'skipped');
});

await check('tiny 1-word fragments are skipped', async () => {
  const kv = createMockKV();
  assert.equal(
    await recordQuestionForReview(kv, { question: 'hi', reason: 'new_question', lang: 'en', hasHistory: false }),
    'skipped'
  );
  assert.equal(kv.puts.length, 0);
});

console.log(`ALL QUESTION LOG TESTS PASSED (${passed}/${passed}).`);
