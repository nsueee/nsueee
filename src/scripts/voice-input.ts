/**
 * On-device speech-to-text for TIPOLI powered by Telegram TinyASR (WebAssembly).
 * Features:
 *  - Only English (`en`), Bangla/Banglish (`bn`), and optional `auto` (EN/BN via tinylid).
 *  - Hands-free auto-stop after ~2.2s of silence once the user has spoken.
 *  - Same-origin AudioWorklet mic capture (with ScriptProcessorNode fallback).
 *  - Visual download progress bar + permanent offline caching in CacheStorage.
 *  - Strict submit/cancel lockout so old transcripts never leak into new recordings.
 */

import { normalizeVoiceTranscript } from '../utils/bn-to-banglish';

export type VoiceLang = 'en' | 'bn';
export type VoiceMode = 'auto' | 'en' | 'bn';

interface TinyAsrWord {
  text: string;
  join?: boolean;
  start?: number;
}

type TinyAsrEvent =
  | { type: 'commit'; words: TinyAsrWord[] }
  | { type: 'replace'; words: TinyAsrWord[] }
  | { type: 'partial'; open: TinyAsrWord[]; tail: TinyAsrWord[] };

interface WorkerMessage {
  type: 'ready' | 'loaded' | 'started' | 'events' | 'stopped' | 'error' | 'lid-ready' | 'lid-result';
  file?: string;
  lang?: string;
  ev?: TinyAsrEvent[];
  text?: string;
  enProb?: number;
  bnProb?: number;
}

interface ModelSpec {
  id: string;
  lang: VoiceLang;
  label: string;
  approxMb: number;
  parts: string[];
}

const BASE = '/vendor/tinyasr';
const CACHE_NAME = 'nsueee-tinyasr-v1';
const MODE_STORAGE_KEY = 'tipoli_voice_mode_v2';
const TARGET_SAMPLE_RATE = 16000;
const AUTO_SILENCE_MS = 2200;
const SPEECH_RMS_THRESHOLD = 0.015;
const LID_SAMPLE_COUNT = 24000; // 1.5s @ 16 kHz

const MODELS: Record<VoiceLang, ModelSpec> = {
  en: {
    id: 'en-ru-uk.tzf',
    lang: 'en',
    label: 'English',
    approxMb: 32,
    parts: [
      `${BASE}/models/en-ru-uk.tzf.gz.part0`,
      `${BASE}/models/en-ru-uk.tzf.gz.part1`
    ]
  },
  bn: {
    id: 'bn.tzf',
    lang: 'bn',
    label: 'Bangla',
    approxMb: 34,
    parts: [
      `${BASE}/models/bn.tzf.gz.part0`,
      `${BASE}/models/bn.tzf.gz.part1`
    ]
  }
};

export interface VoiceControllerOptions {
  micBtn: HTMLButtonElement;
  langBtn: HTMLButtonElement;
  statusEl: HTMLElement;
  input: HTMLTextAreaElement;
  onTranscriptChange: () => void;
  onFinalTranscript?: (text: string) => void;
  isBusy: () => boolean;
}

export interface VoiceControllerHandle {
  reset: () => void;
}

function readSavedMode(): VoiceMode {
  try {
    const v = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (v === 'auto' || v === 'en' || v === 'bn') return v;
    const legacy = window.localStorage.getItem('tipoli_voice_lang_v1');
    if (legacy === 'bn') return 'bn';
    return 'en';
  } catch {
    return 'en';
  }
}

function saveMode(mode: VoiceMode): void {
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage restrictions
  }
}

function nextMode(mode: VoiceMode): VoiceMode {
  if (mode === 'en') return 'bn';
  if (mode === 'bn') return 'auto';
  return 'en';
}

function modeBadge(mode: VoiceMode): string {
  if (mode === 'bn') return 'BN';
  if (mode === 'auto') return 'AUTO';
  return 'EN';
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / Math.max(1, samples.length));
}

function joinWords(words: TinyAsrWord[]): string {
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w || typeof w.text !== 'string') continue;
    if (w.text === '\n' || w.text === '\n\n') {
      out += ' ';
      continue;
    }
    if (out.length > 0 && !out.endsWith(' ') && !w.join) {
      out += ' ';
    }
    out += w.text;
  }
  return out.trim();
}

function createMicSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '9');
  rect.setAttribute('y', '2');
  rect.setAttribute('width', '6');
  rect.setAttribute('height', '11');
  rect.setAttribute('rx', '3');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M5 10a7 7 0 0 0 14 0');

  const line = document.createElementNS(ns, 'line');
  line.setAttribute('x1', '12');
  line.setAttribute('y1', '17');
  line.setAttribute('x2', '12');
  line.setAttribute('y2', '22');

  svg.append(rect, path, line);
  return svg;
}

function createStopSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');

  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '6');
  rect.setAttribute('y', '6');
  rect.setAttribute('width', '12');
  rect.setAttribute('height', '12');
  rect.setAttribute('rx', '2.5');

  svg.appendChild(rect);
  return svg;
}

async function gunzipArrayBuffer(buf: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Your browser does not support built-in gzip decompression.');
  }
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([buf]).stream().pipeThrough(ds);
  return await new Response(stream).arrayBuffer();
}

async function fetchWithCache(url: string, onBytes?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        const buf = await cached.arrayBuffer();
        onBytes?.(buf.byteLength, buf.byteLength);
        return buf;
      }
    } catch {
      cache = null;
    }
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Could not download ${url} (${res.status})`);
  }

  const totalHeader = Number(res.headers.get('content-length') || 0);
  if (!res.body || !onBytes) {
    const clone = res.clone();
    const buf = await res.arrayBuffer();
    onBytes?.(buf.byteLength, totalHeader || buf.byteLength);
    if (cache) {
      try {
        await cache.put(url, clone);
      } catch {
        // quota exceeded
      }
    }
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      got += value.byteLength;
      onBytes(got, totalHeader || got);
    }
  }

  const merged = new Uint8Array(got);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }

  if (cache) {
    try {
      await cache.put(
        url,
        new Response(merged.slice().buffer, { headers: { 'Content-Type': 'application/octet-stream' } })
      );
    } catch {
      // ignore quota failures
    }
  }

  return merged.buffer;
}

function supportsRelaxedSimd(): boolean {
  try {
    // Verified standard Relaxed SIMD probe (i8x16.relaxed_swizzle = 0xfd 0x80 0x02)
    const bytes = new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0,
      1, 5, 1, 96, 0, 1, 123,
      3, 2, 1, 0,
      10, 15, 1, 13, 0,
      65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11
    ]);
    return WebAssembly.validate(bytes);
  } catch {
    return false;
  }
}

function downsampleTo16k(input: Float32Array, fromRate: number): Float32Array {
  // 1. Remove mic DC offset for cleaner VAD & feature extraction
  let mean = 0;
  for (let i = 0; i < input.length; i++) mean += input[i];
  mean /= Math.max(1, input.length);

  // 2. Resample cleanly to 16 kHz (box-average anti-aliasing when downsampling)
  let out: Float32Array;
  if (fromRate === TARGET_SAMPLE_RATE) {
    out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) out[i] = input[i] - mean;
  } else {
    const ratio = fromRate / TARGET_SAMPLE_RATE;
    const outLen = Math.max(1, Math.round(input.length / ratio));
    out = new Float32Array(outLen);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < out.length) {
      const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i++) {
        accum += input[i] - mean;
        count++;
      }
      out[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
  }

  // 3. Gentle soft gain boost for quiet/distant phone mics (never boosts pure silence)
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    sumSq += v * v;
    const av = Math.abs(v);
    if (av > peak) peak = av;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, out.length));
  if (rms > 0.01 && rms < 0.075 && peak > 0) {
    const gain = Math.min(2.6, 0.09 / rms, 0.95 / peak);
    for (let i = 0; i < out.length; i++) {
      out[i] *= gain;
    }
  }

  return out;
}

interface BrowserSpeechResultAlternative {
  transcript: string;
}

interface BrowserSpeechResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechResultAlternative;
}

interface BrowserSpeechEvent {
  results: {
    length: number;
    [index: number]: BrowserSpeechResult;
  };
}

interface BrowserSpeechErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: BrowserSpeechEvent) => void) | null;
  onerror: ((ev: BrowserSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechCtor = new () => BrowserSpeechRecognition;

function getBrowserSpeechCtor(): BrowserSpeechCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: BrowserSpeechCtor;
    webkitSpeechRecognition?: BrowserSpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function attachVoiceInput(opts: VoiceControllerOptions): VoiceControllerHandle {
  const { micBtn, langBtn, statusEl, input, onTranscriptChange, onFinalTranscript, isBusy } = opts;

  const isTinyAsrSupported =
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioContext !== 'undefined';

  if (!isTinyAsrSupported) {
    micBtn.hidden = true;
    langBtn.hidden = true;
    return { reset: () => {} };
  }

  let onlineRec: BrowserSpeechRecognition | null = null;
  let onlineActive = false;
  let onlineFinalText = '';
  let onlineFallBackBlocked = false; // Always try Google online SpeechRecognition first when online
  let onlineWatchdog: number | null = null;
  let onlineFallbackNote = '';
  let onlineStage = 'init';

  function clearOnlineWatchdog(): void {
    if (onlineWatchdog !== null) {
      window.clearTimeout(onlineWatchdog);
      onlineWatchdog = null;
    }
  }

  let mode: VoiceMode = readSavedMode();
  let activeLang: VoiceLang = mode === 'bn' ? 'bn' : 'en';
  let worker: Worker | null = null;
  let workerReady: Promise<void> | null = null;
  const loadedModels = new Set<string>();
  const modelLoads = new Map<string, Promise<void>>();
  let lidReady = false;
  let lidLoadPromise: Promise<void> | null = null;

  let recording = false;
  let starting = false;
  let acceptingEvents = false;
  let stopping = false;
  let detectingLang = false;

  let audioCtx: AudioContext | null = null;
  let mediaStream: MediaStream | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let processorNode: ScriptProcessorNode | null = null;
  let pcmCarry: Float32Array = new Float32Array(0);
  let lidBuffer: Float32Array[] = [];
  let lidSampleCount = 0;

  let hasSpoken = false;
  let lastSpeechAt = 0;
  let silenceTimer: number | null = null;

  let prefixText = '';
  let committedWords: TinyAsrWord[] = [];
  let openWords: TinyAsrWord[] = [];
  let tailWords: TinyAsrWord[] = [];
  let pendingResolvers: Map<string, (val?: unknown) => void> = new Map();
  let statusTimer: number | null = null;

  function clearStatusTimer(): void {
    if (statusTimer !== null) {
      window.clearTimeout(statusTimer);
      statusTimer = null;
    }
  }

  function clearSilenceTimer(): void {
    if (silenceTimer !== null) {
      window.clearInterval(silenceTimer);
      silenceTimer = null;
    }
  }

  function clearTranscriptBuffers(): void {
    prefixText = '';
    committedWords = [];
    openWords = [];
    tailWords = [];
    lidBuffer = [];
    lidSampleCount = 0;
    hasSpoken = false;
    lastSpeechAt = 0;
  }

  function setStatus(
    text: string,
    tone: 'info' | 'recording' | 'error' = 'info',
    showCancel = false,
    progressPct?: number
  ): void {
    clearStatusTimer();
    if (!text) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      statusEl.removeAttribute('data-tone');
      return;
    }
    statusEl.hidden = false;
    statusEl.dataset.tone = tone;
    statusEl.textContent = '';

    const row = document.createElement('div');
    row.className = 'askai-voice-status-row';

    const textWrap = document.createElement('span');
    textWrap.className = 'askai-voice-status-text';
    if (tone === 'recording') {
      const dot = document.createElement('span');
      dot.className = 'askai-voice-dot';
      dot.setAttribute('aria-hidden', 'true');
      textWrap.appendChild(dot);
    }
    textWrap.appendChild(document.createTextNode(text));
    row.appendChild(textWrap);

    if (showCancel) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'askai-voice-cancel';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.setAttribute('aria-label', 'Cancel voice recording');
      cancelBtn.addEventListener('click', () => {
        void cancelRecording();
      });
      row.appendChild(cancelBtn);
    }

    statusEl.appendChild(row);

    if (typeof progressPct === 'number') {
      const track = document.createElement('div');
      track.className = 'askai-voice-progress';
      const fill = document.createElement('div');
      fill.className = 'askai-voice-progress-fill';
      fill.style.width = `${Math.max(2, Math.min(100, progressPct))}%`;
      track.appendChild(fill);
      statusEl.appendChild(track);
    }
  }

  function withFallbackNote(msg: string): string {
    return msg;
  }

  function syncLangButton(): void {
    langBtn.textContent = modeBadge(mode);
    langBtn.classList.toggle('is-auto', mode === 'auto');
    langBtn.disabled = recording || starting || stopping;
    const desc =
      mode === 'auto'
        ? 'Voice language: Auto (EN / BN). Tap to switch to English.'
        : mode === 'bn'
          ? 'Voice language: Bangla & Banglish. Tap to switch to Auto.'
          : 'Voice language: English. Tap to switch to Bangla & Banglish.';
    langBtn.setAttribute('aria-label', desc);
    langBtn.title = desc;
  }

  function syncMicButton(): void {
    micBtn.classList.toggle('is-recording', recording);
    micBtn.classList.toggle('is-loading', starting || stopping);
    micBtn.setAttribute('aria-pressed', recording ? 'true' : 'false');
    micBtn.setAttribute(
      'aria-label',
      recording
        ? 'Stop and send voice message'
        : starting
          ? 'Preparing offline voice model'
          : stopping
            ? 'Finishing voice transcription'
            : `Speak (${modeBadge(mode)})`
    );
    micBtn.title = recording ? 'Tap to stop & send' : `Voice input (${modeBadge(mode)})`;

    micBtn.textContent = '';
    micBtn.appendChild(recording ? createStopSvg() : createMicSvg());
  }

  function formatSpokenText(raw: string): string {
    return normalizeVoiceTranscript(raw, activeLang);
  }

  function updateInputFromTranscript(): void {
    const rawLive = joinWords([...committedWords, ...openWords, ...tailWords]);
    if (rawLive.length > 0) {
      hasSpoken = true;
      lastSpeechAt = performance.now();
    }
    const live = formatSpokenText(rawLive);
    const combined = prefixText ? (live ? `${prefixText} ${live}` : prefixText) : live;
    input.value = combined.slice(0, input.maxLength > 0 ? input.maxLength : 500);
    onTranscriptChange();
  }

  function resolveKey(key: string, val?: unknown): void {
    const r = pendingResolvers.get(key);
    if (r) {
      pendingResolvers.delete(key);
      r(val);
    }
  }

  function ensureWorker(): Promise<void> {
    if (workerReady) return workerReady;
    workerReady = new Promise<void>((resolve, reject) => {
      try {
        worker = new Worker(`${BASE}/tinyasr-worker.js`);
      } catch (err) {
        workerReady = null;
        reject(err);
        return;
      }

      worker.onmessage = (ev: MessageEvent<WorkerMessage>) => {
        const m = ev.data;
        if (m.type === 'ready') {
          resolve();
        } else if (m.type === 'loaded' && m.file) {
          loadedModels.add(m.file);
          resolveKey(`load:${m.file}`);
        } else if (m.type === 'lid-ready') {
          lidReady = true;
          resolveKey('lid-ready');
        } else if (m.type === 'lid-result') {
          resolveKey('lid-result', m.lang === 'bn' ? 'bn' : 'en');
        } else if (m.type === 'started') {
          resolveKey('started');
        } else if (m.type === 'stopped') {
          resolveKey('stopped');
        } else if (m.type === 'events' && Array.isArray(m.ev)) {
          if (!acceptingEvents) return;
          for (const e of m.ev) {
            if (e.type === 'commit') {
              committedWords.push(...e.words);
              openWords = [];
              tailWords = [];
            } else if (e.type === 'replace') {
              committedWords = [...e.words];
              openWords = [];
              tailWords = [];
            } else if (e.type === 'partial') {
              openWords = e.open || [];
              tailWords = e.tail || [];
            }
          }
          updateInputFromTranscript();
        } else if (m.type === 'error') {
          setStatus(`Voice error: ${m.text || 'unknown error'}`, 'error');
          resolveKey('started');
          resolveKey('stopped');
          resolveKey('lid-result', 'en');
        }
      };

      worker.onerror = (e) => {
        const msg = e.message || 'Voice worker failed to load.';
        setStatus(msg, 'error');
        workerReady = null;
        reject(new Error(msg));
      };

      (async () => {
        try {
          setStatus(withFallbackNote('Loading voice engine…'), 'info', false, 15);
          const relaxed = supportsRelaxedSimd();
          const wasmUrl = relaxed
            ? `${BASE}/tinyasr-relaxed.wasm`
            : `${BASE}/tinyasr.wasm`;
          const canMt =
            relaxed &&
            self.crossOriginIsolated &&
            typeof SharedArrayBuffer === 'function' &&
            (navigator.hardwareConcurrency || 1) >= 2;
          const [wasmBuf, mtBuf, vadGz, paraGz] = await Promise.all([
            fetchWithCache(wasmUrl).catch(() => fetchWithCache(`${BASE}/tinyasr.wasm`)),
            canMt ? fetchWithCache(`${BASE}/tinyasr-mt-relaxed.wasm`).catch(() => null) : Promise.resolve(null),
            fetchWithCache(`${BASE}/models/silero_vad.onnx.gz`),
            fetchWithCache(`${BASE}/models/tinypar.tpar.gz`).catch(() => null)
          ]);
          const vadBuf = await gunzipArrayBuffer(vadGz);
          const paraBuf = paraGz ? await gunzipArrayBuffer(paraGz).catch(() => null) : null;
          const transfer: Transferable[] = [vadBuf];
          if (paraBuf) transfer.push(paraBuf);
          const threads = canMt ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
          worker?.postMessage(
            { type: 'init', wasm: wasmBuf, mt: mtBuf, threads, vad: vadBuf, para: paraBuf },
            transfer
          );
        } catch (err) {
          workerReady = null;
          reject(err);
        }
      })();
    });
    return workerReady;
  }

  async function ensureLid(): Promise<void> {
    if (lidReady) return;
    if (lidLoadPromise) return lidLoadPromise;
    lidLoadPromise = (async () => {
      await ensureWorker();
      setStatus(withFallbackNote('Loading auto language detector…'), 'info', false, 20);
      const gz = await fetchWithCache(`${BASE}/models/tinylid.bin.gz`, (loaded, total) => {
        const pct = Math.min(99, Math.round((loaded / Math.max(1, total)) * 100));
        setStatus(withFallbackNote(`Downloading auto-detect model… ${pct}%`), 'info', false, pct);
      });
      const buf = await gunzipArrayBuffer(gz);
      await new Promise<void>((resolve) => {
        pendingResolvers.set('lid-ready', () => resolve());
        worker?.postMessage({ type: 'lid-init', buf }, [buf]);
      });
    })();
    try {
      await lidLoadPromise;
    } catch (err) {
      lidLoadPromise = null;
      throw err;
    }
  }

  async function ensureModel(spec: ModelSpec): Promise<void> {
    if (loadedModels.has(spec.id)) return;
    const existing = modelLoads.get(spec.id);
    if (existing) return existing;

    const p = (async () => {
      await ensureWorker();
      const loadedPerPart = new Array<number>(spec.parts.length).fill(0);
      const totalPerPart = new Array<number>(spec.parts.length).fill(
        (spec.approxMb * 1024 * 1024) / spec.parts.length
      );

      const reportProgress = () => {
        const got = loadedPerPart.reduce((a, b) => a + b, 0);
        const tot = totalPerPart.reduce((a, b) => a + b, 0);
        const pct = Math.min(99, Math.round((got / Math.max(1, tot)) * 100));
        setStatus(withFallbackNote(`Downloading ${spec.label} model… ${pct}% (offline cache)`), 'info', false, pct);
      };

      reportProgress();
      const partBufs = await Promise.all(
        spec.parts.map((url, idx) =>
          fetchWithCache(url, (loaded, total) => {
            loadedPerPart[idx] = loaded;
            if (total > 0) totalPerPart[idx] = total;
            reportProgress();
          })
        )
      );

      setStatus(withFallbackNote(`Preparing ${spec.label} model…`), 'info', false, 100);
      const totalLen = partBufs.reduce((sum, b) => sum + b.byteLength, 0);
      const joined = new Uint8Array(totalLen);
      let off = 0;
      for (const b of partBufs) {
        joined.set(new Uint8Array(b), off);
        off += b.byteLength;
      }

      const modelBuf = await gunzipArrayBuffer(joined.buffer);
      await new Promise<void>((resolve) => {
        pendingResolvers.set(`load:${spec.id}`, () => resolve());
        worker?.postMessage({ type: 'model', file: spec.id, buf: modelBuf }, [modelBuf]);
      });
    })();

    modelLoads.set(spec.id, p);
    try {
      await p;
    } catch (err) {
      modelLoads.delete(spec.id);
      throw err;
    }
  }

  function releaseAudio(): void {
    clearSilenceTimer();
    if (workletNode) {
      workletNode.port.onmessage = null;
      try {
        workletNode.disconnect();
      } catch {
        // ignore
      }
      workletNode = null;
    }
    if (processorNode) {
      processorNode.onaudioprocess = null;
      try {
        processorNode.disconnect();
      } catch {
        // ignore
      }
      processorNode = null;
    }
    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        // ignore
      }
      sourceNode = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    pcmCarry = new Float32Array(0);
  }

  async function startAsrSession(lang: VoiceLang, replayChunks: Float32Array[]): Promise<void> {
    activeLang = lang;
    const spec = MODELS[lang];
    await ensureModel(spec);
    if (!recording && !detectingLang) return;

    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => resolve(), 4000);
      pendingResolvers.set('started', () => {
        window.clearTimeout(timer);
        resolve();
      });
      worker?.postMessage({ type: 'start', file: spec.id, lang: spec.lang });
    });

    acceptingEvents = true;
    for (const ch of replayChunks) {
      const copy = ch.slice();
      worker?.postMessage({ type: 'audio', x: copy }, [copy.buffer]);
    }
    setStatus(
      lang === 'bn' ? 'Listening (Bangla / Banglish)…' : 'Listening (English)…',
      'recording',
      true
    );
  }

  async function handlePcmFrame(rawFrame: Float32Array): Promise<void> {
    if (!recording || !worker || !audioCtx) return;
    const resampled = downsampleTo16k(rawFrame, audioCtx.sampleRate || 48000);

    // Energy-based speech activity detection for hands-free auto-stop
    if (computeRms(resampled) > SPEECH_RMS_THRESHOLD) {
      hasSpoken = true;
      lastSpeechAt = performance.now();
    }

    if (detectingLang) {
      lidBuffer.push(resampled);
      lidSampleCount += resampled.length;
      if (lidSampleCount >= LID_SAMPLE_COUNT) {
        detectingLang = false;
        const merged = new Float32Array(lidSampleCount);
        let off = 0;
        for (const ch of lidBuffer) {
          merged.set(ch, off);
          off += ch.length;
        }
        const savedChunks = lidBuffer;
        lidBuffer = [];
        lidSampleCount = 0;

        setStatus('Detecting language…', 'info', true);
        const detected = await new Promise<VoiceLang>((resolve) => {
          const timer = window.setTimeout(() => resolve('en'), 3000);
          pendingResolvers.set('lid-result', (val) => {
            window.clearTimeout(timer);
            resolve(val === 'bn' ? 'bn' : 'en');
          });
          worker?.postMessage({ type: 'lid-predict', x: merged });
        });
        if (recording) {
          await startAsrSession(detected, savedChunks);
        }
      }
      return;
    }

    if (!acceptingEvents) return;
    const merged = new Float32Array(pcmCarry.length + resampled.length);
    merged.set(pcmCarry, 0);
    merged.set(resampled, pcmCarry.length);

    const CHUNK = 1600; // 100 ms @ 16 kHz
    let pos = 0;
    while (pos + CHUNK <= merged.length) {
      const slice = merged.slice(pos, pos + CHUNK);
      worker.postMessage({ type: 'audio', x: slice }, [slice.buffer]);
      pos += CHUNK;
    }
    pcmCarry = merged.slice(pos);
  }

  async function cancelRecording(): Promise<void> {
    if (!recording && !starting && !onlineActive) return;
    recording = false;
    starting = false;
    stopping = false;
    detectingLang = false;
    acceptingEvents = false;
    clearOnlineWatchdog();
    if (onlineRec) {
      try {
        onlineRec.onend = null;
        onlineRec.onerror = null;
        onlineRec.onresult = null;
        onlineRec.abort();
      } catch {
        // ignore
      }
      onlineRec = null;
    }
    onlineActive = false;
    onlineFinalText = '';
    onlineFallbackNote = '';
    releaseAudio();
    clearTranscriptBuffers();
    input.value = '';
    onTranscriptChange();
    syncMicButton();
    syncLangButton();
    setStatus('', 'info');

    if (worker) {
      worker.postMessage({ type: 'stop' });
    }
  }

  async function stopRecording(autoSubmit = true): Promise<void> {
    if (onlineActive) {
      clearOnlineWatchdog();
      const rec = onlineRec;
      onlineRec = null;
      onlineActive = false;
      recording = false;
      starting = false;
      stopping = false;
      clearSilenceTimer();
      try {
        rec?.stop();
      } catch {
        // ignore
      }
      const finalText = formatSpokenText((onlineFinalText || input.value).trim());
      onlineFinalText = '';
      clearTranscriptBuffers();
      syncMicButton();
      syncLangButton();
      if (finalText && autoSubmit && onFinalTranscript) {
        input.value = '';
        onTranscriptChange();
        setStatus('', 'info');
        onFinalTranscript(finalText);
      } else if (finalText) {
        input.value = finalText.slice(0, input.maxLength > 0 ? input.maxLength : 500);
        onTranscriptChange();
        setStatus('', 'info');
        input.focus();
      } else {
        input.value = '';
        onTranscriptChange();
        // Keep any specific error message already shown on screen instead of wiping it out!
        if (statusEl.dataset.tone !== 'error') {
          setStatus('No speech detected. Tap the mic and speak closer.', 'info');
          statusTimer = window.setTimeout(() => {
            if (!recording && !starting && !stopping && statusEl.dataset.tone !== 'error') {
              setStatus('', 'info');
            }
          }, 3000);
        }
      }
      return;
    }
    if (!recording && !starting) return;
    if (stopping) return;

    const wasRecording = recording;
    recording = false;
    starting = false;
    stopping = true;
    detectingLang = false;
    clearSilenceTimer();
    syncMicButton();
    syncLangButton();

    if (wasRecording && acceptingEvents && worker && pcmCarry.length > 0) {
      const tailChunk = pcmCarry;
      pcmCarry = new Float32Array(0);
      worker.postMessage({ type: 'audio', x: tailChunk }, [tailChunk.buffer]);
    }
    releaseAudio();

    if (wasRecording && acceptingEvents) {
      setStatus('Finishing transcript…', 'info');
    }

    if (worker && wasRecording && acceptingEvents) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => resolve(), 2500);
        pendingResolvers.set('stopped', () => {
          window.clearTimeout(timer);
          resolve();
        });
        worker?.postMessage({ type: 'stop' });
      });
    }

    acceptingEvents = false;
    stopping = false;

    const finalText = formatSpokenText(input.value.trim());
    clearTranscriptBuffers();

    syncMicButton();
    syncLangButton();

    if (finalText) {
      if (autoSubmit && onFinalTranscript) {
        input.value = '';
        onTranscriptChange();
        setStatus('', 'info');
        onFinalTranscript(finalText);
      } else {
        input.value = finalText.slice(0, input.maxLength > 0 ? input.maxLength : 500);
        onTranscriptChange();
        setStatus('', 'info');
        input.focus();
      }
    } else {
      input.value = '';
      onTranscriptChange();
      setStatus('No speech detected. Tap the mic and speak a bit closer.', 'info');
      statusTimer = window.setTimeout(() => {
        if (!recording && !starting && !stopping && statusEl.dataset.tone !== 'error') {
          setStatus('', 'info');
        }
      }, 2800);
    }
  }

  function tryStartOnlineSpeech(overrideLang?: string): boolean {
    if (onlineFallBackBlocked) return false;
    const speechCtor = getBrowserSpeechCtor();
    if (!speechCtor) return false;
    try {
      const rec = new speechCtor();
      const isMobileUa = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      activeLang = mode === 'en' ? 'en' : 'bn';
      const targetLang = overrideLang || (mode === 'en' ? 'en-US' : 'bn-BD');
      rec.lang = targetLang;
      // Android Chrome's SpeechRecognition works reliably only with continuous = false
      rec.continuous = !isMobileUa;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      prefixText = input.value.trim();
      onlineFinalText = '';
      if (!overrideLang) onlineFallbackNote = '';
      onlineStage = `starting(${targetLang})`;
      hasSpoken = false;
      lastSpeechAt = performance.now();
      onlineRec = rec;
      onlineActive = true;
      recording = true;
      starting = false;

      const label =
        mode === 'en'
          ? 'Listening (English)…'
          : mode === 'bn'
            ? 'Listening (Bangla / Banglish)…'
            : 'Listening (Auto BN / EN)…';

      // If Google Voice doesn't open the mic within 2s, switch seamlessly to offline TinyASR
      clearOnlineWatchdog();
      onlineWatchdog = window.setTimeout(() => {
        if (onlineActive && !hasSpoken && isTinyAsrSupported) {
          onlineFallBackBlocked = true; // Next taps stay instant for this visit
          try {
            rec.onend = null;
            rec.onerror = null;
            rec.onresult = null;
            rec.abort();
          } catch {
            // ignore
          }
          onlineRec = null;
          onlineActive = false;
          recording = false;
          clearSilenceTimer();
          void startTinyAsrRecording();
        }
      }, 2000);

      // Attach lifecycle diagnostics so we know the exact stage Google Chrome reaches
      const rAny = rec as unknown as {
        onstart: (() => void) | null;
        onaudiostart: (() => void) | null;
        onspeechstart: (() => void) | null;
      };
      rAny.onstart = () => {
        if (!onlineActive) return;
        onlineStage = `onstart(${targetLang})`;
      };
      rAny.onaudiostart = () => {
        if (!onlineActive) return;
        clearOnlineWatchdog();
        onlineStage = `mic-open(${targetLang})`;
        setStatus(label, 'recording', true);
      };
      rAny.onspeechstart = () => {
        if (!onlineActive) return;
        onlineStage = `hearing-speech(${targetLang})`;
      };

      rec.onresult = (ev: BrowserSpeechEvent) => {
        if (!onlineActive) return;
        onlineStage = `onresult(${targetLang})`;
        let combined = '';
        if (!rec.continuous && ev.results.length > 0) {
          // Single-utterance mobile mode: take the latest cumulative result to avoid duplicates
          const last = ev.results[ev.results.length - 1];
          combined = last && last[0] && typeof last[0].transcript === 'string' ? last[0].transcript.trim() : '';
        } else {
          for (let i = 0; i < ev.results.length; i++) {
            const res = ev.results[i];
            if (res && res[0] && typeof res[0].transcript === 'string') {
              combined += (combined ? ' ' : '') + res[0].transcript.trim();
            }
          }
        }
        if (combined) {
          clearOnlineWatchdog();
          hasSpoken = true;
          lastSpeechAt = performance.now();
          onlineFinalText = combined;
          const formatted = formatSpokenText(combined);
          const full = prefixText ? `${prefixText} ${formatted}` : formatted;
          input.value = full.slice(0, input.maxLength > 0 ? input.maxLength : 500);
          onTranscriptChange();
        }
      };

      rec.onerror = (ev: BrowserSpeechErrorEvent) => {
        if (!onlineActive) return;
        clearOnlineWatchdog();
        const errCode = ev.error || 'unknown';
        // Automatic bn-BD -> bn-IN retry on Android Chrome if bn-BD isn't supported
        if (errCode === 'language-not-supported' && targetLang === 'bn-BD') {
          onlineRec = null;
          onlineActive = false;
          recording = false;
          clearSilenceTimer();
          if (tryStartOnlineSpeech('bn-IN')) return;
        }
        // Fall back to offline TinyASR if browser blocks/fails online speech — AND keep the exact reason visible!
        if (
          errCode === 'network' ||
          errCode === 'service-not-allowed' ||
          errCode === 'language-not-supported' ||
          errCode === 'audio-capture' ||
          (!hasSpoken && errCode === 'aborted')
        ) {
          onlineFallBackBlocked = true;
          onlineRec = null;
          onlineActive = false;
          recording = false;
          clearSilenceTimer();
          if (isTinyAsrSupported) {
            void startTinyAsrRecording();
          } else {
            syncMicButton();
            syncLangButton();
            setStatus('Voice input is not available in this browser.', 'error');
          }
          return;
        }
        if (errCode === 'not-allowed') {
          onlineFallBackBlocked = true;
          onlineRec = null;
          onlineActive = false;
          recording = false;
          clearSilenceTimer();
          if (isTinyAsrSupported) {
            void startTinyAsrRecording();
          } else {
            syncMicButton();
            syncLangButton();
            setStatus('Allow microphone access to speak.', 'error');
          }
          return;
        }
        onlineFallbackNote = '';
      };

      rec.onend = () => {
        clearOnlineWatchdog();
        if (onlineActive) {
          void stopRecording(true);
        }
      };

      // Call rec.start() synchronously FIRST inside the click gesture before DOM changes!
      rec.start();

      if (isMobileUa) input.blur();
      syncMicButton();
      syncLangButton();
      setStatus(label, 'recording', true);

      silenceTimer = window.setInterval(() => {
        if (!onlineActive || !hasSpoken) return;
        if (performance.now() - lastSpeechAt >= AUTO_SILENCE_MS) {
          void stopRecording(true);
        }
      }, 250);

      return true;
    } catch (err) {
      onlineRec = null;
      onlineActive = false;
      recording = false;
      onlineFallbackNote = `Google start failed: ${err instanceof Error ? err.name : 'error'}`;
      return false;
    }
  }

  async function startTinyAsrRecording(fallbackNote = ''): Promise<void> {
    if (fallbackNote) onlineFallbackNote = fallbackNote;
    if (!isTinyAsrSupported) {
      setStatus('Offline voice is not supported in this browser.', 'error');
      return;
    }
    if (recording || starting || stopping || isBusy()) return;
    starting = true;
    acceptingEvents = false;
    clearTranscriptBuffers();
    syncMicButton();
    syncLangButton();

    try {
      let acquiredStream: MediaStream | null = null;
      const streamPromise = navigator.mediaDevices
        .getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        })
        .then((s) => {
          acquiredStream = s;
          if (!starting) {
            s.getTracks().forEach((t) => t.stop());
          }
          return s;
        });

      const prepPromise = mode === 'auto' ? ensureLid() : ensureModel(MODELS[mode]);
      let stream: MediaStream;
      try {
        [stream] = await Promise.all([streamPromise, prepPromise]);
      } catch (err) {
        if (acquiredStream) {
          acquiredStream.getTracks().forEach((t) => t.stop());
        }
        throw err;
      }
      if (!starting) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStream = stream;
      prefixText = input.value.trim();
      if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        input.blur();
      }
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      sourceNode = audioCtx.createMediaStreamSource(stream);

      // Prefer modern AudioWorklet (same-origin file); gracefully fall back to ScriptProcessorNode
      let usedWorklet = false;
      if (audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await audioCtx.audioWorklet.addModule(`${BASE}/pcm-worklet.js`);
          workletNode = new AudioWorkletNode(audioCtx, 'tipoli-pcm-capture');
          workletNode.port.onmessage = (e: MessageEvent<Float32Array>) => {
            if (e.data) void handlePcmFrame(e.data);
          };
          sourceNode.connect(workletNode);
          workletNode.connect(audioCtx.destination);
          usedWorklet = true;
        } catch {
          workletNode = null;
        }
      }

      if (!usedWorklet) {
        processorNode = audioCtx.createScriptProcessor(4096, 1, 1);
        processorNode.onaudioprocess = (e) => {
          void handlePcmFrame(e.inputBuffer.getChannelData(0));
        };
        sourceNode.connect(processorNode);
        processorNode.connect(audioCtx.destination);
      }

      starting = false;
      recording = true;
      syncMicButton();
      syncLangButton();

      if (mode === 'auto') {
        detectingLang = true;
        setStatus('Listening (Auto EN / BN)…', 'recording', true);
      } else {
        detectingLang = false;
        await startAsrSession(mode, []);
      }

      // Hands-free auto-stop after ~2.2s of silence once the user has spoken
      silenceTimer = window.setInterval(() => {
        if (!recording || detectingLang || !hasSpoken) return;
        if (performance.now() - lastSpeechAt >= AUTO_SILENCE_MS) {
          void stopRecording(true);
        }
      }, 250);
    } catch (err) {
      releaseAudio();
      starting = false;
      recording = false;
      stopping = false;
      detectingLang = false;
      acceptingEvents = false;
      clearTranscriptBuffers();
      syncMicButton();
      syncLangButton();
      const name = err instanceof Error ? err.name : '';
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      console.error('[tipoli-voice] Failed to start voice input:', err);
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatus('Allow microphone access to speak.', 'error');
      } else {
        setStatus(`Could not start voice input${detail}. Please try again.`, 'error');
      }
    }
  }

  async function startRecording(): Promise<void> {
    if (recording || starting || stopping || isBusy()) return;
    // Prefer higher-accuracy free online browser speech when available; auto-fallback to offline TinyASR
    if (tryStartOnlineSpeech()) return;
    await startTinyAsrRecording();
  }

  langBtn.addEventListener('click', () => {
    if (recording || starting || stopping) return;
    mode = nextMode(mode);
    activeLang = mode === 'bn' ? 'bn' : 'en';
    saveMode(mode);
    syncLangButton();
    syncMicButton();
    const label =
      mode === 'auto'
        ? 'Voice set to Auto (EN / BN)'
        : mode === 'bn'
          ? 'Voice set to Bangla / Banglish'
          : 'Voice set to English';
    setStatus(label, 'info');
    statusTimer = window.setTimeout(() => {
      if (!recording && !starting && !stopping && statusEl.dataset.tone === 'info') {
        setStatus('', 'info');
      }
    }, 1800);
  });

  micBtn.addEventListener('click', () => {
    if (recording) {
      void stopRecording(true);
    } else if (starting) {
      void cancelRecording();
    } else if (!stopping) {
      void startRecording();
    }
  });

  // When user taps Send ↑ or presses Enter while recording, keep the box empty and stop cleanly
  input.form?.addEventListener('submit', () => {
    const wasActive = recording || starting || onlineActive;
    clearOnlineWatchdog();
    if (onlineRec) {
      try {
        onlineRec.onend = null;
        onlineRec.onerror = null;
        onlineRec.onresult = null;
        onlineRec.abort();
      } catch {
        // ignore
      }
      onlineRec = null;
    }
    onlineActive = false;
    onlineFinalText = '';
    recording = false;
    starting = false;
    stopping = false;
    detectingLang = false;
    acceptingEvents = false;
    releaseAudio();
    clearTranscriptBuffers();
    input.value = '';
    onTranscriptChange();
    syncMicButton();
    syncLangButton();
    setStatus('', 'info');
    if (wasActive && worker) {
      worker.postMessage({ type: 'stop' });
    }
  });

  syncLangButton();
  syncMicButton();

  return {
    reset: () => {
      if (recording || starting) {
        void cancelRecording();
      } else {
        acceptingEvents = false;
        stopping = false;
        detectingLang = false;
        clearTranscriptBuffers();
        setStatus('', 'info');
        syncMicButton();
        syncLangButton();
      }
    }
  };
}
