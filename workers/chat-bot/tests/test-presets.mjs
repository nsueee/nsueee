import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildKnowledgeAllowlist, isEmailAllowed, isUrlAllowed, normalizeUrlForMatch, validateAndFixTimes } from '../src/allowlist.ts';
import { renderTemplate, resolveMandatoryConflict } from '../src/templates.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const PRESETS_DIR = path.join(ROOT, 'workers/chat-bot/presets');
const KNOWLEDGE_DIR = path.join(ROOT, 'workers/chat-bot/knowledge');
const RAW_RESEARCH = path.join(ROOT, 'knowledge-raw/gemini-research.txt');
const TODAY = '2026-12-30';

const VALID_TYPES = new Set([
  'fact',
  'procedure',
  'list',
  'eligibility',
  'calculation',
  'conflict',
  'not_available',
  'contact',
  'greeting',
  'out_of_scope',
  'privacy_refusal',
  'clarify'
]);
const VALID_STATUS = new Set(['active', 'pending_approval', 'disabled']);
const VALID_VERIFICATION = new Set(['live_verified', 'held', 'user_verified_exception']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /https:\/\/[^\s<>"'\]]+/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const BANNED_SOURCE_PAGES = new Set([
  'https://rds3.northsouth.edu/',
  'https://rds3.northsouth.edu',
  'https://www.northsouth.edu/nsu-announcements/',
  'https://www.northsouth.edu/nsu-announcements'
]);
const LOGIN_SOURCE_EXCEPTIONS = new Set(['adv-spring27-phase2', 'adv-spring27-phase3']);
const APPROVED_IDS = new Set([
  'adv-spring27-phase2',
  'adv-spring27-phase3',
  'fee-per-credit-261',
  'fee-fixed-semester',
  'fee-refund-drop',
  'fee-admission-one-time',
  'waiver-100-merit-renewal',
  'proc-fao-apply',
  'waiver-categories-tiers',
  'cal-spring27-start-tentative',
  'cal-2027-not-published',
  'cal-fall26-grades',
  'pol-advising-3-phases',
  'pol-course-drop-window',
  'conflict-retake',
  'pol-retake-grade-counting',
  'pol-grading-scale-summary',
  'pol-probation-undergrad',
  'pol-ece-credit-limit',
  'lab-mandatory-coreg',
  'proc-convocation-28-fall26',
  'contact-ece-advising'
]);
const BANNED_IDS = new Set(['lab-component-id-rule']);

const hasLocalKnowledge = fs.existsSync(KNOWLEDGE_DIR) && fs.existsSync(RAW_RESEARCH);
const fullAllowlist = hasLocalKnowledge
  ? buildKnowledgeAllowlist([
      ...fs
        .readdirSync(KNOWLEDGE_DIR)
        .filter((f) => f.endsWith('.txt'))
        .sort()
        .map((f) => ({ id: f, content: fs.readFileSync(path.join(KNOWLEDGE_DIR, f), 'utf8') })),
      { id: 'gemini-research.txt', content: fs.readFileSync(RAW_RESEARCH, 'utf8') }
    ])
  : null;

const files = fs
  .readdirSync(PRESETS_DIR)
  .filter((f) => /^batch-\d+-.*\.json$/.test(f) || f === 'cms-custom-presets.json')
  .sort();
assert.ok(files.length > 0, 'No preset JSON files found');

const entries = [];
const seenIds = new Set();
const seenVariants = new Map();
const byId = new Map();
const expiringSoon = [];
const verCounts = { live_verified: 0, held: 0, user_verified_exception: 0 };

function checkUrl(url, ctx) {
  assert.ok(url.startsWith('https://'), `${ctx}: non-HTTPS URL ${url}`);
  if (fullAllowlist) {
    assert.ok(isUrlAllowed(url, fullAllowlist), `${ctx}: URL not in knowledge or raw research: ${url}`);
  }
}

for (const f of files) {
  const parsed = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, f), 'utf8'));
  const data = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : null;
  assert.ok(Array.isArray(data), `${f} must export a JSON array or { entries: [] }`);
  for (const rawItem of data) {
    const item =
      typeof rawItem?.payload === 'string'
        ? { ...rawItem, payload: JSON.parse(rawItem.payload) }
        : rawItem;
    entries.push({ file: f, item });
  }
}

const isBatch04Approved = (f) => /^batch-04-.*\.json$/.test(f);
const isCmsCustomFile = (f) => f === 'cms-custom-presets.json';
const ROUND5_HELD_IDS = new Set([
  'fee-installment-drop-unverified',
  'waiver-competitive-prog-unverified',
  'contact-ece-labs-email-unverified',
  'fee-late-payment-unverified',
  'lab-ece-teaching-overview',
  'course-lba-101',
  'course-lba-102',
  'course-phi-101'
]);

let batch04ApprovedCount = 0;
let cmsCustomApprovedCount = 0;
let activeCount = 0;
let heldPendingCount = 0;

for (const { file, item } of entries) {
  const ctx = `${file}:${item.id}`;
  assert.ok(item.id && typeof item.id === 'string', `${ctx}: missing id`);
  assert.ok(!seenIds.has(item.id), `${ctx}: duplicate id`);
  seenIds.add(item.id);
  byId.set(item.id, item);

  assert.ok(!BANNED_IDS.has(item.id), `${ctx}: banned entry id present`);
  assert.ok(!/caution[-_ ]?money/i.test(item.id), `${ctx}: caution money procedure entry must remain skipped`);

  if (ROUND5_HELD_IDS.has(item.id)) {
    assert.equal(item.status, 'pending_approval', `${ctx}: Round 5 held entry must remain pending_approval`);
    heldPendingCount++;
  } else {
    assert.equal(item.status, 'active', `${ctx}: approved entry must be active`);
    activeCount++;
    if (isBatch04Approved(file)) batch04ApprovedCount++;
    if (isCmsCustomFile(file)) cmsCustomApprovedCount++;
  }
  assert.ok(VALID_TYPES.has(item.type), `${ctx}: invalid type ${item.type}`);
  assert.equal(item.payload?.type, item.type, `${ctx}: payload.type mismatch`);
  assert.ok(VALID_STATUS.has(item.status), `${ctx}: invalid status ${item.status}`);
  assert.ok(item.verification && VALID_VERIFICATION.has(item.verification.status), `${ctx}: missing/invalid verification.status`);
  verCounts[item.verification.status]++;
  if (item.verification.status === 'live_verified') {
    assert.ok(item.verification.quote && item.verification.quote.length > 0, `${ctx}: live_verified entry missing verbatim quote`);
  }

  assert.ok(item.topic && typeof item.topic === 'string', `${ctx}: missing topic`);
  assert.ok(item.shortSummary && typeof item.shortSummary === 'string', `${ctx}: missing shortSummary`);

  if (!LOGIN_SOURCE_EXCEPTIONS.has(item.id)) {
    assert.ok(!BANNED_SOURCE_PAGES.has(item.sourceUrl), `${ctx}: banned login/generic listing sourceUrl: ${item.sourceUrl}`);
  }

  const minVariants = isCmsCustomFile(file) ? 1 : 10;
  assert.ok(Array.isArray(item.variants) && item.variants.length >= minVariants, `${ctx}: needs >= ${minVariants} variants`);
  const localNorm = new Set();
  for (const v of item.variants) {
    const k = v.trim().toLowerCase();
    assert.ok(!localNorm.has(k), `${ctx}: duplicate local variant "${v}"`);
    localNorm.add(k);
    assert.ok(!seenVariants.has(k), `${ctx}: duplicate cross-entry variant with ${seenVariants.get(k)}: "${v}"`);
    seenVariants.set(k, item.id);
  }

  for (const field of ['keywords', 'synonyms', 'blockerWords', 'followUps']) {
    if (isCmsCustomFile(file)) {
      assert.ok(Array.isArray(item[field]), `${ctx}: ${field} must be an array`);
    } else {
      assert.ok(Array.isArray(item[field]) && item[field].length > 0, `${ctx}: ${field} must be non-empty array`);
    }
  }
  assert.ok(!item.keywords.includes('unverified'), `${ctx}: overly generic "unverified" keyword must be removed`);

  checkUrl(item.sourceUrl, `${ctx}.sourceUrl`);
  assert.ok(ISO_DATE_RE.test(item.lastVerified), `${ctx}: invalid lastVerified ${item.lastVerified}`);
  assert.ok(item.expiry === null || ISO_DATE_RE.test(item.expiry), `${ctx}: invalid expiry ${item.expiry}`);

  if (item.expiry) {
    const diffDays = Math.round((Date.parse(item.expiry) - Date.parse(TODAY)) / 86400000);
    if (diffDays <= 14) {
      expiringSoon.push({ id: item.id, expiry: item.expiry, diffDays });
    }
  }

  if (item.payload?.source?.url) {
    checkUrl(item.payload.source.url, `${ctx}.payload.source.url`);
    if (!LOGIN_SOURCE_EXCEPTIONS.has(item.id)) {
      assert.ok(!BANNED_SOURCE_PAGES.has(item.payload.source.url), `${ctx}: banned payload.source.url: ${item.payload.source.url}`);
    }
  }
  if (item.type === 'conflict') {
    assert.ok(Array.isArray(item.payload.versions) && item.payload.versions.length >= 2, `${ctx}: conflict needs >= 2 versions`);
    for (const v of item.payload.versions) {
      checkUrl(v.sourceUrl, `${ctx}.versions[].sourceUrl`);
    }
  }

  if (file === 'batch-01-conflicts.json' || item.id === 'conflict-english-hold') {
    assert.equal(item.type, 'conflict', `${ctx}: mandatory conflict entry must be type=conflict`);
    for (const v of item.variants) {
      const routed = resolveMandatoryConflict(v);
      assert.ok(routed !== null, `${ctx}: variant did not match resolveMandatoryConflict: "${v}"`);
    }
  }

  for (const lang of ['en', 'bn']) {
    const rendered = renderTemplate(item.payload, lang, TODAY);
    const txt = rendered.text;

    assert.ok(!/[\u0900-\u097F\u0980-\u09FF]/.test(txt), `${ctx} (${lang}): contains Bengali/Devanagari script`);
    assert.ok(!/Tab\s*5/i.test(txt), `${ctx} (${lang}): contains internal "Tab 5"`);
    assert.ok(!/All enrolled NSU students/i.test(txt), `${ctx} (${lang}): contains removed Phase-2 claim`);
    assert.ok(!/\bSTATUS\s*:/i.test(txt), `${ctx} (${lang}): contains raw STATUS: label`);
    assert.ok(!/cannot read, check, or store/i.test(txt), `${ctx} (${lang}): contains old privacy wording`);

    if (!isCmsCustomFile(file)) {
      if (lang === 'en') {
        assert.ok(
          !/\b(apni|apnar|korun|jogajog|tottho|ekhono|hoyni|shudhu|lagbe|koto|kobe|kothay|kivabe|ache|nei|hobe|hoy|niche|upor|porjonto|bhede|proti|alochona)\b/i.test(txt),
          `${ctx} (en): possible Banglish leak in EN output:\n${txt}`
        );
      } else {
        // Mask legitimate "MATLAB" software name before checking Hindi word "matlab"
        const txtNoMatlab = txt.replace(/\bMATLAB\b/g, 'SOFTWARE');
        assert.ok(
          !/\b(aur|karo|hai|bhi|nahi|kuch|matlab|agar|ya|madhyam)\b/i.test(txtNoMatlab),
          `${ctx} (bn): Hindi word found in BN output:\n${txt}`
        );
        assert.ok(
          !/\b(tumi|tora|tomar|tomake|koro|paro|nio|niyo|rekho|dekho|nibe)\b/i.test(txt),
          `${ctx} (bn): informal pronoun/verb found in BN output:\n${txt}`
        );
        const confirmHits = txt.match(/confirm kore nin/gi) || [];
        assert.ok(confirmHits.length <= 1, `${ctx} (bn): duplicate "confirm kore nin" (${confirmHits.length})`);
      }
    }

    for (const m of txt.matchAll(URL_RE)) {
      checkUrl(normalizeUrlForMatch(m[0]), `${ctx} (${lang}) inline URL`);
    }
    for (const m of txt.matchAll(EMAIL_RE)) {
      const email = m[0].replace(/[.,;:]+$/, '');
      if (fullAllowlist) {
        assert.ok(isEmailAllowed(email, fullAllowlist), `${ctx} (${lang}): email not in knowledge allowlist: ${email}`);
      }
    }
    if (fullAllowlist) {
      const timeCheck = validateAndFixTimes(txt, fullAllowlist);
      assert.equal(timeCheck.fixedTimes.length, 0, `${ctx} (${lang}): AM/PM mismatch: ${timeCheck.fixedTimes.join(', ')}`);
      assert.equal(timeCheck.flaggedTimes.length, 0, `${ctx} (${lang}): unverified time: ${timeCheck.flaggedTimes.join(', ')}`);
    }
  }
}

assert.equal(byId.get('cal-fall26-grades').sourceUrl, 'https://www.northsouth.edu/nsu-announcements/final-examination-schedule,-fall-2026-(undergraduate-programs).html');
assert.equal(byId.get('cal-fall26-grades').expiry, '2027-01-01');
assert.ok(/confirm.*27-credit/i.test(byId.get('proc-internal-transfer-ece').payload.statementEn));
assert.ok(/completed in or before Fall 2026/i.test(byId.get('proc-convocation-28-fall26').shortSummary));

console.log(`PASS: ${entries.length} entries validated across ${files.length} files.`);
console.log(`Verification counts: live_verified=${verCounts.live_verified}, user_verified_exception=${verCounts.user_verified_exception}, held=${verCounts.held}`);
console.log(`Approved active=${activeCount} (batch-04 ${batch04ApprovedCount} + cms-custom ${cmsCustomApprovedCount}), remaining pending_approval=${heldPendingCount}; 0 duplicate IDs/variants; 0 banned entries/sources.`);
console.log(`Expiring within 14 days of ${TODAY}: ${expiringSoon.map((e) => `${e.id} (${e.expiry}, ${e.diffDays}d)`).join(', ') || 'none'}`);
