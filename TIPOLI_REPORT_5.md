# TIPOLI Round 5 Report (Deployed & Merged)

> **Deployed live version:** `4a5c5ede-1bfc-47e2-835d-88ab9a726eb0` (merged into `main`)  
> **Previous live version (rollback target):** `303d617b-584d-4650-b76e-c7ce837083f6`  
> **Rollback command:** `npx wrangler rollback 303d617b-584d-4650-b76e-c7ce837083f6 -c workers/chat-bot/wrangler.jsonc`  
> **Live bundle size:** **3,799.54 KiB / gzip: 701.84 KiB** (Startup: **62 ms**, down from 414 ms)

---

## 1. Approval Decisions (Step 1)

- **Location of the 140 newly active presets:** Both in **`main`** and in live Worker **`303d617b`**.
- **Set back to `held` (`pending_approval` — 8 unverified/outdated/wrong-calendar presets):**
  1. `fee-installment-drop-unverified` (Summer 2026 Bi-Semester calendar, NOT Trimester BS-EEE)
  2. `waiver-competitive-prog-unverified` (legacy 2015 contest criteria)
  3. `contact-ece-labs-email-unverified` (old 2023 hiring notice email, unverified if monitored)
  4. `fee-late-payment-unverified` (old 2025–2026 late fee; 2027 not published)
  5. `lab-ece-teaching-overview` (legacy Win 7 / Oracle 11g specs)
  6. `course-lba-101` (legacy code replaced by `HIS 103`)
  7. `course-lba-102` (legacy code replaced by `HIS 102`)
  8. `course-phi-101` (not in BS-EEE 130-credit Humanities table)
- **Kept `active` (661 total):** All **9 conflict entries** (they show both official pages + confirm warnings), `contact-it-canvas` (2026 PABX directory), `proc-id-digit-6` (28th convocation notice), and `fee-pre261-unverified` (maintainer-verified 30 Dec 2026 cutoff).
- **Intent engine check:** Verified none of the 8 held IDs are referenced or served by `intent-engine.ts`.

---

## 2. Expiry & "As Of" Dates Added (Step 3)

- Added explicit `expiry` dates to **95 active presets** (**61** also received an `"As of <lastVerified>"` caveat in both EN & Banglish):
  - **Spring 2027 `"not published yet"` (`cal-spring27-*-na`):** `2027-02-15`
  - **Clubs / `"Recruitment Soon"` / `"no 2027 events yet"`:** `2027-02-28`
  - **Past Fall 2026 / 28th Convocation entries:** `2027-01-31`
  - **Tuition, fixed fees & waiver rules (`fee-*`, `waiver-*`):** `2027-04-30`
  - **ECE office / Chair entries:** `2027-06-30`
- Rebuilt `workers/chat-bot/src/generated/preset-index.json` (**669 entries, 2,925.5 KB**).

---

## 3. Measuring & Feedback (Step 4)

- **Daily counters (`workers/chat-bot/src/stats.ts`):**
  - Stores **counts only** (zero question text, zero PII) in `CHAT_CACHE_KV` under `stats:v1:YYYY-MM-DD` (`{ date, local, cache, gemini, fallback }`, 90-day TTL).
  - **Cloudflare Workers KV Free Tier limits:** **1,000 writes/day**, **100,000 reads/day**, **1,000 lists/day**, **1,000 deletes/day** (1 GB storage).
- **Feedback buttons enabled (`REPORT_KV`):**
  - Created free Cloudflare KV namespace **`REPORT_KV`** (`id: "0791b1193f2341b8b7208d3cc65f898f"`), wired into `workers/chat-bot/wrangler.jsonc`.
  - Generated and uploaded secret **`REPORT_ADMIN_TOKEN`** directly via `wrangler secret put` (never printed or committed).
  - Once deployed, `/health` will return `reportsEnabled: true` and the Helpful / Not helpful buttons will appear automatically in the chat UI.
- **How to run the read-only export:**
  ```powershell
  node scripts/export-qlog.mjs
  ```
  Outputs 3 PII-scrubbed CSVs (read-only, never modifies KV):
  - `TIPOLI_QUESTIONS.csv` (`question,count,reason,lang`)
  - `TIPOLI_DAILY_STATS.csv` (`date,local,cache,gemini,fallback`)
  - `TIPOLI_FEEDBACK.csv` (`ts,source,reason,matchedId,question`)

---

## 4. Test Results (Step 2)

| Test | Result |
|---|---|
| `test-presets.mjs` | **PASS** (669 entries; 661 active, 8 held; 0 duplicates, 0 banned URLs/emails, 0 AM/PM mismatches, 0 Hindi/Banglish leaks) |
| `test-intent-engine.mjs` | **PASS (17/17)** |
| `test-moderation.mjs` | **PASS (9/9)** |
| `test-creator.mjs` | **PASS (7/7)** |
| `test-faculty.mjs` | **PASS (944 assertions)** |
| `test-cache.mjs` | **PASS (14/14)** |
| `test-question-log.mjs` | **PASS (3/3)** |
| `test-router.mjs` | **PASS (0 misses)** |
| `test-templates.mjs` | **PASS** |
| `test-matcher.mjs` | **PASS (311/311)** — fixed unique exact-match (`score === 1.0 && secondScore < 1.0`) rule in `matcher.ts` without lowering any global thresholds |

---

## 5. Live Deploy Checks & Export Verification (All Passed)

- **`GET /health`:** `{"ok":true,"service":"nsueee-chat","reportsEnabled":true,"cacheEnabled":true}`
- **`POST /api/report` (test feedback):** `200 {"ok":true}`
- **Live gap & tie checks:**
  | Check | HTTP / Source / ID | Result |
  |---|---|---|
  | `#17` `how many electives do I need` | `200` / `preset` / `nsu:electives_count` | **PASS** |
  | `#18` `VLSI trail e ki ki course ache` | `200` / `preset` / `nsu:trail:solid_state_electronics_trail` | **PASS** |
  | `#19` `electronics lab e ki ki equipment ache` | `200` / `preset` / `nsu:lab:electronics` | **PASS** |
  | `#20` `spring 2027 advising kobe` | `200` / `preset` / `nsu:advising_spring27_all` | **PASS** |
  | `#21` `fall 2026 final exam kobe` | `200` / `preset` / `preset:cal-fall26-finals-past` | **PASS** |
  | `#27` `per credit tuition koto` | `200` / `preset` / `nsu:tuition_per_credit_both` | **PASS** |
  | `TIE1` `how do i join the nsu acm student chapter` | `200` / `preset` / `club-acm-join` | **PASS** |
  | `TIE2` `what is the prerequisite for eee 241 and eee 241l` | `200` / `preset` / `cms-auto-en-what-is-the-prerequisite-of-eee-241-851c3a` | **PASS** |
- **Live `node scripts/export-qlog.mjs` (fixed `rep:` prefix for `REPORT_KV`):**
  - `TIPOLI_QUESTIONS.csv`: 1 row (`how to prepare for circuit lab viva,1,new_question,en`)
  - `TIPOLI_DAILY_STATS.csv`: 1 row (`2026-12-31,8,0,0,0`)
  - `TIPOLI_FEEDBACK.csv`: 1 row (`2026-12-31T01:18:50.080Z,preset,round5_smoke_test,test:round5,Round 5 live test feedback check`)
