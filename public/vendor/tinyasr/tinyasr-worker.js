/* TinyASR single-threaded Web Worker with optional tinylid EN/BN auto-detection
 * (served from 'self' — no blob URLs, no eval, no SharedArrayBuffer)
 */
let MEM = null;
let x = null;
let vad = null;
let para = null;
let H = 0;
let ctl = null;
let runTask = null;
const SPIN = 2000;
const models = Object.create(null);

function parallel_for(n, task, ctx) {
  ctl[1] = n;
  ctl[4] = task;
  ctl[5] = ctx;
  Atomics.store(ctl, 2, 0);
  Atomics.store(ctl, 3, 0);
  Atomics.add(ctl, 0, 1);
  Atomics.notify(ctl, 0);
  for (;;) {
    const i = Atomics.add(ctl, 2, 1);
    if (i >= n) break;
    runTask(task, ctx, i);
  }
  for (let k = 0, done; (done = Atomics.load(ctl, 3)) < H; k++) {
    if (k > SPIN) Atomics.wait(ctl, 3, done, 1);
  }
}

async function instantiateEngine(m) {
  const now = () => performance.now() / 1000;
  if (m.mt && m.threads > 1 && self.crossOriginIsolated && typeof SharedArrayBuffer === 'function') {
    const helpers = [];
    let timeout = null;
    try {
      MEM = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
      ctl = new Int32Array(new SharedArrayBuffer(64));
      const mod = new WebAssembly.Module(m.mt);
      const ex = new WebAssembly.Instance(mod, { env: { memory: MEM, now, parallel_for } }).exports;
      runTask = ex.tinyasr_web_task;
      if (!runTask) throw new Error('not a threaded build');
      const STACK = 1 << 20;
      const alloc = ex.tinyasr_alloc;
      await new Promise((resolve, reject) => {
        let up = 0;
        timeout = setTimeout(() => reject(new Error('helper startup timed out')), 8000);
        for (let k = 1; k < m.threads; k++) {
          const w = new Worker('/vendor/tinyasr/tinyasr-helper.js');
          helpers.push(w);
          w.onerror = w.onmessageerror = (e) => {
            e.preventDefault();
            reject(e);
          };
          w.onmessage = () => {
            if (++up === m.threads - 1) resolve();
          };
          w.postMessage({
            mod,
            name: 'tinyasr',
            memory: MEM,
            ctl,
            top: alloc(STACK) + STACK,
            tls: alloc(ex.__tls_size.value),
            spin: SPIN
          });
        }
      });
      H = helpers.length;
      for (const w of helpers) {
        w.onerror = w.onmessageerror = w.onmessage = null;
      }
      return ex;
    } catch {
      helpers.forEach((w) => w.terminate());
      H = 0;
      runTask = null;
    } finally {
      if (timeout !== null) clearTimeout(timeout);
    }
  }
  const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), { env: { now } }).exports;
  MEM = ex.memory;
  return ex;
}
const BEAM = 4; // library default full-context second-pass beam width for max accuracy
let S = 0;
let M = 0;

// Optional tinylid state (for AUTO EN/BN mode)
let lidHandle = 0;
let lidNumLangs = 0;
let lidEnIdx = -1;
let lidBnIdx = -1;

function mem() {
  return new Uint8Array(MEM.buffer);
}

function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}

function put(bytes) {
  const p = x.tinyasr_alloc(bytes.length);
  mem().set(bytes, p);
  return [p, bytes.length];
}

function cstr(s) {
  return put(new TextEncoder().encode(s + '\0'));
}

function free(pair) {
  x.tinyasr_dealloc(pair[0], pair[1]);
}

function withPcm(samples, fn) {
  const p = x.tinyasr_alloc(samples.length * 4);
  new Float32Array(MEM.buffer, p, samples.length).set(samples);
  try {
    return fn(p);
  } finally {
    x.tinyasr_dealloc(p, samples.length * 4);
  }
}

function loadModel(file, buf) {
  if (models[file]) return;
  const a = put(new Uint8Array(buf));
  const v = put(vad);
  const err = x.tinyasr_alloc(256);
  mem()[err] = 0;
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a);
  free(v);
  const e = str(err);
  x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(e || 'Could not load model ' + file);
  if (para && typeof x.tinyasr_set_para === 'function') {
    const pb = put(para);
    const pe = x.tinyasr_alloc(256);
    mem()[pe] = 0;
    x.tinyasr_set_para(m, pb[0], pb[1], pe, 256);
    free(pb);
    x.tinyasr_dealloc(pe, 256);
  }
  if (H && typeof x.tinyasr_set_parallel_for === 'function') {
    x.tinyasr_set_parallel_for(m, x.tinyasr_web_parallel_for(), 0, H + 1);
  }
  models[file] = m;
}

function loadLid(buf) {
  if (lidHandle) return;
  const b = new Uint8Array(buf);
  const p = x.tinylid_alloc(b.length);
  mem().set(b, p);
  lidHandle = x.tinylid_load(p, b.length);
  x.tinylid_dealloc(p, b.length);
  if (!lidHandle) throw new Error('Could not load language detector');
  if (H && typeof x.tinylid_set_parallel_for === 'function') {
    x.tinylid_set_parallel_for(lidHandle, x.tinyasr_web_parallel_for(), 0, H + 1);
  }
  lidNumLangs = x.tinylid_num_languages(lidHandle);
  for (let i = 0; i < lidNumLangs; i++) {
    const code = str(x.tinylid_language(lidHandle, i));
    if (code === 'en') lidEnIdx = i;
    else if (code === 'bn') lidBnIdx = i;
  }
}

function predictEnOrBn(samples) {
  if (!lidHandle || lidEnIdx < 0 || lidBnIdx < 0) {
    return { lang: 'en', enProb: 0.5, bnProb: 0.5 };
  }
  const a = x.tinylid_alloc(samples.length * 4);
  const o = x.tinylid_alloc(lidNumLangs * 4);
  new Float32Array(MEM.buffer, a, samples.length).set(samples);
  const rc = (H && typeof x.tinylid_predict_parallel === 'function' ? x.tinylid_predict_parallel : x.tinylid_predict)(
    lidHandle,
    a,
    samples.length,
    16000,
    0,
    o
  );
  let enProb = 0;
  let bnProb = 0;
  if (rc === 0) {
    const probs = new Float32Array(MEM.buffer, o, lidNumLangs);
    enProb = probs[lidEnIdx] || 0;
    bnProb = probs[lidBnIdx] || 0;
  }
  x.tinylid_dealloc(a, samples.length * 4);
  x.tinylid_dealloc(o, lidNumLangs * 4);
  return { lang: bnProb >= enProb ? 'bn' : 'en', enProb, bnProb };
}

function newSession(lang) {
  const l = cstr(lang || '');
  const err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const p = x.tinyasr_session_new(M, l[0], x.tinyasr_clock(), BEAM, 0, err, 512);
  const e = str(err);
  free(l);
  x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(e || 'Could not start speech session');
  return p;
}

function stopSession() {
  if (!S) return;
  const raw = str(x.tinyasr_session_finish(S));
  x.tinyasr_session_free(S);
  S = 0;
  if (raw) {
    postMessage({ type: 'events', ev: JSON.parse(raw) });
  }
}

onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      vad = new Uint8Array(m.vad);
      para = m.para ? new Uint8Array(m.para) : null;
      x = await instantiateEngine(m);
      postMessage({ type: 'ready', threads: H + 1 });
    } else if (m.type === 'model') {
      const t0 = performance.now();
      loadModel(m.file, m.buf);
      postMessage({ type: 'loaded', file: m.file, ms: performance.now() - t0 });
    } else if (m.type === 'lid-init') {
      loadLid(m.buf);
      postMessage({ type: 'lid-ready' });
    } else if (m.type === 'lid-predict') {
      const res = predictEnOrBn(m.x);
      postMessage({ type: 'lid-result', ...res });
    } else if (m.type === 'start') {
      stopSession();
      M = models[m.file];
      if (!M) throw new Error('Model is not loaded yet: ' + m.file);
      S = newSession(m.lang);
      postMessage({ type: 'started', file: m.file, lang: m.lang });
    } else if (m.type === 'audio') {
      if (!S) return;
      const raw = str(withPcm(m.x, (p) => x.tinyasr_session_push(S, p, m.x.length)));
      if (raw) {
        postMessage({ type: 'events', ev: JSON.parse(raw) });
      }
    } else if (m.type === 'stop') {
      stopSession();
      postMessage({ type: 'stopped' });
    }
  } catch (err) {
    postMessage({ type: 'error', text: String((err && err.message) || err) });
  }
};
