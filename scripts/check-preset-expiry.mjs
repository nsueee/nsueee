import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PRESETS_DIR = path.join(ROOT, 'workers', 'chat-bot', 'presets');

const WARN_DAYS = 14;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const todayDhaka = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());

const todayMs = Date.parse(todayDhaka);
const files = fs
  .readdirSync(PRESETS_DIR)
  .filter((f) => /^batch-\d+-.*\.json$/.test(f) || f === 'cms-custom-presets.json')
  .sort();

const expired = [];
const expiringSoon = [];
let totalChecked = 0;

for (const f of files) {
  const raw = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, f), 'utf8'));
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : [];
  for (const entry of arr) {
    totalChecked++;
    if (!entry.expiry) continue;
    if (!ISO_DATE_RE.test(entry.expiry)) {
      console.error(`ERROR: Invalid expiry date "${entry.expiry}" in ${f}:${entry.id}`);
      process.exit(1);
    }
    const diffDays = Math.round((Date.parse(entry.expiry) - todayMs) / 86_400_000);
    if (diffDays < 0) {
      expired.push({ file: f, id: entry.id, expiry: entry.expiry, diffDays, status: entry.status });
    } else if (diffDays <= WARN_DAYS) {
      expiringSoon.push({ file: f, id: entry.id, expiry: entry.expiry, diffDays, status: entry.status });
    }
  }
}

console.log(`Preset expiry check (${todayDhaka}, Asia/Dhaka): ${totalChecked} entries scanned.`);
if (expired.length > 0) {
  console.log(`\nEXPIRED (${expired.length}):`);
  for (const e of expired) {
    console.log(`  - ${e.id} | expired ${e.expiry} (${Math.abs(e.diffDays)}d ago) | status=${e.status} | ${e.file}`);
  }
} else {
  console.log('EXPIRED: none');
}

if (expiringSoon.length > 0) {
  console.log(`\nEXPIRING WITHIN ${WARN_DAYS} DAYS (${expiringSoon.length}):`);
  for (const e of expiringSoon) {
    console.log(`  - ${e.id} | expires ${e.expiry} (${e.diffDays}d left) | status=${e.status} | ${e.file}`);
  }
} else {
  console.log(`EXPIRING WITHIN ${WARN_DAYS} DAYS: none`);
}
