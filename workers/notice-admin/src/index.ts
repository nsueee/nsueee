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
  emailHash: string;
  name: string;
  canNotices: boolean;
  chapters: ChapterSlug[];
}

type ChapterSlug = 'ieee-sb' | 'ieee-pes' | 'ieee-wie' | 'ieee-ias' | 'acm';

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
  kty?: string;
}

interface CachedKeys {
  keys: GoogleJwk[];
  expiresAt: number;
}

interface GoogleTokenPayload {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  nbf?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

const NOTICES_DIR = 'src/content/notices';
const EVENTS_DIR = 'src/content/events';
const MEDIA_EVENTS_DIR = 'public/media/events';
const FILENAME_RE = /^[a-z0-9][a-z0-9-]{1,80}\.md$/;
const POSTER_RE = /^[a-z0-9][a-z0-9-]{1,80}\.webp$/;
const SHA_RE = /^[a-f0-9]{40}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DT_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/;
const MAX_POSTER_BYTES = 300 * 1024; // Matches scripts/check-posters.mjs 300 KB limit
const MAX_POSTER_DIM = 2048; // Matches scripts/check-posters.mjs 2048 px limit
const MAX_SMALL_BODY_BYTES = 16 * 1024; // 16 KB for notices/deletes
const MAX_EVENT_BODY_BYTES = 450 * 1024; // 450 KB for event PUT with <=300 KB WebP base64
const JWKS_MIN_REFRESH_MS = 60 * 1000;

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
let jwksLastFetchedAt = 0;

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

async function hashIdentifier(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return [...new Uint8Array(digest)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readUint16LE(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8);
}

function readUint24LE(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
}

function readUint32LE(b: Uint8Array, i: number): number {
  return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
}

// Strict WebP parser: checks RIFF size, rejects EXIF/XMP metadata chunks/flags, and enforces 1..2048 px dimensions.
function validateWebpBytes(bytes: Uint8Array): { ok: true; width: number; height: number } | { ok: false; reason: string } {
  if (bytes.length < 16 || bytes.length > MAX_POSTER_BYTES) {
    return { ok: false, reason: 'Poster must be a valid WebP image under 300 KB.' };
  }
  const magicOk =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50; // WEBP
  if (!magicOk) return { ok: false, reason: 'Poster must be a real WebP image.' };

  const riffSize = readUint32LE(bytes, 4);
  if (riffSize + 8 > bytes.length || bytes.length - (riffSize + 8) > 1) {
    return { ok: false, reason: 'Poster WebP file appears truncated or malformed.' };
  }

  let width = 0;
  let height = 0;
  let hasImageChunk = false;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourcc = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const chunkSize = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > bytes.length) {
      return { ok: false, reason: 'Poster WebP chunk is truncated.' };
    }

    if (fourcc === 'EXIF' || fourcc === 'XMP ') {
      return { ok: false, reason: 'Poster contains metadata (EXIF/XMP). Upload via the dashboard picker so metadata is stripped.' };
    }
    if (fourcc === 'VP8X' && chunkSize >= 10) {
      const flags = bytes[dataStart];
      if ((flags & 0x08) !== 0 || (flags & 0x04) !== 0) {
        return { ok: false, reason: 'Poster header flags EXIF/XMP metadata. Re-upload via the dashboard picker.' };
      }
      width = readUint24LE(bytes, dataStart + 4) + 1;
      height = readUint24LE(bytes, dataStart + 7) + 1;
      hasImageChunk = true;
    } else if (fourcc === 'VP8L' && chunkSize >= 5 && !hasImageChunk) {
      if (bytes[dataStart] !== 0x2f) return { ok: false, reason: 'Invalid lossless WebP header.' };
      const bits = readUint32LE(bytes, dataStart + 1);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
      hasImageChunk = true;
    } else if (fourcc === 'VP8 ' && chunkSize >= 10 && !hasImageChunk) {
      if (bytes[dataStart + 3] !== 0x9d || bytes[dataStart + 4] !== 0x01 || bytes[dataStart + 5] !== 0x2a) {
        return { ok: false, reason: 'Invalid lossy WebP frame header.' };
      }
      width = readUint16LE(bytes, dataStart + 6) & 0x3fff;
      height = readUint16LE(bytes, dataStart + 8) & 0x3fff;
      hasImageChunk = true;
    }

    offset = dataEnd + (chunkSize % 2);
  }

  if (!hasImageChunk || width < 1 || height < 1) {
    return { ok: false, reason: 'Could not read valid WebP image dimensions.' };
  }
  if (width > MAX_POSTER_DIM || height > MAX_POSTER_DIM) {
    return { ok: false, reason: `Poster dimensions (${width}x${height}) exceed ${MAX_POSTER_DIM}px max.` };
  }
  return { ok: true, width, height };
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
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin, env)
    }
  });
}

async function readJsonWithLimit<T>(request: Request, maxBytes: number): Promise<T> {
  const lenHeader = request.headers.get('Content-Length');
  if (lenHeader) {
    const n = Number(lenHeader);
    if (Number.isFinite(n) && n > maxBytes) {
      throw { status: 413, message: 'Request payload is too large.' };
    }
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw { status: 413, message: 'Request payload is too large.' };
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    return parsed as T;
  } catch {
    throw { status: 400, message: 'Invalid JSON body.' };
  }
}

async function getGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && jwksCache && now < jwksCache.expiresAt) return jwksCache.keys;
  if (forceRefresh && now - jwksLastFetchedAt < JWKS_MIN_REFRESH_MS && jwksCache) {
    return jwksCache.keys; // Prevent unauthenticated cache-busting DoS on unknown kid values
  }
  const resp = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!resp.ok) throw { status: 503, message: 'Unable to fetch Google signing keys.' };
  const data = (await resp.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  const cc = resp.headers.get('Cache-Control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  jwksLastFetchedAt = now;
  jwksCache = { keys, expiresAt: now + ttlMs };
  return keys;
}

async function verifySignature(jwk: GoogleJwk, parts: string[]): Promise<void> {
  if (jwk.kty !== 'RSA' || (jwk.alg && jwk.alg !== 'RS256') || (jwk.use && jwk.use !== 'sig')) {
    throw { status: 401, message: 'Invalid Google signing key.' };
  }
  let sig: Uint8Array;
  try {
    sig = base64UrlToUint8Array(parts[2]);
  } catch {
    throw { status: 401, message: 'Malformed sign-in token signature.' };
  }
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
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

async function verifyGoogleSession(authHeader: string | null, env: Env): Promise<{ user: UserSession; email: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw { status: 401, message: 'Missing Google sign-in token.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (token.length > 8192) throw { status: 401, message: 'Malformed sign-in token.' };
  const parts = token.split('.');
  if (parts.length !== 3) throw { status: 401, message: 'Malformed sign-in token.' };

  let header: { alg?: unknown; kid?: unknown };
  let payload: GoogleTokenPayload;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1])));
  } catch {
    throw { status: 401, message: 'Unreadable sign-in token.' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw { status: 401, message: 'Unsupported token signature algorithm.' };
  }

  let jwk = (await getGoogleJwks(false)).find((k) => k.kid === header.kid);
  if (!jwk) {
    jwk = (await getGoogleJwks(true)).find((k) => k.kid === header.kid);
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
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    throw { status: 401, message: 'Your Google session expired. Please sign in again.' };
  }
  if (typeof payload.nbf === 'number' && Number.isFinite(payload.nbf) && payload.nbf > nowSec + 60) {
    throw { status: 401, message: 'Sign-in token is not valid yet.' };
  }
  if (typeof payload.email !== 'string' || payload.email_verified !== true) {
    throw { status: 403, message: 'A verified Google email is required.' };
  }

  const email = payload.email.trim().toLowerCase();
  const emailHash = await hashIdentifier(email);
  const roles = resolveRoles(email, env);
  if (!roles.canNotices && roles.chapters.length === 0) {
    console.log(JSON.stringify({ event: 'auth_denied', actor: emailHash }));
    throw { status: 403, message: 'This Google account is not authorized to manage notices or chapter events.' };
  }

  const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 120) : email;
  return {
    email,
    user: { emailHash, name, canNotices: roles.canNotices, chapters: roles.chapters }
  };
}

function isAllowedUrl(raw: string, domainList: string[]): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return domainList.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function cleanUrlMatch(raw: string): string {
  let u = raw.replace(/[.,;:!?]+$/, '');
  while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) {
    u = u.slice(0, -1);
  }
  return u;
}

// Reject raw HTML tags, dangerous URI schemes, plain http://, and non-allowlisted https:// URLs in text/Markdown.
function validateSafeText(text: string, label: string, domainList: string[]): string | null {
  if (/<[a-z/!]/i.test(text)) {
    return `${label} cannot contain raw HTML tags.`;
  }
  if (/\b(?:javascript|vbscript|data)\s*:/i.test(text)) {
    return `${label} contains a disallowed link scheme.`;
  }
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    const cleaned = cleanUrlMatch(m[0]);
    if (!isAllowedUrl(cleaned, domainList)) {
      return `${label} contains a disallowed or non-HTTPS link (${cleaned.slice(0, 60)}).`;
    }
  }
  return null;
}

function cleanSingleLine(s: string, maxLen: number): string {
  return s.replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, maxLen);
}

function isValidIsoDate(raw: string): boolean {
  if (!ISO_DATE_RE.test(raw)) return false;
  const ms = Date.parse(`${raw}T00:00:00Z`);
  if (Number.isNaN(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === raw;
}

function normalizeDhakaDateTime(raw: string): string | null {
  const s = raw.trim();
  const m = s.match(ISO_DT_RE);
  if (!m) return null;
  const datePart = m[1];
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  const ss = m[4] ? Number(m[4]) : 0;
  if (!isValidIsoDate(datePart) || hh > 23 || mm > 59 || ss > 59) return null;
  const secStr = m[4] ? `:${m[4]}` : ':00';
  const tz = m[5] || '+06:00';
  const normalized = `${datePart}T${m[2]}:${m[3]}${secStr}${tz}`;
  return Number.isNaN(Date.parse(normalized)) ? null : normalized;
}

function parseFrontmatter(md: string): { data: Record<string, unknown>; body: string } {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: md };
  const lines = match[1].split(/\r?\n/);
  const data: Record<string, unknown> = {};
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    const val = m[2].trim();
    if (val === 'true') data[key] = true;
    else if (val === 'false') data[key] = false;
    else if (val === '|' || val === '>') {
      const block: string[] = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1] === '')) {
        i++;
        block.push(lines[i].replace(/^\s{2}/, ''));
      }
      data[key] = val === '>' ? block.join(' ').trim() : block.join('\n').trim();
    } else if (val.startsWith('"') && val.endsWith('"')) {
      try { data[key] = JSON.parse(val); } catch { data[key] = val.slice(1, -1); }
    } else if (val.startsWith("'") && val.endsWith("'")) {
      data[key] = val.slice(1, -1).replace(/''/g, "'");
    } else {
      data[key] = val;
    }
  }
  return { data, body: match[2].trim() };
}

function yamlStr(s: string): string {
  return JSON.stringify(String(s || '').replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim());
}

function buildNoticeMarkdown(fields: {
  title: string;
  category: string;
  publishedAt: string;
  startDate: string;
  endDate: string;
  pinned: boolean;
  urgent: boolean;
  summary: string;
  officialUrl: string;
  sourceLabel: string;
  body: string;
}): string {
  const lines = [
    '---',
    `title: ${yamlStr(fields.title)}`,
    `category: ${yamlStr(fields.category)}`,
    `publishedAt: ${fields.publishedAt}`
  ];
  if (fields.startDate) lines.push(`startDate: ${fields.startDate}`);
  if (fields.endDate) lines.push(`endDate: ${fields.endDate}`);
  lines.push(`pinned: ${fields.pinned}`);
  lines.push(`urgent: ${fields.urgent}`);
  lines.push(`summary: ${yamlStr(fields.summary)}`);
  lines.push(`officialUrl: ${yamlStr(fields.officialUrl)}`);
  lines.push(`sourceLabel: ${yamlStr(fields.sourceLabel)}`);
  lines.push('---', '');
  lines.push(fields.body || fields.summary, '');
  return lines.join('\n');
}

function buildEventMarkdown(fields: {
  title: string;
  startAt: string;
  endAt: string;
  venue: string;
  registrationUrl: string;
  registrationDeadline: string;
  fee: string;
  audience: string;
  semesterTag: string;
  posterAlt: string;
  summary: string;
  body: string;
}, chapter: ChapterSlug, posterPath: string): string {
  const lines = [
    '---',
    `title: ${yamlStr(fields.title)}`,
    `chapter: ${yamlStr(chapter)}`,
    `startAt: ${yamlStr(fields.startAt)}`
  ];
  if (fields.endAt) lines.push(`endAt: ${yamlStr(fields.endAt)}`);
  lines.push(`venue: ${yamlStr(fields.venue)}`);
  if (fields.registrationUrl) lines.push(`registrationUrl: ${yamlStr(fields.registrationUrl)}`);
  if (fields.registrationDeadline) lines.push(`registrationDeadline: ${yamlStr(fields.registrationDeadline)}`);
  lines.push(`fee: ${yamlStr(fields.fee)}`);
  lines.push(`audience: ${yamlStr(fields.audience)}`);
  lines.push(`semesterTag: ${yamlStr(fields.semesterTag)}`);
  lines.push(`poster: ${yamlStr(posterPath)}`);
  lines.push(`posterAlt: ${yamlStr(fields.posterAlt)}`);
  lines.push(`summary: ${yamlStr(fields.summary)}`);
  lines.push('---', '');
  lines.push(fields.body || fields.summary, '');
  return lines.join('\n');
}

function encodeGitRef(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/');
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

async function deleteTempBranch(repo: string, headBranch: string, env: Env): Promise<void> {
  if (!headBranch.startsWith('notice/') && !headBranch.startsWith('event-')) return;
  await ghFetch(`/repos/${repo}/git/refs/heads/${encodeGitRef(headBranch)}`, env, { method: 'DELETE' }).catch(() => {});
}

async function trySquashMerge(
  repo: string,
  prNumber: number,
  commitTitle: string | undefined,
  headBranch: string | undefined,
  env: Env
): Promise<{ merged: boolean; pending: boolean; error?: string }> {
  const body: Record<string, string> = { merge_method: 'squash' };
  if (commitTitle) body.commit_title = cleanSingleLine(commitTitle, 180);
  const mergeResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}/merge`, env, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
  if (mergeResp.ok) {
    if (headBranch) await deleteTempBranch(repo, headBranch, env);
    return { merged: true, pending: false };
  }
  const errJson = (await mergeResp.json().catch(() => ({}))) as { message?: string };
  const msg = (errJson.message || '').toLowerCase();
  const isConflictOrFail = msg.includes('conflict') || msg.includes('failing') || msg.includes('head branch was modified');
  if (
    !isConflictOrFail &&
    (mergeResp.status === 405 ||
      mergeResp.status === 409 ||
      (mergeResp.status === 422 && (msg.includes('status check') || msg.includes('required') || msg.includes('not mergeable') || msg.includes('mergeability'))))
  ) {
    return { merged: false, pending: true, error: errJson.message };
  }
  return { merged: false, pending: false, error: errJson.message || `Merge failed (HTTP ${mergeResp.status}).` };
}

async function checkFileExists(repo: string, repoPath: string, ref: string, env: Env): Promise<{ exists: boolean; sha?: string }> {
  const resp = await ghFetch(`/repos/${repo}/contents/${repoPath}?ref=${encodeURIComponent(ref)}`, env);
  if (!resp.ok) return { exists: false };
  const cj = (await resp.json().catch(() => ({}))) as { sha?: string };
  return { exists: true, sha: cj.sha };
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
    return { ok: false, status: 502, error: `Could not read ${baseBranch} branch (HTTP ${refResp.status}).` };
  }
  const refJson = (await refResp.json()) as { object?: { sha?: string } };
  const baseSha = refJson.object?.sha;
  if (!baseSha) return { ok: false, status: 502, error: 'Missing base branch commit SHA.' };

  const rand = crypto.randomUUID().slice(0, 6);
  const safeTitle = cleanSingleLine(commitTitle, 180);
  const branchName = `${branchPrefix}/${slugHint}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9/_-]/g, '-');
  const createBranchResp = await ghFetch(`/repos/${repo}/git/refs`, env, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: baseSha })
  });
  if (!createBranchResp.ok) {
    return { ok: false, status: createBranchResp.status, error: `Could not create branch (HTTP ${createBranchResp.status}).` };
  }

  for (const op of ops) {
    let fileSha = op.sha;
    if (!fileSha) {
      const check = await checkFileExists(repo, op.repoPath, branchName, env);
      if (check.exists) fileSha = check.sha;
      else if (op.action === 'delete') continue;
    }

    const fileResp = await ghFetch(`/repos/${repo}/contents/${op.repoPath}`, env, {
      method: op.action === 'put' ? 'PUT' : 'DELETE',
      body: JSON.stringify(
        op.action === 'put'
          ? { message: safeTitle, content: op.contentB64, branch: branchName, ...(fileSha ? { sha: fileSha } : {}) }
          : { message: safeTitle, sha: fileSha, branch: branchName }
      )
    });
    if (!fileResp.ok) {
      await deleteTempBranch(repo, branchName, env);
      const err = (await fileResp.json().catch(() => ({}))) as { message?: string };
      return { ok: false, status: fileResp.status, error: err.message || `Could not update ${op.repoPath} (HTTP ${fileResp.status}).` };
    }
  }

  const prResp = await ghFetch(`/repos/${repo}/pulls`, env, {
    method: 'POST',
    body: JSON.stringify({
      title: safeTitle,
      head: branchName,
      base: baseBranch,
      body: 'Submitted via private NSUEEE Admin Dashboard.'
    })
  });
  const prJson = (await prResp.json().catch(() => ({}))) as { html_url?: string; number?: number; message?: string };
  if (!prResp.ok || !prJson.html_url || !prJson.number) {
    await deleteTempBranch(repo, branchName, env);
    const hint = prResp.status === 403
      ? ' — Enable "Pull requests: Read and write" on your GITHUB_TOKEN in GitHub settings.'
      : '';
    return { ok: false, status: prResp.status, error: `${prJson.message || `PR creation failed (HTTP ${prResp.status})`}${hint}` };
  }

  // Wait briefly & auto squash-merge once path-guard / optimize-posters pass; clean up temp branch on success
  let merged = false;
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
    const res = await trySquashMerge(repo, prJson.number, safeTitle, branchName, env);
    if (res.merged) {
      merged = true;
      break;
    }
    if (!res.pending) break;
  }

  return { ok: true, merged, prUrl: prJson.html_url, prNumber: prJson.number, branchName };
}

function isAllowedPrFileForPrefix(filename: string, headRef: string): boolean {
  if (!filename || filename.includes('..') || filename.includes('\\') || filename.startsWith('/')) return false;
  if (headRef.startsWith('notice/')) {
    return filename.startsWith(`${NOTICES_DIR}/`) && FILENAME_RE.test(filename.slice(NOTICES_DIR.length + 1));
  }
  const ch = EVENT_CHAPTERS.find((c) => headRef.startsWith(`event-${c}/`));
  if (!ch) return false;
  if (filename.startsWith(`${EVENTS_DIR}/${ch}/`)) {
    return FILENAME_RE.test(filename.slice(`${EVENTS_DIR}/${ch}/`.length));
  }
  if (filename.startsWith(`${MEDIA_EVENTS_DIR}/${ch}/`)) {
    return POSTER_RE.test(filename.slice(`${MEDIA_EVENTS_DIR}/${ch}/`.length));
  }
  return false;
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
    let userEmail: string;
    try {
      const auth = await verifyGoogleSession(request.headers.get('Authorization'), env);
      user = auth.user;
      userEmail = auth.email;
    } catch (e: unknown) {
      const err = e as { status?: number; message?: string };
      return jsonResponse({ error: typeof err?.message === 'string' ? err.message : 'Unauthorized' }, typeof err?.status === 'number' ? err.status : 401, origin, env);
    }

    if (request.method === 'GET' && url.pathname === '/me') {
      return jsonResponse(
        { email: userEmail, name: user.name, canNotices: user.canNotices, chapters: user.chapters },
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
        const files = await listResp.json().catch(() => null);
        if (!Array.isArray(files)) return jsonResponse({ error: 'Unexpected GitHub directory response.' }, 502, origin, env);
        const mdFiles = (files as Array<{ type?: string; name?: string }>).filter((f) => f.type === 'file' && typeof f.name === 'string' && f.name.endsWith('.md'));

        const items = await Promise.all(
          mdFiles.map(async (f) => {
            const name = f.name as string;
            const r = await ghFetch(`/repos/${repo}/contents/${NOTICES_DIR}/${encodeURIComponent(name)}?ref=${encodeURIComponent(branch)}`, env);
            if (!r.ok) return null;
            const j = (await r.json()) as { content?: string; sha: string };
            const parsed = parseFrontmatter(base64ToUtf8(j.content || ''));
            return { filename: name, sha: j.sha, ...parsed };
          })
        );
        return jsonResponse({ notices: items.filter(Boolean) }, 200, origin, env);
      }

      const fileMatch = url.pathname.match(/^\/notices\/([^/]+)$/);
      if (fileMatch) {
        let filename: string;
        try { filename = decodeURIComponent(fileMatch[1]); } catch { return jsonResponse({ error: 'Invalid notice filename.' }, 400, origin, env); }
        if (!FILENAME_RE.test(filename)) {
          return jsonResponse({ error: 'Invalid notice filename.' }, 400, origin, env);
        }

        if (request.method === 'PUT') {
          let payload: { fields?: Record<string, unknown>; sha?: unknown };
          try { payload = await readJsonWithLimit(request, MAX_SMALL_BODY_BYTES); } catch (e: unknown) {
            const err = e as { status?: number; message?: string };
            return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
          }

          const sha = typeof payload.sha === 'string' && payload.sha.trim() ? payload.sha.trim() : undefined;
          if (sha && !SHA_RE.test(sha)) return jsonResponse({ error: 'Invalid file sha.' }, 400, origin, env);
          if (!sha) {
            const existing = await checkFileExists(repo, `${NOTICES_DIR}/${filename}`, branch, env);
            if (existing.exists) {
              return jsonResponse({ error: 'A notice with this title/date already exists. Edit the existing notice or pick a more specific title.' }, 409, origin, env);
            }
          }

          const f = payload.fields && typeof payload.fields === 'object' ? payload.fields : {};
          const title = cleanSingleLine(String(f.title || ''), 181);
          const category = String(f.category || '').trim();
          const publishedAt = String(f.publishedAt || '').trim();
          const startDate = String(f.startDate || '').trim();
          const endDate = String(f.endDate || '').trim();
          const officialUrl = String(f.officialUrl || '').trim();
          const sourceLabel = cleanSingleLine(String(f.sourceLabel || 'North South University'), 121);
          const summary = String(f.summary || '').replace(/\r?\n/g, ' ').trim();
          const bodyText = String(f.body || '').trim();
          const pinned = f.pinned === true;
          const urgent = f.urgent === true;

          if (title.length < 3 || title.length > 180) return jsonResponse({ error: 'Title must be 3–180 characters.' }, 400, origin, env);
          if (!ALLOWED_CATEGORIES.includes(category)) return jsonResponse({ error: 'Invalid notice category.' }, 400, origin, env);
          if (!isValidIsoDate(publishedAt)) return jsonResponse({ error: 'Published Date must be a valid YYYY-MM-DD date.' }, 400, origin, env);
          if (startDate && !isValidIsoDate(startDate)) return jsonResponse({ error: 'Start Date must be a valid YYYY-MM-DD date.' }, 400, origin, env);
          if (endDate && !isValidIsoDate(endDate)) return jsonResponse({ error: 'End Date must be a valid YYYY-MM-DD date.' }, 400, origin, env);
          if (startDate && endDate && endDate < startDate) return jsonResponse({ error: 'End Date cannot be earlier than Start Date.' }, 400, origin, env);
          if (sourceLabel.length < 1 || sourceLabel.length > 120) return jsonResponse({ error: 'Source Label must be 1–120 characters.' }, 400, origin, env);
          if (summary.length < 5 || summary.length > 600) return jsonResponse({ error: 'Summary must be 5–600 characters.' }, 400, origin, env);
          if (bodyText.length > 8000) return jsonResponse({ error: 'Extra Details must be under 8000 characters.' }, 400, origin, env);
          if (!isAllowedUrl(officialUrl, ALLOWED_NOTICE_DOMAINS)) {
            return jsonResponse({ error: 'Official Source URL must use https:// and an allowlisted domain.' }, 400, origin, env);
          }

          const contentErr =
            validateSafeText(title, 'Title', ALLOWED_NOTICE_DOMAINS) ||
            validateSafeText(sourceLabel, 'Source Label', ALLOWED_NOTICE_DOMAINS) ||
            validateSafeText(summary, 'Summary', ALLOWED_NOTICE_DOMAINS) ||
            validateSafeText(bodyText, 'Extra Details', ALLOWED_NOTICE_DOMAINS);
          if (contentErr) return jsonResponse({ error: contentErr }, 400, origin, env);

          const md = buildNoticeMarkdown({
            title, category, publishedAt, startDate, endDate,
            pinned, urgent, summary, officialUrl, sourceLabel, body: bodyText
          });
          const contentB64 = utf8ToBase64(md);
          const commitMsg = `${sha ? 'Update' : 'Add'} notice: ${title}`;
          const pr = await openPrAndAutoMerge(
            repo, branch, 'notice', filename.replace(/\.md$/i, '').slice(0, 40), commitMsg,
            [{ action: 'put', repoPath: `${NOTICES_DIR}/${filename}`, contentB64, sha }],
            env
          );
          console.log(JSON.stringify({ event: 'notice_put_pr', actor: user.emailHash, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
          if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
          return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
        }

        if (request.method === 'DELETE') {
          let payload: { sha?: unknown; title?: unknown };
          try { payload = await readJsonWithLimit(request, MAX_SMALL_BODY_BYTES); } catch (e: unknown) {
            const err = e as { status?: number; message?: string };
            return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
          }
          const sha = typeof payload.sha === 'string' ? payload.sha.trim() : '';
          if (!SHA_RE.test(sha)) return jsonResponse({ error: 'Missing or invalid file sha.' }, 400, origin, env);

          const delTitle = cleanSingleLine(String(payload.title || filename), 120);
          const delMsg = `Delete notice: ${delTitle}`;
          const pr = await openPrAndAutoMerge(
            repo, branch, 'notice', filename.replace(/\.md$/i, '').slice(0, 40), delMsg,
            [{ action: 'delete', repoPath: `${NOTICES_DIR}/${filename}`, sha }],
            env
          );
          console.log(JSON.stringify({ event: 'notice_delete_pr', actor: user.emailHash, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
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
      const failedChapters: string[] = [];
      for (const ch of user.chapters) {
        const listResp = await ghFetch(`/repos/${repo}/contents/${EVENTS_DIR}/${ch}?ref=${encodeURIComponent(branch)}`, env);
        if (listResp.status === 404) continue;
        if (!listResp.ok) {
          failedChapters.push(ch);
          continue;
        }
        const files = await listResp.json().catch(() => null);
        if (!Array.isArray(files)) { failedChapters.push(ch); continue; }
        const mdFiles = (files as Array<{ type?: string; name?: string }>).filter((f) => f.type === 'file' && typeof f.name === 'string' && f.name.endsWith('.md'));
        const chItems = await Promise.all(
          mdFiles.map(async (f) => {
            const name = f.name as string;
            const r = await ghFetch(`/repos/${repo}/contents/${EVENTS_DIR}/${ch}/${encodeURIComponent(name)}?ref=${encodeURIComponent(branch)}`, env);
            if (!r.ok) return null;
            const j = (await r.json()) as { content?: string; sha: string };
            const parsed = parseFrontmatter(base64ToUtf8(j.content || ''));
            return { chapter: ch, filename: name, sha: j.sha, ...parsed };
          })
        );
        allItems.push(...chItems.filter(Boolean));
      }
      return jsonResponse({ events: allItems, ...(failedChapters.length ? { partialError: `Could not load: ${failedChapters.join(', ')}` } : {}) }, 200, origin, env);
    }

    const evMatch = url.pathname.match(/^\/events\/([^/]+)\/([^/]+)$/);
    if (evMatch) {
      let chapter: ChapterSlug;
      let filename: string;
      try {
        chapter = decodeURIComponent(evMatch[1]) as ChapterSlug;
        filename = decodeURIComponent(evMatch[2]);
      } catch {
        return jsonResponse({ error: 'Invalid event path.' }, 400, origin, env);
      }

      if (!EVENT_CHAPTERS.includes(chapter)) {
        return jsonResponse({ error: 'Unknown chapter.' }, 400, origin, env);
      }
      if (!user.chapters.includes(chapter)) {
        console.log(JSON.stringify({ event: 'chapter_forbidden', actor: user.emailHash, chapter }));
        return jsonResponse({ error: `Access denied: you are not assigned to manage ${chapter.toUpperCase()} events.` }, 403, origin, env);
      }
      if (!FILENAME_RE.test(filename)) {
        return jsonResponse({ error: 'Invalid event filename.' }, 400, origin, env);
      }

      if (request.method === 'PUT') {
        let payload: { fields?: Record<string, unknown>; sha?: unknown; posterBase64?: unknown; posterFilename?: unknown };
        try { payload = await readJsonWithLimit(request, MAX_EVENT_BODY_BYTES); } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
        }

        const sha = typeof payload.sha === 'string' && payload.sha.trim() ? payload.sha.trim() : undefined;
        if (sha && !SHA_RE.test(sha)) return jsonResponse({ error: 'Invalid file sha.' }, 400, origin, env);
        if (!sha) {
          const existing = await checkFileExists(repo, `${EVENTS_DIR}/${chapter}/${filename}`, branch, env);
          if (existing.exists) {
            return jsonResponse({ error: 'An event with this title/month already exists in this chapter. Edit it or choose a more specific title.' }, 409, origin, env);
          }
        }

        const f = payload.fields && typeof payload.fields === 'object' ? payload.fields : {};
        const title = cleanSingleLine(String(f.title || ''), 141);
        const venue = cleanSingleLine(String(f.venue || ''), 161);
        const fee = cleanSingleLine(String(f.fee || 'Free'), 61) || 'Free';
        const posterAlt = cleanSingleLine(String(f.posterAlt || ''), 201);
        const summary = String(f.summary || '').replace(/\r?\n/g, ' ').trim();
        const bodyText = String(f.body || '').trim();
        const semesterTag = cleanSingleLine(String(f.semesterTag || ''), 33);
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
        if (deadlineRaw && !registrationDeadline) return jsonResponse({ error: 'Invalid registration deadline.' }, 400, origin, env);
        if (venue.length < 2 || venue.length > 160) return jsonResponse({ error: 'Venue must be 2–160 characters.' }, 400, origin, env);
        if (fee.length > 60) return jsonResponse({ error: 'Fee must be under 60 characters.' }, 400, origin, env);
        if (posterAlt.length < 3 || posterAlt.length > 200) return jsonResponse({ error: 'Poster Alt Text must be 3–200 characters.' }, 400, origin, env);
        if (!EVENT_AUDIENCES.includes(audience)) return jsonResponse({ error: 'Invalid audience.' }, 400, origin, env);
        if (semesterTag.length < 4 || semesterTag.length > 32) return jsonResponse({ error: 'Semester tag is required (4–32 characters, e.g., Spring 2027).' }, 400, origin, env);
        if (summary.length < 5 || summary.length > 500) return jsonResponse({ error: 'Summary must be 5–500 characters.' }, 400, origin, env);
        if (bodyText.length > 8000) return jsonResponse({ error: 'Full Details must be under 8000 characters.' }, 400, origin, env);
        if (regUrl && !isAllowedUrl(regUrl, ALLOWED_EVENT_REG_DOMAINS)) {
          return jsonResponse({ error: 'Registration URL must use https:// and an allowlisted domain.' }, 400, origin, env);
        }

        const contentErr =
          validateSafeText(title, 'Event Title', ALLOWED_EVENT_REG_DOMAINS) ||
          validateSafeText(venue, 'Venue', ALLOWED_EVENT_REG_DOMAINS) ||
          validateSafeText(fee, 'Fee', ALLOWED_EVENT_REG_DOMAINS) ||
          validateSafeText(posterAlt, 'Poster Alt Text', ALLOWED_EVENT_REG_DOMAINS) ||
          validateSafeText(semesterTag, 'Semester Tag', ALLOWED_EVENT_REG_DOMAINS) ||
          validateSafeText(summary, 'Summary', ALLOWED_EVENT_REG_DOMAINS) ||
          validateSafeText(bodyText, 'Full Details', ALLOWED_EVENT_REG_DOMAINS);
        if (contentErr) return jsonResponse({ error: contentErr }, 400, origin, env);

        const ops: PrFileOp[] = [];
        let posterPath = '';

        // Read existing event markdown on edits to keep its poster & prevent cross-event poster overwrite
        let existingPosterName = '';
        if (sha) {
          const evResp = await ghFetch(`/repos/${repo}/contents/${EVENTS_DIR}/${chapter}/${encodeURIComponent(filename)}?ref=${encodeURIComponent(branch)}`, env);
          if (evResp.ok) {
            const ej = (await evResp.json()) as { content?: string };
            const parsed = parseFrontmatter(base64ToUtf8(ej.content || ''));
            const p = String(parsed.data.poster || '');
            const prefix = `/media/events/${chapter}/`;
            if (p.startsWith(prefix) && POSTER_RE.test(p.slice(prefix.length))) {
              existingPosterName = p.slice(prefix.length);
              posterPath = p;
            }
          }
        }

        if (typeof payload.posterBase64 === 'string' && payload.posterBase64.length > 0) {
          const expectedPosterName = filename.replace(/\.md$/i, '.webp');
          const requestedPosterName = String(payload.posterFilename || expectedPosterName).toLowerCase();
          if (!POSTER_RE.test(requestedPosterName)) return jsonResponse({ error: 'Invalid poster filename.' }, 400, origin, env);
          // Lock uploaded poster name to this event's own filename or existing poster filename so other events' posters cannot be overwritten
          if (requestedPosterName !== expectedPosterName && requestedPosterName !== existingPosterName) {
            return jsonResponse({ error: 'Poster filename must match the event filename.' }, 400, origin, env);
          }
          if (!sha) {
            const pExists = await checkFileExists(repo, `${MEDIA_EVENTS_DIR}/${chapter}/${requestedPosterName}`, branch, env);
            if (pExists.exists) {
              return jsonResponse({ error: 'A poster with this event filename already exists. Choose a more specific event title.' }, 409, origin, env);
            }
          }
          let bytes: Uint8Array;
          try { bytes = base64ToUint8Array(payload.posterBase64); } catch { return jsonResponse({ error: 'Invalid poster image data.' }, 400, origin, env); }
          const webpCheck = validateWebpBytes(bytes);
          if (!webpCheck.ok) {
            return jsonResponse({ error: webpCheck.reason }, 400, origin, env);
          }
          posterPath = `/media/events/${chapter}/${requestedPosterName}`;
          ops.push({ action: 'put', repoPath: `${MEDIA_EVENTS_DIR}/${chapter}/${requestedPosterName}`, contentB64: payload.posterBase64.replace(/\s+/g, '') });
        }

        const prefix = `/media/events/${chapter}/`;
        if (!posterPath.startsWith(prefix) || !POSTER_RE.test(posterPath.slice(prefix.length))) {
          return jsonResponse({ error: 'Please upload a valid poster image for this chapter.' }, 400, origin, env);
        }

        const md = buildEventMarkdown(
          { title, startAt, endAt, venue, registrationUrl: regUrl, registrationDeadline, fee, audience, semesterTag, posterAlt, summary, body: bodyText },
          chapter,
          posterPath
        );
        ops.push({ action: 'put', repoPath: `${EVENTS_DIR}/${chapter}/${filename}`, contentB64: utf8ToBase64(md), sha });

        const commitMsg = `${sha ? 'Update' : 'Add'} ${chapter.toUpperCase()} event: ${title}`;
        const pr = await openPrAndAutoMerge(repo, branch, `event-${chapter}`, filename.replace(/\.md$/i, '').slice(0, 32), commitMsg, ops, env);
        console.log(JSON.stringify({ event: 'event_put_pr', actor: user.emailHash, chapter, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', chapter, filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
      }

      if (request.method === 'DELETE') {
        let payload: { sha?: unknown; title?: unknown };
        try { payload = await readJsonWithLimit(request, MAX_SMALL_BODY_BYTES); } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
        }
        const sha = typeof payload.sha === 'string' ? payload.sha.trim() : '';
        if (!SHA_RE.test(sha)) return jsonResponse({ error: 'Missing or invalid file sha.' }, 400, origin, env);

        const ops: PrFileOp[] = [{ action: 'delete', repoPath: `${EVENTS_DIR}/${chapter}/${filename}`, sha }];

        // Derive poster path strictly from GitHub's stored event markdown (never trust client-supplied poster path)
        const evResp = await ghFetch(`/repos/${repo}/contents/${EVENTS_DIR}/${chapter}/${encodeURIComponent(filename)}?ref=${encodeURIComponent(branch)}`, env);
        if (evResp.ok) {
          const ej = (await evResp.json()) as { content?: string };
          const parsed = parseFrontmatter(base64ToUtf8(ej.content || ''));
          const storedPoster = String(parsed.data.poster || '').trim();
          const prefix = `/media/events/${chapter}/`;
          if (storedPoster.startsWith(prefix)) {
            const pName = storedPoster.slice(prefix.length);
            if (POSTER_RE.test(pName)) {
              ops.push({ action: 'delete', repoPath: `${MEDIA_EVENTS_DIR}/${chapter}/${pName}` });
            }
          }
        }

        const delTitle = cleanSingleLine(String(payload.title || filename), 120);
        const delMsg = `Delete ${chapter.toUpperCase()} event: ${delTitle}`;
        const pr = await openPrAndAutoMerge(repo, branch, `event-${chapter}`, filename.replace(/\.md$/i, '').slice(0, 32), delMsg, ops, env);
        console.log(JSON.stringify({ event: 'event_delete_pr', actor: user.emailHash, chapter, filename, ok: pr.ok, merged: pr.ok ? pr.merged : false }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse({ ok: true, mode: pr.merged ? 'auto-merged' : 'pr', chapter, filename, prUrl: pr.prUrl, prNumber: pr.prNumber }, 200, origin, env);
      }
    }

    // Authenticated auto-merge poll endpoint (strictly validates repo, base branch, role, and changed files!)
    const mergeMatch = url.pathname.match(/^\/merge-pr\/(\d+)$/);
    if (request.method === 'POST' && mergeMatch) {
      const prNumber = Number(mergeMatch[1]);
      if (!Number.isInteger(prNumber) || prNumber <= 0) {
        return jsonResponse({ error: 'Invalid PR number.' }, 400, origin, env);
      }
      const prResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}`, env);
      if (!prResp.ok) return jsonResponse({ error: 'PR not found.' }, prResp.status, origin, env);
      const prData = (await prResp.json()) as {
        state?: string;
        merged?: boolean;
        title?: string;
        base?: { ref?: string };
        head?: { ref?: string; repo?: { full_name?: string } };
      };

      const headRef = prData.head?.ref || '';
      const headRepo = prData.head?.repo?.full_name || '';
      const baseRef = prData.base?.ref || '';

      // Block fork PRs and PRs targeting anything other than the configured base branch
      if (headRepo.toLowerCase() !== repo.toLowerCase() || baseRef !== branch) {
        return jsonResponse({ error: 'Forbidden PR origin or target branch.' }, 403, origin, env);
      }

      if (headRef.startsWith('notice/')) {
        if (!user.canNotices) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else if (headRef.startsWith('event-')) {
        const ch = EVENT_CHAPTERS.find((c) => headRef.startsWith(`event-${c}/`));
        if (!ch || !user.chapters.includes(ch)) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else {
        return jsonResponse({ error: 'Only dashboard-created PRs can be auto-merged here.' }, 403, origin, env);
      }

      if (prData.merged) {
        await deleteTempBranch(repo, headRef, env);
        return jsonResponse({ merged: true, pending: false }, 200, origin, env);
      }
      if (prData.state !== 'open') {
        return jsonResponse({ merged: false, pending: false, error: 'PR is already closed.' }, 200, origin, env);
      }

      // Verify every single changed file in the PR sits strictly inside the allowed folder for this role
      const filesResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}/files?per_page=100`, env);
      if (!filesResp.ok) return jsonResponse({ error: 'Could not verify PR files.' }, 502, origin, env);
      const prFiles = await filesResp.json().catch(() => null);
      if (!Array.isArray(prFiles) || prFiles.length === 0 || prFiles.length >= 100) {
        return jsonResponse({ error: 'PR file list could not be verified safely.' }, 403, origin, env);
      }
      for (const pf of prFiles as Array<{ filename?: string; previous_filename?: string }>) {
        if (typeof pf.filename !== 'string' || !isAllowedPrFileForPrefix(pf.filename, headRef)) {
          return jsonResponse({ error: 'PR modifies files outside the allowed dashboard directory.' }, 403, origin, env);
        }
        if (pf.previous_filename && !isAllowedPrFileForPrefix(pf.previous_filename, headRef)) {
          return jsonResponse({ error: 'PR renames files outside the allowed dashboard directory.' }, 403, origin, env);
        }
      }

      const res = await trySquashMerge(repo, prNumber, prData.title, headRef, env);
      return jsonResponse(res, 200, origin, env);
    }

    return jsonResponse({ error: 'Not found' }, 404, origin, env);
  }
};
