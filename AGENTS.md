# NSUEEE Project Brief & Permanent Rules

## Who I Am & How to Talk to Me
- I am building nsueee.com, an unofficial student resource hub for North South University (NSU) BS-EEE students.
- I do not know programming. Use plain English, keep instructions step by step, and never ask me to edit code manually.
- Explain any warning or error in one simple sentence before fixing it.

## Hard Non-Negotiable Rules
1. **$0 permanently (no credit card anywhere):** The ONLY paid item is the `nsueee.com` domain (buying soon; use the free `*.workers.dev` preview URL first). NEVER suggest paid plans, Cloudflare R2, Cloudflare Zero Trust Access, private GitHub repos requiring GitHub Pro, databases, or paid APIs.
2. **Do not invent data:** Never make up courses, prerequisites, notices, dates, events, fees, registration URLs, logos, or chapter usernames. Leave missing items blank or clearly marked pending.
3. **Preserve locked architecture:**
   - Framework: Astro 7 static MPA (`astro@^7.5.3`) + TypeScript islands (zero ads, zero tracking cookies).
   - Hosting: Cloudflare Workers Static Assets (`wrangler.jsonc`, serving `./dist`, `not_found_handling: "404-page"`, no Worker script on the main site).
   - Ask AI Chatbot (free tier only): Separate Cloudflare Worker `nsueee-chat` (`workers/chat-bot/`, Gemini Flash-Lite via free Google AI Studio key stored ONLY as the `GEMINI_API_KEY` Worker secret; model name kept as `GEMINI_MODEL` variable, backup free model `GEMINI_BACKUP_MODEL`; per-question section router + spam limits + `Asia/Dhaka` date). Raw research (`knowledge-raw/`) and compiled TXT files (`workers/chat-bot/knowledge/`) are gitignored and bundled only inside the Worker (never in `public/` or `dist/`). Widget UI lives in `src/components/AskAiWidget.astro` + `src/scripts/ask-ai.ts` + `src/styles/ask-ai.css`, hidden on `/admin/*`, plain-text DOM rendering only.
   - Reported questions (Phase 5 approved): Optional Cloudflare Workers KV Free binding (`REPORT_KV`, no credit card) saves a question ONLY when a student explicitly clicks "Report", strips emails/phones/student IDs/credentials first, auto-deletes after 30 days (`expirationTtl: 2592000`), and is readable only by the owner via `REPORT_ADMIN_TOKEN` secret. No live KV namespace is created until deploy approval.
   - Repo: Public GitHub repo `https://github.com/nsueee/nsueee` on GitHub Free (required for free branch protection rulesets and unlimited standard Actions minutes).
   - Admin CMS: Sveltia CMS (`/admin`, `publish_mode: editorial_workflow`) + `sveltia-cms-auth` Cloudflare Worker using GitHub OAuth. No Zero Trust Access.
   - Chapter isolation: PR-based workflow guarded by `.github/workflows/path-guard.yml` + `.github/chapter-editors.json`. Auto-merge (`0` required human approvals) is allowed ONLY when every changed file sits strictly inside chapter event folders (`src/content/events/<slug>/` or `public/media/events/<slug>/`). Keep GitHub App `Workflows` permission set to `No access`.
   - Poster dual guard: Sveltia client-side WebP transform (`quality: 80`, max `1600px`, EXIF stripped) + `.github/workflows/optimize-posters.yml` (`scripts/check-posters.mjs` using `sharp`: blocks SVGs, non-WebP files, corrupt files, dimensions > `2048px`, and files > `300 KB`).
   - Submissions/Reports: Google Forms only (no Turnstile, no custom backend endpoints).
4. **Security rules (never weaken):**
   - Keep `public/_headers` strict (HSTS, `X-Content-Type-Options: nosniff`, `DENY` framing, `Referrer-Policy`, `script-src 'self'` on public routes, `connect-src` locked strictly to `'self' https://nsueee-chat.nsueee2009.workers.dev`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` scoped strictly to `/admin/*`).
   - Never use `innerHTML`, `outerHTML`, `eval`, or unescaped script JSON (keep `<` escaped as `\u003c`).
   - Enforce HTTPS and domain allowlists via `src/utils/url-guard.ts` and `scripts/check-data.mjs`.
   - In `.github/workflows/path-guard.yml`, keep `execFileSync` (no shell interpolation) and never switch to `pull_request_target` with checked-out fork code.
   - Never commit passwords, tokens, OAuth secrets, student IDs, or personal contact info into Git.
5. **Brand palette & UI rules:**
   - Light & Dark toggle (default Light). Palette sampled from uploaded NSUEEE logos in `src/styles/tokens.css`:
     - Light: bg `#F6F8FC`/`#FFFFFF`, text `#1A1D5C`, accent/buttons `#097DB2` (AA-safe on white; keep `#28B1E7` graphic-only in light mode).
     - Dark: bg `#0C0D1F`, surface `#131630`, text `#F2F6FC`, accent `#29B0E7`.
   - On `/courses`: Left-to-right Semester 1–12 flowchart with SVG arrows, combined dashed `choiceGroup` nodes, `UNVERIFIED` and `pdfWebDiscrepancy` warnings shown ONLY inside the course detail drawer (never on cards), browser-only `localStorage` progress tracker, mobile collapsible list toggle, PDF print + Canvas PNG export.
   - CGPA calculator runs purely in memory (never saved to `localStorage`).
   - Events compute Upcoming / Ongoing / Past using `Asia/Dhaka` (`+06:00`), show chapter logos, crop/full toggle + modal, and `.ics` download.
6. **Verified data already inside this repo:**
   - `src/data/courses.json`: 98 entries (0 cycles, 0 missing prereqs). Semesters 1–12 sum to 130.0 cr counting choice groups once (`OPEN ELECT` 3 cr added in Sem 12; `BIO 103` is 3 cr with no lab required for ECE; `PHI 101`, `LBA 101`, `LBA 102` remain `UNVERIFIED`).
   - `src/data/grading-policy.json`: NSU grading scale + 2026 policy FAQs (note: `ENG 105` vs BS-EEE `ENG 102/103/111` flagged).
   - `src/data/code-of-conduct.json`: 67 searchable rules across 7 categories.
   - `src/content/events/`: 2 archived Fall 2026 events (`ieee-sb`, `acm`) with EXIF-stripped WebP posters.
   - `src/content/notices/`: 4 notices (Fall 2026 Final Exam Schedule `NSU/C of E/24 (AC/CS/ES) V-2/2039`, Fall 2026 Grade Submission, Spring 2027 Phase-2 & Phase-3 Advising).
   - `src/data/site-config.json`: Linked to `nsueee/nsueee`, 8 evergreen NSU links, Google Form wired to `reportOutdatedUrl`, 5 chapter logos/Facebook pages.
   - Maintainer-verified chatbot updates (30 December 2026):
     - Per-credit tuition: Up to batch `253` = `6,500 BDT/credit` (`253` is the last batch at `6,500 BDT`); after batch `253` (ID `#261+`) = `8,000 BDT/credit`.
     - Current ECE Department Chair: `Dr. Sifat Momen [SfM1]` (`SFM1`); previously `MTN`.
     - Approved TIPOLI presets: `22` `active` (`adv-spring27-phase2`, `adv-spring27-phase3`, plus the Top 20 common questions approved by maintainer); remaining `140` stay `pending_approval`.

## Pending Items (Ask Me Before Filling)
- Confirm whether the existing Google Form URL is for "Report outdated info" or "Submit notes/resources" (and whether I have a second form URL).
- IEEE PES, IEEE WIE, and IEEE IAS logos and social URLs.
- My personal GitHub login (if different from `nsueee`) and chapter reps' GitHub usernames (2FA required) for `.github/chapter-editors.json`.
- Deploying `sveltia-cms-auth` Worker and replacing `YOUR_SUBDOMAIN` in `public/admin/config.yml`.
- Purchasing `nsueee.com` later and setting `PUBLIC_SITE_URL` to the `nsueee.com` HTTPS origin.
