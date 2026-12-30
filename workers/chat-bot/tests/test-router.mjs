import fs from 'node:fs/promises';
import path from 'node:path';
import { indexKnowledgeDocs, selectKnowledge } from '../src/router.ts';

const ROOT = process.cwd();
const KNOWLEDGE_DIR = path.join(ROOT, 'workers', 'chat-bot', 'knowledge');
const QUESTIONS_PATH = path.join(ROOT, 'workers', 'chat-bot', 'tests', 'questions-60.json');

const EXPECTED_FILES_BY_ID = {
  1: ['03-'], 2: ['03-'], 3: ['03-'], 4: ['03-'], 5: ['03-'], 6: ['03-'],
  7: ['03-'], 8: ['03-'], 9: ['03-'], 10: ['03-'], 11: ['03-'], 12: ['03-', '09-'], 13: ['03-'],
  14: ['03-'], 15: ['03-'], 16: ['03-'], 17: ['03-'], 18: ['03-'],
  19: ['03-'], 20: ['03-', '10-'], 21: ['03-', '10-'], 22: ['03-', '10-'], 23: ['03-', '10-'], 24: ['10-', '06-'],
  25: ['03-'], 26: ['03-', '10-'], 27: ['03-', '02-'], 28: ['03-', '02-'], 29: ['03-', '02-'], 30: ['03-', '02-'],
  31: ['03-', '02-'], 32: ['03-', '02-'], 33: ['03-', '02-'], 34: ['03-', '02-'],
  35: ['03-', '02-'], 36: ['03-', '02-'],
  37: ['03-', '02-'], 38: ['03-'], 39: ['03-', '02-'], 40: ['03-'],
  41: ['03-'], 42: ['03-'], 43: ['03-', '06-'], 44: ['03-', '09-'], 45: ['03-', '09-'],
  46: ['05-'], 47: ['05-'], 48: ['05-'], 49: ['05-'], 50: ['05-'],
  51: ['06-'], 52: ['06-', '12-'], 53: ['06-', '12-'], 54: ['06-'], 55: ['06-'],
  56: ['07-'], 57: ['07-'], 58: ['07-'], 59: ['09-'], 60: ['09-']
};

async function main() {
  const names = (await fs.readdir(KNOWLEDGE_DIR)).filter((n) => n.endsWith('.txt')).sort();
  const docs = await Promise.all(
    names.map(async (file) => ({
      file,
      content: await fs.readFile(path.join(KNOWLEDGE_DIR, file), 'utf8')
    }))
  );
  const fullBytes = docs.reduce((s, d) => s + Buffer.byteLength(d.content, 'utf8'), 0);
  const index = indexKnowledgeDocs(docs);
  const questions = JSON.parse(await fs.readFile(QUESTIONS_PATH, 'utf8'));

  let totalChars = 0;
  let maxChars = 0;
  let maxQ = 0;
  let misses = 0;
  let banglishHits = 0;

  for (const q of questions) {
    const res = selectKnowledge(q.question, index, 20000);
    totalChars += res.totalChars;
    if (res.totalChars > maxChars) {
      maxChars = res.totalChars;
      maxQ = q.id;
    }
    if ((q.lang === 'Banglish' || q.lang === 'Mixed') && res.detectedBanglish) banglishHits++;

    const pickedFiles = res.sections.map((s) => s.file);
    const expected = EXPECTED_FILES_BY_ID[q.id] || [];
    const missing = expected.filter((prefix) => !pickedFiles.some((f) => f.startsWith(prefix)));
    if (missing.length > 0) {
      misses++;
      console.log(`MISS Q[${String(q.id).padStart(2, '0')}] missing=[${missing.join(',')}] got=[${[...new Set(pickedFiles)].join(', ')}] :: ${q.question}`);
    }
  }

  const avgChars = Math.round(totalChars / questions.length);
  const pct = ((1 - avgChars / fullBytes) * 100).toFixed(1);
  console.log(`\nRouter Audit across ${questions.length} questions:`);
  console.log(`  Indexed sections:   ${index.length}`);
  console.log(`  Full knowledge:     ${fullBytes} bytes (~${Math.round(fullBytes / 4)} tokens)`);
  console.log(`  Avg routed context: ${avgChars} chars (~${Math.round(avgChars / 4)} tokens) -> ${pct}% smaller!`);
  console.log(`  Max routed context: ${maxChars} chars (Q${maxQ})`);
  console.log(`  Banglish detected:  ${banglishHits}/${questions.filter((q) => q.lang !== 'English').length}`);
  console.log(`  Routing misses:     ${misses}`);

  if (misses > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
