# TIPOLI Owner Guide (Plain-English Handbook)

This guide explains how to test, approve, update, deploy, monitor, and roll back **TIPOLI** (the free student helper chatbot on `nsueee.com`). No coding background is required — just follow each numbered step and copy-paste the commands into **PowerShell** inside the project folder (`d:\NSUEEE\nsueee`).

> **Current live status (30 December 2026):**
> - The live `nsueee-chat` Worker is still running the **older pre-presets version**. None of the new preset, backup-model, or reporting changes have been deployed yet.
> - **All 161 preset answers** are currently turned off (`status: "pending_approval"`). **0** JSON presets are active right now.
> - **No live database or Cloudflare KV storage has been created.** Everything stays on free-tier plans (**$0 permanently**, no credit card required).
> - Your earlier working version is safely bookmarked on Git branch `backup/tipoli-pre-presets-2026-12-30` (commit `1d4d0b5`).

For the full entry-by-entry review list, see [TIPOLI-APPROVAL-TABLE.md](./TIPOLI-APPROVAL-TABLE.md).

---

## 1. Testing TIPOLI Locally (Desktop & Phone)

### Why you see a `403` CORS error on `http://127.0.0.1:4321`

If you open the website preview on your own computer (`http://127.0.0.1:4321` or `http://localhost:4321`) and click a TIPOLI button while it tries to talk to the **live** Worker (`https://nsueee-chat.nsueee2009.workers.dev`), the browser shows an **HTTP `403` CORS error**.

That is **intentional protection, not a bug**. The live Worker only accepts messages from these three approved web addresses:

- `https://nsueee.com`
- `https://www.nsueee.com`
- `https://nsueee.nsueee2009.workers.dev`

Blocking `localhost` and `127.0.0.1` stops random websites or other people's test pages from using up your free Gemini AI quota.

To test safely on your own computer, run a **temporary local copy** of TIPOLI and point the preview site at it.

### Step-by-step: Desktop test (two PowerShell windows)

**Window 1 — Start the local TIPOLI Worker**

```powershell
cd d:\NSUEEE\nsueee\workers\chat-bot
npx wrangler dev --local --port 8787 --var "ALLOWED_ORIGINS:http://localhost:4321,http://127.0.0.1:4321"
```

- Leave Window 1 open while testing.
- Testing presets, conflict messages, and privacy guards works **without** any API key.
- If you also want to test live AI replies locally, put `GEMINI_API_KEY=your_key_here` inside a local file named `workers\chat-bot\.dev.vars`. That file is listed in `.gitignore`, so Git will never upload it. Never share or paste that key in chat.

**Window 2 — Build and preview the website connected to Window 1**

```powershell
cd d:\NSUEEE\nsueee
$env:PUBLIC_CHAT_API_URL = "http://127.0.0.1:8787/api/chat"
npm run build
npm run preview
```

Open **`http://127.0.0.1:4321`** in your browser and test TIPOLI. (Normal local `npm run preview` ignores Cloudflare's `public/_headers` rule, so it is allowed to call `http://127.0.0.1:8787` during local testing.)

### Step-by-step: Phone test (same home Wi-Fi only)

1. In PowerShell, run `ipconfig` and note your PC's **IPv4 Address** (for example, `192.168.1.25`).
2. In **Window 1**, allow that phone-friendly address and bind to your home network:
   ```powershell
   cd d:\NSUEEE\nsueee\workers\chat-bot
   npx wrangler dev --local --ip 0.0.0.0 --port 8787 --var "ALLOWED_ORIGINS:http://localhost:4321,http://127.0.0.1:4321,http://192.168.1.25:4321"
   ```
   *(Replace `192.168.1.25` with your real IPv4 address.)*
3. In **Window 2**, build with that same IP and open the preview to your Wi-Fi:
   ```powershell
   cd d:\NSUEEE\nsueee
   $env:PUBLIC_CHAT_API_URL = "http://192.168.1.25:8787/api/chat"
   npm run build
   npm run preview -- --host
   ```
4. On your phone (connected to the same Wi-Fi), open **`http://192.168.1.25:4321`**.
5. If Windows Firewall asks for permission, allow **Private networks** only (never Public Wi-Fi).

### CRITICAL: Clean up before you ever deploy

When you finish testing, clear the temporary address and run a clean build so the live website never points to `127.0.0.1` or your home IP:

```powershell
cd d:\NSUEEE\nsueee
Remove-Item Env:PUBLIC_CHAT_API_URL -ErrorAction SilentlyContinue
npm run build
```

---

## 2. Approving Preset Answers

Right now, **every single one of the 161 preset entries** is `status: "pending_approval"` (**0** `active`, **0** `disabled`). TIPOLI ignores `pending_approval` entries in live mode (`approvedOnly: true`) so no unverified answer can ever reach students.

| Verification state | Count | Why |
| --- | ---: | --- |
| `live_verified` | **4** | Successfully matched live pages: `club-acm-join`, `club-ieee-join-status`, `club-acm-contact`, `club-acm-events-2027-na`. |
| `user_verified_exception` | **1** | `adv-spring27-phase2` — you confirmed 5–7 Jan 2027 on RDS on 30 Dec 2026 (`rds3.northsouth.edu` blocks access outside NSU campus with HTTP `403`). |
| `held` | **156** | **81** on `ece.northsouth.edu` (expired security certificate since 14 Dec 2026), **66** on `northsouth.edu` / `admissions.northsouth.edu` (Cloudflare bot check HTTP `403`), **9** on `ieeensusb.org` (timeout / `api.ieeensusb.org` HTTP `406`). |
| **Total** | **161** | All stored across 13 `batch-*.json` files (+ empty `cms-custom-presets.json`). |

### How to approve an entry safely

1. Open [TIPOLI-APPROVAL-TABLE.md](./TIPOLI-APPROVAL-TABLE.md) and pick the entries you want to review. (Skip `cal-fall26-grades` unless updating it — it expires on `2027-01-01`.)
2. Open the **Source URL** yourself in your normal browser (use campus Wi-Fi for `rds3.northsouth.edu` if needed). Confirm every number, date, credit count, fee, email, and link matches.
3. **Only after checking the real page yourself**, ask your assistant to approve those exact IDs (or edit the matching `workers/chat-bot/presets/batch-*.json` file):
   - Change `"status": "pending_approval"` → `"status": "active"`
   - Under `"verification"`, set `"status": "live_verified"`, update `"checkedAt"` to today (`YYYY-MM-DD`), and add a short word-for-word `"quote"` copied from the official page
   - Confirm `"lastVerified"` and `"expiry"` (use `YYYY-MM-DD` for date-bound items, or `null` for rules that do not expire)
4. Rebuild the compiled search index (TIPOLI reads `workers/chat-bot/src/generated/preset-index.json`, currently `736.8 KB`, **not** the raw batch files directly):
   ```powershell
   cd d:\NSUEEE\nsueee
   node scripts/build-preset-index.mjs
   ```
5. Run the safety checks before deploying:
   ```powershell
   node workers/chat-bot/tests/test-templates.mjs
   node workers/chat-bot/tests/test-presets.mjs
   node workers/chat-bot/tests/test-matcher.mjs
   node scripts/check-preset-expiry.mjs
   npx tsc --noEmit -p workers/chat-bot/tsconfig.json
   ```

> **Rule of thumb:** Never approve an entry just to raise the preset hit rate. If you are unsure about a fact, leave it `pending_approval` — TIPOLI will safely fall back to Gemini or link students to the official page.

---

## 3. Updating a Fee, Date, or Fact — or Turning Off a Wrong Answer

### Option A: Update a built-in preset file (`batch-*.json`)

1. Find the entry's ID in [TIPOLI-APPROVAL-TABLE.md](./TIPOLI-APPROVAL-TABLE.md).
2. Update the text (both English and Banglish fields), `lastVerified`, `expiry`, and `verification.quote` inside `workers/chat-bot/presets/` (or ask your assistant to make the exact edit).
3. Rebuild the index (`node scripts/build-preset-index.mjs`), run the 5 check commands from Section 2, and redeploy the `nsueee-chat` Worker when ready.

### Option B: Add or edit custom presets in `/admin` (Sveltia CMS)

1. Open `https://nsueee.com/admin` (or your `*.workers.dev/admin` preview) once `sveltia-cms-auth` is deployed and sign in with GitHub (2FA required).
2. Open **TIPOLI Presets (Maintainer Only)** → **Custom Preset Answers (CI-gated)**. This edits `workers/chat-bot/presets/cms-custom-presets.json`.
3. Because editorial workflow is enabled, saving **opens a Pull Request on GitHub** instead of changing the live site immediately.
4. GitHub automatically runs **`.github/workflows/check-presets.yml`**, which checks site data, templates, preset rules, index building, matcher accuracy, 14-day expiry warnings, and Worker TypeScript types.
5. Merge the Pull Request only after the green checkmark passes. Then rebuild the index and redeploy `nsueee-chat` so the live chatbot picks up the change.

### How to turn off a wrong answer immediately

1. Open the entry (either in its `batch-*.json` file or in `/admin` → **TIPOLI Presets**).
2. Change `"status"` from `"active"` to **`"disabled"`**.
3. Run:
   ```powershell
   node scripts/build-preset-index.mjs
   node workers/chat-bot/tests/test-presets.mjs
   node workers/chat-bot/tests/test-matcher.mjs
   ```
4. Redeploy `nsueee-chat` (Section 4). While disabled, TIPOLI skips that preset and safely uses Gemini or the site links instead.

---

## 4. Deploying & Rolling Back (Only When You Approve)

Do **not** deploy until you have reviewed what changed and want it live. Remember:

- The **live `nsueee-chat` Worker** is still on the older pre-presets version.
- **No live `REPORT_KV` namespace exists yet.** That is completely normal — the reporting endpoints safely return HTTP `503` ("not configured yet") until you choose to set them up.

### Optional: Turning on the "Report" button storage (Phase 5 KV Free)

Only do this when you approve enabling student-submitted wrong-answer reports. Cloudflare Workers KV Free requires **no credit card**.

What it saves: **only** questions where a student explicitly clicks **Report**. Emails, phone numbers, 7–10 digit or spaced student IDs, and passwords/tokens are stripped out first, the question is capped at 300 characters, and every entry **automatically deletes after 30 days** (`expirationTtl: 2592000`).

1. Create the free KV namespace:
   ```powershell
   cd d:\NSUEEE\nsueee\workers\chat-bot
   npx wrangler kv namespace create REPORT_KV
   ```
2. Copy the real `id` shown by Cloudflare, open `workers/chat-bot/wrangler.jsonc`, uncomment the `kv_namespaces` lines, and replace `<REAL_NAMESPACE_ID>` with that ID.
3. Set a long random owner-only password (store it in a password manager — **never** commit it to Git):
   ```powershell
   npx wrangler secret put REPORT_ADMIN_TOKEN
   ```

### Deploying the TIPOLI Worker (`nsueee-chat`)

*(Updates chatbot logic, approved presets, backup model, and optional KV reporting.)*

```powershell
cd d:\NSUEEE\nsueee
node scripts/build-preset-index.mjs
npx tsc --noEmit -p workers/chat-bot/tsconfig.json
cd workers\chat-bot
npx wrangler deploy
```

*(Your existing `GEMINI_API_KEY` secret in Cloudflare stays untouched.)*

### Deploying the Main Website (`nsueee`)

*(Updates pages, Course Map, Notices, Events, and the TIPOLI chat widget UI.)*

```powershell
cd d:\NSUEEE\nsueee
Remove-Item Env:PUBLIC_CHAT_API_URL -ErrorAction SilentlyContinue
npm run build
npx wrangler deploy
```

### How to Roll Back Quickly

- **Instant live rollback (Cloudflare Dashboard — fastest):**
  1. Log in to Cloudflare Dashboard → **Workers & Pages**.
  2. Click **`nsueee-chat`** (or **`nsueee`** for the main site) → **Deployments**.
  3. Find the previous working version and click **Rollback**.
- **Code rollback (Git):**
  - The pre-presets working codebase is preserved on branch **`backup/tipoli-pre-presets-2026-12-30`** at commit **`1d4d0b5`**. Ask your assistant to restore from that branch if you ever want to discard the preset upgrade completely.

---

## 5. Checking Usage, Expiry & Reported Questions

### Cloudflare Workers usage (Free cap: 100,000 requests/day)

Cloudflare Dashboard → **Workers & Pages** → **`nsueee-chat`** → **Metrics** (check daily request count and error rate).

### Google AI Studio quota

Open Google AI Studio → **API keys / Usage / Rate limits** to monitor your free-tier requests for:

- Primary model: `gemini-3.1-flash-lite` (`GEMINI_MODEL`)
- Backup model: `gemini-3.5-flash-lite` (`GEMINI_BACKUP_MODEL`)

### Checking expiring preset dates (14-day warning)

Run this anytime (uses `Asia/Dhaka` date):

```powershell
cd d:\NSUEEE\nsueee
node scripts/check-preset-expiry.mjs
```

As of **30 December 2026**, **0** entries are expired and **3** entries expire within 14 days (all currently `pending_approval`):

| ID | Expires | Days left | File |
| --- | --- | ---: | --- |
| `cal-fall26-grades` | `2027-01-01` | 2 days | `batch-01-advising-calendar.json` |
| `adv-spring27-phase2` | `2027-01-08` | 9 days | `batch-01-advising-calendar.json` |
| `cal-28th-conv-summer26-dept` | `2027-01-08` | 9 days | `batch-03-d-contacts-calendar-clubs.json` |

### Reading student-reported questions (owner-only)

*(Works only after Phase 5 `REPORT_KV` and `REPORT_ADMIN_TOKEN` are enabled and deployed. Until then it returns HTTP `503`. Without the right token it returns HTTP `401`.)*

```powershell
curl.exe -H "Authorization: Bearer YOUR_REPORT_ADMIN_TOKEN" "https://nsueee-chat.nsueee2009.workers.dev/api/reports"
```

Replace `YOUR_REPORT_ADMIN_TOKEN` with the secret you saved — it returns up to the 100 most recent redacted reports.

---

## 6. Honest Summary

### Real hit rate right now

| Test set | Setting | Result |
| --- | --- | --- |
| **60-question suite** | `approvedOnly: true` (current real approvals) | **0 / 161** JSON preset entries active (`0%` from JSON presets). **4 / 60 (`6.7%`)** answered at `$0` by the 4 mandatory conflict templates (`retake`, `external_transfer`, `eee_498_credits`, `english_hold`). **56 / 60 (`93.3%`)** go to Gemini. |
| **100-question held-out set** | `approvedOnly: false` (preview before approvals) | **18** direct hits, **4** clarify prompts, **71** safe Gemini fallbacks, **7** guards, **0** wrong matches. |

Why are direct hits only 18 out of 100 on paraphrased questions? **On purpose.** The matcher is tuned conservatively so unfamiliar phrasings fall back safely to Gemini instead of giving a student a wrong fee, credit, or deadline.

### Phase 4 backup model & Phase 5 KV status

- **Phase 4 backup model:** `gemini-3.5-flash-lite` is configured in `workers/chat-bot/wrangler.jsonc` (`GEMINI_BACKUP_MODEL`) and passed mock `429` retry testing (if both primary and backup fail, TIPOLI shows a friendly busy message with quick buttons and site links). It is **not yet deployed live**.
- **Phase 5 KV storage:** **No database or Cloudflare KV namespace was created.** Reporting code is ready and safely returns HTTP `503` until you approve creating `REPORT_KV`.

### Remaining failures, unverified facts & risks

- **Blocked official sites (`156` held entries):**
  - `northsouth.edu` & `admissions.northsouth.edu` — Cloudflare bot check HTTP `403` (**66** entries).
  - `ece.northsouth.edu` — expired TLS security certificate (expired **14 December 2026**; **81** entries). Security checks were **not** bypassed.
  - `ieeensusb.org` / `api.ieeensusb.org` — browser timeout / HTTP `406` (**9** entries).
- **Broken club portal link:** `https://dash.nsuacmsc.org` failed DNS lookup (`ENOTFOUND`) on `30 December 2026` (referenced inside `club-acm-join` and `club-acm-contact`).
- **Unclear waiver wording:** `waiver-admission-merit` needs manual confirmation of exact SSC/HSC (`5.00` + `>= 4.80` excl. 4th) and O/A-Level (`7 A's` + `3 A's`) wording and whether those grades guarantee a waiver or only qualify with satisfactory admission test performance; exact cutoffs for 75%, 50%, and 25% are unpublished.
- **Unverified Caution Money PDF:** the official Caution Money refund PDF has not been live-verified.
- **Code of Conduct official PDF URL:** `src/data/code-of-conduct.json` does not currently store an official NSU PDF URL.
- **2027 official calendars unpublished:** official 2027 Trimester academic calendars are not published yet; several calendar/fee entries are still based on 2026 notices.
- **Aging sources (`24` entries flagged with `oldDocFlag`):** several facts rely on older documents from **2015, 2018, 2021, 2023, 2025**, or **Summer 2026 Bi-Semester** calendars (which apply to BPharm/MPharm/LL.B./LL.M., **not** BS-EEE Trimester). Verify those directly before approving.
- **Minor Banglish typos:** handwritten Banglish question variants may contain small spelling variations — feel free to tidy them during review (they do not break safety guards).
- **Free-tier AI privacy disclosure:** Google AI Studio's free Gemini tier allows Google to review/use submitted messages to improve its models. That is why TIPOLI's footer warns students not to share student IDs, phone numbers, emails, or passwords, and why the privacy guard refuses personal-info questions.
