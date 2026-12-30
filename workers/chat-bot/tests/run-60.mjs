import fs from 'node:fs/promises';
import path from 'node:path';
import { indexKnowledgeDocs, selectKnowledge } from '../src/router.ts';
import { buildKnowledgeAllowlist } from '../src/allowlist.ts';
import { buildSystemInstruction, sanitizePlainTextReplyWithStats } from '../src/prompt.ts';

const ROOT = process.cwd();
const KNOWLEDGE_DIR = path.join(ROOT, 'workers', 'chat-bot', 'knowledge');
const QUESTIONS_PATH = path.join(ROOT, 'workers', 'chat-bot', 'tests', 'questions-60.json');
const RESULTS_PATH = path.join(ROOT, 'workers', 'chat-bot', 'tests', 'results-60.json');

function getArg(prefix, fallback) {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const delayMs = Number.parseInt(getArg('--delay=', '12000'), 10);
const limitCount = Number.parseInt(getArg('--limit=', '60'), 10);
const modelOverride = getArg('--model=', '');
const outOverride = getArg('--out=', '');
const idsArg = getArg('--ids=', '');
const fresh = process.argv.includes('--fresh');

const outPath = outOverride ? path.resolve(ROOT, outOverride) : RESULTS_PATH;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadModelFromConfig() {
  if (modelOverride) return modelOverride;
  const raw = await fs.readFile(path.join(ROOT, 'workers', 'chat-bot', 'wrangler.jsonc'), 'utf8');
  const m = raw.match(/"GEMINI_MODEL"\s*:\s*"([^"]+)"/);
  return m ? m[1] : 'gemini-3.5-flash-lite';
}

function extractGeminiText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  // Join with '' (NOT '\n'): Gemini may split response parts mid-word or mid-email.
  return parts
    .filter((p) => p && p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

async function callGemini(apiKey, model, systemText, question) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: question }] }],
      generationConfig: { maxOutputTokens: 450 }
    })
  });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: resp.status, json, rawText: text.slice(0, 400) };
}

async function loadApiKey() {
  try {
    const devVars = await fs.readFile(path.join(ROOT, 'workers', 'chat-bot', '.dev.vars'), 'utf8');
    const line = devVars
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .find((l) => /^\s*GEMINI_API_KEY\s*=/.test(l));
    if (line) {
      let val = line.replace(/^\s*GEMINI_API_KEY\s*=\s*/, '').trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1).trim();
      }
      if (val && val !== 'PASTE_YOUR_KEY_HERE') return val;
    }
  } catch { /* fall back to environment variable */ }
  return process.env.GEMINI_API_KEY || '';
}

async function main() {
  const apiKey = await loadApiKey();
  if (!apiKey) {
    console.error('GEMINI_API_KEY is missing. Check workers/chat-bot/.dev.vars.');
    process.exit(1);
  }

  const model = await loadModelFromConfig();
  const names = (await fs.readdir(KNOWLEDGE_DIR)).filter((n) => n.endsWith('.txt')).sort();
  const docs = await Promise.all(
    names.map(async (file) => ({
      file,
      content: await fs.readFile(path.join(KNOWLEDGE_DIR, file), 'utf8')
    }))
  );
  const index = indexKnowledgeDocs(docs);
  const allowlist = buildKnowledgeAllowlist(docs);
  const allQuestions = JSON.parse(await fs.readFile(QUESTIONS_PATH, 'utf8'));
  const targetIds = idsArg
    ? new Set(idsArg.split(',').map((s) => Number.parseInt(s.trim(), 10)).filter(Boolean))
    : null;
  const questions = (targetIds
    ? allQuestions.filter((q) => targetIds.has(q.id))
    : allQuestions
  ).slice(0, limitCount);

  let results = [];
  if (!fresh) {
    try {
      results = JSON.parse(await fs.readFile(outPath, 'utf8')).results || [];
    } catch {
      results = [];
    }
  }
  const doneIds = new Set(results.filter((r) => r.ok).map((r) => r.id));

  console.log(`Running ${questions.length} questions using model=${model}, delay=${delayMs}ms, out=${path.relative(ROOT, outPath)} (resume done=${doneIds.size})...`);

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (doneIds.has(q.id)) continue;

    const routed = selectKnowledge(q.question, index, 20000);
    const systemText = buildSystemInstruction(routed.contextText, new Date(), routed.detectedBanglish);

    let attempt = 0;
    let entry = null;
    while (attempt < 4) {
      attempt++;
      const t0 = Date.now();
      try {
        const res = await callGemini(apiKey, model, systemText, q.question);
        const ms = Date.now() - t0;
        if (res.status === 429 || res.status === 503) {
          const wait = attempt * 30_000;
          console.log(`  Q[${q.id}] HTTP ${res.status} — backing off ${wait / 1000}s (attempt ${attempt}/4)`);
          await sleep(wait);
          continue;
        }
        if (res.status !== 200) {
          entry = {
            id: q.id,
            ok: false,
            status: res.status,
            lang: q.lang,
            topic: q.topic,
            question: q.question,
            error: res.json?.error?.message || res.rawText,
            files: [...new Set(routed.sections.map((s) => s.file))],
            contextChars: routed.totalChars,
            durationMs: ms
          };
          console.error(`  Q[${q.id}] FAILED HTTP ${res.status}: ${entry.error}`);
          if (res.status === 400 && /API_KEY_INVALID/i.test(String(entry.error))) {
            console.error('Stopping early: GEMINI_API_KEY is invalid.');
            process.exit(2);
          }
          break;
        }
        const rawReply = extractGeminiText(res.json);
        const rawPartsCount = res.json?.candidates?.[0]?.content?.parts?.length || 0;
        const cleaned = sanitizePlainTextReplyWithStats(rawReply, allowlist);
        entry = {
          id: q.id,
          ok: true,
          status: 200,
          lang: q.lang,
          promptMode: routed.detectedBanglish ? 'banglish' : 'english',
          topic: q.topic,
          question: q.question,
          reply: cleaned.text,
          rawHadNonLatin: cleaned.stats.hadNonLatinScript,
          rawNonLatinFound: cleaned.stats.nonLatinFound,
          strippedUrls: cleaned.stats.strippedUrls,
          strippedEmails: cleaned.stats.strippedEmails,
          rawPartsCount,
          files: [...new Set(routed.sections.map((s) => s.file))],
          contextChars: routed.totalChars,
          usage: res.json?.usageMetadata || null,
          durationMs: ms
        };
        const tags = [];
        if (cleaned.stats.hadNonLatinScript) tags.push('rawScript=' + cleaned.stats.nonLatinFound.join(','));
        if (cleaned.stats.strippedUrls.length) tags.push('strippedUrl=' + cleaned.stats.strippedUrls.length);
        if (cleaned.stats.strippedEmails.length) tags.push('strippedEmail=' + cleaned.stats.strippedEmails.length);
        console.log(`  Q[${String(q.id).padStart(2, '0')}] OK (${ms}ms, parts=${rawPartsCount}, mode=${entry.promptMode}${tags.length ? ', ' + tags.join(', ') : ''})`);
        break;
      } catch (err) {
        if (attempt >= 4) {
          entry = { id: q.id, ok: false, status: 0, lang: q.lang, topic: q.topic, question: q.question, error: err.message };
        } else {
          await sleep(15_000);
        }
      }
    }

    if (entry) {
      results = results.filter((r) => r.id !== q.id);
      results.push(entry);
      results.sort((a, b) => a.id - b.id);
      await fs.writeFile(
        outPath,
        JSON.stringify({ model, ranAt: new Date().toISOString(), count: results.length, results }, null, 2) + '\n',
        'utf8'
      );
    }

    if (i < questions.length - 1) {
      await sleep(delayMs);
    }
  }

  const okCount = results.filter((r) => r.ok).length;
  console.log(`\nFinished: ${okCount}/${questions.length} OK. Saved to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
