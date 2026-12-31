// End-to-end trial-and-error test suite for nsueee-notice-admin Worker.
// Generates a real RSA-2048 keypair, signs valid/expired/wrong-aud RS256 JWTs,
// mocks Google JWKS + GitHub REST/Git Data API + Cloudflare KV, and exercises every route.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import worker from '../src/index.ts';

// Helper: base64url encode
function b64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

// Generate real RSA-2048 signing keypair for JWT tests
const { publicKey, privateKey } = await crypto.webcrypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256'
  },
  true,
  ['sign', 'verify']
);
const publicJwk = {
  ...(await crypto.webcrypto.subtle.exportKey('jwk', publicKey)),
  kid: 'test-kid-1',
  alg: 'RS256',
  use: 'sig'
};

async function signJwt(payload, headerOverride = {}) {
  const header = { alg: 'RS256', typ: 'JWT', kid: 'test-kid-1', ...headerOverride };
  const body = {
    iss: 'https://accounts.google.com',
    aud: 'test-google-client-id',
    exp: Math.floor(Date.now() / 1000) + 3600,
    nbf: Math.floor(Date.now() / 1000) - 60,
    email_verified: true,
    name: 'Test User',
    ...payload
  };
  const h = b64u(JSON.stringify(header));
  const p = b64u(JSON.stringify(body));
  const sig = await crypto.webcrypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(`${h}.${p}`)
  );
  return `${h}.${p}.${b64u(sig)}`;
}

function createMockKV() {
  const store = new Map();
  return {
    store,
    async get(k) {
      return store.get(k) ?? null;
    },
    async put(k, v) {
      store.set(k, v);
    },
    async delete(k) {
      store.delete(k);
    },
    async list({ prefix = '', limit = 100 } = {}) {
      const keys = [...store.keys()]
        .filter((k) => k.startsWith(prefix))
        .slice(0, limit)
        .map((name) => ({ name }));
      return { keys };
    }
  };
}

// Create a minimal valid lossless WebP (1x1 px, zero EXIF/XMP) for event poster tests
function createValid1x1WebpBase64() {
  // Valid minimal WebP VP8L 1x1 pixel image (no metadata)
  const vp8l = Buffer.from([
    0x2f, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
  ]);
  const chunkLen = vp8l.length;
  const riffSize = 4 + 8 + chunkLen;
  const buf = Buffer.alloc(8 + riffSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(riffSize, 4);
  buf.write('WEBP', 8);
  buf.write('VP8L', 12);
  buf.writeUInt32LE(chunkLen, 16);
  vp8l.copy(buf, 20);
  return buf.toString('base64');
}

function createMockGitHub() {
  const files = new Map();
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  let headSha = 'a'.repeat(40);
  let seq = 1;
  let blockDirectPush = false;
  const openPrs = [];

  const nextSha = () => (seq++).toString(16).padStart(40, '0');
  const shaOf = (b64) => crypto.createHash('sha1').update(Buffer.from(b64, 'base64')).digest('hex');

  function setFile(repoPath, utf8Content) {
    const b64 = Buffer.from(utf8Content, 'utf8').toString('base64');
    files.set(repoPath, { b64, sha: shaOf(b64) });
  }

  function rebuildBaseCommit() {
    const treeEntries = [...files.entries()].map(([p, v]) => ({ path: p, type: 'blob', sha: v.sha }));
    const tSha = nextSha();
    trees.set(tSha, treeEntries);
    const cSha = nextSha();
    commits.set(cSha, { tree: tSha, parents: [] });
    headSha = cSha;
  }

  setFile(
    'workers/chat-bot/presets/cms-custom-presets.json',
    JSON.stringify({ entries: [] }, null, 2) + '\n'
  );
  setFile(
    'src/content/notices/2026-12-29-spring-test.md',
    '---\ntitle: "Spring Test"\ncategory: "Academic Calendar"\npublishedAt: 2026-12-29\npinned: false\nurgent: false\nsummary: "Initial test notice."\nofficialUrl: "https://www.northsouth.edu/academic/"\nsourceLabel: "NSU"\n---\n\nDetails.\n'
  );
  setFile(
    'src/content/events/acm/2026-12-acm-test.md',
    '---\ntitle: "ACM Test"\nchapter: "acm"\nstartAt: "2026-12-31T10:00:00+06:00"\nvenue: "OAT"\nfee: "Free"\naudience: "All NSU Students"\nsemesterTag: "Fall 2026"\nposter: "/media/events/acm/2026-12-acm-test.webp"\nposterAlt: "ACM poster"\nsummary: "ACM test event summary."\n---\n\nACM details.\n'
  );
  files.set('public/media/events/acm/2026-12-acm-test.webp', {
    b64: createValid1x1WebpBase64(),
    sha: shaOf(createValid1x1WebpBase64())
  });
  rebuildBaseCommit();

  async function handle(url, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const u = new URL(url);
    const p = u.pathname;
    const body = init.body ? JSON.parse(init.body) : null;

    if (p === '/repos/nsueee/nsueee/git/ref/heads/main' && method === 'GET') {
      return new Response(JSON.stringify({ object: { sha: headSha } }), { status: 200 });
    }
    if (p === '/repos/nsueee/nsueee/git/refs/heads/main' && method === 'PATCH') {
      if (blockDirectPush) {
        return new Response(JSON.stringify({ message: 'Repository rule violations: protected branch' }), { status: 422 });
      }
      const c = commits.get(body.sha);
      if (!c) return new Response(JSON.stringify({ message: 'bad sha' }), { status: 422 });
      const newTree = trees.get(c.tree) || [];
      files.clear();
      for (const item of newTree) {
        if (item.contentB64 !== undefined) {
          files.set(item.path, { b64: item.contentB64, sha: item.sha });
        }
      }
      headSha = body.sha;
      return new Response(JSON.stringify({ object: { sha: headSha } }), { status: 200 });
    }
    if (p.startsWith('/repos/nsueee/nsueee/git/commits/') && method === 'GET') {
      const sha = p.split('/').pop();
      const c = commits.get(sha);
      if (!c) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify({ tree: { sha: c.tree } }), { status: 200 });
    }
    if (p.startsWith('/repos/nsueee/nsueee/git/trees/') && method === 'GET') {
      const sha = p.split('/').pop();
      const entries = trees.get(sha) || [...files.entries()].map(([path, v]) => ({ path, type: 'blob', sha: v.sha }));
      return new Response(JSON.stringify({ tree: entries, truncated: false }), { status: 200 });
    }
    if (p === '/repos/nsueee/nsueee/git/blobs' && method === 'POST') {
      const sha = shaOf(body.content);
      blobs.set(sha, body.content);
      return new Response(JSON.stringify({ sha }), { status: 201 });
    }
    if (p === '/repos/nsueee/nsueee/git/trees' && method === 'POST') {
      const map = new Map();
      for (const [fp, v] of files.entries()) map.set(fp, { path: fp, type: 'blob', sha: v.sha, contentB64: v.b64 });
      for (const item of body.tree) {
        if (item.sha === null) map.delete(item.path);
        else map.set(item.path, { path: item.path, type: 'blob', sha: item.sha, contentB64: blobs.get(item.sha) || '' });
      }
      const tSha = nextSha();
      trees.set(tSha, [...map.values()]);
      return new Response(JSON.stringify({ sha: tSha }), { status: 201 });
    }
    if (p === '/repos/nsueee/nsueee/git/commits' && method === 'POST') {
      const cSha = nextSha();
      commits.set(cSha, { tree: body.tree, parents: body.parents });
      return new Response(JSON.stringify({ sha: cSha }), { status: 201 });
    }
    if (p.startsWith('/repos/nsueee/nsueee/contents/') && method === 'GET') {
      const rel = decodeURIComponent(p.replace('/repos/nsueee/nsueee/contents/', ''));
      if (files.has(rel)) {
        const f = files.get(rel);
        return new Response(JSON.stringify({ content: f.b64, sha: f.sha }), { status: 200 });
      }
      // Directory listing
      const prefix = rel ? `${rel}/` : '';
      const seen = new Set();
      const items = [];
      for (const fp of files.keys()) {
        if (!fp.startsWith(prefix)) continue;
        const rest = fp.slice(prefix.length);
        if (!rest.includes('/')) {
          if (!seen.has(rest)) {
            seen.add(rest);
            items.push({ type: 'file', name: rest });
          }
        }
      }
      if (items.length === 0) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify(items), { status: 200 });
    }
    if (p === '/repos/nsueee/nsueee/pulls' && method === 'GET') {
      return new Response(JSON.stringify(openPrs), { status: 200 });
    }
    if (p === '/repos/nsueee/nsueee/pulls' && method === 'POST') {
      const num = openPrs.length + 1;
      const pr = {
        number: num,
        title: body.title,
        html_url: `https://github.com/nsueee/nsueee/pull/${num}`,
        head: { ref: body.head, sha: headSha, repo: { full_name: 'nsueee/nsueee' } }
      };
      openPrs.push(pr);
      return new Response(JSON.stringify(pr), { status: 201 });
    }
    return new Response(JSON.stringify({ message: `Unmocked ${method} ${p}` }), { status: 404 });
  }

  return { files, setFile, handle, setBlockDirectPush: (v) => (blockDirectPush = v) };
}

const origFetch = globalThis.fetch;
const kv = createMockKV();
const gh = createMockGitHub();

globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
    return new Response(JSON.stringify({ keys: [publicJwk] }), {
      status: 200,
      headers: { 'Cache-Control': 'max-age=3600' }
    });
  }
  if (url.startsWith('https://api.github.com/')) {
    return gh.handle(url, init);
  }
  throw new Error(`Unexpected fetch: ${url}`);
};

const env = {
  ALLOWED_ORIGINS: 'https://nsueee.com,https://nsueee.nsueee2009.workers.dev',
  GITHUB_REPO: 'nsueee/nsueee',
  GITHUB_BRANCH: 'main',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  ALLOWED_EMAILS: 'admin1@example.com,admin2@example.com,admin3@example.com,admin4@example.com',
  CHAPTER_ACCESS: JSON.stringify({
    admin: ['extra-admin@example.com'],
    notices: ['notice-only@example.com'],
    acm: ['acm-rep@example.com']
  }),
  GITHUB_TOKEN: 'dummy-gh-token',
  CHAT_CACHE_KV: kv
};

const call = async (method, path, token, body, origin = 'https://nsueee.com') => {
  const req = new Request(`https://nsueee-notice-admin.nsueee2009.workers.dev${path}`, {
    method,
    headers: {
      Origin: origin,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const resp = await worker.fetch(req, env);
  const json = await resp.json().catch(() => ({}));
  return { status: resp.status, json, headers: resp.headers };
};

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

try {
  const mainAdminToken = await signJwt({ email: 'admin1@example.com', name: 'Main Admin' });
  const chapterAdminToken = await signJwt({ email: 'extra-admin@example.com' });
  const noticeOnlyToken = await signJwt({ email: 'notice-only@example.com' });
  const acmToken = await signJwt({ email: 'acm-rep@example.com' });
  const strangerToken = await signJwt({ email: 'stranger@example.com' });
  const expiredToken = await signJwt({
    email: 'admin1@example.com',
    exp: Math.floor(Date.now() / 1000) - 10
  });
  const wrongAudToken = await signJwt({ email: 'admin1@example.com', aud: 'other-app' });

  await check('/config returns clientId', async () => {
    const r = await call('GET', '/config');
    assert.equal(r.status, 200);
    assert.equal(r.json.clientId, 'test-google-client-id');
  });

  await check('auth rejects expired, wrong-aud, and unauthorized accounts', async () => {
    assert.equal((await call('GET', '/me', expiredToken)).status, 401);
    assert.equal((await call('GET', '/me', wrongAudToken)).status, 401);
    assert.equal((await call('GET', '/me', strangerToken)).status, 403);
    assert.equal((await call('GET', '/me')).status, 401);
  });

  await check('isMainAdmin is strictly true ONLY for ALLOWED_EMAILS', async () => {
    const rMain = await call('GET', '/me', mainAdminToken);
    assert.equal(rMain.status, 200);
    assert.equal(rMain.json.isMainAdmin, true);
    assert.equal(rMain.json.canNotices, true);

    const rChapAdmin = await call('GET', '/me', chapterAdminToken);
    assert.equal(rChapAdmin.status, 200);
    assert.equal(rChapAdmin.json.isMainAdmin, false);

    const rNotice = await call('GET', '/me', noticeOnlyToken);
    assert.equal(rNotice.status, 200);
    assert.equal(rNotice.json.isMainAdmin, false);
    assert.equal(rNotice.json.canNotices, true);

    const rAcm = await call('GET', '/me', acmToken);
    assert.equal(rAcm.status, 200);
    assert.equal(rAcm.json.isMainAdmin, false);
    assert.equal(rAcm.json.canNotices, false);
    assert.deepEqual(rAcm.json.chapters, ['acm']);
  });

  await check('non-main-admin accounts are blocked 403 from ALL /chat-qa and /all-questions routes', async () => {
    for (const tok of [chapterAdminToken, noticeOnlyToken, acmToken]) {
      assert.equal((await call('GET', '/chat-qa', tok)).status, 403);
      assert.equal((await call('POST', '/chat-qa/approve', tok, {})).status, 403);
      assert.equal((await call('DELETE', '/chat-qa/pending', tok, { key: 'x' })).status, 403);
      assert.equal((await call('DELETE', '/chat-qa/approved/abc123', tok)).status, 403);
      assert.equal((await call('GET', '/all-questions', tok)).status, 403);
      assert.equal((await call('DELETE', '/all-questions', tok, { key: 'x' })).status, 403);
    }
  });

  await check('ACM rep can list ACM events but cannot touch IEEE SB or notices', async () => {
    assert.equal((await call('GET', '/notices', acmToken)).status, 403);
    const evList = await call('GET', '/events', acmToken);
    assert.equal(evList.status, 200);
    assert.equal(evList.json.events.length, 1);
    assert.equal(
      (await call('PUT', '/events/ieee-sb/2027-01-test.md', acmToken, { fields: {} })).status,
      403
    );
  });

  await check('Notices CRUD works end-to-end with direct commit', async () => {
    const list1 = await call('GET', '/notices', noticeOnlyToken);
    assert.equal(list1.status, 200);
    assert.equal(list1.json.notices.length, 1);

    const create = await call('PUT', '/notices/2027-01-15-exam-notice.md', noticeOnlyToken, {
      fields: {
        title: 'Spring 2027 Quiz Notice',
        category: 'Exams & Rooms',
        publishedAt: '2026-12-31',
        startDate: '2027-01-15',
        endDate: '2027-01-20',
        officialUrl: 'https://www.northsouth.edu/academic/',
        sourceLabel: 'NSU',
        summary: 'Quiz schedule published on RDS.',
        body: 'Check room on RDS.',
        urgent: true,
        pinned: false
      }
    });
    assert.equal(create.status, 200);
    assert.equal(create.json.mode, 'direct-commit');

    const list2 = await call('GET', '/notices', noticeOnlyToken);
    assert.equal(list2.json.notices.length, 2);
    const created = list2.json.notices.find((n) => n.filename === '2027-01-15-exam-notice.md');
    assert.ok(created);

    const del = await call('DELETE', '/notices/2027-01-15-exam-notice.md', noticeOnlyToken, {
      sha: created.sha,
      title: 'Spring 2027 Quiz Notice'
    });
    assert.equal(del.status, 200);
    assert.equal(del.json.mode, 'direct-commit');
  });

  await check('Chat Q&A approve validates banned source URL with query string / uppercase', async () => {
    const bad1 = await call('POST', '/chat-qa/approve', mainAdminToken, {
      question: 'How do I check grades on RDS?',
      answer: 'Sign in to RDS to view semester grades.',
      lang: 'en',
      topic: 'exams',
      sourceLabel: 'RDS',
      sourceUrl: 'HTTPS://RDS3.NORTHSOUTH.EDU/?x=1',
      expiry: null
    });
    assert.equal(bad1.status, 400, `Expected 400 for banned root with query/uppercase, got ${bad1.status}`);
  });

  await check('Chat Q&A full lifecycle: pending -> approve (English with "bn" word!) -> manifest lang check -> duplicate rejected -> delete', async () => {
    const candKey = 'qa:v1:en:' + '1'.repeat(32);
    const matchingQlogDigest = crypto
      .createHash('sha256')
      .update('v1|how does bn course registration work')
      .digest('hex')
      .slice(0, 32);
    const matchingQlogKey = `qlog:v1:${matchingQlogDigest}`;
    await kv.put(
      matchingQlogKey,
      JSON.stringify({ v: 1, key: matchingQlogKey, question: 'How does BN course registration work?', reason: 'new_question' })
    );
    await kv.put(
      candKey,
      JSON.stringify({
        v: 1,
        status: 'cached',
        count: 2,
        lang: 'en',
        expiryKind: 'evergreen',
        question: 'How does BN course registration work?',
        reply: 'Check the official academic page and register during your advising slot.',
        firstSeenAt: '2026-12-30T10:00:00Z',
        cachedAt: '2026-12-31T01:00:00Z',
        expiresAt: '2027-03-31',
        model: 'gemini-3.1-flash-lite'
      })
    );

    const list1 = await call('GET', '/chat-qa', mainAdminToken);
    assert.equal(list1.status, 200);
    assert.equal(list1.json.pending.length, 1);
    assert.equal(list1.json.approved.length, 0);

    const appRes = await call('POST', '/chat-qa/approve', mainAdminToken, {
      candidateKey: candKey,
      question: 'How does BN course registration work?',
      extraVariants: ['bn course registration rules'],
      answer: 'Check the official academic page and register during your advising slot.',
      lang: 'en',
      topic: 'advising',
      sourceLabel: 'NSU Academic',
      sourceUrl: 'https://www.northsouth.edu/academic/',
      expiry: null
    });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.kvSynced, true);
    assert.equal(kv.store.has(candKey), false, 'Candidate key should be removed after approve');
    assert.equal(kv.store.has(matchingQlogKey), false, 'Matching All Questions ghost key should also be removed');

    const manifest = JSON.parse(kv.store.get('approved:manifest:v1'));
    assert.equal(manifest.entries.length, 1);
    assert.equal(manifest.entries[0].lang, 'en', 'English question containing "bn" must stay lang="en"!');

    // Duplicate with different punctuation/casing must be rejected 409!
    const dup = await call('POST', '/chat-qa/approve', mainAdminToken, {
      question: 'how does bn course registration work',
      answer: 'Duplicate answer test with enough characters to pass length.',
      lang: 'en',
      topic: 'advising',
      sourceLabel: 'NSU Academic',
      sourceUrl: 'https://www.northsouth.edu/academic/',
      expiry: null
    });
    assert.equal(dup.status, 409, `Expected 409 for punctuation-stripped duplicate, got ${dup.status}`);

    // Delete approved entry removes from BOTH GitHub and KV manifest
    const del = await call('DELETE', `/chat-qa/approved/${appRes.json.id}`, mainAdminToken);
    assert.equal(del.status, 200);
    assert.equal(del.json.kvSynced, true);
    assert.equal(JSON.parse(kv.store.get('approved:manifest:v1')).entries.length, 0);
  });

  await check('Chat Q&A rejects > 10 extraVariants loudly instead of silently dropping', async () => {
    const r = await call('POST', '/chat-qa/approve', mainAdminToken, {
      question: 'Sample valid question here?',
      extraVariants: Array.from({ length: 11 }, (_, i) => `extra wording ${i + 1}`),
      answer: 'Valid answer text with enough characters.',
      lang: 'en',
      topic: 'general',
      sourceLabel: 'NSU ECE',
      sourceUrl: 'https://ece.northsouth.edu/',
      expiry: null
    });
    assert.equal(r.status, 400, `Expected 400 for > 10 extra variants, got ${r.status}`);
  });

  await check('Chat Q&A blocks HTML, Bengali script, STATUS:, and privacy info', async () => {
    for (const bad of [
      { question: '<b>Test?</b>', answer: 'Valid answer text here.' },
      { question: 'বাংলা প্রশ্ন কি?', answer: 'Valid answer text here.' },
      { question: 'Valid question?', answer: 'STATUS: UNVERIFIED answer text here.' },
      { question: 'My student ID 2111234042?', answer: 'Valid answer text here.' },
      { question: 'Valid question?', answer: 'Visit http://northsouth.edu/academic/' }
    ]) {
      const r = await call('POST', '/chat-qa/approve', mainAdminToken, {
        ...bad,
        lang: 'en',
        topic: 'general',
        sourceLabel: 'NSU ECE',
        sourceUrl: 'https://ece.northsouth.edu/',
        expiry: null
      });
      assert.equal(r.status, 400, `Expected 400 for ${JSON.stringify(bad)}`);
    }
  });

  await check('HTML select options match Worker allowlists 1:1', async () => {
    const fs = await import('node:fs');
    const html = fs.readFileSync(new URL('../../../public/admin/notices/index.html', import.meta.url), 'utf8');
    const ts = fs.readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
    const getSelect = (id) => {
      const m = html.match(new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`));
      assert.ok(m, `Missing select #${id}`);
      return [...m[1].matchAll(/value="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, '&'));
    };
    const getArr = (name) => {
      const m = ts.match(new RegExp(`const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\];`));
      assert.ok(m, `Missing array ${name}`);
      return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
    };
    assert.deepEqual(getSelect('fCategory').sort(), getArr('ALLOWED_CATEGORIES').sort());
    assert.deepEqual(getSelect('evAudience').sort(), getArr('EVENT_AUDIENCES').sort());
    assert.deepEqual(getSelect('qaTopic').sort(), getArr('ALLOWED_CHAT_TOPICS').sort());
    assert.deepEqual(getSelect('allQTopic').sort(), getArr('ALLOWED_CHAT_TOPICS').sort());
  });

  await check('All Questions lifecycle: list -> publish (removes inboxKey + syncs KV) -> dismiss', async () => {
    const qKey1 = 'qlog:v1:' + 'a'.repeat(32);
    const qKey2 = 'qlog:v1:' + 'b'.repeat(32);
    await kv.put(
      qKey1,
      JSON.stringify({
        v: 1,
        key: qKey1,
        question: 'Where is the IEEE Robotics locker located?',
        aiReply: 'I do not have verified info on that locker location.',
        reason: 'no_info',
        lang: 'en',
        hasHistory: false,
        count: 1,
        firstSeenAt: '2026-12-31T01:00:00Z',
        lastSeenAt: '2026-12-31T01:00:00Z',
        expiresAt: '2027-01-30'
      })
    );
    await kv.put(
      qKey2,
      JSON.stringify({
        v: 1,
        key: qKey2,
        question: 'What happens if Gemini fails during advising rush?',
        aiReply: '',
        reason: 'ai_failed',
        lang: 'en',
        hasHistory: false,
        count: 3,
        firstSeenAt: '2026-12-31T01:00:00Z',
        lastSeenAt: '2026-12-31T02:00:00Z',
        expiresAt: '2027-01-30'
      })
    );

    const list1 = await call('GET', '/all-questions', mainAdminToken);
    assert.equal(list1.status, 200);
    assert.equal(list1.json.items.length, 2);
    assert.equal(list1.json.items[0].key, qKey2, 'Should sort newest lastSeenAt first');

    // Publish qKey1 straight into GitHub + live KV and delete from inbox
    const pub = await call('POST', '/chat-qa/approve', mainAdminToken, {
      inboxKey: qKey1,
      question: 'Where is the IEEE Robotics locker located?',
      answer: 'Ask the IEEE NSU Student Branch officer desk in SAC for current locker details.',
      lang: 'en',
      topic: 'chapters',
      sourceLabel: 'IEEE NSU SB',
      sourceUrl: 'https://ieeensusb.org/',
      expiry: null
    });
    assert.equal(pub.status, 200);
    assert.equal(pub.json.kvSynced, true);
    assert.equal(kv.store.has(qKey1), false, 'Published inbox item must be removed automatically');
    const manifest = JSON.parse(kv.store.get('approved:manifest:v1'));
    assert.ok(manifest.entries.some((e) => e.id === pub.json.id));

    // Dismiss qKey2
    const dis = await call('DELETE', '/all-questions', mainAdminToken, { key: qKey2 });
    assert.equal(dis.status, 200);
    assert.equal(kv.store.has(qKey2), false);

    // Cleanup published entry
    const del = await call('DELETE', `/chat-qa/approved/${pub.json.id}`, mainAdminToken);
    assert.equal(del.status, 200);
  });

  await check('CORS normalizes trailing slash and case cleanly', async () => {
    const r = await call('GET', '/config', undefined, undefined, 'https://NSUEEE.com/');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://NSUEEE.com/');
  });

  await check('Event delete refuses to orphan poster on transient GitHub 502', async () => {
    const evList = await call('GET', '/events', acmToken);
    const ev = evList.json.events[0];
    const savedFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/contents/src/content/events/acm/')) {
        return new Response('{}', { status: 502 });
      }
      return savedFetch(input, init);
    };
    try {
      const r = await call('DELETE', `/events/acm/${ev.filename}`, acmToken, {
        sha: ev.sha,
        title: ev.data.title
      });
      assert.equal(r.status, 502);
      assert.ok(gh.files.has('public/media/events/acm/2026-12-acm-test.webp'), 'Poster must NOT be orphaned');
    } finally {
      globalThis.fetch = savedFetch;
    }
  });

  await check('Event edit refuses misleading upload error on transient GitHub 502', async () => {
    const evList = await call('GET', '/events', acmToken);
    const ev = evList.json.events[0];
    const savedFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/contents/src/content/events/acm/')) {
        return new Response('{}', { status: 502 });
      }
      return savedFetch(input, init);
    };
    try {
      const r = await call('PUT', `/events/acm/${ev.filename}`, acmToken, {
        sha: ev.sha,
        fields: {
          title: 'ACM Test Updated',
          startAt: '2026-12-31T10:00:00+06:00',
          venue: 'OAT',
          fee: 'Free',
          audience: 'All NSU Students',
          semesterTag: 'Fall 2026',
          posterAlt: 'ACM poster',
          summary: 'Updated ACM event summary.'
        }
      });
      assert.equal(r.status, 502);
      assert.match(r.json.error, /retry/i);
    } finally {
      globalThis.fetch = savedFetch;
    }
  });

  console.log(`ALL ADMIN WORKER TESTS PASSED (${passed}/${passed}).`);
} finally {
  globalThis.fetch = origFetch;
}
