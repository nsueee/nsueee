# TIPOLI Voice-to-Banglish System Guide

This is the organized reference for TIPOLI's offline speech-to-text system (**English + Bangla / Banglish**).

## 1. How It Works (End-to-End Flow)

```
Microphone (16 kHz mono PCM)
  -> TinyASR Web Worker (public/vendor/tinyasr/tinyasr-worker.js, BEAM = 4)
  -> Live transcript (English or Bangla script)
  -> normalizeVoiceTranscript(text, lang) (src/utils/bn-to-banglish.ts)
     reads customizable mappings from src/data/voice-dictionary.json
  -> Clean Banglish / English in the chat box
  -> Automatic sendQuestion() when the user stops speaking
  -> Hits TIPOLI's instant local matcher, tuition calc, intent engine, and cache
```

## 2. File Map

| File | Purpose |
|---|---|
| `public/vendor/tinyasr/tinyasr.wasm` | TinyASR WebAssembly engine (0.84 MB, Apache 2.0) |
| `public/vendor/tinyasr/tinyasr-worker.js` | Same-origin Web Worker (`BEAM = 4`, no `blob:` URLs, no `SharedArrayBuffer`) |
| `public/vendor/tinyasr/models/silero_vad.onnx.gz` | Silero Voice Activity Detection (1.85 MB) |
| `public/vendor/tinyasr/models/en-ru-uk.tzf.gz.part0` + `part1` | English model split under 25 MiB for Cloudflare free tier |
| `public/vendor/tinyasr/models/bn.tzf.gz.part0` + `part1` | Dedicated Bangla model split under 25 MiB for Cloudflare free tier |
| `src/data/voice-dictionary.json` | **Single source of truth** for Bangla phrases, words, and English ASR fixes |
| `src/utils/bn-to-banglish.ts` | Transliteration engine + suffix handler + course/grade post-processor |
| `src/scripts/voice-input.ts` | Mic capture, buffer flush, offline model caching (`CacheStorage`), live UI updates |
| `scripts/add-voice-term.mjs` | CLI helper to add new dictionary entries and auto-run tests |
| `scripts/test-bn-to-banglish.mjs` | 155-case accuracy benchmark (currently **155/155 = 100.0%**) |
| Dictionary size (`v2`) | **442 phrases**, **716 words**, **182 English ASR fixes** |

## 3. How to Grow Accuracy Over Time

Whenever a user says a word or phrase that gets misheard or converted awkwardly, add it to the dictionary without touching the engine code:

```bash
# Single Bangla word -> Banglish
node scripts/add-voice-term.mjs word "রেজিস্ট্রেশনের" "registration er"

# Multi-word Bangla phrase -> Banglish
node scripts/add-voice-term.mjs phrase "ল্যাব ফাইনাল" "lab final"

# Common English ASR slip -> corrected text
node scripts/add-voice-term.mjs en "eye e e e" "IEEE"
```

The script automatically updates `src/data/voice-dictionary.json` and runs `scripts/test-bn-to-banglish.mjs` to ensure nothing regressed. Add the new sentence to `scripts/test-bn-to-banglish.mjs` as well so it stays locked in forever.

## 4. Security & Free-Tier Rules

- **$0 permanently**: all assets are self-hosted in `public/vendor/tinyasr/` (no paid storage, no API keys, no external CDNs).
- **25 MiB asset limit**: both language models are split into two ~16–17 MiB chunks and reassembled in the browser.
- **Offline caching**: each student downloads only the language they choose (`EN` or `BN`) once; it stays cached in `CacheStorage`.
- **Strict headers**: `public/_headers` permits `microphone=(self)`, `'wasm-unsafe-eval'`, and `worker-src 'self'`.
