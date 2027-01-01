# TIPOLI Chatbot — Technical Overview

## 1. Relevant Files

* **Frontend**
  * `src/components/AskAiWidget.astro` — widget markup, launcher button, starter chips, composer UI, API URL (`PUBLIC_CHAT_API_URL` defaulting to `nsueee-chat.nsueee2009.workers.dev/api/chat`).
  * `src/scripts/ask-ai.ts` — client controller (`initTipoli`, `sendQuestion`), in-memory `history` and `replyCache`, repeat command handling, safe DOM link rendering (`renderSafePlainText`), feedback/report UI, mobile viewport & swipe handling.
* **Backend / Worker** (`workers/chat-bot/`)
  * `workers/chat-bot/wrangler.jsonc` — Worker config, `CHAT_CACHE_KV` & `REPORT_KV` bindings, model names (`gemini-3.1-flash-lite` primary, `gemini-3.5-flash-lite` backup), rate-limit & token vars, allowed origins.
  * `workers/chat-bot/src/index.ts` — HTTP entry point (`/health`, `/api/chat`, `/api/report`, `/api/reports`), request pipeline, KV lookups/writes, Gemini calls with fallback & timeout.
  * `workers/chat-bot/src/normalize.ts` — query normalization (`analyzeQuery`, `normalizeTextForMatch`), typo/Banglish mapping, entity extraction (course codes, grades, batches, years, phases, semesters), signal detection (Banglish, negation, multi-question, follow-up, privacy, prompt injection).
  * `workers/chat-bot/src/moderation.ts` & `workers/chat-bot/src/moderation-lists.ts` — distress check (`checkDistress`), profanity/insult roasts (`checkBadWordsOrInsult`).
  * `workers/chat-bot/src/creator.ts` — creator queries (`matchCreatorQuery`) & verified creator follow-ups (`pickCreatorFollowUpReply`).
  * `workers/chat-bot/src/smalltalk.ts` — greetings, thanks, acknowledgments, identity, insults, gibberish, emoji-only (`handleSmallTalk`), plus leading-greeting stripping.
  * `workers/chat-bot/src/faculty.ts` & `workers/chat-bot/src/faculty-data.ts` — ECE & DMP faculty directory lookup (`matchFacultyQuery`, `buildFacultyFollowUpAnswer`, `findFacultyMemberInText`).
  * `workers/chat-bot/src/person-followup.ts` — third-person pronoun resolution (`matchPersonFollowUp`, `resolveLastPersonInHistory`).
  * `workers/chat-bot/src/templates.ts` — 12 typed response templates (`renderTemplate`), Asia/Dhaka date-state formatting, deterministic tuition calculator (`buildTuitionCalculationPayload`), mandatory conflict router (`resolveMandatoryConflict`).
  * `workers/chat-bot/src/intent-engine.ts` — entity + intent resolver (`matchIntentEngine`) for EEE concepts, courses, labs, grading policy, and selected NSU topics.
  * `workers/chat-bot/src/matcher.ts` — precomputed inverted-index preset matcher (`matchPreset`) with precision guards.
  * `workers/chat-bot/src/cache.ts` — KV Q&A auto-cache (`checkCacheEligibility`, `makeCacheKey`, `readCacheRecord`, `recordAnswerForCache`) & live admin-approved manifest (`readApprovedManifest`, `matchApprovedManifest`).
  * `workers/chat-bot/src/offtopic.ts` — conservative trivia guard (`checkOffTopic`).
  * `workers/chat-bot/src/router.ts` — knowledge-base section selector (`indexKnowledgeDocs`, `selectKnowledge`) for Gemini RAG context.
  * `workers/chat-bot/src/prompt.ts` & `workers/chat-bot/src/allowlist.ts` — system prompt builder (`buildSystemInstruction`) and output sanitizer/allowlist (`sanitizePlainTextReplyWithStats`, `buildKnowledgeAllowlist`).
  * `workers/chat-bot/src/rate-limit.ts`, `question-log.ts`, `stats.ts`, `reports.ts` — two-tier rate limiter (`TwoTierRateLimiter`), review-queue logger (`qlog:v1:*`), daily stats (`stats:v1:*`), and thumbs-down reports (`REPORT_KV`).
* **Data & Build Scripts**
  * `workers/chat-bot/knowledge/01-site-guide.txt` through `12-notices-events.txt` (plus runtime `13-ece-faculty.txt` built via `buildFacultyKnowledgeDoc()`).
  * `workers/chat-bot/presets/batch-01-*.json` through `batch-04-*.json`, `cms-custom-presets.json`, `schema.ts`.
  * Generated index: `workers/chat-bot/src/generated/preset-index.json` (built by `scripts/build-preset-index.mjs`).
  * EEE/course/lab/policy data: `workers/chat-bot/data/tipoli_eee_database.json`, `nsu_generated_entries.json`, plus `src/data/courses.json`, `src/data/labs.json`, `src/data/grading-policy.json`.
  * Scripts: `scripts/build-chat-knowledge.mjs`, `scripts/build-eee-db.mjs`, `scripts/build-preset-index.mjs`, `scripts/check-preset-expiry.mjs`, `scripts/check-data.mjs`, `scripts/export-qlog.mjs`.
* **Tests** (`workers/chat-bot/tests/`)
  * `test-templates.mjs`, `test-presets.mjs`, `test-matcher.mjs`, `test-faculty.mjs`, `test-intent-engine.mjs`, `test-eee-db.mjs`, `test-cache.mjs`, `test-creator.mjs`, `test-person-followup.mjs`, `test-moderation.mjs`, `test-question-log.mjs`, `test-rate-limit.mjs`, `test-router.mjs`, `test-timeout-and-times.mjs`, `test-adversarial-d.mjs`, `test-phase6-suite.mjs`, `run-60.mjs`.

---

## 2. Message Flow (Exact Order)

1. **Browser (`src/scripts/ask-ai.ts` → `sendQuestion`)**
   * Trims/validates message length (max 500 chars).
   * Checks repeat commands (`again`, `repeat`, `abar`, etc.) → replays `lastValidReply` if not expired.
   * Checks in-memory `replyCache` (skipped when `history.length > 0` or `isFollowUpForClientCache(question)` is true).
   * Otherwise `POST`s `{ message, history (last 4 turns), sessionId }` to `/api/chat`.
2. **Worker pre-checks (`workers/chat-bot/src/index.ts`)**
   * Validates CORS `Origin`, `Content-Type: application/json`, body size (≤ 6 KB), message length (≤ `MAX_INPUT_CHARS`).
   * **#1 Distress check** (`checkDistress`) — never blocked by rate limits; returns supportive reply (`source: 'smalltalk'`, `matchedId: 'moderation:distress'`).
   * **Tier 1 local rate limit** (`CHAT_RATE_LIMITER.checkLocal`) — per `sessionId` (with IP backstop) for shared campus Wi-Fi safety.
   * **#2 Bad words / insults** (`checkBadWordsOrInsult`) — deterministic roasts, no raw swear logging.
   * **#3 Creator check** (`matchCreatorQuery`) — returns `source: 'creator'`, `cacheable: false`.
   * **#4 Injection & privacy guards** (`analyzeQuery`) — blocks prompt injections (`guard:prompt_injection`) and personal info (`guard:privacy`, `privacyWarning: true`).
   * **#5 Small talk** (`handleSmallTalk`) — answers non-gibberish small talk immediately; otherwise strips leading greeting into `activeMessage`.
   * **#5a Faculty lookup** (`matchFacultyQuery`) — skipped if multi-question or extra conditions.
   * **#5b Third-person follow-up resolver** (`matchPersonFollowUp`) — resolves `he/she/uni/onar/...` against last person in `history`; returns `source: 'followup'`, `cacheable: false`.
   * **#5c Gibberish small talk** — returns small-talk reply if `smallTalk.matched` was gibberish and nothing above matched.
   * **#6 Mandatory conflicts** (`resolveMandatoryConflict`) — retake, external credit transfer, EEE 498/498R credits/eligibility, English hold deadline (skipped for multi-question or personal attempt phrasing).
   * **#7 Admin-approved KV manifest** (`readApprovedManifest` + `matchApprovedManifest`) — 60s per-isolate memo; overrides intent engine & presets.
   * **#8 Intent engine** (`matchIntentEngine`) — entity + intent lookup against EEE DB, `courses.json`, `labs.json`, `grading-policy.json`, and approved preset IDs.
   * **#9 Precomputed preset matcher** (`matchPreset` with `approvedOnly: true`) — inverted-index match; logs `clarify` hits to `qlog:v1:*`.
   * **#10 KV auto-cache lookup** (`CHAT_CACHE_KV` `qa:v1:*`) — if eligible and fresh, returns cached answer (`source: 'ai'`, `cached: true`).
   * **Off-topic trivia guard** (`checkOffTopic`) — conservative block for obvious non-EEE/NSU trivia.
   * **Gemini API fallback**:
     * Runs `selectKnowledge` (`router.ts`) to pick relevant sections (default cap 20,000 chars).
     * **Tier 2 rate limit** (`CHAT_RATE_LIMITER.checkGemini`) — returns busy fallback (429) if exceeded.
     * Calls `GEMINI_MODEL` (`gemini-3.1-flash-lite`), then `GEMINI_BACKUP_MODEL` (`gemini-3.5-flash-lite`) on non-400 failure/timeout (20s timeout each).
     * Sanitizes plain-text output (`sanitizePlainTextReplyWithStats`), logs to `qlog:v1:*`, updates KV cache (`recordAnswerForCache`), tracks daily stats.
     * If all models fail, returns safe `source: 'fallback'` reply with starter chips and site links.

---

## 3. Local Matching (No Gemini Call)

* **Topics/intents answered locally:**
  * Distress support, profanity/insults.
  * Creator identity & verified bio/skills/activity/private refusal.
  * Prompt injection & privacy refusals.
  * Small talk (greetings, goodbye, thanks, ack, identity, capabilities, help menu, emoji-only, gibberish).
  * ECE (98) & DMP (28) faculty lookup by initial, name, department, chair/coordinator/dean, adjunct/on-leave status.
  * Third-person follow-ups about the last creator/faculty mentioned.
  * Mandatory multi-source conflicts (retake, external transfer, EEE 498/498R credits, English hold deadline).
  * Admin-approved KV overrides.
  * Intent engine: EEE concepts (`define`, `formula`, `unit`, `use`, `difference`, `why`), courses (`course_info`, `course_credits`, `course_prereq`, `course_lab`, `semester_courses`, `total_degree_credits`), `probation`, `drop`, `waiver`, `capstone_timing`, `office_contact`, `deadline`, `grading_policy`, `eee_overview`.
  * Precomputed presets (`batch-01`–`04`, `cms-custom-presets.json`) via TF-IDF cosine + keyword recall + synonym/bigram boosts + entity hard filters.
  * Off-topic trivia rejections.
* **How matching & normalization work:**
  * `normalizeTextForMatch` strips zero-width chars/smart quotes, collapses thousand separators, protects masked IDs, signed grades (`B+`, `A-`), and digit-containing tokens (`EEE141L`, `498R`, `261+`), lowercases, runs multi-word normalizations (`sp27` → `spring 2027`, `p2 advising` → `phase 2 advising`, `tripoli` → `eee`), and applies `TYPO_AND_BANGLISH_MAP`.
  * `detectBanglish` checks Bengali script (`\u0980-\u09FF`), strong Banglish cues (`koto`, `kobe`, `kivabe`, `lagbe`, `parbo`, etc.), or ≥ 2 soft cues (`er`, `te`, `ke`, `ar`, `ebong`, `bon`).
  * `intent-engine.ts` uses longest-first multi-word aliases, exact single-word aliases, and edit-distance typo tolerance (1 typo for 5–8 chars, 2 for 9+; never on digits/course codes) with a strict leftover-word coverage guard.
  * `matcher.ts` scores via inverted index (`variantCosine` 0.55, `keywordRecall` 0.25, `synonymBoost` 0.10, `bigramBoost` 0.10, `courseCodeBonus` +0.15) with hard disqualifiers (blocker phrases, course-code/batch/phase/semester mismatch) and soft penalties (grade/year/number/negation mismatch).

---

## 4. Context and Follow-Ups

* **History transport:** Browser keeps `history` in memory and caps it at `MAX_LOCAL_HISTORY = 4` turns (2 user + 2 model). It skips pushing `fallback` and `smalltalk` turns. Worker `normalizeHistory` also slices to the last 4 turns and trims each turn to 400 chars.
* **How follow-ups & pronouns are resolved:**
  * **Person pronouns** (`person-followup.ts`): `matchPersonFollowUp` detects third-person singular pronouns (`he/him/his/she/her/uni/onar/tini/tar/...`, guarding against `HIS 101` course codes and academic policy questions). Scans `history` backward via `resolveLastPersonInHistory` to find the last creator or faculty mention; if none, asks who the user means.
  * **Course/concept follow-ups** (`intent-engine.ts`): `getLastEntityFromHistory` recovers the last course code or EEE concept from `history` for short follow-ups.
  * **Preset follow-ups** (`matcher.ts`): `extractFollowUpContext` pulls course codes, batch IDs, years, phases, or up to 4 topic tokens from the most recent prior turn (preferring `user` over `model`) when `baseQuery.isFollowUp` is true.
  * **Gemini fallback:** Receives the normalized `history` array as prior `contents` turns before the current user message.

---

## 5. Caching

* **Browser `replyCache` (`src/scripts/ask-ai.ts`)**
  * **Scope:** In-memory `Map<string, CachedReply>` (cleared on New Chat / reload).
  * **Key:** `normalizeCacheKey(question)` (lowercase, punctuation stripped, spaces collapsed).
  * **Stored:** `{ reply, source, matchedId, sourceLabel, sourceUrl, lastVerified, expiry, followUps, pageLinks }`.
  * **Excluded:** Any turn when `history.length > 0` or `isFollowUpForClientCache(question)` is true; `cacheable === false` (creator & person follow-ups); sources outside `preset`, `conflict`, `ai`, `clarify`; `privacyWarning === true`; invalid/expired `expiry`.
* **Worker KV cache (`CHAT_CACHE_KV`, `workers/chat-bot/src/cache.ts`)**
  * **Keys:**
    * Auto-cache: `qa:v1:<lang>:<first 16 hex bytes of SHA-256("v1|<lang>|neg:<0|1>|<normalized>")>`.
    * Admin-approved manifest: `approved:manifest:v1` (memoized 60s per isolate).
  * **Promotion & TTL:** 1st eligible Gemini ask writes `status: 'pending'`, `count: 1`. 2nd ask promotes to `status: 'cached'` with `reply`. TTL is **14 days** (`short`: years, semesters, phases, dates/fees/advising/notices) or **90 days** (`evergreen`). Fresh cached entries are not overwritten.
  * **Excluded from KV cache:** `history.length > 0`; length outside 8–260 chars; non-Latin script (Bengali/Devanagari); token count outside 3–32; privacy signal, prompt injection, follow-up, extra/personal conditions, personal phrasing (`my/amar ...`), time-sensitive words (`today/ekhon/latest/...`), `privacyWarning === true`, replies outside 25–1800 chars, replies with stripped URLs/emails or flagged times, or generic error/unable-to-verify replies.

---

## 6. Testing and Deployment

* **CI validation workflow** (`.github/workflows/check-presets.yml`): runs automatically on PR/push touching `workers/chat-bot/presets/**`, `workers/chat-bot/src/**`, `scripts/build-preset-index.mjs`, or `scripts/check-preset-expiry.mjs`:
  1. `node scripts/check-data.mjs`
  2. `node workers/chat-bot/tests/test-templates.mjs`
  3. `node workers/chat-bot/tests/test-presets.mjs`
  4. `node scripts/build-preset-index.mjs`
  5. `node workers/chat-bot/tests/test-matcher.mjs`
  6. `node workers/chat-bot/tests/test-faculty.mjs`
  7. `node scripts/check-preset-expiry.mjs`
  8. `npx tsc --noEmit -p workers/chat-bot/tsconfig.json`
* **Additional targeted test scripts** (run manually with `node`): `test-intent-engine.mjs`, `test-eee-db.mjs`, `test-cache.mjs`, `test-creator.mjs`, `test-person-followup.mjs`, `test-moderation.mjs`, `test-question-log.mjs`, `test-rate-limit.mjs`, `test-router.mjs`, `test-timeout-and-times.mjs`, `test-adversarial-d.mjs`, `test-phase6-suite.mjs`, `run-60.mjs`.
* **Build & Deploy:**
  * Site build: `npm run build` (`node scripts/check-data.mjs && astro build` → `./dist`, deployed as Cloudflare Workers Static Assets via root `wrangler.jsonc`).
  * Worker deploy: `npx wrangler deploy` from `workers/chat-bot/` (using `workers/chat-bot/wrangler.jsonc`). No automated Worker-deploy GitHub Action is configured in `.github/workflows/`.
  * Note: There is no `package.json` inside `workers/chat-bot/`; tests run directly with Node 22+/24 native TS stripping.
