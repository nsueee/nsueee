# NSU EEE Student Portal (`nsueee.com`)

Free, static-first, security-hardened student portal for North South University EEE built with **Astro 7 + TypeScript**, hosted on **Cloudflare Workers Static Assets**, and edited via **Sveltia CMS** with **GitHub Actions Path-Guard + `sharp` WebP verification**.

Every component is **$0 permanently with no credit card required** — your only cost is the `nsueee.com` domain.

## Requirements
- **Node.js `>=22.23.4`** (pinned in `.nvmrc`) — required by Astro 7.4+ security releases.
- Public GitHub repository named `nsueee` (unlocks free branch protection rulesets, auto-merge, and unlimited standard Actions minutes on GitHub Free).

## Local Development
```bash
npm install
npm run check:data
npm run check:posters
npm run dev
```

To test the production static build:
```bash
npm run build
npm run preview
```

## One-Time Free Setup Checklist

### 1. Push to Public GitHub Repo (`nsueee/nsueee`)
1. Create a **public** repository named `nsueee` on GitHub.
2. Fill in your GitHub username in:
   - `.github/chapter-editors.json` (`maintainers` and chapter editor usernames)
   - `public/admin/config.yml` (`backend.repo`)
   - `src/data/site-config.json` (`githubRepo`, Google Form URLs, evergreen links, chapter logos/social URLs)
3. Enable **Settings → General → Pull Requests → Allow auto-merge**.

### 2. Enable Branch Ruleset on `main` (Enforced Isolation)
Under **Settings → Rules → Rulesets → New branch ruleset**:
- Target: Default branch (`main`)
- Enable: **Block force pushes**, **Restrict deletions**
- Enable: **Require a pull request before merging** with **Required approvals: `0`** (so chapter-only event PRs can auto-merge after checks pass; `path-guard` blocks non-maintainers from touching anything outside their own chapter folder)
- Enable: **Require status checks to pass** and add:
  - `path-guard`
  - *(Leave `optimize-posters` non-required so PRs that don't touch posters don't stay stuck waiting — it still runs automatically whenever poster images change.)*

### 3. Deploy to Cloudflare Workers Static Assets ($0, No Card)
1. In Cloudflare Dashboard → **Workers & Pages → Create → Import a repository**, select `nsueee/nsueee`.
2. Build command: `npm run build`
3. Deploy command: `npx wrangler deploy` (uses `wrangler.jsonc`, serving `./dist` with no Worker script)
4. Preview URL deploys live at `https://nsueee.<your-subdomain>.workers.dev`.
5. When `nsueee.com` is purchased, add it as a Custom Domain on the Worker and set `PUBLIC_SITE_URL=https://nsueee.com` in build variables.

### 4. Configure `sveltia-cms-auth` Worker (OAuth for `/admin`)
1. Deploy [`sveltia/sveltia-cms-auth`](https://github.com/sveltia/sveltia-cms-auth) to Cloudflare Workers.
2. Create a **GitHub App** with:
   - Redirect URI: `https://<your-auth-worker>.workers.dev/callback`
   - Repository permissions: `Contents: Read & write`, `Pull requests: Read & write`, `Metadata: Read-only`, **`Workflows: No access`**.
   - Install **only** on `nsueee/nsueee`.
3. Set Worker secrets/vars: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (encrypted), and `ALLOWED_DOMAINS` (`nsueee.com, nsueee.<your-subdomain>.workers.dev`).
4. Update `backend.base_url` in `public/admin/config.yml`.
5. Turn on 2FA for every chapter editor's GitHub account.

## Event Poster Compression (Dual Guard)
1. **Browser-side:** Sveltia CMS auto-converts uploads to WebP (`quality: 80`, max `1600px`) and strips EXIF metadata.
2. **CI-side:** `optimize-posters.yml` runs `sharp` to reject SVGs, corrupt files, non-WebP uploads, dimensions > `2048px`, or files > `300 KB`. To batch-fix local posters: `npm run fix:posters`.

## Live Data Populated (Batches 1 & 2)
- `src/data/courses.json`: 94 entries verified — 0 missing prerequisites, 0 missing corequisites, 0 circular dependencies.
- 33 entries have `pdfWebDiscrepancy` notes (displayed inside the course detail drawer only).
- 15 entries carry `UNVERIFIED` flags (`PHI 101`, `LBA 101`, `LBA 102`, `CEE 110`, `EEE 299`, `EEE 424`, `HIS 102`, `HIS 103`, `HIS 101`, `ENG 115`, `CSE 225`, `CSE 332`, `ELECT1`–`ELECT3`).
- Semesters 1–12 sum to **127.0 credits** when each `choiceGroup` is counted once (3 credits short of 130; verify overlap with `UNVERIFIED` semester entries `PHI 101` / `LBA 101` / `LBA 102`).

- `src/data/site-config.json`: Linked to `nsueee/nsueee`, 8 verified evergreen NSU links, Google Form URL wired to `reportOutdatedUrl`, and IEEE SB / ACM logos + Facebook links populated.
- `src/content/events/`: 2 archived Fall 2026 events (`ieee-sb/2026-10-ieee-day-tech-talk.md` and `acm/2026-12-ai-careers-business-innovation.md`) with EXIF-stripped WebP posters (`101.6 KB` and `75.1 KB`).
- `src/content/notices/`: 1 pinned official notice (`2026-12-08-final-exam-schedule-fall-2026.md`) with full ST/RA/MW timetable and official `northsouth.edu` link.
- Remaining optional items: deploy `sveltia-cms-auth` Worker and paste its subdomain into `public/admin/config.yml`, add personal/chapter-rep GitHub logins (with 2FA) into `.github/chapter-editors.json`, upload IEEE PES/WIE/IAS logos & social links, and confirm whether the Google Form is for reporting outdated info or submitting notes.
