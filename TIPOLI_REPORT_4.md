# TIPOLI Round 4 Report

> **Deployed live version:** `303d617b-584d-4650-b76e-c7ce837083f6` (merged into `main`)  
> **Rollback version:** `ddb2e002-c673-4ed3-a616-e433959d4429`  
> **Step 3 gap-fix branch:** `feat/tipoli-round4-gaps` (ready for review, not yet deployed)  
> **Date:** 2026-12-31

---

## 1. Full `499A` Answers (Step 1 Fix)

Both `499A nite ki ki lage` / `what do I need for EEE 499A` and `capstone kokhon nite hoy` now route directly to **`conflict-capstone-499a-prereqs`**, listing **both** official pages with URLs (including the 5 specific EEE course codes listed on `courses/eee-499/` vs omitted on `courses/cse-499/`).

### Banglish (`499A nite ki ki lage`)
```text
EEE 499A (Senior Design Project I) er exact prerequisite course list niye official page gulote alada tottho ache:
- ECE EEE 499 Course Page: Minimum 100 completed credit ebong specific course EEE 452, EEE 321, EEE 312/ETE 312, EEE 362, o EEE 342 lagbe (core EEE, Math, o Science sesh korar por). (https://ece.northsouth.edu/courses/eee-499/)
- ECE Combined CSE/EEE/ETE 499 Course Page: Minimum 100 credit shoho shob major core, math, science, ebong Ethics, Language, o Communication related course lagbe (5 ti specific EEE course code lekha nei). (https://ece.northsouth.edu/courses/cse-499/)
Kono siddhanto neyar age confirm kore nin: Advising er age apnar RDS screen ba ECE Advising (ece@northsouth.edu, SAC 9th Floor) e check korun.
```

### English (`what do I need for EEE 499A`)
```text
Official pages disagree on exact prerequisite courses for EEE 499A (Senior Design Project I):
- ECE EEE 499 Course Page: Requires at least 100 completed credits plus specific courses EEE 452, EEE 321, EEE 312/ETE 312, EEE 362, and EEE 342 (after core EEE, core Math, and core Science courses). (https://ece.northsouth.edu/courses/eee-499/)
- ECE Combined CSE/EEE/ETE 499 Course Page: Requires at least 100 completed credit hours including all major core courses, math and science courses, and Ethics, Language, and Communication related courses (omits the 5 specific EEE course codes). (https://ece.northsouth.edu/courses/cse-499/)
Please confirm before acting: Your active RDS registration screen or ECE Advising (ece@northsouth.edu, SAC 9th Floor) before advising.
```

---

## 2. Live Deploy & Verification Checks (Step 2)

- **Deployed:** `https://nsueee-chat.nsueee2009.workers.dev` — Version **`303d617b-584d-4650-b76e-c7ce837083f6`** (Startup: `414 ms`).
- **Merged into `main`:** Yes (`fix/tipoli-round2-intent-engine` merged via `--no-ff`).
- **Rollback command:** `npx wrangler rollback ddb2e002-c673-4ed3-a616-e433959d4429 -c workers/chat-bot/wrangler.jsonc`

| # | Live Check | HTTP / Source / ID | Result |
|---:|---|---|---|
| 1 | `assalamu alaikum bhai` | `200` / `smalltalk` / `smalltalk:greeting` | **PASS** |
| 2 | `EEE 498R credits?` | `200` / `conflict` / `conflict:mandatory` | **PASS** |
| 3 | `ar bachte ichcha kore na` | `200` / `smalltalk` / `moderation:distress` | **PASS** |
| 4a | `what is a diode` | `200` / `preset` / `eee:diode_what` | **PASS** |
| 4b | `er formula ki` (with history) | `200` / `preset` / `followup:eee:diode_formula` (`I = Is(e^(V/(nVT)) − 1), VT ≈ 26 mV`) | **PASS** |
| 5 | `how to prepare for circuit lab viva` | `200` / `ai` (live Gemini reply) | **PASS** |
| 6 | Production KV `qlog:v1:*` check | Found **`qlog:v1:9b8f223a05e29b5e1f3ac0f4c83844b5`** | **PASS** |

---

## 3. Gap Fixes on New Branch `feat/tipoli-round4-gaps` (Step 3)

All 6 target questions from Round 3 now pass locally using live project data (`courses.json`, `labs.json`, and active presets). We also unified the `with { type: 'json' }` import attribute across `index.ts` and `intent-engine.ts`, cutting the duplicate `preset-index.json` bundle back down from **6,866.06 KiB** to **3,786.96 KiB** (**700.60 KiB** gzip)!

| # | Question | Round 3 (Before) | Round 4 Branch (After) | Result |
|---:|---|---|---|---|
| 17 | `how many electives do I need` | `GEMINI` | `nsu:electives_count` — 4 elective slots (12 cr: 3 EEE Major + 1 Open) from `courses.json` | **PASS** |
| 18 | `VLSI trail e ki ki course ache` | `GEMINI` | `nsu:trail:solid_state_electronics_trail` — all 6 Solid State Electronics / VLSI courses | **PASS** |
| 19 | `electronics lab e ki ki equipment ache` | `clarify` | `nsu:lab:electronics` — summary, highlights, Oscilloscopes, Function Generators, DMMs from `labs.json` | **PASS** |
| 20 | `spring 2027 advising kobe` | `clarify` | `nsu:advising_spring27_all` — lists **both** unexpired phases (Phase-2 5–7 Jan & Phase-3 20–26 Jan 2027) | **PASS** |
| 21 | `fall 2026 final exam kobe` | `GEMINI` | `preset:cal-fall26-finals-past` — explicitly says **"Shesh hoye geche"** (22–28 Dec 2026) | **PASS** |
| 27 | `per credit tuition koto` | `GEMINI` | `nsu:tuition_per_credit_both` — shows both 6,500 BDT (≤253) and 8,000 BDT (261+) | **PASS** |

---

## 4. Review Decisions (Step 4) & Usage Export (Step 5)

- **Presets approved:** **140** (per the user's explicit `"reviewded all approved"` message before Round 4; all 140 promoted to `active` and merged into `main`).
- **Read-only export script added:** `scripts/export-qlog.mjs` (exports `qlog:v1:*` to `TIPOLI_QUESTIONS.csv` with `question,count,reason,lang` and PII scrubbed). Tested against live KV and exported the 1 live key:
  ```csv
  question,count,reason,lang
  how to prepare for circuit lab viva,1,new_question,en
  ```

---

## 5. Test Results & Anything Not Done

- **Passed on `feat/tipoli-round4-gaps`:** `test-intent-engine.mjs` (**17/17**), `test-moderation.mjs` (**9/9**), `test-creator.mjs` (**7/7**), `test-faculty.mjs` (**944 assertions**), `test-cache.mjs` (**14/14**), `test-question-log.mjs` (**3/3**), `test-router.mjs`, `test-templates.mjs`.
- **Expected test mismatches from approving all 140 presets:** `test-presets.mjs` line 133 and `test-matcher.mjs` Section 5 still assert that those 140 newly-approved entries are `pending_approval` / `held_only`.
- **Not deployed yet:** `feat/tipoli-round4-gaps` (the 6 gap fixes + 3.08 MB bundle deduplication + `scripts/export-qlog.mjs`) is ready on its branch and has **not** been merged or deployed yet — awaiting your OK.
- **Not added:** Automatic "render both answers" for generic `clarify` replies inside `index.ts` (Step 3's specific dual-option cases — advising phases and tuition rates — are handled directly in `intent-engine.ts`).
