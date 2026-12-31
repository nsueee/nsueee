// Unit tests for two-tier campus-Wi-Fi-friendly rate limiter + distress priority.
// Run with: node workers/chat-bot/tests/test-rate-limit.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_GEMINI_LIMITS,
  DEFAULT_LOCAL_LIMITS,
  TwoTierRateLimiter,
  buildGeminiBusyReply
} from '../src/rate-limit.ts';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

check('Many students on ONE campus Wi-Fi IP get local answers without blocking', () => {
  const limiter = new TwoTierRateLimiter();
  const campusIp = 'ip-nsu-wifi-01';
  const t0 = 1_000_000;
  // 25 different students send messages within 100 ms of each other on the same IP
  for (let i = 0; i < 25; i++) {
    const res = limiter.checkLocal(`sid:student-${i}`, campusIp, t0 + i * 10);
    assert.equal(res.allowed, true, `Student ${i} should not be blocked on local answers`);
  }
});

check('Local cooldown (750 ms) stops double-taps on same session only', () => {
  const limiter = new TwoTierRateLimiter();
  const t0 = 2_000_000;
  assert.equal(limiter.checkLocal('sid:alice', 'ip-1', t0).allowed, true);
  const dbl = limiter.checkLocal('sid:alice', 'ip-1', t0 + 200);
  assert.equal(dbl.allowed, false);
  assert.equal(dbl.reason, 'local_cooldown');
  // Another student on same IP is immediately allowed
  assert.equal(limiter.checkLocal('sid:bob', 'ip-1', t0 + 200).allowed, true);
  // Alice allowed again after 750 ms
  assert.equal(limiter.checkLocal('sid:alice', 'ip-1', t0 + DEFAULT_LOCAL_LIMITS.sessionCooldownMs).allowed, true);
});

check('Local per-IP backstop (120/min) blocks extreme flood', () => {
  const limiter = new TwoTierRateLimiter();
  const t0 = 3_000_000;
  for (let i = 0; i < 120; i++) {
    assert.equal(limiter.checkLocal(`sid:s-${i}`, 'ip-flood', t0 + i).allowed, true);
  }
  const over = limiter.checkLocal('sid:s-121', 'ip-flood', t0 + 121);
  assert.equal(over.allowed, false);
  assert.equal(over.reason, 'local_ip_backstop');
});

check('One IP with random sessionIds hits Gemini per-IP limit (10/min)', () => {
  const limiter = new TwoTierRateLimiter();
  const t0 = 4_000_000;
  assert.equal(DEFAULT_GEMINI_LIMITS.perIpPerMin, 10);
  for (let i = 0; i < 10; i++) {
    const res = limiter.checkGemini(`sid:fake-${i}`, 'ip-attacker', t0 + i * 100);
    assert.equal(res.allowed, true, `Call ${i + 1} should be allowed`);
  }
  const blocked = limiter.checkGemini('sid:fake-11', 'ip-attacker', t0 + 1500);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'gemini_ip_minute');
  assert.ok(blocked.retryAfterSec >= 1);
});

check('Global Gemini limit (12/min) blocks 13th call across different IPs', () => {
  const limiter = new TwoTierRateLimiter();
  const t0 = 5_000_000;
  assert.equal(DEFAULT_GEMINI_LIMITS.globalPerMin, 12);
  for (let i = 0; i < 12; i++) {
    assert.equal(limiter.checkGemini(`sid:u-${i}`, `ip-${i}`, t0 + i * 100).allowed, true);
  }
  const blocked = limiter.checkGemini('sid:u-13', 'ip-13', t0 + 1500);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'gemini_global_minute');
});

check('Localized Gemini busy reply matches EN and Banglish', () => {
  const en = buildGeminiBusyReply(false);
  const bn = buildGeminiBusyReply(true);
  assert.match(en, /busy/i);
  assert.match(en, /minute/i);
  assert.match(bn, /busy/i);
  assert.match(bn, /minute/i);
});

check('index.ts runs checkDistress BEFORE local & Gemini rate limits (never blocked)', () => {
  const src = fs.readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  const pDistress = src.indexOf('checkDistress(message)');
  const pLocalRate = src.indexOf('CHAT_RATE_LIMITER.checkLocal(');
  const pGeminiRate = src.indexOf('CHAT_RATE_LIMITER.checkGemini(');
  const pGeminiCall = src.indexOf('generativelanguage.googleapis.com');
  assert.ok(pDistress > 0 && pLocalRate > 0 && pGeminiRate > 0 && pGeminiCall > 0);
  assert.ok(pDistress < pLocalRate, 'distress MUST run before local rate limit');
  assert.ok(pLocalRate < pGeminiRate, 'local rate limit MUST run before Gemini rate limit');
  assert.ok(pGeminiRate < pGeminiCall, 'Gemini rate limit MUST run before Gemini fetch');
});

console.log(`\nALL RATE LIMIT TESTS PASSED (${passed}/${passed}).`);
