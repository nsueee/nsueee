/* TinyASR single-threaded Web Worker (served from 'self' — no blob URLs, no eval, no SharedArrayBuffer) */
let MEM = null;
let x = null;
let vad = null;
const models = Object.create(null);
const BEAM = 4; // library default full-context second-pass beam width for max accuracy
let S = 0;
let M = 0;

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
  models[file] = m;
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

onmessage = (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      vad = new Uint8Array(m.vad);
      const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), {
        env: { now: () => performance.now() / 1000 }
      }).exports;
      x = ex;
      MEM = ex.memory;
      postMessage({ type: 'ready' });
    } else if (m.type === 'model') {
      const t0 = performance.now();
      loadModel(m.file, m.buf);
      postMessage({ type: 'loaded', file: m.file, ms: performance.now() - t0 });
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
