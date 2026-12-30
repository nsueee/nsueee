import fs from 'node:fs/promises';
import path from 'node:path';
import { buildKnowledgeAllowlist, validateAndFixTimes } from '../src/allowlist.ts';
import { indexKnowledgeDocs, selectKnowledge } from '../src/router.ts';
import { buildSystemInstruction, sanitizePlainTextReplyWithStats } from '../src/prompt.ts';

const ROOT = process.cwd();
const KNOWLEDGE_DIR = path.join(ROOT, 'workers', 'chat-bot', 'knowledge');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadApiKey() {
  const devVars = await fs.readFile(path.join(ROOT, 'workers', 'chat-bot', '.dev.vars'), 'utf8');
  const line = devVars.replace(/^\uFEFF/, '').split(/\r?\n/).find((l) => /^\s*GEMINI_API_KEY\s*=/.test(l));
  return line ? line.replace(/^\s*GEMINI_API_KEY\s*=\s*/, '').trim() : '';
}

async function main() {
  const names = (await fs.readdir(KNOWLEDGE_DIR)).filter((n) => n.endsWith('.txt')).sort();
  const docs = await Promise.all(names.map(async (file) => ({ file, content: await fs.readFile(path.join(KNOWLEDGE_DIR, file), 'utf8') })));
  const allowlist = buildKnowledgeAllowlist(docs);
  const index = indexKnowledgeDocs(docs);

  console.log('=== 1. ALLOWED TIMES IN KNOWLEDGE ===');
  console.log([...allowlist.allowedTimes].sort().join(', '));

  console.log('\n=== 2. TIME CHECKER UNIT TESTS ===');
  const sample = 'Morning: 08:00 AM - 11:10 AM, Afternoon: 02:40 AM - 05:50 PM, Office: 10:00 AM - 4:00 PM, Fake: 03:45 AM, Helpdesk: 8:00 AM - 10:00 PM';
  const checked = validateAndFixTimes(sample, allowlist);
  console.log('RESULT:', checked.text);
  console.log('FIXED: ', checked.fixedTimes);
  console.log('FLAGGED:', checked.flaggedTimes);
  if (!checked.text.includes('02:40 PM')) throw new Error('Expected 02:40 AM to flip to 02:40 PM');
  if (!checked.text.includes('[unverified time')) throw new Error('Expected 03:45 AM to be flagged');

  console.log('\n=== 3. LIVE RE-TEST: Q47 x3 + Q59 + IT/C-of-E/Lab Hours ===');
  const apiKey = await loadApiKey();
  const model = 'gemini-3.1-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const tests = [
    { label: 'Q47-run1', q: 'SAC 501, SAC 504 ar SAC 508 e kon kon EEE lab class hoy ar hardware lab er time slot gulo ki?' },
    { label: 'Q47-run2', q: 'SAC 501, SAC 504 ar SAC 508 e kon kon EEE lab class hoy ar hardware lab er time slot gulo ki?' },
    { label: 'Q47-run3', q: 'SAC 501, SAC 504 ar SAC 508 e kon kon EEE lab class hoy ar hardware lab er time slot gulo ki?' },
    { label: 'Q59-hours', q: 'ECE department office, advising room, Registrar office ar Controller of Examinations er room, hours ar official email ki?' },
    { label: 'Extra-times', q: 'What are the IT Helpdesk PABX hours, Controller of Examinations hours and lunch break, and the EEE hardware lab morning, midday, and afternoon time slots?' }
  ];

  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];
    const routed = selectKnowledge(t.q, index, 20000);
    const sys = buildSystemInstruction(routed.contextText, new Date(), routed.detectedBanglish);
    const t0 = Date.now();
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: t.q }] }],
        generationConfig: { maxOutputTokens: 450 }
      })
    });
    const ms = Date.now() - t0;
    const data = await resp.json();
    const raw = (data?.candidates?.[0]?.content?.parts || [])
      .filter((p) => p && p.thought !== true && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    const cleaned = sanitizePlainTextReplyWithStats(raw, allowlist);
    console.log(`\n--- ${t.label} (HTTP ${resp.status}, ${ms}ms, fixedTimes=${JSON.stringify(cleaned.stats.fixedTimes)}, flaggedTimes=${JSON.stringify(cleaned.stats.flaggedTimes)}, strippedUrls=${cleaned.stats.strippedUrls.length}) ---`);
    console.log(cleaned.text);
    if (i < tests.length - 1) await sleep(12_000);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
