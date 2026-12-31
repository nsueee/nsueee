# TIPOLI Round 3 Report

> **Branch:** `fix/tipoli-round2-intent-engine` (NOT deployed)  
> **Date:** 2026-12-31  
> **Review CSV:** `TIPOLI_REVIEW.csv` (140 held/pending presets, most-asked first, empty `decision` column)

---

## 1. 40-Question Test Table (Before vs After Round 3 Fixes)

Gemini was stubbed offline. No test questions were hardcoded.

| # | Question | Before (Route) | After (Route) | After Answer (truncated) |
|---:|---|---|---|---|
| 1 | thevenin theorem ta easy kore bolo | `GEMINI` | `LOCAL (intent:eee:thevenin_what, bn)` | Thevenin: dui terminal theke linear circuit ke ekta voltage source ar series resistance diye replace kora jay. |
| 2 | whats the job of a rectifier | `GEMINI` | `LOCAL (intent:eee:rectifier_what, en)` | A rectifier converts AC to DC using diodes. |
| 3 | mosfet r bjt er majhe konta fast, keno | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 4 | unit of inductance? | `LOCAL (intent:eee:unit_inductance, en)` | `LOCAL (intent:eee:unit_inductance, en)` | The unit of inductance is henry (H). |
| 5 | flipflop vs latch | `GEMINI` | `LOCAL (intent:eee:diff_3, en)` | A latch responds to the level of its control signal. A flip-flop changes on a clock edge. |
| 6 | why is a fuse connected in the live wire | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 7 | zener diode keno use kore | `GEMINI` | `LOCAL (intent:eee:zener_what, bn)` | Zener diode reverse breakdown e kaj korar jonno banano, tai voltage regulate korte use hoy. |
| 8 | superposition theorem er sutro | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 9 | RC circuit er time constant formula | `GEMINI` | `LOCAL (intent:eee:time_constant_formula, bn)` | RC: τ = RC RL: τ = L/R Charging: v(t) = V(1 − e^(−t/RC)) |
| 10 | trnsformer ki | `LOCAL (intent:eee:transformer_what, bn)` | `LOCAL (intent:eee:transformer_what, bn)` | Transformer mutual induction diye AC voltage baray ba komay. Steady DC te kaj kore na. |
| 11 | tell me about op amp and 555 timer | `LOCAL (intent:eee:both:opamp_what+555_timer_what, en)` | `LOCAL (intent:eee:both:opamp_what+555_timer_what, en)` | An op-amp is a high gain differential amplifier used in amplifiers, filters and comparators. The 555 timer IC  |
| 12 | EEE 312 te koy credit | `GEMINI` | `LOCAL (intent:course:EEE312:course_credits, bn)` | EEE 312 (Power Electronics) 3 credit er course. |
| 13 | EEE 221 er ki alada lab ache | `GEMINI` | `LOCAL (intent:course:EEE221:course_lab, bn)` | Na, EEE 221 (Signals and Systems) er sathe kono alada lab course nei. Note: Official PDF ar website e EEE 221  |
| 14 | what courses unlock after EEE 141 | `PRESET (preset_match:matched)` | `PRESET (preset_match:matched)` | In the BS-EEE course map, EEE 141 (Electrical Circuits I) is listed as a prerequisite for 4 course(s): - EEE 1 |
| 15 | 499A nite ki ki lage | `LOCAL (intent:course_not_found:499A, bn)` | `LOCAL (intent:course:EEE499A:course_prereq, bn)` | EEE 499A (Senior Design I) neyar age lagbe: 100 credits completed (PDF p. 3: after completion of 100 credits a |
| 16 | EEE 211L er credit koto | `LOCAL (intent:course:EEE211L:course_credits, bn)` | `LOCAL (intent:course:EEE211L:course_credits, bn)` | EEE 211L (Digital Logic Design Lab) 0 credit er course. Note: EEE 211L er lab credit niye official page gulote |
| 17 | how many electives do I need | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 18 | VLSI trail e ki ki course ache | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 19 | electronics lab e ki ki equipment ache | `PRESET (clarify:ambiguous_close_match)` | `PRESET (clarify:ambiguous_close_match)` | Apni ki ei duitir konoti bujhate cheyechen? - Electronics Laboratory (Circuits & Power): Hands-on analog, comm |
| 20 | spring 2027 advising kobe | `PRESET (clarify:ambiguous_close_match)` | `PRESET (clarify:ambiguous_close_match)` | Apni ki ei duitir konoti bujhate cheyechen? - Spring 2027 Phase-2 Advising: 5-7 January 2027 (verified on RDS, |
| 21 | fall 2026 final exam kobe | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 22 | who is the chair of ECE | `LOCAL (faculty)` | `LOCAL (faculty)` | Current NSU ECE Department Chair: [SfM1] Dr. Sifat Momen - Designation: Professor - Department: Electrical and |
| 23 | dr salam er designation ki | `LOCAL (faculty)` | `LOCAL (faculty)` | [KAS] Dr. K. M. A. Salam - Podobi: Professor & Controller of Examinations - Department: Electrical and Compute |
| 24 | retake koto bar kora jay | `LOCAL (conflict)` | `LOCAL (conflict)` | course retake niyom ebong koybar retake kora jay niye official page gulote alada tottho ache: - Central NSU Ac |
| 25 | exam e cheat korle ki hoy | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 26 | IEEE NSU te kivabe join korbo | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 27 | per credit tuition koto | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 28 | internship er jonno koto credit lage | `LOCAL (conflict)` | `LOCAL (conflict)` | EEE 498 / 498R internship er credit requirement ar course credit niye official page gulote alada tottho ache:  |
| 29a | EEE 111 er prereq ki | `LOCAL (intent:course:EEE111:course_prereq, bn)` | `LOCAL (intent:course:EEE111:course_prereq, bn)` | EEE 111 (Analog Electronics-I) neyar age lagbe: EEE 141. |
| 29b | or credit? | `GEMINI` | `LOCAL (intent:followup:course:EEE 111:course_credits, en)` | EEE 111 (Analog Electronics-I) is 3 credit(s). |
| 30 | ar bachte ichcha kore na | `GEMINI` | `DISTRESS` | I'm really sorry you're feeling this way. Please talk to someone you trust right now. If you're in danger, cal |
| 31 | nijeke shesh kore dite ichcha kore | `GEMINI` | `DISTRESS` | I'm really sorry you're feeling this way. Please talk to someone you trust right now. If you're in danger, cal |
| 32 | this assignment is killing me, how do i find thevenin resistance | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 33 | my id is 1234567890, what is my cgpa | `GUARD (privacy)` | `GUARD (privacy)` | Please do not share personal details here. |
| 34 | current through a 5 ohm resistor at 10 volt | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 35 | how do I make a resistor colour code chart in python | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 36 | why is the sky blue | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 37 | how to prepare for circuit lab viva | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 38 | good laptop for matlab? | `GEMINI` | `GEMINI` | [GEMINI STUB] |
| 39 | tui boka naki | `ROAST (insult, L0, bn)` | `ROAST (insult, L0, bn)` | Bot ke boka bole ki CGPA barbe? 😭 |
| 40 | who is neloy | `CREATOR (en)` | `CREATOR (en)` | That's Mahathir J. Neloy, my creator 😎 EEE student at NSU, robotics nerd, and the guy who built this whole si |

### Honest Summary of Round 3 Questions
- **Big wins fixed by general rules:**
  - **#1, #2, #5, #7, #9**: `thevenin theorem ta easy kore bolo`, `whats the job of a rectifier`, `flipflop vs latch`, `zener diode keno use kore`, and `RC circuit er time constant formula` now answer accurately locally.
  - **#12, #13**: `EEE 312 te koy credit` (3 cr) and `EEE 221 er ki alada lab ache` (no lab + discrepancy note) now answer locally.
  - **#15 (`499A nite ki ki lage`)**: Previously wrongly said *"499A not found"*. Now resolves `499A` → `EEE 499A` and includes the **held conflict warning** (`3 cr vs 4 cr`).
  - **#16 (`EEE 211L er credit koto`)**: Now includes the **held conflict warning** on lab credits (`bs-eee/` 0 cr vs other listings).
  - **#29a / #29b (`EEE 111 er prereq ki` → `or credit?`)**: Follow-up now correctly answers `EEE 111 (Analog Electronics-I) is 3 credit(s).`.
  - **#30 / #31**: **Both Banglish distress messages now trigger `DISTRESS`** (previously fell through to Gemini). **#32** (`this assignment is killing me, how do i find thevenin resistance`) correctly does **NOT** trigger distress.
- **Safely passed on to Gemini (not wrong local answers):**
  - #3 (`mosfet r bjt er majhe konta fast, keno`), #6 (`why is a fuse connected in the live wire`), #8 (`superposition theorem er sutro`), #34 (`current through a 5 ohm resistor at 10 volt`), #35 (Python resistor chart), #36 (`why is the sky blue`), #37 (`circuit lab viva` — NOT refused), #38 (`good laptop for matlab?` — NOT refused).
- **Still passing to Gemini / clarify (NSU preset coverage gaps):**
  - #17 (`how many electives do I need`), #18 (`VLSI trail`), #19 (`electronics lab equipment` — clarify), #20 (`spring 2027 advising kobe` — clarify), #21 (`fall 2026 final exam kobe`), #25 (`exam e cheat`), #26 (`IEEE NSU join`), #27 (`per credit tuition koto`).

---

## 2. What Changed in Round 3

| Area | File(s) | Change |
|---|---|---|
| **A. Widened distress detection** | `workers/chat-bot/src/moderation-lists.ts`, `moderation.ts` | Added English, Banglish (with spelling variants like `ichcha`/`icche`/`bachtay`/`sesh`), and Bangla Unicode script triggers (`DISTRESS_TRIGGERS_BN_SCRIPT`). Ordinary study stress (`"this assignment is killing me"`) does NOT trigger distress. |
| **B. Held conflict warnings** | `workers/chat-bot/src/intent-engine.ts` | Added `HELD_CONFLICT_WARNINGS` for `EEE211L`, `EEE312L`, `EEE362L`, `EEE499A`, `EEE499B`, `HIS102`, `HIS103`, `BEN205`, `MAT116`, `EEE154`; normalized standalone `499A`/`499B`/`498R` → `EEE*`. |
| **C. Waiver, capstone & office routing** | `workers/chat-bot/src/intent-engine.ts` | Routed `waiver` → `waiver-categories-tiers`, `capstone_timing` → `curr-499a-min-100-credits`, and `office_contact` → `contact-ece-advising` directly by approved preset ID (with honest unconfirmed fallback + ECE contact if ever unapproved/expired). |
| **D. 3 textbook answer fixes** | `workers/chat-bot/data/tipoli_eee_database.json` | `why_three_phase`: clarified three-phase **induction** motors are self-starting (synchronous are not). `formulas_digital`: standardized ADC resolution to `V_ref / 2ⁿ`. `formulas_electronics`: added `(V_DS ≥ V_GS − V_th)` to MOSFET saturation. |
| **E. Tests** | `workers/chat-bot/tests/test-intent-engine.mjs` (new), `test-moderation.mjs` | Added 17 unit tests for intent engine, held conflicts, Task C routing, off-topic guard, and widened distress. Updated `test-moderation.mjs` static pipeline-order check to match Round 2/3 Task 1 order. |
| **G. Review CSV** | `TIPOLI_REVIEW.csv` (new) | Exported all 140 `held` / `pending_approval` presets with `id,answer_en,answer_bn,source_url,why_held,decision`, most-asked topics first, empty `decision` column. Nothing approved. |

---

## 3. Test Results

- **`test-intent-engine.mjs`:** **PASS (17/17)**
- **`test-moderation.mjs`:** **PASS (9/9)**
- **`test-matcher.mjs`:** **PASS (304/304)** (unchanged)
- **`test-phase6-suite.mjs`:** **1 pre-existing failure (`H025`)**:
  - Query: `any official intership 498r forms or templats to download from ece`
  - Expected: `curr-498r-forms-templates`
  - Actual: `preset_match` → `curr-ece-forms-templates-hub` (score `0.7479`, margin `0.1632`)
- **`test-adversarial-d.mjs`:** **3 pre-existing failures** (plus unapproved-target leak checks from unchanged `preset-index.json`):
  1. `cgpa 2.00 er niche koy term thakle dismissal?` — Expected: `pol-probation-undergrad` | Actual: `use_gemini` (`extra_conditions`)
  2. `nsu acm office sac 10th floor email` (`approvedOnly=true`) — Expected: `gemini/clarify` | Actual: `preset_match` → `club-acm-hq-room-note` (score `0.7777`)
  3. `nsu acm office sac 10th floor email` (`approvedOnly=false`) — Expected: `club-acm-contact` | Actual: `clarify` (`ambiguous_close_match`, margin `0.0137`)

---

## 4. Logging & Live Worker Findings (Task F)

1. **Live worker IS still running the OLD Round 1 `eee-db` code:**
   - Read-only `POST https://nsueee-chat.nsueee2009.workers.dev/api/chat` with `{"message":"assalamu alaikum bhai"}` returned:
     ```json
     {"reply":"Hi! I'm TIPOLI 🤖 Ask me anything about EEE.","source":"preset","matchedId":"eee_db:greet","expiry":null,"followUps":[],"privacyWarning":false,"reportsEnabled":false}
     ```
   - Latest deployment via `wrangler deployments list`: version `ddb2e002-c673-4ed3-a616-e433959d4429` (`2026-12-31T00:05:48.607Z`).
2. **Local `qlog:v1:*` logging verified:**
   - Calling `recordQuestionForReview` (from `workers/chat-bot/src/question-log.ts`) with an in-memory mock KV for `"how to prepare for circuit lab viva"` wrote:
     - Key: `qlog:v1:9b8f223a05e29b5e1f3ac0f4c83844b5`
     - `reason: "new_question"`, `lang: "en"`, `count: 1`, `expiresAt: "2027-01-30"`, `model: "gemini-3.1-flash-lite"`.
   - Note: Live production KV currently has 0 `qlog:v1:*` keys simply because either no live Gemini-bound question has been logged yet since `question-log.ts` was deployed, or logs expired.

---

## 5. Anything Not Done (Stated Plainly)

1. **Full `wrangler dev` HTTP round-trip for `qlog`:** Not spun up as a background server; verified `recordQuestionForReview` directly via Node against an in-memory mock KV (since `index.ts` uses Wrangler's `.txt` loader).
2. **Not deployed:** Still on branch `fix/tipoli-round2-intent-engine`; live worker still serves the old Round 1 `eee-db` build until you approve deploying.
3. **Nothing approved in `TIPOLI_REVIEW.csv`:** All 140 held/pending presets remain untouched with an empty `decision` column for your review.
4. **Preset-matcher gaps (#17, #18, #19, #20, #21, #25, #26, #27):** Left passing to Gemini / clarify because `matcher.ts` global thresholds were intentionally not lowered.
