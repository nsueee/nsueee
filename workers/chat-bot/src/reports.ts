// Phase 5: Safe PII stripping & owner-only KV report storage helpers (30-day auto-delete).
// Zero raw student IDs, emails, phone numbers, or passwords are ever saved.

export const REPORT_TTL_SECONDS = 30 * 24 * 60 * 60; // 2,592,000 s (30 days)
export const MAX_REPORT_QUESTION_CHARS = 300;
export const REPORT_KEY_PREFIX = 'rep:';

export interface StoredReport {
  ts: string;
  question: string;
  matchedId: string | null;
  source: string;
  reason: string;
}

const PHONE_RE = /(?<!\d)(?:\+?88[\s-]?)?01[3-9](?:[\s-]?\d{4}[\s-]?\d{4}|\d{2}[\s-]?\d{6})(?!\d)/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SPACED_ID_RE = /(?<![A-Za-z0-9])\d{3}[\s-]\d{4}[\s-]\d{3}(?![A-Za-z0-9])/g;
const PLAIN_ID_RE = /(?<![A-Za-z0-9])\d{7,10}(?![A-Za-z0-9]|\s*(?:tk|taka|bdt)\b)/gi;
const CREDENTIAL_VALUE_RE =
  /\b(password|passwd|passcode|otp|pin\s*code|api[\s-]*key|secret[\s-]*key|token)\s*[:=is]?\s*([^\s,;]+)/gi;

export function stripPersonalInfoForReport(raw: string): string {
  const cleaned = raw
    .replace(/\r?\n/g, ' ')
    .replace(EMAIL_RE, '[email]')
    .replace(PHONE_RE, '[phone]')
    .replace(SPACED_ID_RE, '[id]')
    .replace(PLAIN_ID_RE, '[id]')
    .replace(CREDENTIAL_VALUE_RE, '$1 [redacted]')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.slice(0, MAX_REPORT_QUESTION_CHARS);
}

/** Constant-time token comparison using SHA-256 digests so timing attacks cannot leak the admin token. */
export async function verifyBearerToken(authHeader: string | null, expectedToken: string | undefined): Promise<boolean> {
  if (!expectedToken || !authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = match[1].trim();
  if (!provided) return false;

  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expectedToken))
  ]);
  const bytesA = new Uint8Array(a);
  const bytesB = new Uint8Array(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export function makeReportKey(now: Date = new Date()): string {
  const iso = now.toISOString().replace(/[:.]/g, '-');
  const rand = crypto.randomUUID().slice(0, 8);
  return `${REPORT_KEY_PREFIX}${iso}-${rand}`;
}
