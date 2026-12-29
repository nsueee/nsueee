interface Env {
  ALLOWED_ORIGINS: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  // Set these privately via `npx wrangler secret put <NAME>` or Cloudflare Dashboard (never commit them!)
  GOOGLE_CLIENT_ID: string;
  ALLOWED_EMAILS: string;
  CHAPTER_ACCESS?: string; // Optional JSON: {"acm":["..."],"ieee-sb":["..."],"ieee-pes":["..."],"ieee-wie":["..."],"ieee-ias":["..."]}
  GITHUB_TOKEN: string;
}

interface UserSession {
  email: string;
  name: string;
  canNotices: boolean;
  chapters: ChapterSlug[];
}

type ChapterSlug = 'ieee-sb' | 'ieee-pes' | 'ieee-wie' | 'ieee-ias' | 'acm';

interface GoogleJwk extends JsonWebKey {
  kid?: string;
}

interface CachedKeys {
  keys: GoogleJwk[];
  expiresAt: number;
}

interface GoogleTokenPayload {
  iss?: string;
  aud?: string;
  exp?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

const NOTICES_DIR = 'src/content/notices';
const EVENTS_DIR = 'src/content/events';
const MEDIA_EVENTS_DIR = 'public/media/events';
const FILENAME_RE = /^[a-z0-9][a-z0-9-]{1,80}\.md$/;
const POSTER_RE = /^[a-z0-9][a-z0-9-]{1,80}\.webp$/;
const MAX_POSTER_BYTES = 300 * 1024; // Matches scripts/check-posters.mjs 300 KB limit

const EVENT_CHAPTERS: ChapterSlug[] = ['ieee-sb', 'ieee-pes', 'ieee-wie', 'ieee-ias', 'acm'];
const EVENT_AUDIENCES = ['Freshers', 'All NSU Students', 'EEE Students', 'Chapter Members', 'Open to All'];

const ALLOWED_CATEGORIES = [
  'Advising & Registration',
  'Exams & Rooms',
  'Academic Calendar',
  'EEE Department',
  'Labs & Equipment',
  'Tuition & Payment',
  'Scholarships & Aid',
  'Research & FYDP',
  'Campus & Holiday',
  'General Policy'
];

const ALLOWED_NOTICE_DOMAINS = [
  'northsouth.edu',
  'www.northsouth.edu',
  'ece.northsouth.edu',
  'rds3.northsouth.edu',
  'rds2.northsouth.edu',
  'library.northsouth.edu',
  'admissions.northsouth.edu',
  'drive.google.com',
  'docs.google.com',
  'forms.gle',
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'github.com',
  'ieee.org',
  'www.ieee.org',
  'acm.org',
  'www.acm.org'
];

const ALLOWED_EVENT_REG_DOMAINS = [
  ...ALLOWED_NOTICE_DOMAINS,
  'events.vtools.ieee.org',
  'facebook.com',
  'www.facebook.com',
  'instagram.com',
  'www.instagram.com',
  'linkedin.com',
  'www.linkedin.com'
];

let jwksCache: CachedKeys | null = null;

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  return new TextDecoder().decode(base64ToUint8Array(b64));
}

function isValidWebp(bytes: Uint8Array): boolean {
  // RIFF....WEBP magic bytes
  if (bytes.length < 12 || bytes.length > MAX_POSTER_BYTES) return false;
  return (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  );
}

function corsHeaders(origin: string | null, env: Env): HeadersInit {
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data: unknown, status: number, origin: string | null, env: Env): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin, env)
    }
  });
}

async function getGoogleJwks(): Promise<GoogleJwk[]> {
  if (jwksCache && Date.now() < jwksCache.expiresAt) return jwksCache.keys;
  const resp = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!resp.ok) throw new Error('Unable to fetch Google signing keys');
  const data = (await resp.json()) as { keys?: GoogleJwk[] };
  const keys = data.keys || [];
  const cc = resp.headers.get('Cache-Control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  jwksCache = { keys, expiresAt: Date.now() + ttlMs };
  return keys;
}

async function verifySignature(jwk: GoogleJwk, parts: string[]): Promise<void> {
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const sig = base64UrlToUint8Array(parts[2]);
  const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signedData);
  if (!ok) throw { status: 401, message: 'Invalid Google token signature.' };
}

function resolveRoles(email: string, env: Env): { canNotices: boolean; chapters: ChapterSlug[] } {
  const admins = (env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (admins.includes(email)) {
    return { canNotices: true, chapters: [...EVENT_CHAPTERS] };
  }

  const assigned = new Set<ChapterSlug>();
  let canNotices = false;
  if (env.CHAPTER_ACCESS) {
    try {
      const map = JSON.parse(env.CHAPTER_ACCESS) as Record<string, unknown>;
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        if (Array.isArray(map.notices) && map.notices.some((e) => typeof e === 'string' && e.trim().toLowerCase() === email)) {
          canNotices = true;
        }
        if (Array.isArray(map.admin) && map.admin.some((e) => typeof e === 'string' && e.trim().toLowerCase() === email)) {
          return { canNotices: true, chapters: [...EVENT_CHAPTERS] };
        }
        for (const ch of EVENT_CHAPTERS) {
          const list = map[ch];
          if (Array.isArray(list) && list.some((e) => typeof e === 'string' && e.trim().toLowerCase() === email)) {
            assigned.add(ch);
          }
        }
      }
    } catch {
      console.log(JSON.stringify({ event: 'chapter_access_parse_error' }));
    }
  }
  return { canNotices, chapters: [...assigned] };
}

async function verifyGoogleSession(authHeader: string | null, env: Env): Promise<UserSession> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw { status: 401, message: 'Missing Google sign-in token.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) throw { status: 401, message: 'Malformed sign-in token.' };

  let header: { alg?: string; kid?: string };
  let payload: GoogleTokenPayload;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1])));
  } catch {
    throw { status: 401, message: 'Unreadable sign-in token.' };
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw { status: 401, message: 'Unsupported token signature algorithm.' };
  }

  let jwk = (await getGoogleJwks()).find((k) => k.kid === header.kid);
  if (!jwk) {
    jwksCache = null;
    jwk = (await getGoogleJwks()).find((k) => k.kid === header.kid);
    if (!jwk) throw { status: 401, message: 'Google signing key not found.' };
  }
  await verifySignature(jwk, parts);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
    throw { status: 401, message: 'Invalid token issuer.' };
  }
  if (!env.GOOGLE_CLIENT_ID || payload.aud !== env.GOOGLE_CLIENT_ID) {
    throw { status: 401, message: 'Token audience does not match this app.' };
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw { status: 401, message: 'Your Google session expired. Please sign in again.' };
  }
  if (!payload.email || payload.email_verified !== true) {
    throw { status: 403, message: 'A verified Google email is required.' };
  }

  const email = payload.email.toLowerCase();
  const roles = resolveRoles(email, env);
  if (!roles.canNotices && roles.chapters.length === 0) {
    console.log(JSON.stringify({ event: 'auth_denied', email }));
    throw { status: 403, message: 'This Google account is not authorized to manage notices or chapter events.' };
  }

  return { email, name: payload.name || email, canNotices: roles.canNotices, chapters: roles.chapters };
}

function isAllowedUrl(raw: string, domainList: string[]): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return domainList.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function parseFrontmatter(md: string): { data: Record<string, unknown>; body: string } {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: md };
  const data: Record<string, unknown> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    const val = m[2].trim();
    if (val === 'true') data[key] = true;
    else if (val === 'false') data[key] = false;
    else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      try { data[key] = JSON.parse(val); } catch { data[key] = val.slice(1, -1); }
    } else {
      data[key] = val;
    }
  }
  return { data, body: match[2].trim() };
}

function yamlStr(s: string): string {
  return JSON.stringify(String(s || '').replace(/\r?\n/g, ' ').trim());
}

function buildNoticeMarkdown(fields: Record<string, unknown>): string {
  const lines = [
    '---',
    `title: ${yamlStr(String(fields.title || ''))}`,
    `category: ${yamlStr(String(fields.category || 'Advising & Registration'))}`,
    `publishedAt: ${String(fields.publishedAt || '')}`
  ];
  if (fields.startDate) lines.push(`startDate: ${String(fields.startDate)}`);
  if (fields.endDate) lines.push(`endDate: ${String(fields.endDate)}`);
  lines.push(`pinned: ${Boolean(fields.pinned)}`);
  lines.push(`urgent: ${Boolean(fields.urgent)}`);
  lines.push(`summary: ${yamlStr(String(fields.summary || ''))}`);
  lines.push(`officialUrl: ${yamlStr(String(fields.officialUrl || ''))}`);
  lines.push(`sourceLabel: ${yamlStr(String(fields.sourceLabel || 'North South University'))}`);
  lines.push('---', '');
  const body = String(fields.body || '').trim();
  lines.push(body || String(fields.summary || '').trim(), '');
  return lines.join('\n');
}

function buildEventMarkdown(fields: Record<string, unknown>, chapter: ChapterSlug, posterPath: string): string {
  const lines = [
    '---',
    `title: ${yamlStr(String(fields.title || ''))}`,
    `chapter: ${yamlStr(chapter)}`,
    `startAt: ${yamlStr(String(fields.startAt || ''))}`
  ];
  if (fields.endAt) lines.push(`endAt: ${yamlStr(String(fields.endAt))}`);
  lines.push(`venue: ${yamlStr(String(fields.venue || ''))}`);
  if (fields.registrationUrl) lines.push(`registrationUrl: ${yamlStr(String(fields.registrationUrl))}`);
  if (fields.registrationDeadline) lines.push(`registrationDeadline: ${yamlStr(String(fields.registrationDeadline))}`);
  lines.push(`fee: ${yamlStr(String(fields.fee || 'Free'))}`);
  lines.push(`audience: ${yamlStr(String(fields.audience || 'All NSU Students'))}`);
  lines.push(`semesterTag: ${yamlStr(String(fields.semesterTag || ''))}`);
  lines.push(`poster: ${yamlStr(posterPath)}`);
  lines.push(`posterAlt: ${yamlStr(String(fields.posterAlt || fields.title || 'Event poster'))}`);
  lines.push(`summary: ${yamlStr(String(fields.summary || ''))}`);
  lines.push('---', '');
  const body = String(fields.body || '').trim();
  lines.push(body || String(fields.summary || '').trim(), '');
  return lines.join('\n');
}

async function ghFetch(path: string, env: Env, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'User-Agent': 'nsueee-notice-admin-worker',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {})
    }
  });
}

interface PrFileOp {
  action: 'put' | 'delete';
  repoPath: string;
  contentB64?: string;
  sha?: string;
}

async function trySquashMerge(
  repo: string,
  baseBranch: string,
  prNumber: number,
  commitTitle: string | undefined,
  headBranch: string | undefined,
  env: Env
): Promise<{ merged: boolean; pending: boolean; error?: string }> {
  const body: Record<string, string> = { merge_method: 'squash' };
  if (commitTitle) body.commit_title = commitTitle;
  const mergeResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}/merge`, env, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
  if (mergeResp.ok) {
    if (headBranch) {
      await ghFetch(`/repos/${repo}/git/refs/heads/${headBranch}`, env, { method: 'DELETE' }).catch(() => {});
    }
    return { merged: true, pending: false };
  }
  const errJson = (await mergeResp.json().catch(() => ({}))) as { message?: string };
  const msg = (errJson.message || '').toLowerCase();
  if (
    mergeResp.status === 405 ||
    mergeResp.status === 409 ||
    (mergeResp.status === 422 &&
      !msg.includes('failing') &&
      !msg.includes('conflict') &&
      (msg.includes('status check') || msg.includes('required') || msg.includes('not mergeable') || msg.includes('mergeability')))
  ) {
    return { merged: false, pending: true, error: errJson.message };
  }
  return { merged: false, pending: false, error: errJson.message || `Merge failed (HTTP ${mergeResp.status}).` };
}

async function openPrAndAutoMerge(
  repo: string,
  baseBranch: string,
  branchPrefix: string,
  slugHint: string,
  commitTitle: string,
  ops: PrFileOp[],
  env: Env
): Promise<{ ok: true; merged: boolean; prUrl: string; prNumber: number; branchName: string } | { ok: false; status: number; error: string }> {
  const refResp = await ghFetch(`/repos/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`, env);
  if (!refResp.ok) {
    return { ok: false, status: refResp.status, error: `Could not read ${baseBranch} branch (HTTP ${refResp.status}).` };
  }
  const refJson = (await refResp.json()) as { object?: { sha?: string } };
  const baseSha = refJson.object?.sha;
  if (!baseSha) return { ok: false, status: 502, error: 'Missing base branch commit SHA.' };

  const branchName = `${branchPrefix}/${slugHint}-${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9/_-]/g, '-');
  const createBranchResp = await ghFetch(`/repos/${repo}/git/refs`, env, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: baseSha })
  });
  if (!createBranchResp.ok) {
    const err = (await createBranchResp.json().catch(() => ({}))) as { message?: string };
    return { ok: false, status: createBranchResp.status, error: err.message || `Could not create branch (HTTP ${createBranchResp.status}).` };
  }

  for (const op of ops) {
    let fileSha = op.sha;
    if (!fileSha && (op.action === 'delete' || op.action === 'put')) {
      const checkResp = await ghFetch(`/repos/${repo}/contents/${op.repoPath}?ref=${encodeURIComponent(branchName)}`, env);
      if (checkResp.ok) {
        const cj = (await checkResp.json()) as { sha?: string };
        fileSha = cj.sha;
      } else if (op.action === 'delete') {
        continue; // File already absent
      }
    }

    const fileResp = await ghFetch(`/repos/${repo}/contents/${op.repoPath}`, env, {
      method: op.action === 'put' ? 'PUT' : 'DELETE',
      body: JSON.stringify(
        op.action === 'put'
          ? { message: commitTitle, content: op.contentB64, branch: branchName, ...(fileSha ? { sha: fileSha } : {}) }
          : { message: commitTitle, sha: fileSha, branch: branchName }
      )
    });
    if (!fileResp.ok) {
      const err = (await fileResp.json().catch(() => ({}))) as { message?: string };
      return { ok: false, status: fileResp.status, error: err.message || `Could not update ${op.repoPath} (HTTP ${fileResp.status}).` };
    }
  }

  const prResp = await ghFetch(`/repos/${repo}/pulls`, env, {
    method: 'POST',
    body: JSON.stringify({
      title: commitTitle,
      head: branchName,
      base: baseBranch,
      body: 'Submitted via private NSUEEE Admin Dashboard.'
    })
  });
  const prJson = (await prResp.json().catch(() => ({}))) as { html_url?: string; number?: number; message?: string };
  if (!prResp.ok || !prJson.html_url || !prJson.number) {
    const hint = prResp.status === 403
      ? ' — Enable "Pull requests: Read and write" on your GITHUB_TOKEN in GitHub settings.'
      : '';
    return { ok: false, status: prResp.status, error: `${prJson.message || `PR creation failed (HTTP ${prResp.status})`}${hint}` };
  }

  // Wait briefly & auto squash-merge once path-guard / optimize-posters pass; clean up temp branch on success
  let merged = false;
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
    const res = await trySquashMerge(repo, baseBranch, prJson.number, commitTitle, branchName, env);
    if (res.merged) {
      merged = true;
      break;
    }
    if (!res.pending) break;
  }

  return { ok: true, merged, prUrl: prJson.html_url, prNumber: prJson.number, branchName };
}

function normalizeDhakaDateTime(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/[+-]\d{2}:\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return `${s}:00+06:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) return `${s}+06:00`;
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }

    if (request.method === 'GET' && url.pathname === '/config') {
      if (!env.GOOGLE_CLIENT_ID) {
        return jsonResponse({ error: 'GOOGLE_CLIENT_ID secret not configured yet.' }, 503, origin, env);
      }
      return jsonResponse({ clientId: env.GOOGLE_CLIENT_ID }, 200, origin, env);
    }

    let user: UserSession;
    try {
      user = await verifyGoogleSession(request.headers.get('Authorization'), env);
    } catch (e: unknown) {
      const err = e as { status?: number; message?: string };
      return jsonResponse({ error: err.message || 'Unauthorized' }, err.status || 401, origin, env);
    }

    if (request.method === 'GET' && url.pathname === '/me') {
      return jsonResponse(
        { email: user.email, name: user.name, canNotices: user.canNotices, chapters: user.chapters },
        200,
        origin,
        env
      );
    }

    const repo = env.GITHUB_REPO || 'nsueee/nsueee';
    const branch = env.GITHUB_BRANCH || 'main';

    // -------------------- NOTICES ROUTES (requires canNotices) --------------------
    if (url.pathname === '/notices' || url.pathname.startsWith('/notices/')) {
      if (!user.canNotices) {
        return jsonResponse({ error: 'You do not have permission to manage NSU Notices.' }, 403, origin, env);
      }

      if (request.method === 'GET' && url.pathname === '/notices') {
        const listResp = await ghFetch(`/repos/${repo}/contents/${NOTICES_DIR}?ref=${encodeURIComponent(branch)}`, env);
        if (!listResp.ok) {
          return jsonResponse({ error: `GitHub list failed (HTTP ${listResp.status}).` }, 502, origin, env);
        }
        const files = (await listResp.json()) as Array<{ type: string; name: string }>;
        const mdFiles = files.filter((f) => f.type === 'file' && f.name.endsWith('.md'));

        const items = await Promise.all(
          mdFiles.map(async (f) => {
            const r = await ghFetch(`/repos/${repo}/contents/${NOTICES_DIR}/${encodeURIComponent(f.name)}?ref=${encodeURIComponent(branch)}`, env);
            if (!r.ok) return null;
            const j = (await r.json()) as { content?: string; sha: string };
            const parsed = parseFrontmatter(base64ToUtf8(j.content || ''));
            return { filename: f.name, sha: j.sha, ...parsed };
          })
        );
        return jsonResponse({ notices: items.filter(Boolean) }, 200, origin, env);
      }

      const fileMatch = url.pathname.match(/^\/notices\/([^/]+)$/);
      if (fileMatch) {
        const filename = decodeURIComponent(fileMatch[1]);
        if (!FILENAME_RE.test(filename)) {
          return jsonResponse({ error: 'Invalid notice filename.' }, 400, origin, env);
        }

        if (request.method === 'PUT') {
          let body: { fields?: Record<string, unknown>; sha?: string };
          try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin, env); }
          const f = body.fields || {};
          const title = String(f.title || '').trim();
          const category = String(f.category || '').trim();
          const summary = String(f.summary || '').trim();
          const officialUrl = String(f.officialUrl || '').trim();
          const startDate = String(f.startDate || '').trim();
          const endDate = String(f.endDate || '').trim();

          if (title.length < 3 || title.length > 180) return jsonResponse({ error: 'Title must be 3–180 characters.' }, 400, origin, env);
          if (!ALLOWED_CATEGORIES.includes(category)) return jsonResponse({ error: 'Invalid notice category.' }, 400, origin, env);
          if (summary.length < 5 || summary.length > 600) return jsonResponse({ error: 'Summary must be 5–600 characters.' }, 400, origin, env);
          if (!isAllowedUrl(officialUrl, ALLOWED_NOTICE_DOMAINS)) {
            return jsonResponse({ error: 'Official Source URL must use https:// and an allowlisted domain.' }, 400, origin, env);
          }
          if (startDate && endDate && endDate < startDate) {
            return jsonResponse({ error: 'End Date cannot be earlier than Start Date.' }, 400, origin, env);
          }

          const contentB64 = utf8ToBase64(buildNoticeMarkdown(f));
          const commitMsg = `${body.sha ? 'Update' : 'Add'} notice: ${title}`;
          const pr = await openPrAndAutoMerge(
            repo, branch, 'notice', filename.replace(/\.md$/i, '').slice(0, 40), commitMsg,
            [{ action: 'put', repoPath: `${NOTICES_DIR}/${filename}`, contentB64, sha: body.sha }],
            env
          );
          console.log(JSON.stringify({ event: 'notice_put_pr', email: user.email, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
          if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
          return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
        }

        if (request.method === 'DELETE') {
          let body: { sha?: string; title?: string };
          try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin, env); }
          if (!body.sha) return jsonResponse({ error: 'Missing file sha.' }, 400, origin, env);

          const delMsg = `Delete notice: ${body.title || filename}`;
          const pr = await openPrAndAutoMerge(
            repo, branch, 'notice', filename.replace(/\.md$/i, '').slice(0, 40), delMsg,
            [{ action: 'delete', repoPath: `${NOTICES_DIR}/${filename}`, sha: body.sha }],
            env
          );
          console.log(JSON.stringify({ event: 'notice_delete_pr', email: user.email, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
          if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
          return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
        }
      }
    }

    // -------------------- EVENTS ROUTES (strict per-chapter isolation) --------------------
    if (request.method === 'GET' && url.pathname === '/events') {
      if (user.chapters.length === 0) {
        return jsonResponse({ error: 'You do not have permission to manage chapter events.' }, 403, origin, env);
      }
      const allItems: unknown[] = [];
      for (const ch of user.chapters) {
        const listResp = await ghFetch(`/repos/${repo}/contents/${EVENTS_DIR}/${ch}?ref=${encodeURIComponent(branch)}`, env);
        if (!listResp.ok) continue;
        const files = (await listResp.json()) as Array<{ type: string; name: string }>;
        const mdFiles = files.filter((f) => f.type === 'file' && f.name.endsWith('.md'));
        const chItems = await Promise.all(
          mdFiles.map(async (f) => {
            const r = await ghFetch(`/repos/${repo}/contents/${EVENTS_DIR}/${ch}/${encodeURIComponent(f.name)}?ref=${encodeURIComponent(branch)}`, env);
            if (!r.ok) return null;
            const j = (await r.json()) as { content?: string; sha: string };
            const parsed = parseFrontmatter(base64ToUtf8(j.content || ''));
            return { chapter: ch, filename: f.name, sha: j.sha, ...parsed };
          })
        );
        allItems.push(...chItems.filter(Boolean));
      }
      return jsonResponse({ events: allItems }, 200, origin, env);
    }

    const evMatch = url.pathname.match(/^\/events\/([^/]+)\/([^/]+)$/);
    if (evMatch) {
      const chapter = decodeURIComponent(evMatch[1]) as ChapterSlug;
      const filename = decodeURIComponent(evMatch[2]);

      if (!EVENT_CHAPTERS.includes(chapter)) {
        return jsonResponse({ error: 'Unknown chapter.' }, 400, origin, env);
      }
      if (!user.chapters.includes(chapter)) {
        console.log(JSON.stringify({ event: 'chapter_forbidden', email: user.email, chapter }));
        return jsonResponse({ error: `Access denied: you are not assigned to manage ${chapter.toUpperCase()} events.` }, 403, origin, env);
      }
      if (!FILENAME_RE.test(filename)) {
        return jsonResponse({ error: 'Invalid event filename.' }, 400, origin, env);
      }

      if (request.method === 'PUT') {
        let body: { fields?: Record<string, unknown>; sha?: string; posterBase64?: string; posterFilename?: string };
        try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin, env); }
        const f = body.fields || {};
        const title = String(f.title || '').trim();
        const venue = String(f.venue || '').trim();
        const summary = String(f.summary || '').trim();
        const semesterTag = String(f.semesterTag || '').trim();
        const audience = String(f.audience || 'All NSU Students').trim();
        const regUrl = String(f.registrationUrl || '').trim();
        const startAt = normalizeDhakaDateTime(String(f.startAt || ''));
        const endAtRaw = String(f.endAt || '').trim();
        const endAt = endAtRaw ? normalizeDhakaDateTime(endAtRaw) : '';
        const deadlineRaw = String(f.registrationDeadline || '').trim();
        const registrationDeadline = deadlineRaw ? normalizeDhakaDateTime(deadlineRaw) : '';

        if (title.length < 3 || title.length > 140) return jsonResponse({ error: 'Event title must be 3–140 characters.' }, 400, origin, env);
        if (!startAt) return jsonResponse({ error: 'Enter a valid start date and time.' }, 400, origin, env);
        if (endAtRaw && !endAt) return jsonResponse({ error: 'Invalid end date and time.' }, 400, origin, env);
        if (endAt && Date.parse(endAt) < Date.parse(startAt)) {
          return jsonResponse({ error: 'End Date & Time cannot be earlier than Start Date & Time.' }, 400, origin, env);
        }
        if (venue.length < 2 || venue.length > 160) return jsonResponse({ error: 'Venue must be 2–160 characters.' }, 400, origin, env);
        if (!EVENT_AUDIENCES.includes(audience)) return jsonResponse({ error: 'Invalid audience.' }, 400, origin, env);
        if (semesterTag.length < 4 || semesterTag.length > 32) return jsonResponse({ error: 'Semester tag is required (e.g., Spring 2027).' }, 400, origin, env);
        if (summary.length < 5 || summary.length > 500) return jsonResponse({ error: 'Summary must be 5–500 characters.' }, 400, origin, env);
        if (regUrl && !isAllowedUrl(regUrl, ALLOWED_EVENT_REG_DOMAINS)) {
          return jsonResponse({ error: 'Registration URL must use https:// and an allowlisted domain.' }, 400, origin, env);
        }

        const ops: PrFileOp[] = [];
        let posterPath = String(f.poster || '').trim();

        if (body.posterBase64) {
          const posterName = String(body.posterFilename || filename.replace(/\.md$/i, '.webp')).toLowerCase();
          if (!POSTER_RE.test(posterName)) return jsonResponse({ error: 'Invalid poster filename.' }, 400, origin, env);
          let bytes: Uint8Array;
          try { bytes = base64ToUint8Array(body.posterBase64); } catch { return jsonResponse({ error: 'Invalid poster image data.' }, 400, origin, env); }
          if (!isValidWebp(bytes)) {
            return jsonResponse({ error: 'Poster must be a valid WebP image under 300 KB.' }, 400, origin, env);
          }
          posterPath = `/media/events/${chapter}/${posterName}`;
          ops.push({ action: 'put', repoPath: `${MEDIA_EVENTS_DIR}/${chapter}/${posterName}`, contentB64: body.posterBase64.replace(/\s+/g, '') });
        }

        if (!posterPath.startsWith(`/media/events/${chapter}/`) || posterPath.includes('..')) {
          return jsonResponse({ error: 'Please upload a valid poster image for this chapter.' }, 400, origin, env);
        }

        const md = buildEventMarkdown(
          { ...f, startAt, endAt, registrationDeadline, registrationUrl: regUrl, audience, semesterTag, venue, title, summary },
          chapter,
          posterPath
        );
        ops.push({ action: 'put', repoPath: `${EVENTS_DIR}/${chapter}/${filename}`, contentB64: utf8ToBase64(md), sha: body.sha });

        const commitMsg = `${body.sha ? 'Update' : 'Add'} ${chapter.toUpperCase()} event: ${title}`;
        const pr = await openPrAndAutoMerge(repo, branch, `event-${chapter}`, filename.replace(/\.md$/i, '').slice(0, 32), commitMsg, ops, env);
        console.log(JSON.stringify({ event: 'event_put_pr', email: user.email, chapter, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', chapter, filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
      }

      if (request.method === 'DELETE') {
        let body: { sha?: string; title?: string; poster?: string };
        try { body = await request.json(); } catch { return jsonResponse({ error: 'Invalid JSON body.' }, 400, origin, env); }
        if (!body.sha) return jsonResponse({ error: 'Missing file sha.' }, 400, origin, env);

        const ops: PrFileOp[] = [{ action: 'delete', repoPath: `${EVENTS_DIR}/${chapter}/${filename}`, sha: body.sha }];
        if (body.poster && body.poster.startsWith(`/media/events/${chapter}/`) && !body.poster.includes('..')) {
          const pName = body.poster.slice(`/media/events/${chapter}/`.length);
          if (POSTER_RE.test(pName)) {
            ops.push({ action: 'delete', repoPath: `${MEDIA_EVENTS_DIR}/${chapter}/${pName}` });
          }
        }

        const delMsg = `Delete ${chapter.toUpperCase()} event: ${body.title || filename}`;
        const pr = await openPrAndAutoMerge(repo, branch, `event-${chapter}`, filename.replace(/\.md$/i, '').slice(0, 32), delMsg, ops, env);
        console.log(JSON.stringify({ event: 'event_delete_pr', email: user.email, chapter, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', chapter, filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
      }
    }

    // Authenticated auto-merge poll endpoint so long CI checks (e.g. optimize-posters.yml) finish merging seamlessly
    const mergeMatch = url.pathname.match(/^\/merge-pr\/(\d+)$/);
    if (request.method === 'POST' && mergeMatch) {
      const prNumber = Number(mergeMatch[1]);
      if (!Number.isInteger(prNumber) || prNumber <= 0) {
        return jsonResponse({ error: 'Invalid PR number.' }, 400, origin, env);
      }
      const prResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}`, env);
      if (!prResp.ok) return jsonResponse({ error: 'PR not found.' }, prResp.status, origin, env);
      const prData = (await prResp.json()) as { state?: string; merged?: boolean; title?: string; head?: { ref?: string } };
      if (prData.merged) {
        if (prData.head?.ref && (prData.head.ref.startsWith('notice/') || prData.head.ref.startsWith('event-'))) {
          await ghFetch(`/repos/${repo}/git/refs/heads/${prData.head.ref}`, env, { method: 'DELETE' }).catch(() => {});
        }
        return jsonResponse({ merged: true, pending: false }, 200, origin, env);
      }
      if (prData.state !== 'open') {
        return jsonResponse({ merged: false, pending: false, error: 'PR is already closed.' }, 200, origin, env);
      }
      const headRef = prData.head?.ref || '';
      if (headRef.startsWith('notice/')) {
        if (!user.canNotices) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else if (headRef.startsWith('event-')) {
        const ch = EVENT_CHAPTERS.find((c) => headRef.startsWith(`event-${c}/`));
        if (!ch || !user.chapters.includes(ch)) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else {
        return jsonResponse({ error: 'Only dashboard-created PRs can be auto-merged here.' }, 403, origin, env);
      }
      const res = await trySquashMerge(repo, branch, prNumber, prData.title, headRef, env);
      return jsonResponse(res, 200, origin, env);
    }

    return jsonResponse({ error: 'Not found' }, 404, origin, env);
  }
};
