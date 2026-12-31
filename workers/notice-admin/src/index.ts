interface MinimalAdminKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{ keys: Array<{ name: string }> }>;
}

interface Env {
  ALLOWED_ORIGINS: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  // Set these privately via `npx wrangler secret put <NAME>` or Cloudflare Dashboard (never commit them!)
  GOOGLE_CLIENT_ID: string;
  ALLOWED_EMAILS: string;
  CHAPTER_ACCESS?: string; // Optional JSON: {"acm":["..."],"ieee-sb":["..."],"ieee-pes":["..."],"ieee-wie":["..."],"ieee-ias":["..."]}
  GITHUB_TOKEN: string;
  // Shared free-tier KV binding with nsueee-chat (auto-saved 2nd-ask candidates + live approved manifest)
  CHAT_CACHE_KV?: MinimalAdminKV;
}

interface UserSession {
  emailHash: string;
  name: string;
  canNotices: boolean;
  isMainAdmin: boolean;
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
const CHAT_CUSTOM_PRESETS_PATH = 'workers/chat-bot/presets/cms-custom-presets.json';
const CHAT_CANDIDATE_PREFIX = 'qa:v1:';
const CHAT_CANDIDATE_KEY_RE = /^qa:v1:(?:en|bn):[0-9a-f]{32}$/;
const QLOG_PREFIX = 'qlog:v1:';
const QLOG_KEY_RE = /^qlog:v1:[0-9a-f]{32}$/;
const APPROVED_MANIFEST_KEY = 'approved:manifest:v1';
const CHAT_ID_RE = /^[a-z0-9][a-z0-9-]{2,80}$/;
const MAX_APPROVED_MANIFEST_ENTRIES = 500;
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
const EVENT_AUDIENCES = ['Freshers', 'All NSU Students', 'EEE Students', 'ECE Students', 'CSE Students', 'Chapter Members', 'Open to All'];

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

const ALLOWED_CHAT_DOMAINS = [
  ...ALLOWED_EVENT_REG_DOMAINS,
  'nsueee.com',
  'www.nsueee.com',
  'northsouth.instructure.com',
  'ieeensusb.org',
  'portal.ieeensusb.org',
  'nsusc.acm.org',
  'dash.nsuacmsc.org',
  'nsuacmsc.org'
];

const BANNED_CHAT_SOURCE_ROOTS = new Set([
  'https://rds3.northsouth.edu',
  'https://www.northsouth.edu/nsu-announcements'
]);

function isBannedChatSourceUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const normalizedRoot = `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
    return BANNED_CHAT_SOURCE_ROOTS.has(normalizedRoot);
  } catch {
    return true;
  }
}

function normalizeChatVariantKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALLOWED_CHAT_TOPICS = [
  'general',
  'courses',
  'labs',
  'advising',
  'exams',
  'fees',
  'waivers',
  'graduation',
  'conduct',
  'calendar',
  'contacts',
  'chapters',
  'policies'
];

const CHAT_STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was', 'one', 'our', 'out',
  'has', 'have', 'had', 'this', 'that', 'with', 'from', 'what', 'when', 'where', 'which', 'who',
  'why', 'how', 'does', 'did', 'will', 'would', 'should', 'could', 'about', 'into', 'than', 'then',
  'them', 'they', 'been', 'also', 'more', 'some', 'such', 'only', 'over', 'very', 'tell', 'know',
  'need', 'give', 'please', 'nsu', 'eee', 'ece', 'unverified'
]);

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
    .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
  };
  const normOrigin = origin ? origin.trim().replace(/\/+$/, '').toLowerCase() : '';
  if (origin && allowed.includes(normOrigin)) {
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

function resolveRoles(email: string, env: Env): { canNotices: boolean; isMainAdmin: boolean; chapters: ChapterSlug[] } {
  const admins = (env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (admins.includes(email)) {
    return { canNotices: true, isMainAdmin: true, chapters: [...EVENT_CHAPTERS] };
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
          return { canNotices: true, isMainAdmin: false, chapters: [...EVENT_CHAPTERS] };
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
  return { canNotices, isMainAdmin: false, chapters: [...assigned] };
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
    user: { emailHash, name, canNotices: roles.canNotices, isMainAdmin: roles.isMainAdmin, chapters: roles.chapters }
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
  createOnly?: boolean;
}

interface CheckStatusSummary {
  state: 'none' | 'queued' | 'in_progress' | 'success' | 'failure';
  summary: string;
  failedChecks: string[];
  oldestQueuedAt?: string;
}

interface TreeEntry {
  path?: string;
  type?: string;
  sha?: string;
}

interface OpenPrSummary {
  number: number;
  title: string;
  headRef: string;
  headSha: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  scope: 'notice' | 'chat-qa' | ChapterSlug;
  checks: CheckStatusSummary;
}

async function deleteTempBranch(repo: string, headBranch: string, env: Env): Promise<void> {
  if (!headBranch.startsWith('notice/') && !headBranch.startsWith('chat-qa/') && !headBranch.startsWith('event-')) return;
  await ghFetch(`/repos/${repo}/git/refs/heads/${encodeGitRef(headBranch)}`, env, { method: 'DELETE' }).catch(() => {});
}

async function getPrCheckStatus(repo: string, headSha: string | undefined, env: Env): Promise<CheckStatusSummary> {
  if (!headSha || !SHA_RE.test(headSha)) {
    return { state: 'none', summary: 'Waiting for GitHub checks to register...', failedChecks: [] };
  }
  const resp = await ghFetch(`/repos/${repo}/commits/${headSha}/check-runs?per_page=30`, env).catch(() => null);
  if (!resp || !resp.ok) {
    return { state: 'none', summary: 'Could not read GitHub check status yet.', failedChecks: [] };
  }
  const data = (await resp.json().catch(() => ({}))) as {
    check_runs?: Array<{ name?: string; status?: string; conclusion?: string | null; started_at?: string | null }>;
  };
  const runs = Array.isArray(data.check_runs) ? data.check_runs : [];
  if (runs.length === 0) {
    return { state: 'none', summary: 'Waiting for GitHub checks to start...', failedChecks: [] };
  }

  const badConclusions = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure', 'stale']);
  const failed = runs.filter((r) => r.status === 'completed' && r.conclusion && badConclusions.has(r.conclusion));
  if (failed.length > 0) {
    const names = failed.map((r) => r.name || 'check');
    return {
      state: 'failure',
      summary: `GitHub check failed: ${names.join(', ')}`,
      failedChecks: names
    };
  }

  const running = runs.filter((r) => r.status === 'in_progress');
  if (running.length > 0) {
    return {
      state: 'in_progress',
      summary: `Running on GitHub: ${running.map((r) => r.name || 'check').join(', ')}`,
      failedChecks: []
    };
  }

  const queued = runs.filter((r) => r.status !== 'completed');
  if (queued.length > 0) {
    const oldest = queued
      .map((r) => r.started_at || '')
      .filter(Boolean)
      .sort()[0];
    return {
      state: 'queued',
      summary: `Queued on GitHub: ${queued.map((r) => r.name || 'check').join(', ')}`,
      failedChecks: [],
      ...(oldest ? { oldestQueuedAt: oldest } : {})
    };
  }

  return { state: 'success', summary: 'All GitHub checks passed.', failedChecks: [] };
}

async function trySquashMerge(
  repo: string,
  prNumber: number,
  commitTitle: string | undefined,
  headBranch: string | undefined,
  headSha: string | undefined,
  env: Env
): Promise<{ merged: boolean; pending: boolean; checks?: CheckStatusSummary; error?: string }> {
  const body: Record<string, string> = { merge_method: 'squash' };
  if (commitTitle) body.commit_title = cleanSingleLine(commitTitle, 180);
  if (headSha && SHA_RE.test(headSha)) body.sha = headSha;

  const mergeResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}/merge`, env, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
  if (mergeResp.ok) {
    if (headBranch) await deleteTempBranch(repo, headBranch, env);
    return { merged: true, pending: false, checks: { state: 'success', summary: 'Merged.', failedChecks: [] } };
  }

  const errJson = (await mergeResp.json().catch(() => ({}))) as { message?: string };
  const rawMsg = errJson.message || `Merge failed (HTTP ${mergeResp.status}).`;
  const msg = rawMsg.toLowerCase();
  const isConflictOrHardFail =
    msg.includes('conflict') ||
    msg.includes('failing') ||
    msg.includes('failed') ||
    msg.includes('error') ||
    msg.includes('cancelled') ||
    msg.includes('timed out') ||
    msg.includes('action required') ||
    msg.includes('out of date') ||
    msg.includes('head branch was modified');

  const checks = await getPrCheckStatus(repo, headSha, env);
  if (checks.state === 'failure') {
    return { merged: false, pending: false, checks, error: checks.summary };
  }
  if (
    !isConflictOrHardFail &&
    (mergeResp.status === 405 ||
      mergeResp.status === 409 ||
      (mergeResp.status === 422 && (msg.includes('status check') || msg.includes('required') || msg.includes('not mergeable') || msg.includes('mergeability'))))
  ) {
    return { merged: false, pending: true, checks, error: checks.summary || rawMsg };
  }
  return { merged: false, pending: false, checks, error: rawMsg };
}

async function checkFileExists(repo: string, repoPath: string, ref: string, env: Env): Promise<{ exists: boolean; sha?: string }> {
  const resp = await ghFetch(`/repos/${repo}/contents/${repoPath}?ref=${encodeURIComponent(ref)}`, env);
  if (!resp.ok) return { exists: false };
  const cj = (await resp.json().catch(() => ({}))) as { sha?: string };
  return { exists: true, sha: cj.sha };
}

function isAllowedDashboardPath(repoPath: string, scopePrefix: string): boolean {
  if (!repoPath || repoPath.includes('..') || repoPath.includes('\\') || repoPath.startsWith('/')) return false;
  if (scopePrefix === 'notice') {
    return repoPath.startsWith(`${NOTICES_DIR}/`) && FILENAME_RE.test(repoPath.slice(NOTICES_DIR.length + 1));
  }
  if (scopePrefix === 'chat-qa') {
    return repoPath === CHAT_CUSTOM_PRESETS_PATH;
  }
  if (!EVENT_CHAPTERS.includes(scopePrefix as ChapterSlug)) return false;
  if (repoPath.startsWith(`${EVENTS_DIR}/${scopePrefix}/`)) {
    return FILENAME_RE.test(repoPath.slice(`${EVENTS_DIR}/${scopePrefix}/`.length));
  }
  if (repoPath.startsWith(`${MEDIA_EVENTS_DIR}/${scopePrefix}/`)) {
    return POSTER_RE.test(repoPath.slice(`${MEDIA_EVENTS_DIR}/${scopePrefix}/`.length));
  }
  return false;
}

function isRuleOrBranchProtectionError(status: number, message: string): boolean {
  const msg = message.toLowerCase();
  if (status === 403 || status === 405) return true;
  if (status === 422) {
    return (
      msg.includes('rule') ||
      msg.includes('protected') ||
      msg.includes('pull request') ||
      msg.includes('status check') ||
      msg.includes('required') ||
      msg.includes('bypass') ||
      msg.includes('denied')
    );
  }
  return false;
}

async function findMatchingOpenPr(
  repo: string,
  baseBranch: string,
  branchPrefix: string,
  slugPrefix: string,
  targetMdPath: string,
  env: Env
): Promise<{ number: number; html_url: string; headRef: string; headSha: string; title: string } | null> {
  const resp = await ghFetch(`/repos/${repo}/pulls?state=open&base=${encodeURIComponent(baseBranch)}&per_page=30`, env).catch(() => null);
  if (!resp || !resp.ok) return null;
  const prs = (await resp.json().catch(() => null)) as Array<{
    number?: number;
    title?: string;
    html_url?: string;
    head?: { ref?: string; sha?: string; repo?: { full_name?: string } };
  }> | null;
  if (!Array.isArray(prs)) return null;

  const candidates = prs.filter((p) => {
    const hRepo = p.head?.repo?.full_name || '';
    const hRef = p.head?.ref || '';
    return (
      hRepo.toLowerCase() === repo.toLowerCase() &&
      hRef.startsWith(`${branchPrefix}/${slugPrefix}`) &&
      typeof p.number === 'number' &&
      typeof p.html_url === 'string' &&
      typeof p.head?.sha === 'string'
    );
  }).slice(0, 6);

  for (const cand of candidates) {
    const fr = await ghFetch(`/repos/${repo}/pulls/${cand.number}/files?per_page=20`, env).catch(() => null);
    if (!fr || !fr.ok) continue;
    const files = (await fr.json().catch(() => null)) as Array<{ filename?: string }> | null;
    if (Array.isArray(files) && files.some((f) => f.filename === targetMdPath)) {
      return {
        number: cand.number as number,
        html_url: cand.html_url as string,
        headRef: cand.head?.ref as string,
        headSha: cand.head?.sha as string,
        title: cand.title || ''
      };
    }
  }
  return null;
}

// Single atomic commit straight to main (1–2s, zero GitHub Actions queue delay).
// Falls back cleanly to a single-commit PR only if a GitHub branch ruleset blocks direct pushes.
async function commitOrOpenPr(
  repo: string,
  baseBranch: string,
  scopePrefix: 'notice' | 'chat-qa' | ChapterSlug,
  branchPrefix: string,
  slugHint: string,
  commitTitle: string,
  ops: PrFileOp[],
  env: Env
): Promise<
  | {
      ok: true;
      mode: 'direct-commit' | 'auto-merged' | 'pr';
      commitSha?: string;
      commitUrl?: string;
      prUrl?: string;
      prNumber?: number;
      reused?: boolean;
      checks?: CheckStatusSummary;
      fallbackReason?: string;
    }
  | { ok: false; status: number; error: string }
> {
  if (ops.length === 0) return { ok: false, status: 400, error: 'No changes to save.' };
  for (const op of ops) {
    if (!isAllowedDashboardPath(op.repoPath, scopePrefix)) {
      return { ok: false, status: 400, error: `Disallowed repository path: ${op.repoPath}` };
    }
  }

  const safeTitle = cleanSingleLine(commitTitle, 180);
  const primaryMdOp = ops.find((op) => op.repoPath.endsWith('.md'));

  // Avoid duplicate PRs when a save for this exact file is already waiting on GitHub checks
  if (primaryMdOp) {
    const existingPr = await findMatchingOpenPr(repo, baseBranch, branchPrefix, slugHint.slice(0, 24), primaryMdOp.repoPath, env);
    if (existingPr) {
      const mergeAttempt = await trySquashMerge(repo, existingPr.number, existingPr.title || safeTitle, existingPr.headRef, existingPr.headSha, env);
      if (mergeAttempt.merged) {
        return { ok: true, mode: 'auto-merged', prUrl: existingPr.html_url, prNumber: existingPr.number, reused: true, checks: mergeAttempt.checks };
      }
      return {
        ok: true,
        mode: 'pr',
        prUrl: existingPr.html_url,
        prNumber: existingPr.number,
        reused: true,
        checks: mergeAttempt.checks,
        fallbackReason: 'An earlier PR for this exact item is already open on GitHub.'
      };
    }
  }

  // Create one atomic Git Data API commit (blobs -> tree -> commit)
  let baseSha = '';
  let newCommitSha = '';
  let fallbackReason = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    const refResp = await ghFetch(`/repos/${repo}/git/ref/heads/${encodeGitRef(baseBranch)}`, env);
    if (!refResp.ok) {
      return { ok: false, status: 502, error: `Could not read ${baseBranch} branch (HTTP ${refResp.status}).` };
    }
    const refJson = (await refResp.json()) as { object?: { sha?: string } };
    baseSha = refJson.object?.sha || '';
    if (!baseSha) return { ok: false, status: 502, error: 'Missing base branch commit SHA.' };

    const commitResp = await ghFetch(`/repos/${repo}/git/commits/${baseSha}`, env);
    if (!commitResp.ok) {
      return { ok: false, status: 502, error: `Could not read ${baseBranch} commit metadata (HTTP ${commitResp.status}).` };
    }
    const commitJson = (await commitResp.json()) as { tree?: { sha?: string } };
    const baseTreeSha = commitJson.tree?.sha || '';
    if (!baseTreeSha) return { ok: false, status: 502, error: 'Missing base tree SHA.' };

    // Verify expected SHAs / create-only constraints in a single tree read
    const treeReadResp = await ghFetch(`/repos/${repo}/git/trees/${baseTreeSha}?recursive=1`, env);
    if (!treeReadResp.ok) {
      return { ok: false, status: 502, error: `Could not inspect repository tree (HTTP ${treeReadResp.status}).` };
    }
    const treeData = (await treeReadResp.json()) as { tree?: TreeEntry[]; truncated?: boolean };
    const blobMap = new Map<string, string>();
    if (!treeData.truncated && Array.isArray(treeData.tree)) {
      for (const entry of treeData.tree) {
        if (entry.type === 'blob' && typeof entry.path === 'string' && typeof entry.sha === 'string') {
          blobMap.set(entry.path, entry.sha);
        }
      }
    }

    const effectiveOps: PrFileOp[] = [];
    for (const op of ops) {
      let currentSha = blobMap.get(op.repoPath);
      if (treeData.truncated) {
        const chk = await checkFileExists(repo, op.repoPath, baseSha, env);
        currentSha = chk.exists ? chk.sha : undefined;
      }
      if (op.createOnly && currentSha) {
        return {
          ok: false,
          status: 409,
          error: op.repoPath.endsWith('.webp')
            ? 'A poster with this event filename already exists. Choose a more specific event title.'
            : 'An item with this filename already exists. Edit the existing item or choose a more specific title.'
        };
      }
      if (op.sha) {
        if (!currentSha || currentSha.toLowerCase() !== op.sha.toLowerCase()) {
          return {
            ok: false,
            status: 409,
            error: 'This item was modified or removed elsewhere. Click Refresh and try again.'
          };
        }
      }
      if (op.action === 'delete' && !currentSha) continue;
      effectiveOps.push(op);
    }

    if (effectiveOps.length === 0) {
      return { ok: false, status: 404, error: 'This item was already deleted. Click Refresh to update the list.' };
    }

    // Upload all blobs in parallel
    let uploadedTreeItems: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string | null }>;
    try {
      uploadedTreeItems = await Promise.all(
        effectiveOps.map(async (op) => {
          if (op.action === 'delete') {
            return { path: op.repoPath, mode: '100644' as const, type: 'blob' as const, sha: null };
          }
          const blobResp = await ghFetch(`/repos/${repo}/git/blobs`, env, {
            method: 'POST',
            body: JSON.stringify({ content: op.contentB64 || '', encoding: 'base64' })
          });
          if (!blobResp.ok) {
            const err = (await blobResp.json().catch(() => ({}))) as { message?: string };
            throw { status: blobResp.status, message: err.message || `Could not upload ${op.repoPath} (HTTP ${blobResp.status}).` };
          }
          const bj = (await blobResp.json()) as { sha?: string };
          if (!bj.sha) throw { status: 502, message: `Missing blob SHA for ${op.repoPath}.` };
          return { path: op.repoPath, mode: '100644' as const, type: 'blob' as const, sha: bj.sha };
        })
      );
    } catch (e: unknown) {
      const err = e as { status?: number; message?: string };
      return { ok: false, status: err.status || 502, error: err.message || 'Blob upload failed.' };
    }

    const newTreeResp = await ghFetch(`/repos/${repo}/git/trees`, env, {
      method: 'POST',
      body: JSON.stringify({ base_tree: baseTreeSha, tree: uploadedTreeItems })
    });
    if (!newTreeResp.ok) {
      const err = (await newTreeResp.json().catch(() => ({}))) as { message?: string };
      return { ok: false, status: newTreeResp.status, error: err.message || `Could not create Git tree (HTTP ${newTreeResp.status}).` };
    }
    const newTreeJson = (await newTreeResp.json()) as { sha?: string };
    if (!newTreeJson.sha) return { ok: false, status: 502, error: 'Missing new tree SHA.' };

    const newCommitResp = await ghFetch(`/repos/${repo}/git/commits`, env, {
      method: 'POST',
      body: JSON.stringify({
        message: safeTitle,
        tree: newTreeJson.sha,
        parents: [baseSha]
      })
    });
    if (!newCommitResp.ok) {
      const err = (await newCommitResp.json().catch(() => ({}))) as { message?: string };
      return { ok: false, status: newCommitResp.status, error: err.message || `Could not create Git commit (HTTP ${newCommitResp.status}).` };
    }
    const newCommitJson = (await newCommitResp.json()) as { sha?: string };
    if (!newCommitJson.sha) return { ok: false, status: 502, error: 'Missing new commit SHA.' };
    newCommitSha = newCommitJson.sha;

    // 1) Try instant direct fast-forward push to baseBranch (1–2s, bypasses GitHub Actions queue)
    const directResp = await ghFetch(`/repos/${repo}/git/refs/heads/${encodeGitRef(baseBranch)}`, env, {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommitSha, force: false })
    });
    if (directResp.ok) {
      return {
        ok: true,
        mode: 'direct-commit',
        commitSha: newCommitSha,
        commitUrl: `https://github.com/${repo}/commit/${newCommitSha}`
      };
    }

    const directErr = (await directResp.json().catch(() => ({}))) as { message?: string };
    const directMsg = directErr.message || `Direct push rejected (HTTP ${directResp.status}).`;
    if (attempt === 0 && directResp.status === 422 && directMsg.toLowerCase().includes('fast forward')) {
      continue; // Concurrent commit landed on main — rebuild on latest HEAD once
    }
    if (!isRuleOrBranchProtectionError(directResp.status, directMsg)) {
      return { ok: false, status: directResp.status, error: directMsg };
    }

    fallbackReason = directMsg;
    console.log(JSON.stringify({ event: 'direct_commit_blocked', status: directResp.status, reason: directMsg.slice(0, 160) }));
    break;
  }

  // 2) Fallback: branch already points to the single atomic commit -> open PR & try quick merge
  const rand = crypto.randomUUID().slice(0, 6);
  const branchName = `${branchPrefix}/${slugHint}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9/_-]/g, '-');
  const createBranchResp = await ghFetch(`/repos/${repo}/git/refs`, env, {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: newCommitSha })
  });
  if (!createBranchResp.ok) {
    return { ok: false, status: createBranchResp.status, error: `Could not create branch (HTTP ${createBranchResp.status}).` };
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

  // Try 3 fast squash-merge checks (max ~4s server wall time) before handing status back to the UI
  let lastChecks: CheckStatusSummary | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
    const res = await trySquashMerge(repo, prJson.number, safeTitle, branchName, newCommitSha, env);
    lastChecks = res.checks;
    if (res.merged) {
      return { ok: true, mode: 'auto-merged', prUrl: prJson.html_url, prNumber: prJson.number, checks: res.checks };
    }
    if (!res.pending) break;
  }

  return {
    ok: true,
    mode: 'pr',
    prUrl: prJson.html_url,
    prNumber: prJson.number,
    checks: lastChecks,
    ...(fallbackReason ? { fallbackReason } : {})
  };
}

function isAllowedPrFileForPrefix(filename: string, headRef: string): boolean {
  if (!filename || filename.includes('..') || filename.includes('\\') || filename.startsWith('/')) return false;
  if (headRef.startsWith('notice/')) {
    return filename.startsWith(`${NOTICES_DIR}/`) && FILENAME_RE.test(filename.slice(NOTICES_DIR.length + 1));
  }
  if (headRef.startsWith('chat-qa/')) {
    return filename === CHAT_CUSTOM_PRESETS_PATH;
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

interface ChatPresetFileEntry {
  id: string;
  type: 'fact';
  topic: string;
  status: 'active';
  shortSummary: string;
  variants: string[];
  keywords: string[];
  synonyms: string[];
  blockerWords: string[];
  sourceUrl: string;
  lastVerified: string;
  expiry: string | null;
  followUps: string[];
  verification: { status: 'user_verified_exception'; checkedAt: string; note: string };
  payload: {
    type: 'fact';
    statementEn: string;
    statementBn: string;
    source: { label: string; url: string; lastVerified: string };
  };
}

interface ApprovedQaManifestEntry {
  id: string;
  lang: 'en' | 'bn';
  topic: string;
  variants: string[];
  answer: string;
  sourceLabel: string;
  sourceUrl: string;
  lastVerified: string;
  expiry: string | null;
}

function todayDhakaIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function slugifyChatId(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'qa'
  );
}

function extractChatKeywords(question: string, topic: string): string[] {
  const words = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !CHAT_STOPWORDS.has(w));
  const out = [...new Set(words)].slice(0, 12);
  if (out.length === 0) out.push(topic || 'general');
  return out;
}

function hasChatQuestionPrivacySignal(text: string): boolean {
  return (
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text) ||
    /(?<!\d)(?:\+?88[\s-]?)?01[3-9](?:[\s-]?\d{4}[\s-]?\d{4}|\d{2}[\s-]?\d{6})(?!\d)/.test(text) ||
    /(?<![A-Za-z0-9])\d{3}[\s-]\d{4}[\s-]\d{3}(?![A-Za-z0-9])/.test(text) ||
    /(?<![A-Za-z0-9])\d{7,10}(?![A-Za-z0-9]|\s*(?:tk|taka|bdt)\b)/i.test(text) ||
    /\b(?:password|passwd|passcode|otp|pin\s*code|api[\s-]*key|secret[\s-]*key|access\s*token)\b/i.test(text)
  );
}

function hasSensitiveAnswerSignal(text: string): boolean {
  return (
    /(?<!\d)(?:\+?88[\s-]?)?01[3-9](?:[\s-]?\d{4}[\s-]?\d{4}|\d{2}[\s-]?\d{6})(?!\d)/.test(text) ||
    /(?<![A-Za-z0-9])\d{3}[\s-]\d{4}[\s-]\d{3}(?![A-Za-z0-9])/.test(text) ||
    /(?<![A-Za-z0-9])\d{7,10}(?![A-Za-z0-9]|\s*(?:tk|taka|bdt)\b)/i.test(text) ||
    /\b(?:password|passwd|passcode|otp|api[\s-]*key|secret[\s-]*key|access\s*token)\b/i.test(text)
  );
}

async function loadChatPresetsFile(
  repo: string,
  branch: string,
  env: Env
): Promise<{ entries: ChatPresetFileEntry[]; sha?: string }> {
  const resp = await ghFetch(
    `/repos/${repo}/contents/${CHAT_CUSTOM_PRESETS_PATH}?ref=${encodeURIComponent(branch)}`,
    env
  );
  if (resp.status === 404) return { entries: [] };
  if (!resp.ok) throw { status: 502, message: `GitHub read failed (HTTP ${resp.status}).` };
  const j = (await resp.json()) as { content?: string; sha?: string };
  const parsed = JSON.parse(base64ToUtf8(j.content || '{"entries":[]}')) as { entries?: unknown };
  const entries = Array.isArray(parsed.entries) ? (parsed.entries as ChatPresetFileEntry[]) : [];
  return { entries, sha: j.sha };
}

function toManifestEntry(entry: ChatPresetFileEntry): ApprovedQaManifestEntry {
  return {
    id: entry.id,
    lang: entry.id.startsWith('cms-auto-bn-') ? 'bn' : 'en',
    topic: entry.topic || 'general',
    variants: Array.isArray(entry.variants) ? entry.variants : [],
    answer: entry.payload?.statementEn || entry.payload?.statementBn || entry.shortSummary || '',
    sourceLabel: entry.payload?.source?.label || 'NSU Official Info',
    sourceUrl: entry.sourceUrl || entry.payload?.source?.url || '',
    lastVerified: entry.lastVerified || todayDhakaIso(),
    expiry: entry.expiry ?? null
  };
}

async function syncApprovedManifest(kv: MinimalAdminKV, entries: ChatPresetFileEntry[]): Promise<void> {
  const manifest = {
    v: 1,
    updatedAt: new Date().toISOString(),
    entries: entries.slice(-MAX_APPROVED_MANIFEST_ENTRIES).map(toManifestEntry)
  };
  await kv.put(APPROVED_MANIFEST_KEY, JSON.stringify(manifest));
}

async function computeQlogKeyForCleanup(rawQuestion: string): Promise<string> {
  const norm = rawQuestion
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`v1|${norm}`)
  );
  const hex = [...new Uint8Array(digest).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${QLOG_PREFIX}${hex}`;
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
        {
          email: userEmail,
          name: user.name,
          canNotices: user.canNotices,
          isMainAdmin: user.isMainAdmin,
          chapters: user.chapters
        },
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
          const pr = await commitOrOpenPr(
            repo, branch, 'notice', 'notice', filename.replace(/\.md$/i, '').slice(0, 40), commitMsg,
            [{ action: 'put', repoPath: `${NOTICES_DIR}/${filename}`, contentB64, sha, createOnly: !sha }],
            env
          );
          console.log(JSON.stringify({ event: 'notice_put', actor: user.emailHash, filename, ok: pr.ok, mode: pr.ok ? pr.mode : 'error', reused: pr.ok ? Boolean(pr.reused) : false }));
          if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
          return jsonResponse({
            ok: true,
            mode: pr.mode,
            filename,
            ...(pr.commitUrl ? { commitUrl: pr.commitUrl } : {}),
            ...(pr.prUrl ? { prUrl: pr.prUrl, prNumber: pr.prNumber } : {}),
            ...(pr.reused ? { reused: true } : {}),
            ...(pr.checks ? { checks: pr.checks } : {}),
            ...(pr.fallbackReason ? { fallbackReason: pr.fallbackReason } : {})
          }, 200, origin, env);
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
          const pr = await commitOrOpenPr(
            repo, branch, 'notice', 'notice', filename.replace(/\.md$/i, '').slice(0, 40), delMsg,
            [{ action: 'delete', repoPath: `${NOTICES_DIR}/${filename}`, sha }],
            env
          );
          console.log(JSON.stringify({ event: 'notice_delete', actor: user.emailHash, filename, ok: pr.ok, mode: pr.ok ? pr.mode : 'error', reused: pr.ok ? Boolean(pr.reused) : false }));
          if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
          return jsonResponse({
            ok: true,
            mode: pr.mode,
            filename,
            ...(pr.commitUrl ? { commitUrl: pr.commitUrl } : {}),
            ...(pr.prUrl ? { prUrl: pr.prUrl, prNumber: pr.prNumber } : {}),
            ...(pr.reused ? { reused: true } : {}),
            ...(pr.checks ? { checks: pr.checks } : {}),
            ...(pr.fallbackReason ? { fallbackReason: pr.fallbackReason } : {})
          }, 200, origin, env);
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
          if (!evResp.ok && evResp.status !== 404) {
            return jsonResponse({ error: `Could not read existing event from GitHub (HTTP ${evResp.status}). Please retry.` }, 502, origin, env);
          }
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
          let bytes: Uint8Array;
          try { bytes = base64ToUint8Array(payload.posterBase64); } catch { return jsonResponse({ error: 'Invalid poster image data.' }, 400, origin, env); }
          const webpCheck = validateWebpBytes(bytes);
          if (!webpCheck.ok) {
            return jsonResponse({ error: webpCheck.reason }, 400, origin, env);
          }
          posterPath = `/media/events/${chapter}/${requestedPosterName}`;
          ops.push({ action: 'put', repoPath: `${MEDIA_EVENTS_DIR}/${chapter}/${requestedPosterName}`, contentB64: payload.posterBase64.replace(/\s+/g, ''), createOnly: !sha });
        }

        const prefix = `/media/events/${chapter}/`;
        if (!posterPath.startsWith(prefix) || !POSTER_RE.test(posterPath.slice(prefix.length))) {
          return jsonResponse({ error: 'Please upload a valid poster image for this chapter.' }, 400, origin, env);
        }

        const md = buildEventMarkdown(
          { title, startAt, endAt: endAt || '', venue, registrationUrl: regUrl, registrationDeadline: registrationDeadline || '', fee, audience, semesterTag, posterAlt, summary, body: bodyText },
          chapter,
          posterPath
        );
        ops.push({ action: 'put', repoPath: `${EVENTS_DIR}/${chapter}/${filename}`, contentB64: utf8ToBase64(md), sha, createOnly: !sha });

        const commitMsg = `${sha ? 'Update' : 'Add'} ${chapter.toUpperCase()} event: ${title}`;
        const pr = await commitOrOpenPr(repo, branch, chapter, `event-${chapter}`, filename.replace(/\.md$/i, '').slice(0, 32), commitMsg, ops, env);
        console.log(JSON.stringify({ event: 'event_put', actor: user.emailHash, chapter, filename, ok: pr.ok, mode: pr.ok ? pr.mode : 'error', reused: pr.ok ? Boolean(pr.reused) : false }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse({
          ok: true,
          mode: pr.mode,
          chapter,
          filename,
          ...(pr.commitUrl ? { commitUrl: pr.commitUrl } : {}),
          ...(pr.prUrl ? { prUrl: pr.prUrl, prNumber: pr.prNumber } : {}),
          ...(pr.reused ? { reused: true } : {}),
          ...(pr.checks ? { checks: pr.checks } : {}),
          ...(pr.fallbackReason ? { fallbackReason: pr.fallbackReason } : {})
        }, 200, origin, env);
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
        if (!evResp.ok && evResp.status !== 404) {
          return jsonResponse({ error: `Could not inspect existing event poster on GitHub (HTTP ${evResp.status}). Please retry so the poster is not orphaned.` }, 502, origin, env);
        }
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
        const pr = await commitOrOpenPr(repo, branch, chapter, `event-${chapter}`, filename.replace(/\.md$/i, '').slice(0, 32), delMsg, ops, env);
        console.log(JSON.stringify({ event: 'event_delete', actor: user.emailHash, chapter, filename, ok: pr.ok, mode: pr.ok ? pr.mode : 'error', reused: pr.ok ? Boolean(pr.reused) : false }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse({
          ok: true,
          mode: pr.mode,
          chapter,
          filename,
          ...(pr.commitUrl ? { commitUrl: pr.commitUrl } : {}),
          ...(pr.prUrl ? { prUrl: pr.prUrl, prNumber: pr.prNumber } : {}),
          ...(pr.reused ? { reused: true } : {}),
          ...(pr.checks ? { checks: pr.checks } : {}),
          ...(pr.fallbackReason ? { fallbackReason: pr.fallbackReason } : {})
        }, 200, origin, env);
      }
    }

    // -------------------- CHAT Q&A APPROVAL ROUTES (strictly 4 main-admin emails in ALLOWED_EMAILS) --------------------
    if (url.pathname === '/chat-qa' || url.pathname.startsWith('/chat-qa/')) {
      if (!user.isMainAdmin) {
        console.log(JSON.stringify({ event: 'chat_qa_forbidden', actor: user.emailHash }));
        return jsonResponse({ error: 'Only main admins can access Chat Q&A auto-add.' }, 403, origin, env);
      }

      if (request.method === 'GET' && url.pathname === '/chat-qa') {
        const pending: Array<{
          key: string;
          question: string;
          answer: string;
          lang: 'en' | 'bn';
          expiryKind: 'short' | 'evergreen';
          count: number;
          cachedAt: string;
          expiresAt: string | null;
          model: string;
        }> = [];
        let partialError = '';

        if (env.CHAT_CACHE_KV) {
          try {
            const listed = await env.CHAT_CACHE_KV.list({ prefix: CHAT_CANDIDATE_PREFIX, limit: 100 });
            const today = todayDhakaIso();
            const raws = await Promise.all(
              listed.keys.map(async (k) => ({ key: k.name, val: await env.CHAT_CACHE_KV!.get(k.name) }))
            );
            for (const row of raws) {
              if (!row.val || !CHAT_CANDIDATE_KEY_RE.test(row.key)) continue;
              let rec: Record<string, unknown>;
              try {
                rec = JSON.parse(row.val) as Record<string, unknown>;
              } catch {
                continue;
              }
              if (rec.v !== 1 || rec.status !== 'cached') continue;
              const q = typeof rec.question === 'string' ? rec.question.trim() : '';
              const ans = typeof rec.reply === 'string' ? rec.reply.trim() : '';
              const exp = typeof rec.expiresAt === 'string' ? rec.expiresAt : null;
              if (!q || !ans) continue;
              if (exp && today > exp) continue;
              pending.push({
                key: row.key,
                question: q,
                answer: ans,
                lang: rec.lang === 'bn' ? 'bn' : 'en',
                expiryKind: rec.expiryKind === 'evergreen' ? 'evergreen' : 'short',
                count: typeof rec.count === 'number' ? rec.count : 2,
                cachedAt: typeof rec.cachedAt === 'string' ? rec.cachedAt : '',
                expiresAt: exp,
                model: typeof rec.model === 'string' ? rec.model : ''
              });
            }
            pending.sort((a, b) => b.cachedAt.localeCompare(a.cachedAt));
          } catch {
            partialError = 'Could not read pending Chat Q&A cache from Cloudflare KV.';
          }
        } else {
          partialError = 'CHAT_CACHE_KV is not bound to this Worker yet.';
        }

        let approved: ChatPresetFileEntry[] = [];
        try {
          const fileData = await loadChatPresetsFile(repo, branch, env);
          approved = fileData.entries;
        } catch {
          partialError = partialError
            ? `${partialError} Could not load approved Q&A file from GitHub.`
            : 'Could not load approved Q&A file from GitHub.';
        }

        return jsonResponse(
          {
            cacheEnabled: Boolean(env.CHAT_CACHE_KV),
            pending,
            approved,
            ...(partialError ? { partialError } : {})
          },
          200,
          origin,
          env
        );
      }

      if (request.method === 'POST' && url.pathname === '/chat-qa/approve') {
        let payload: Record<string, unknown>;
        try {
          payload = await readJsonWithLimit(request, MAX_SMALL_BODY_BYTES);
        } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
        }

        const candidateKey = typeof payload.candidateKey === 'string' ? payload.candidateKey.trim() : '';
        if (candidateKey && !CHAT_CANDIDATE_KEY_RE.test(candidateKey)) {
          return jsonResponse({ error: 'Invalid candidate cache key.' }, 400, origin, env);
        }
        const inboxKey = typeof payload.inboxKey === 'string' ? payload.inboxKey.trim() : '';
        if (inboxKey && !QLOG_KEY_RE.test(inboxKey)) {
          return jsonResponse({ error: 'Invalid All Questions inbox key.' }, 400, origin, env);
        }
        const question = cleanSingleLine(String(payload.question || ''), 261);
        const answer = String(payload.answer || '').replace(/\r\n/g, '\n').trim();
        const lang: 'en' | 'bn' = payload.lang === 'bn' ? 'bn' : 'en';
        const topic = String(payload.topic || 'general').trim().toLowerCase();
        const sourceUrl = String(payload.sourceUrl || '').trim();
        const sourceLabel = cleanSingleLine(String(payload.sourceLabel || 'NSU Official Info'), 101);
        const rawExpiry = payload.expiry === null || payload.expiry === '' || payload.expiry === undefined
          ? null
          : String(payload.expiry).trim();
        const rawExtras = Array.isArray(payload.extraVariants) ? payload.extraVariants : [];

        if (question.length < 5 || question.length > 260) {
          return jsonResponse({ error: 'Question must be 5–260 characters.' }, 400, origin, env);
        }
        if (answer.length < 10 || answer.length > 1800) {
          return jsonResponse({ error: 'Answer must be 10–1800 characters.' }, 400, origin, env);
        }
        if (/[\u0900-\u097F\u0980-\u09FF]/.test(question) || /[\u0900-\u097F\u0980-\u09FF]/.test(answer)) {
          return jsonResponse({ error: 'Use English or Romanized Banglish only (no Bengali/Devanagari script).' }, 400, origin, env);
        }
        if (/\bSTATUS\s*:/i.test(answer)) {
          return jsonResponse({ error: 'Remove internal "STATUS:" labels from the answer.' }, 400, origin, env);
        }
        if (hasChatQuestionPrivacySignal(question)) {
          return jsonResponse({ error: 'Question looks like it contains personal info (ID, email, phone, or password).' }, 400, origin, env);
        }
        if (hasSensitiveAnswerSignal(answer)) {
          return jsonResponse({ error: 'Answer looks like it contains a phone number, student ID, or password.' }, 400, origin, env);
        }
        if (!ALLOWED_CHAT_TOPICS.includes(topic)) {
          return jsonResponse({ error: 'Invalid topic.' }, 400, origin, env);
        }
        if (sourceLabel.length < 2 || sourceLabel.length > 100) {
          return jsonResponse({ error: 'Source Label must be 2–100 characters.' }, 400, origin, env);
        }
        if (!isAllowedUrl(sourceUrl, ALLOWED_CHAT_DOMAINS) || isBannedChatSourceUrl(sourceUrl)) {
          return jsonResponse(
            { error: 'Source URL must be an allowlisted https:// page (not a generic login root or announcement listing).' },
            400,
            origin,
            env
          );
        }
        if (rawExpiry !== null && !isValidIsoDate(rawExpiry)) {
          return jsonResponse({ error: 'Expiry must be blank (evergreen) or a valid YYYY-MM-DD date.' }, 400, origin, env);
        }

        const safeErr =
          validateSafeText(question, 'Question', ALLOWED_CHAT_DOMAINS) ||
          validateSafeText(sourceLabel, 'Source Label', ALLOWED_CHAT_DOMAINS) ||
          validateSafeText(answer, 'Answer', ALLOWED_CHAT_DOMAINS);
        if (safeErr) return jsonResponse({ error: safeErr }, 400, origin, env);

        const nonEmptyExtras = rawExtras
          .map((x) => String(x || '').replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim())
          .filter(Boolean);
        if (nonEmptyExtras.length > 10) {
          return jsonResponse({ error: 'Please keep extra question wordings to at most 10 lines.' }, 400, origin, env);
        }

        const variants: string[] = [];
        const seenNorm = new Set<string>();
        for (const rawV of [question, ...nonEmptyExtras]) {
          if (rawV.length > 260) {
            return jsonResponse({ error: 'Each extra question wording must be under 260 characters.' }, 400, origin, env);
          }
          const v = cleanSingleLine(rawV, 260);
          if (v.length < 4) continue;
          if (/[\u0900-\u097F\u0980-\u09FF]/.test(v) || hasChatQuestionPrivacySignal(v)) {
            return jsonResponse({ error: 'Extra wording variant contains disallowed script or personal info.' }, 400, origin, env);
          }
          const vErr = validateSafeText(v, 'Variant', ALLOWED_CHAT_DOMAINS);
          if (vErr) return jsonResponse({ error: vErr }, 400, origin, env);
          const normKey = normalizeChatVariantKey(v);
          if (!normKey) continue;
          if (!seenNorm.has(normKey)) {
            seenNorm.add(normKey);
            variants.push(v);
          }
        }
        if (variants.length === 0) {
          return jsonResponse({ error: 'At least one valid question wording is required.' }, 400, origin, env);
        }

        let currentFile: { entries: ChatPresetFileEntry[]; sha?: string };
        try {
          currentFile = await loadChatPresetsFile(repo, branch, env);
        } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Could not read existing presets file.' }, err.status || 502, origin, env);
        }

        for (const existing of currentFile.entries) {
          for (const ev of existing.variants || []) {
            const existingKey = normalizeChatVariantKey(String(ev));
            if (existingKey && seenNorm.has(existingKey)) {
              return jsonResponse({ error: `Duplicate question already approved under "${existing.id}".` }, 409, origin, env);
            }
          }
        }

        const today = todayDhakaIso();
        const randHex = crypto.randomUUID().replace(/-/g, '').slice(0, 6);
        const id = `cms-auto-${lang}-${slugifyChatId(question)}-${randHex}`;
        const newEntry: ChatPresetFileEntry = {
          id,
          type: 'fact',
          topic,
          status: 'active',
          shortSummary: cleanSingleLine(answer, 140),
          variants,
          keywords: extractChatKeywords(question, topic),
          synonyms: [],
          blockerWords: [],
          sourceUrl,
          lastVerified: today,
          expiry: rawExpiry,
          followUps: [],
          verification: {
            status: 'user_verified_exception',
            checkedAt: today,
            note: 'Approved by main admin via NSUEEE Admin Dashboard.'
          },
          payload: {
            type: 'fact',
            statementEn: answer,
            statementBn: answer,
            source: {
              label: sourceLabel,
              url: sourceUrl,
              lastVerified: today
            }
          }
        };

        const updatedEntries = [...currentFile.entries, newEntry];
        const contentB64 = utf8ToBase64(`${JSON.stringify({ entries: updatedEntries }, null, 2)}\n`);
        const commitMsg = `Approve chatbot Q&A: ${cleanSingleLine(question, 72)}`;
        const pr = await commitOrOpenPr(
          repo,
          branch,
          'chat-qa',
          'chat-qa',
          id.slice(0, 32),
          commitMsg,
          [{ action: 'put', repoPath: CHAT_CUSTOM_PRESETS_PATH, contentB64, sha: currentFile.sha }],
          env
        );

        let kvSynced = false;
        if (pr.ok && (pr.mode === 'direct-commit' || pr.mode === 'auto-merged') && env.CHAT_CACHE_KV) {
          try {
            await syncApprovedManifest(env.CHAT_CACHE_KV, updatedEntries);
            const cleanupKeys = new Set<string>();
            if (candidateKey) cleanupKeys.add(candidateKey);
            if (inboxKey) cleanupKeys.add(inboxKey);
            // Also clear any matching All Questions entry when approving from Chat Q&A or manual form.
            cleanupKeys.add(await computeQlogKeyForCleanup(question));
            for (const k of cleanupKeys) {
              await env.CHAT_CACHE_KV.delete(k);
            }
            kvSynced = true;
          } catch {
            console.log(JSON.stringify({ event: 'chat_qa_kv_sync_error', id }));
          }
        }

        console.log(
          JSON.stringify({
            event: 'chat_qa_approve',
            actor: user.emailHash,
            id,
            ok: pr.ok,
            mode: pr.ok ? pr.mode : 'error',
            kvSynced
          })
        );
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse(
          {
            ok: true,
            mode: pr.mode,
            id,
            kvSynced,
            entry: newEntry,
            ...(pr.commitUrl ? { commitUrl: pr.commitUrl } : {}),
            ...(pr.prUrl ? { prUrl: pr.prUrl, prNumber: pr.prNumber } : {}),
            ...(pr.checks ? { checks: pr.checks } : {})
          },
          200,
          origin,
          env
        );
      }

      if (request.method === 'DELETE' && url.pathname === '/chat-qa/pending') {
        if (!env.CHAT_CACHE_KV) {
          return jsonResponse({ error: 'CHAT_CACHE_KV is not configured.' }, 503, origin, env);
        }
        let payload: { key?: unknown };
        try {
          payload = await readJsonWithLimit(request, MAX_SMALL_BODY_BYTES);
        } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
        }
        const key = typeof payload.key === 'string' ? payload.key.trim() : '';
        if (!CHAT_CANDIDATE_KEY_RE.test(key)) {
          return jsonResponse({ error: 'Invalid pending cache key.' }, 400, origin, env);
        }
        await env.CHAT_CACHE_KV.delete(key);
        console.log(JSON.stringify({ event: 'chat_qa_dismiss', actor: user.emailHash }));
        return jsonResponse({ ok: true }, 200, origin, env);
      }

      const approvedDelMatch = url.pathname.match(/^\/chat-qa\/approved\/([^/]+)$/);
      if (request.method === 'DELETE' && approvedDelMatch) {
        let entryId: string;
        try {
          entryId = decodeURIComponent(approvedDelMatch[1]);
        } catch {
          return jsonResponse({ error: 'Invalid Q&A id.' }, 400, origin, env);
        }
        if (!CHAT_ID_RE.test(entryId)) {
          return jsonResponse({ error: 'Invalid Q&A id.' }, 400, origin, env);
        }
        let currentFile: { entries: ChatPresetFileEntry[]; sha?: string };
        try {
          currentFile = await loadChatPresetsFile(repo, branch, env);
        } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Could not read presets file.' }, err.status || 502, origin, env);
        }
        const remaining = currentFile.entries.filter((e) => e.id !== entryId);
        if (remaining.length === currentFile.entries.length) {
          return jsonResponse({ error: 'Approved Q&A not found (it may already be deleted).' }, 404, origin, env);
        }
        const contentB64 = utf8ToBase64(`${JSON.stringify({ entries: remaining }, null, 2)}\n`);
        const pr = await commitOrOpenPr(
          repo,
          branch,
          'chat-qa',
          'chat-qa',
          entryId.slice(0, 32),
          `Delete chatbot Q&A: ${entryId}`,
          [{ action: 'put', repoPath: CHAT_CUSTOM_PRESETS_PATH, contentB64, sha: currentFile.sha }],
          env
        );
        let kvSynced = false;
        if (pr.ok && (pr.mode === 'direct-commit' || pr.mode === 'auto-merged') && env.CHAT_CACHE_KV) {
          try {
            await syncApprovedManifest(env.CHAT_CACHE_KV, remaining);
            kvSynced = true;
          } catch {
            console.log(JSON.stringify({ event: 'chat_qa_kv_sync_error', id: entryId }));
          }
        }
        console.log(JSON.stringify({ event: 'chat_qa_delete', actor: user.emailHash, id: entryId, ok: pr.ok, kvSynced }));
        if (!pr.ok) return jsonResponse({ error: pr.error }, pr.status, origin, env);
        return jsonResponse(
          {
            ok: true,
            mode: pr.mode,
            id: entryId,
            kvSynced,
            ...(pr.commitUrl ? { commitUrl: pr.commitUrl } : {}),
            ...(pr.prUrl ? { prUrl: pr.prUrl, prNumber: pr.prNumber } : {}),
            ...(pr.checks ? { checks: pr.checks } : {})
          },
          200,
          origin,
          env
        );
      }

      return jsonResponse({ error: 'Not found' }, 404, origin, env);
    }

    // -------------------- ALL QUESTIONS INBOX ROUTES (strictly 4 main-admin emails in ALLOWED_EMAILS) --------------------
    if (url.pathname === '/all-questions') {
      if (!user.isMainAdmin) {
        console.log(JSON.stringify({ event: 'all_questions_forbidden', actor: user.emailHash }));
        return jsonResponse({ error: 'Only main admins can access All Questions.' }, 403, origin, env);
      }

      if (request.method === 'GET') {
        const items: Array<{
          key: string;
          question: string;
          aiReply: string;
          reason: string;
          lang: 'en' | 'bn';
          hasHistory: boolean;
          count: number;
          firstSeenAt: string;
          lastSeenAt: string;
          expiresAt: string | null;
          model: string;
          flags: string[];
        }> = [];
        let partialError = '';

        if (env.CHAT_CACHE_KV) {
          try {
            const listed = await env.CHAT_CACHE_KV.list({ prefix: QLOG_PREFIX, limit: 100 });
            const today = todayDhakaIso();
            const raws = await Promise.all(
              listed.keys.map(async (k) => ({ key: k.name, val: await env.CHAT_CACHE_KV!.get(k.name) }))
            );
            for (const row of raws) {
              if (!row.val || !QLOG_KEY_RE.test(row.key)) continue;
              let rec: Record<string, unknown>;
              try {
                rec = JSON.parse(row.val) as Record<string, unknown>;
              } catch {
                continue;
              }
              if (rec.v !== 1) continue;
              const q = typeof rec.question === 'string' ? rec.question.trim() : '';
              const exp = typeof rec.expiresAt === 'string' ? rec.expiresAt : null;
              if (!q) continue;
              if (exp && today > exp) continue;
              const rawReason = typeof rec.reason === 'string' ? rec.reason : 'new_question';
              const reason = ['ai_failed', 'no_info', 'flagged_reply', 'clarify', 'new_question'].includes(rawReason)
                ? rawReason
                : 'new_question';
              items.push({
                key: row.key,
                question: q,
                aiReply: typeof rec.aiReply === 'string' ? rec.aiReply : '',
                reason,
                lang: rec.lang === 'bn' ? 'bn' : 'en',
                hasHistory: rec.hasHistory === true,
                count: typeof rec.count === 'number' ? rec.count : 1,
                firstSeenAt: typeof rec.firstSeenAt === 'string' ? rec.firstSeenAt : '',
                lastSeenAt: typeof rec.lastSeenAt === 'string' ? rec.lastSeenAt : '',
                expiresAt: exp,
                model: typeof rec.model === 'string' ? rec.model : '',
                flags: Array.isArray(rec.flags) ? rec.flags.filter((f): f is string => typeof f === 'string') : []
              });
            }
            items.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
          } catch {
            partialError = 'Could not read All Questions log from Cloudflare KV.';
          }
        } else {
          partialError = 'CHAT_CACHE_KV is not bound to this Worker yet.';
        }

        return jsonResponse(
          {
            cacheEnabled: Boolean(env.CHAT_CACHE_KV),
            items,
            ...(partialError ? { partialError } : {})
          },
          200,
          origin,
          env
        );
      }

      if (request.method === 'DELETE') {
        if (!env.CHAT_CACHE_KV) {
          return jsonResponse({ error: 'CHAT_CACHE_KV is not configured.' }, 503, origin, env);
        }
        let payload: { key?: unknown };
        try {
          payload = await readJsonWithLimit(request, MAX_SMALL_BODY_BYTES);
        } catch (e: unknown) {
          const err = e as { status?: number; message?: string };
          return jsonResponse({ error: err.message || 'Invalid JSON body.' }, err.status || 400, origin, env);
        }
        const key = typeof payload.key === 'string' ? payload.key.trim() : '';
        if (!QLOG_KEY_RE.test(key)) {
          return jsonResponse({ error: 'Invalid question log key.' }, 400, origin, env);
        }
        await env.CHAT_CACHE_KV.delete(key);
        console.log(JSON.stringify({ event: 'all_questions_dismiss', actor: user.emailHash }));
        return jsonResponse({ ok: true }, 200, origin, env);
      }

      return jsonResponse({ error: 'Method not allowed' }, 405, origin, env);
    }

    // List pending dashboard-created PRs visible to this user's role (strictly filtered)
    if (request.method === 'GET' && url.pathname === '/pending-prs') {
      const listResp = await ghFetch(`/repos/${repo}/pulls?state=open&base=${encodeURIComponent(branch)}&per_page=30`, env);
      if (!listResp.ok) {
        return jsonResponse({ error: `Could not list pending PRs (HTTP ${listResp.status}).` }, 502, origin, env);
      }
      const rawPrs = await listResp.json().catch(() => null);
      if (!Array.isArray(rawPrs)) return jsonResponse({ prs: [] }, 200, origin, env);

      const visible = (rawPrs as Array<{
        number?: number;
        title?: string;
        html_url?: string;
        created_at?: string;
        updated_at?: string;
        head?: { ref?: string; sha?: string; repo?: { full_name?: string } };
      }>)
        .map((p) => {
          const headRef = p.head?.ref || '';
          const headRepo = p.head?.repo?.full_name || '';
          if (headRepo.toLowerCase() !== repo.toLowerCase()) return null;
          let scope: 'notice' | 'chat-qa' | ChapterSlug | null = null;
          if (headRef.startsWith('notice/') && user.canNotices) scope = 'notice';
          else if (headRef.startsWith('chat-qa/') && user.isMainAdmin) scope = 'chat-qa';
          else if (headRef.startsWith('event-')) {
            const ch = EVENT_CHAPTERS.find((c) => headRef.startsWith(`event-${c}/`));
            if (ch && user.chapters.includes(ch)) scope = ch;
          }
          if (!scope || typeof p.number !== 'number' || typeof p.html_url !== 'string') return null;
          return {
            number: p.number,
            title: String(p.title || ''),
            headRef,
            headSha: String(p.head?.sha || ''),
            url: p.html_url,
            createdAt: String(p.created_at || ''),
            updatedAt: String(p.updated_at || ''),
            scope
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .slice(0, 8);

      const prs: OpenPrSummary[] = await Promise.all(
        visible.map(async (p) => ({
          ...p,
          checks: await getPrCheckStatus(repo, p.headSha, env)
        }))
      );
      return jsonResponse({ prs }, 200, origin, env);
    }

    // Authenticated auto-merge poll / close PR endpoint (strictly validates repo, base branch, role, and changed files!)
    const mergeMatch = url.pathname.match(/^\/merge-pr\/(\d+)$/);
    if ((request.method === 'POST' || request.method === 'DELETE') && mergeMatch) {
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
        head?: { ref?: string; sha?: string; repo?: { full_name?: string } };
      };

      const headRef = prData.head?.ref || '';
      const headSha = prData.head?.sha || '';
      const headRepo = prData.head?.repo?.full_name || '';
      const baseRef = prData.base?.ref || '';

      // Block fork PRs and PRs targeting anything other than the configured base branch
      if (headRepo.toLowerCase() !== repo.toLowerCase() || baseRef !== branch) {
        return jsonResponse({ error: 'Forbidden PR origin or target branch.' }, 403, origin, env);
      }

      if (headRef.startsWith('notice/')) {
        if (!user.canNotices) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else if (headRef.startsWith('chat-qa/')) {
        if (!user.isMainAdmin) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else if (headRef.startsWith('event-')) {
        const ch = EVENT_CHAPTERS.find((c) => headRef.startsWith(`event-${c}/`));
        if (!ch || !user.chapters.includes(ch)) return jsonResponse({ error: 'Forbidden' }, 403, origin, env);
      } else {
        return jsonResponse({ error: 'Only dashboard-created PRs can be managed here.' }, 403, origin, env);
      }

      if (prData.merged) {
        await deleteTempBranch(repo, headRef, env);
        return jsonResponse({ merged: true, pending: false, closed: false }, 200, origin, env);
      }
      if (prData.state !== 'open') {
        if (request.method === 'DELETE') {
          await deleteTempBranch(repo, headRef, env);
          return jsonResponse({ closed: true }, 200, origin, env);
        }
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

      if (request.method === 'DELETE') {
        const closeResp = await ghFetch(`/repos/${repo}/pulls/${prNumber}`, env, {
          method: 'PATCH',
          body: JSON.stringify({ state: 'closed' })
        });
        if (!closeResp.ok) {
          return jsonResponse({ error: `Could not close PR #${prNumber} (HTTP ${closeResp.status}).` }, closeResp.status, origin, env);
        }
        await deleteTempBranch(repo, headRef, env);
        console.log(JSON.stringify({ event: 'pr_closed', actor: user.emailHash, prNumber }));
        return jsonResponse({ closed: true, prNumber }, 200, origin, env);
      }

      const res = await trySquashMerge(repo, prNumber, prData.title, headRef, headSha, env);
      if (res.merged && headRef.startsWith('chat-qa/') && env.CHAT_CACHE_KV) {
        try {
          const synced = await loadChatPresetsFile(repo, branch, env);
          await syncApprovedManifest(env.CHAT_CACHE_KV, synced.entries);
        } catch {
          console.log(JSON.stringify({ event: 'chat_qa_merge_kv_sync_error', prNumber }));
        }
      }
      return jsonResponse(res, 200, origin, env);
    }

    return jsonResponse({ error: 'Not found' }, 404, origin, env);
  }
};
