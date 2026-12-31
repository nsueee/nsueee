interface MinimalKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{ keys: Array<{ name: string }> }>;
}

interface Env {
  RESOURCES_KV: MinimalKV;
  ALLOWED_ORIGINS: string;
  ALLOWED_EMAIL_DOMAIN: string;
  MAX_FILE_SIZE_BYTES: string;
  // Set privately with `npx wrangler secret put <NAME>` (never commit secrets or emails!)
  GOOGLE_CLIENT_ID: string;
  GDRIVE_CLIENT_ID: string;
  GDRIVE_CLIENT_SECRET: string;
  GDRIVE_REFRESH_TOKEN: string;
  GDRIVE_ROOT_FOLDER_ID: string;
  RESOURCES_ADMIN_EMAILS?: string;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
  kty?: string;
}

interface VerifiedUser {
  email: string;
  name: string;
}

interface StoredFaculty {
  key: string;
  name: string;
  courseCode: string;
  createdAt: string;
  createdByHash: string;
  createdByEmail?: string;
  createdByName?: string;
}

interface StoredFile {
  id: string;
  driveFileId: string;
  name: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  uploadedByLabel: string;
  uploadedByEmail?: string;
  uploadedByName?: string;
  downloadUrl: string;
  viewUrl: string;
}

const VALID_FOLDERS = new Set([
  'slides',
  'assignments',
  'questions-quiz',
  'questions-mid',
  'questions-final',
  'lab-reports',
  'simulation',
  'research-project'
]);

const FACULTY_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,23}$/;
const COURSE_CODE_RE = /^EEE\s+\d{3}[A-Z]?$/;
const MIME_TYPE_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,60}$/i;
const MAX_FACULTIES_PER_COURSE = 200;
const MAX_FILES_PER_FOLDER = 200;
const MAX_FILENAME_LEN = 120;
const JWKS_MIN_REFRESH_MS = 60 * 1000;
const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.vbs', '.js', '.mjs',
  '.cjs', '.html', '.htm', '.xhtml', '.svg', '.scr', '.dll', '.com', '.jar',
  '.hta', '.reg', '.lnk', '.pif', '.php', '.asp', '.aspx'
]);

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;
let jwksLastFetchedAt = 0;
let cachedDriveToken: { token: string; expiresAt: number } | null = null;
const SUMMARY_CACHE_KEY = 'cache:courses-summary:v1';
const SUMMARY_MEMORY_TTL_MS = 60 * 1000;
let cachedSummary: { courses: Array<{ courseCode: string; facultyCount: number; fileCount: number }>; expiresAt: number } | null = null;

function safeParseArray<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function safeDecode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function sanitizeFilename(raw: string): string {
  // Strip control chars, CRLF, path separators, quotes, and leading/trailing dots/spaces
  const cleaned = raw
    .replace(/[\r\n\t\0-\x1f\x7f]/g, ' ')
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[.\s]+$/, '')
    .slice(0, MAX_FILENAME_LEN)
    .replace(/[.\s]+$/, '')
    .trim();
  return cleaned || 'resource-file';
}

function isBlockedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return false;
  return BLOCKED_EXTENSIONS.has(lower.slice(dotIdx));
}

function sanitizeMimeType(raw: string): string {
  const trimmed = (raw || '').trim();
  return MIME_TYPE_RE.test(trimmed) ? trimmed : 'application/octet-stream';
}

function normalizeKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

function cleanDisplay(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function normalizeCourseCode(raw: string): string | null {
  const decoded = safeDecode(raw);
  if (decoded === null) return null;
  const cleaned = decoded.trim().replace(/\s+/g, ' ').toUpperCase();
  return COURSE_CODE_RE.test(cleaned) ? cleaned : null;
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const rawOrigin = req.headers.get('Origin') || '';
  const normOrigin = rawOrigin.trim().replace(/\/+$/, '').toLowerCase();
  const allowed = new Set(
    (env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
      .filter(Boolean)
  );
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    Vary: 'Origin'
  };
  if (rawOrigin && allowed.has(normOrigin)) {
    headers['Access-Control-Allow-Origin'] = rawOrigin;
  }
  return headers;
}

function json(data: unknown, status: number, req: Request, env: Env, cacheControl = 'no-store'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      ...corsHeaders(req, env)
    }
  });
}

function decodeBase64Url(input: string): Uint8Array {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=');
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function getGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now < cachedJwks.expiresAt) return cachedJwks.keys;
  if (forceRefresh && now - jwksLastFetchedAt < JWKS_MIN_REFRESH_MS && cachedJwks) {
    return cachedJwks.keys;
  }
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new Error('Unable to fetch Google signing keys.');
  const data = (await res.json()) as { keys: GoogleJwk[] };
  jwksLastFetchedAt = now;
  cachedJwks = { keys: Array.isArray(data.keys) ? data.keys : [], expiresAt: now + 60 * 60 * 1000 };
  return cachedJwks.keys;
}

async function verifyGoogleUser(
  req: Request,
  env: Env
): Promise<(VerifiedUser & { hd: string }) | null> {
  const auth = req.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  if (!match) return null;
  const token = match[1].trim();
  if (token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as {
      kid?: string;
      alg?: string;
    };
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as {
      iss?: string;
      aud?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
      hd?: string;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') return null;
    if (payload.aud !== env.GOOGLE_CLIENT_ID) return null;
    const nowSec = Date.now() / 1000;
    if (typeof payload.exp !== 'number' || nowSec >= payload.exp) return null;
    const nbf = (payload as { nbf?: unknown }).nbf;
    if (typeof nbf === 'number' && nowSec + 30 < nbf) return null;
    if (payload.email_verified !== true || typeof payload.email !== 'string') return null;

    const email = payload.email.trim().toLowerCase();
    if (!email || !email.includes('@')) return null;

    let jwk = (await getGoogleJwks(false)).find((k) => k.kid === header.kid);
    if (!jwk) {
      jwk = (await getGoogleJwks(true)).find((k) => k.kid === header.kid);
    }
    if (!jwk || jwk.kty !== 'RSA' || (jwk.alg && jwk.alg !== 'RS256') || (jwk.use && jwk.use !== 'sig')) {
      return null;
    }

    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const dataBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sigBytes = decodeBase64Url(parts[2]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sigBytes, dataBytes);
    if (!valid) return null;

    return {
      email,
      hd: (payload.hd || '').trim().toLowerCase(),
      name: (payload.name || 'NSU Student').trim()
    };
  } catch {
    return null;
  }
}

async function verifyNsuUser(req: Request, env: Env): Promise<VerifiedUser | null> {
  const user = await verifyGoogleUser(req, env);
  if (!user) return null;
  const allowedDomain = (env.ALLOWED_EMAIL_DOMAIN || 'northsouth.edu').toLowerCase();
  if (!user.email.endsWith(`@${allowedDomain}`) || user.hd !== allowedDomain) return null;
  return { email: user.email, name: user.name };
}

async function verifyResourcesAdmin(req: Request, env: Env): Promise<VerifiedUser | null> {
  const user = await verifyGoogleUser(req, env);
  if (!user) return null;
  const allowList = (env.RESOURCES_ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowList.length === 0 || !allowList.includes(user.email)) return null;
  return { email: user.email, name: user.name };
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getDriveAccessToken(env: Env): Promise<string> {
  if (cachedDriveToken && Date.now() < cachedDriveToken.expiresAt) return cachedDriveToken.token;
  const body = new URLSearchParams({
    client_id: env.GDRIVE_CLIENT_ID,
    client_secret: env.GDRIVE_CLIENT_SECRET,
    refresh_token: env.GDRIVE_REFRESH_TOKEN,
    grant_type: 'refresh_token'
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive auth failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedDriveToken = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, (data.expires_in || 3600) - 120) * 1000
  };
  return cachedDriveToken.token;
}

async function getOrCreateDriveFolder(token: string, name: string, parentId: string): Promise<string> {
  const escapedName = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = `name='${escapedName}' and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false`;
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (listRes.ok) {
    const data = (await listRes.json()) as { files?: Array<{ id: string }> };
    if (data.files && data.files[0]?.id) return data.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId]
    })
  });
  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Could not create folder "${name}" in Google Drive (${createRes.status}): ${errText.slice(0, 180)}`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function uploadToGoogleDrive(
  token: string,
  file: File,
  safeName: string,
  safeMime: string,
  parentId: string
): Promise<{ id: string; viewUrl: string; downloadUrl: string }> {
  const boundary = `nsueee_${crypto.randomUUID()}`;
  const metadata = JSON.stringify({
    name: safeName,
    parents: [parentId]
  });
  const fileBytes = new Uint8Array(await file.arrayBuffer());

  const encoder = new TextEncoder();
  const part1 = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${safeMime}\r\n\r\n`
  );
  const part2 = encoder.encode(`\r\n--${boundary}--`);

  const body = new Uint8Array(part1.length + fileBytes.length + part2.length);
  body.set(part1, 0);
  body.set(fileBytes, part1.length);
  body.set(part2, part1.length + fileBytes.length);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,webContentLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body
    }
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Google Drive upload failed (${uploadRes.status}): ${errText.slice(0, 180)}`);
  }
  const uploaded = (await uploadRes.json()) as {
    id: string;
    webViewLink?: string;
    webContentLink?: string;
  };

  // Allow anyone with link to view/download (public course resources)
  await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ role: 'reader', type: 'anyone' })
  });

  return {
    id: uploaded.id,
    viewUrl: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    downloadUrl: uploaded.webContentLink || `https://drive.google.com/uc?export=download&id=${uploaded.id}`
  };
}

function facultyListKey(courseCode: string): string {
  return `faculties:${normalizeKey(courseCode)}`;
}

function filesListKey(courseCode: string, facultyKey: string, folderId: string): string {
  return `files:${normalizeKey(courseCode)}:${normalizeKey(facultyKey)}:${folderId}`;
}

async function getFaculties(env: Env, courseCode: string): Promise<StoredFaculty[]> {
  const raw = await env.RESOURCES_KV.get(facultyListKey(courseCode));
  return safeParseArray<StoredFaculty>(raw);
}

async function getFiles(env: Env, courseCode: string, facultyKey: string, folderId: string): Promise<StoredFile[]> {
  const raw = await env.RESOURCES_KV.get(filesListKey(courseCode, facultyKey, folderId));
  return safeParseArray<StoredFile>(raw);
}

async function computeCourseSummaries(
  env: Env
): Promise<Array<{ courseCode: string; facultyCount: number; fileCount: number }>> {
  const list = await env.RESOURCES_KV.list({ prefix: 'faculties:' });
  const summaries = await Promise.all(
    list.keys.map(async (k) => {
      const raw = await env.RESOURCES_KV.get(k.name);
      if (!raw) return null;
      const faculties = safeParseArray<StoredFaculty>(raw);
      if (faculties.length === 0) return null;
      const courseCode = faculties[0]?.courseCode || k.name.replace('faculties:', '').toUpperCase();
      const folderCounts = await Promise.all(
        faculties.flatMap((fac) =>
          Array.from(VALID_FOLDERS).map(async (fid) => {
            const files = await getFiles(env, courseCode, fac.key, fid);
            return files.length;
          })
        )
      );
      const totalFiles = folderCounts.reduce((sum, n) => sum + n, 0);
      return { courseCode, facultyCount: faculties.length, fileCount: totalFiles };
    })
  );
  return summaries.filter(
    (s): s is { courseCode: string; facultyCount: number; fileCount: number } => s !== null
  );
}

async function getCachedCourseSummaries(
  env: Env,
  forceRefresh = false
): Promise<Array<{ courseCode: string; facultyCount: number; fileCount: number }>> {
  if (!forceRefresh && cachedSummary && Date.now() < cachedSummary.expiresAt) {
    return cachedSummary.courses;
  }
  if (!forceRefresh) {
    const raw = await env.RESOURCES_KV.get(SUMMARY_CACHE_KEY);
    if (raw) {
      const parsed = safeParseArray<{ courseCode: string; facultyCount: number; fileCount: number }>(raw);
      if (parsed.length > 0 || raw.trim() === '[]') {
        cachedSummary = { courses: parsed, expiresAt: Date.now() + SUMMARY_MEMORY_TTL_MS };
        return parsed;
      }
    }
  }
  const courses = await computeCourseSummaries(env);
  cachedSummary = { courses, expiresAt: Date.now() + SUMMARY_MEMORY_TTL_MS };
  await env.RESOURCES_KV.put(SUMMARY_CACHE_KEY, JSON.stringify(courses)).catch(() => {});
  return courses;
}

async function invalidateSummaryCache(env: Env): Promise<void> {
  cachedSummary = null;
  await env.RESOURCES_KV.delete(SUMMARY_CACHE_KEY).catch(() => {});
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    }

    const url = new URL(req.url);
    const path = url.pathname;

    // GET /api/config
    if (req.method === 'GET' && path === '/api/config') {
      return json(
        {
          online: true,
          googleClientId: env.GOOGLE_CLIENT_ID || '',
          allowedEmailDomain: env.ALLOWED_EMAIL_DOMAIN || 'northsouth.edu'
        },
        200,
        req,
        env,
        'public, max-age=300, stale-while-revalidate=600'
      );
    }

    // ==================== ADMIN ENDPOINTS (strictly allowlisted) ====================
    // GET /api/admin/me — returns whether the signed-in Google account is a Resources Admin
    if (req.method === 'GET' && path === '/api/admin/me') {
      const admin = await verifyResourcesAdmin(req, env);
      return json({ isResourcesAdmin: Boolean(admin) }, 200, req, env);
    }

    // GET /api/admin/tree — full list of courses, faculty folders, and files
    if (req.method === 'GET' && path === '/api/admin/tree') {
      const admin = await verifyResourcesAdmin(req, env);
      if (!admin) return json({ error: 'Not authorized for Resources management.' }, 403, req, env);

      const list = await env.RESOURCES_KV.list({ prefix: 'faculties:' });
      const courseEntries = await Promise.all(
        list.keys.map(async (k) => {
          const raw = await env.RESOURCES_KV.get(k.name);
          if (!raw) return null;
          const faculties = safeParseArray<StoredFaculty>(raw);
          if (faculties.length === 0) return null;
          const courseCode = faculties[0]?.courseCode || k.name.replace('faculties:', '').toUpperCase();
          const enrichedFacs = await Promise.all(
            faculties.map(async (fac) => {
              const folderEntries = await Promise.all(
                Array.from(VALID_FOLDERS).map(async (fid) => ({
                  fid,
                  files: await getFiles(env, courseCode, fac.key, fid)
                }))
              );
              const folders: Record<string, StoredFile[]> = {};
              let fileCount = 0;
              for (const { fid, files } of folderEntries) {
                if (files.length > 0) folders[fid] = files;
                fileCount += files.length;
              }
              return {
                key: fac.key,
                name: fac.name,
                createdAt: fac.createdAt,
                createdByEmail: fac.createdByEmail || null,
                createdByName: fac.createdByName || null,
                folders,
                fileCount
              };
            })
          );
          enrichedFacs.sort((a, b) => a.name.localeCompare(b.name));
          return { courseCode, faculties: enrichedFacs };
        })
      );
      const courses = courseEntries.filter(
        (c): c is NonNullable<typeof c> => c !== null
      );
      courses.sort((a, b) => a.courseCode.localeCompare(b.courseCode));
      return json({ courses }, 200, req, env);
    }

    // PATCH / DELETE /api/admin/courses/:course/faculties/:faculty
    const adminFacMatch = /^\/api\/admin\/courses\/([^/]+)\/faculties\/([^/]+)$/.exec(path);
    if (adminFacMatch && req.method === 'PATCH') {
      try {
        const admin = await verifyResourcesAdmin(req, env);
        if (!admin) return json({ error: 'Not authorized for Resources management.' }, 403, req, env);
        const courseCode = normalizeCourseCode(adminFacMatch[1]);
        const oldKey = normalizeKey(safeDecode(adminFacMatch[2]) || '');
        if (!courseCode || !oldKey) return json({ error: 'Invalid course or faculty.' }, 400, req, env);

        const body = (await req.json().catch(() => ({}))) as { name?: string };
        const newName = cleanDisplay(body.name || '');
        if (newName.length < 2 || newName.length > 24 || !FACULTY_NAME_RE.test(newName)) {
          return json({ error: 'Use 2–24 characters for the faculty initial or name.' }, 400, req, env);
        }
        const newKey = normalizeKey(newName);

        const faculties = await getFaculties(env, courseCode);
        const target = faculties.find((f) => f.key === oldKey);
        if (!target) return json({ error: 'Faculty folder not found.' }, 404, req, env);

        const conflict = faculties.find((f) => f.key === newKey && f.key !== oldKey);
        if (conflict) {
          return json(
            { error: `"${conflict.name}" already exists under ${courseCode}.` },
            409,
            req,
            env
          );
        }

        target.name = newName;
        target.key = newKey;
        await env.RESOURCES_KV.put(facultyListKey(courseCode), JSON.stringify(faculties));

        if (newKey !== oldKey) {
          for (const fid of VALID_FOLDERS) {
            const oldListKey = filesListKey(courseCode, oldKey, fid);
            const raw = await env.RESOURCES_KV.get(oldListKey);
            if (raw) {
              await env.RESOURCES_KV.put(filesListKey(courseCode, newKey, fid), raw);
              await env.RESOURCES_KV.delete(oldListKey);
            }
          }
        }

        return json({ faculty: target }, 200, req, env);
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Rename failed.' }, 500, req, env);
      }
    }

    if (adminFacMatch && req.method === 'DELETE') {
      try {
        const admin = await verifyResourcesAdmin(req, env);
        if (!admin) return json({ error: 'Not authorized for Resources management.' }, 403, req, env);
        const courseCode = normalizeCourseCode(adminFacMatch[1]);
        const targetKey = normalizeKey(safeDecode(adminFacMatch[2]) || '');
        if (!courseCode || !targetKey) return json({ error: 'Invalid course or faculty.' }, 400, req, env);

        const faculties = await getFaculties(env, courseCode);
        const idx = faculties.findIndex((f) => f.key === targetKey);
        if (idx === -1) return json({ error: 'Faculty folder not found.' }, 404, req, env);

        const allDriveIds: string[] = [];
        for (const fid of VALID_FOLDERS) {
          const files = await getFiles(env, courseCode, targetKey, fid);
          for (const f of files) {
            if (f.driveFileId) allDriveIds.push(f.driveFileId);
          }
          await env.RESOURCES_KV.delete(filesListKey(courseCode, targetKey, fid));
        }

        if (allDriveIds.length > 0) {
          const driveToken = await getDriveAccessToken(env);
          for (const driveId of allDriveIds) {
            await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${driveToken}` }
            }).catch(() => {});
          }
        }

        faculties.splice(idx, 1);
        if (faculties.length === 0) {
          await env.RESOURCES_KV.delete(facultyListKey(courseCode));
        } else {
          await env.RESOURCES_KV.put(facultyListKey(courseCode), JSON.stringify(faculties));
        }
        await invalidateSummaryCache(env);

        return json({ deleted: true, filesRemoved: allDriveIds.length }, 200, req, env);
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Delete failed.' }, 500, req, env);
      }
    }

    // PATCH / DELETE /api/admin/courses/:course/faculties/:faculty/folders/:folder/files/:fileId
    const adminFileMatch = /^\/api\/admin\/courses\/([^/]+)\/faculties\/([^/]+)\/folders\/([^/]+)\/files\/([^/]+)$/.exec(path);
    if (adminFileMatch && req.method === 'PATCH') {
      try {
        const admin = await verifyResourcesAdmin(req, env);
        if (!admin) return json({ error: 'Not authorized for Resources management.' }, 403, req, env);
        const courseCode = normalizeCourseCode(adminFileMatch[1]);
        const facultyKey = normalizeKey(safeDecode(adminFileMatch[2]) || '');
        const folderId = safeDecode(adminFileMatch[3]) || '';
        const fileId = safeDecode(adminFileMatch[4]) || '';
        if (!courseCode || !facultyKey || !fileId || !VALID_FOLDERS.has(folderId)) {
          return json({ error: 'Invalid course or folder.' }, 400, req, env);
        }

        const body = (await req.json().catch(() => ({}))) as { name?: string; targetFolder?: string };
        const files = await getFiles(env, courseCode, facultyKey, folderId);
        const idx = files.findIndex((f) => f.id === fileId);
        if (idx === -1) return json({ error: 'File not found.' }, 404, req, env);

        const file = files[idx];
        const nextName = typeof body.name === 'string' && body.name.trim()
          ? sanitizeFilename(body.name)
          : file.name;
        if (isBlockedExtension(nextName)) {
          return json({ error: 'That file extension is not allowed for security reasons.' }, 400, req, env);
        }
        const nextFolder = typeof body.targetFolder === 'string' && VALID_FOLDERS.has(body.targetFolder)
          ? body.targetFolder
          : folderId;

        if (nextName !== file.name && file.driveFileId) {
          const driveToken = await getDriveAccessToken(env);
          const patchRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.driveFileId)}`, {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${driveToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ name: nextName })
          });
          if (!patchRes.ok) {
            const t = await patchRes.text().catch(() => '');
            throw new Error(`Google Drive rename failed (${patchRes.status}): ${t.slice(0, 140)}`);
          }
          file.name = nextName;
        }

        if (nextFolder !== folderId) {
          files.splice(idx, 1);
          await env.RESOURCES_KV.put(filesListKey(courseCode, facultyKey, folderId), JSON.stringify(files));
          const destFiles = await getFiles(env, courseCode, facultyKey, nextFolder);
          destFiles.unshift(file);
          await env.RESOURCES_KV.put(filesListKey(courseCode, facultyKey, nextFolder), JSON.stringify(destFiles));
        } else {
          await env.RESOURCES_KV.put(filesListKey(courseCode, facultyKey, folderId), JSON.stringify(files));
        }

        return json({ file, folderId: nextFolder }, 200, req, env);
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Update failed.' }, 500, req, env);
      }
    }

    if (adminFileMatch && req.method === 'DELETE') {
      try {
        const admin = await verifyResourcesAdmin(req, env);
        if (!admin) return json({ error: 'Not authorized for Resources management.' }, 403, req, env);
        const courseCode = normalizeCourseCode(adminFileMatch[1]);
        const facultyKey = normalizeKey(safeDecode(adminFileMatch[2]) || '');
        const folderId = safeDecode(adminFileMatch[3]) || '';
        const fileId = safeDecode(adminFileMatch[4]) || '';
        if (!courseCode || !facultyKey || !fileId || !VALID_FOLDERS.has(folderId)) {
          return json({ error: 'Invalid course or folder.' }, 400, req, env);
        }

        const files = await getFiles(env, courseCode, facultyKey, folderId);
        const idx = files.findIndex((f) => f.id === fileId);
        if (idx === -1) return json({ error: 'File not found.' }, 404, req, env);

        const removed = files[idx];
        if (removed.driveFileId) {
          const driveToken = await getDriveAccessToken(env);
          await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(removed.driveFileId)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${driveToken}` }
          }).catch(() => {});
        }

        files.splice(idx, 1);
        await env.RESOURCES_KV.put(filesListKey(courseCode, facultyKey, folderId), JSON.stringify(files));
        await invalidateSummaryCache(env);

        return json({ deleted: true }, 200, req, env);
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Delete failed.' }, 500, req, env);
      }
    }

    // GET /api/courses/summary
    if (req.method === 'GET' && path === '/api/courses/summary') {
      const fresh = url.searchParams.get('fresh') === '1';
      const summaries = await getCachedCourseSummaries(env, fresh);
      return json(
        { courses: summaries },
        200,
        req,
        env,
        fresh ? 'no-store' : 'public, max-age=30, stale-while-revalidate=120'
      );
    }

    // GET /api/courses/:course/faculties
    const facListMatch = /^\/api\/courses\/([^/]+)\/faculties$/.exec(path);
    if (facListMatch && req.method === 'GET') {
      const courseCode = normalizeCourseCode(facListMatch[1]);
      if (!courseCode) return json({ error: 'Invalid course code.' }, 400, req, env);
      const faculties = await getFaculties(env, courseCode);
      const enriched = await Promise.all(
        faculties.map(async (fac) => {
          const folderEntries = await Promise.all(
            Array.from(VALID_FOLDERS).map(async (fid) => ({
              fid,
              count: (await getFiles(env, courseCode, fac.key, fid)).length
            }))
          );
          const folderCounts: Record<string, number> = {};
          let fileCount = 0;
          for (const { fid, count } of folderEntries) {
            folderCounts[fid] = count;
            fileCount += count;
          }
          return { key: fac.key, name: fac.name, createdAt: fac.createdAt, fileCount, folderCounts };
        })
      );
      return json({ faculties: enriched }, 200, req, env);
    }

    // POST /api/courses/:course/faculties (requires @northsouth.edu sign-in)
    if (facListMatch && req.method === 'POST') {
      try {
        const user = await verifyNsuUser(req, env);
        if (!user) return json({ error: 'Please sign in with an @northsouth.edu Google account.' }, 401, req, env);
        const courseCode = normalizeCourseCode(facListMatch[1]);
        if (!courseCode) return json({ error: 'Invalid course code.' }, 400, req, env);

        const body = (await req.json().catch(() => ({}))) as { name?: string };
        const displayName = cleanDisplay(body.name || '');
        if (displayName.length < 2 || displayName.length > 24 || !FACULTY_NAME_RE.test(displayName)) {
          return json({ error: 'Use 2–24 characters for the faculty initial or name.' }, 400, req, env);
        }

        const key = normalizeKey(displayName);
        const existing = await getFaculties(env, courseCode);
        if (existing.length >= MAX_FACULTIES_PER_COURSE) {
          return json({ error: 'This course has reached the maximum number of faculty folders.' }, 429, req, env);
        }
        const dup = existing.find((f) => f.key === key);
        if (dup) {
          return json(
            { error: `"${dup.name}" already exists under ${courseCode}. Duplicate names are blocked regardless of letter case.` },
            409,
            req,
            env
          );
        }

        const created: StoredFaculty = {
          key,
          name: displayName,
          courseCode,
          createdAt: new Date().toISOString(),
          createdByHash: (await sha256Hex(user.email)).slice(0, 12),
          createdByEmail: user.email,
          createdByName: user.name
        };
        existing.push(created);
        await env.RESOURCES_KV.put(facultyListKey(courseCode), JSON.stringify(existing));
        await invalidateSummaryCache(env);

        return json(
          {
            faculty: {
              key: created.key,
              name: created.name,
              createdAt: created.createdAt,
              fileCount: 0,
              folderCounts: {}
            }
          },
          201,
          req,
          env
        );
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'Could not create folder.' }, 500, req, env);
      }
    }

    // GET / POST /api/courses/:course/faculties/:faculty/folders/:folder/files
    const filesMatch = /^\/api\/courses\/([^/]+)\/faculties\/([^/]+)\/folders\/([^/]+)\/files$/.exec(path);
    if (filesMatch && req.method === 'GET') {
      const courseCode = normalizeCourseCode(filesMatch[1]);
      const facultyKey = normalizeKey(safeDecode(filesMatch[2]) || '');
      const folderId = safeDecode(filesMatch[3]) || '';
      if (!courseCode || !facultyKey || !VALID_FOLDERS.has(folderId)) {
        return json({ error: 'Invalid course or folder.' }, 400, req, env);
      }
      const files = await getFiles(env, courseCode, facultyKey, folderId);
      const publicFiles = files.map(({ uploadedByEmail: _e, uploadedByName: _n, ...rest }) => rest);
      return json({ files: publicFiles }, 200, req, env);
    }

    if (filesMatch && req.method === 'POST') {
      try {
        const user = await verifyNsuUser(req, env);
        if (!user) return json({ error: 'Please sign in with an @northsouth.edu Google account.' }, 401, req, env);
        const courseCode = normalizeCourseCode(filesMatch[1]);
        const decodedFaculty = safeDecode(filesMatch[2]);
        const folderId = safeDecode(filesMatch[3]);
        const facultyKey = decodedFaculty ? normalizeKey(decodedFaculty) : '';
        if (!courseCode || !facultyKey || !folderId || !VALID_FOLDERS.has(folderId)) {
          return json({ error: 'Invalid course or folder.' }, 400, req, env);
        }

        const faculties = await getFaculties(env, courseCode);
        const faculty = faculties.find((f) => f.key === facultyKey);
        if (!faculty) return json({ error: 'Faculty folder not found.' }, 404, req, env);

        const existing = await getFiles(env, courseCode, facultyKey, folderId);
        if (existing.length >= MAX_FILES_PER_FOLDER) {
          return json({ error: `This folder has reached the maximum of ${MAX_FILES_PER_FOLDER} files.` }, 429, req, env);
        }

        const maxBytes = Number(env.MAX_FILE_SIZE_BYTES || 26214400);
        const contentLen = Number.parseInt(req.headers.get('Content-Length') || '', 10);
        if (Number.isFinite(contentLen) && contentLen > maxBytes + 1024 * 1024) {
          return json({ error: `Upload payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB file limit.` }, 413, req, env);
        }

        const form = await req.formData();
        const file = form.get('file');
        if (!(file instanceof File)) return json({ error: 'Missing file.' }, 400, req, env);

        if (file.size <= 0 || file.size > maxBytes) {
          return json({ error: `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.` }, 400, req, env);
        }

        const safeName = sanitizeFilename(file.name);
        if (isBlockedExtension(safeName)) {
          return json({ error: 'That file type is blocked for security reasons (executables, scripts, and HTML/SVG are not allowed).' }, 400, req, env);
        }
        const safeMime = sanitizeMimeType(file.type);

        const driveToken = await getDriveAccessToken(env);
        let rootId = env.GDRIVE_ROOT_FOLDER_ID;
        let courseDirId: string;
        try {
          courseDirId = await getOrCreateDriveFolder(driveToken, courseCode, rootId);
        } catch (rootErr) {
          const msg = rootErr instanceof Error ? rootErr.message : '';
          if (!msg.includes('(404)')) throw rootErr;
          // With drive.file scope, manually created root folders aren't visible to the app;
          // fall back to creating/reusing an app-owned NSUEEE-Resources folder automatically.
          rootId = await getOrCreateDriveFolder(driveToken, 'NSUEEE-Resources', 'root');
          courseDirId = await getOrCreateDriveFolder(driveToken, courseCode, rootId);
        }
        const facDirId = await getOrCreateDriveFolder(driveToken, faculty.name, courseDirId);
        const matDirId = await getOrCreateDriveFolder(driveToken, folderId, facDirId);
        const uploaded = await uploadToGoogleDrive(driveToken, file, safeName, safeMime, matDirId);

        const item: StoredFile = {
          id: crypto.randomUUID(),
          driveFileId: uploaded.id,
          name: safeName,
          size: file.size,
          mimeType: safeMime,
          uploadedAt: new Date().toISOString(),
          uploadedByLabel: 'NSU Student',
          uploadedByEmail: user.email,
          uploadedByName: user.name,
          downloadUrl: uploaded.downloadUrl,
          viewUrl: uploaded.viewUrl
        };

        existing.unshift(item);
        await env.RESOURCES_KV.put(filesListKey(courseCode, facultyKey, folderId), JSON.stringify(existing));
        await invalidateSummaryCache(env);

        const { uploadedByEmail: _e, uploadedByName: _n, ...publicItem } = item;
        return json({ file: publicItem }, 201, req, env);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed on server.';
        return json({ error: message }, 500, req, env);
      }
    }

    return json({ error: 'Not found.' }, 404, req, env);
  }
};
