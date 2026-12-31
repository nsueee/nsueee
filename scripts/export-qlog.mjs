#!/usr/bin/env node
// Round 4/5 read-only export of Cloudflare KV telemetry:
// 1. qlog:v1:*   (CHAT_CACHE_KV) -> TIPOLI_QUESTIONS.csv   (question,count,reason,lang)
// 2. stats:v1:*  (CHAT_CACHE_KV) -> TIPOLI_DAILY_STATS.csv (date,local,cache,gemini,fallback)
// 3. report:*    (REPORT_KV)     -> TIPOLI_FEEDBACK.csv    (ts,source,reason,matchedId,question)
// Never modifies or deletes any KV keys. Strips emails, phone numbers, and 7-10 digit student IDs.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const CACHE_NS_ID = process.env.CHAT_CACHE_KV_ID || '53ac757f56344c7ca729da48f75eb798';
const REPORT_NS_ID = process.env.REPORT_KV_ID || '0791b1193f2341b8b7208d3cc65f898f';

function scrubPii(text) {
  return String(text ?? '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/(?:\+?88[\s-]?)?01[3-9][\s-]?\d{2}[\s-]?\d{6}/g, '[phone]')
    .replace(/\b\d{3}[\s-]\d{4}[\s-]\d{3}\b/g, '[id]')
    .replace(/\b\d{7,10}\b/g, '[id]')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function csvCell(val) {
  const s = String(val ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function wranglerText(args) {
  return execFileSync('npx', ['wrangler', ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
}

function listAndGet(namespaceId, prefix) {
  const listOut = wranglerText([
    'kv', 'key', 'list',
    `--namespace-id=${namespaceId}`,
    `--prefix=${prefix}`,
    '--remote'
  ]);
  const keys = JSON.parse(listOut || '[]');
  const items = [];
  for (const k of keys) {
    try {
      const raw = wranglerText([
        'kv', 'key', 'get',
        k.name,
        `--namespace-id=${namespaceId}`,
        '--remote'
      ]);
      items.push(JSON.parse(raw));
    } catch (err) {
      console.warn(`Skipped ${k.name}: ${err.message}`);
    }
  }
  return items;
}

// 1. Questions queue (qlog:v1:*)
const qItems = listAndGet(CACHE_NS_ID, 'qlog:v1:');
qItems.sort((a, b) => (Number(b.count) || 1) - (Number(a.count) || 1));
const qLines = [
  'question,count,reason,lang',
  ...qItems.map((r) => [scrubPii(r.question), Number(r.count) || 1, r.reason || 'unknown', r.lang || 'en'].map(csvCell).join(','))
];
fs.writeFileSync('TIPOLI_QUESTIONS.csv', qLines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${qItems.length} row(s) to TIPOLI_QUESTIONS.csv.`);

// 2. Daily stats (stats:v1:*) — counts only, zero question text
const sItems = listAndGet(CACHE_NS_ID, 'stats:v1:');
sItems.sort((a, b) => String(a.date).localeCompare(String(b.date)));
const sLines = [
  'date,local,cache,gemini,fallback',
  ...sItems.map((r) => [r.date, Number(r.local) || 0, Number(r.cache) || 0, Number(r.gemini) || 0, Number(r.fallback) || 0].map(csvCell).join(','))
];
fs.writeFileSync('TIPOLI_DAILY_STATS.csv', sLines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${sItems.length} row(s) to TIPOLI_DAILY_STATS.csv.`);

// 3. Feedback reports (rep:*) — PII scrubbed
const fItems = listAndGet(REPORT_NS_ID, 'rep:');
fItems.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
const fLines = [
  'ts,source,reason,matchedId,question',
  ...fItems.map((r) => [r.ts || '', r.source || 'unknown', r.reason || '', r.matchedId || '', scrubPii(r.question)].map(csvCell).join(','))
];
fs.writeFileSync('TIPOLI_FEEDBACK.csv', fLines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${fItems.length} row(s) to TIPOLI_FEEDBACK.csv.`);
