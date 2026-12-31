import type { KnowledgeDoc } from './router';

export interface KnowledgeAllowlist {
  allowedUrls: Set<string>;
  allowedEmails: Set<string>;
  allowedTimes: Set<string>;
}

const URL_EXTRACT_RE = /https:\/\/[^\s<>"'\]]+/gi;
const EMAIL_EXTRACT_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TIME_RE = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)\b/gi;

function canonicalTimeKey(hourRaw: string, minRaw: string | undefined, merRaw: string): string {
  const h = Number.parseInt(hourRaw, 10);
  const m = minRaw ?? '00';
  return `${h}:${m} ${merRaw.toUpperCase()}`;
}

export function normalizeUrlForMatch(raw: string): string {
  let u = raw.trim().replace(/[.,;:!?]+$/, '');
  while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) {
    u = u.slice(0, -1);
  }
  return u;
}

function canonicalKey(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    // Normalize trailing slash (keep root '/')
    const p = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname;
    return `${u.protocol}//${u.hostname.toLowerCase()}${p}${u.search}`.toLowerCase();
  } catch {
    return urlStr.toLowerCase().replace(/\/+$/, '');
  }
}

export function buildKnowledgeAllowlist(docs: KnowledgeDoc[]): KnowledgeAllowlist {
  const allowedUrls = new Set<string>();
  const allowedEmails = new Set<string>();
  const allowedTimes = new Set<string>();

  for (const doc of docs) {
    for (const m of doc.content.matchAll(URL_EXTRACT_RE)) {
      const cleaned = normalizeUrlForMatch(m[0]);
      allowedUrls.add(canonicalKey(cleaned));
      // Also allow exact origin root if referenced inside a path
      try {
        const u = new URL(cleaned);
        if (u.protocol === 'https:') {
          allowedUrls.add(`${u.protocol}//${u.hostname.toLowerCase()}/`);
        }
      } catch { /* ignore invalid */ }
    }
    // Also allow bare official portals explicitly listed in text (e.g., dash.nsuacmsc.org)
    for (const m of doc.content.matchAll(/\b((?:dash\.nsuacmsc\.org|portal\.ieeensusb\.org|ieeensusb\.org|nsusc\.acm\.org|ece\.northsouth\.edu|www\.northsouth\.edu|rds3\.northsouth\.edu|admissions\.northsouth\.edu|nsueee\.com)(?:\/[^\s),;'"]*)?)/gi)) {
      const candidate = normalizeUrlForMatch(`https://${m[1]}`);
      allowedUrls.add(canonicalKey(candidate));
    }

    for (const m of doc.content.matchAll(EMAIL_EXTRACT_RE)) {
      allowedEmails.add(m[0].toLowerCase().replace(/[.,;:]+$/, ''));
    }

    for (const m of doc.content.matchAll(TIME_RE)) {
      allowedTimes.add(canonicalTimeKey(m[1], m[2], m[3]));
    }
  }

  // Creator's personal website (used in verified creator follow-up replies; never stripped).
  allowedUrls.add(canonicalKey('https://mahathirjneloy.github.io/'));

  // Verified official institutional URLs, email, and library hours for evergreen master v2 presets.
  const evergreenUrls = [
    'https://www.northsouth.edu/about/nsu-facts.html',
    'https://ece.northsouth.edu/ecensu-achieves-washington-accord-accreditation-for-b-s-eee-program/',
    'https://ece.northsouth.edu/nsu-activities-and-services/',
    'https://library.northsouth.edu/library-faqs/',
    'https://opac.northsouth.edu/',
    'https://www.iebbd.org/member/aboutMemberShipCriteria.jsp',
    'https://www.baetebangladesh.org/'
  ];
  for (const rawUrl of evergreenUrls) {
    allowedUrls.add(canonicalKey(rawUrl));
    try {
      const u = new URL(rawUrl);
      if (u.protocol === 'https:') {
        allowedUrls.add(`${u.protocol}//${u.hostname.toLowerCase()}/`);
      }
    } catch { /* ignore invalid */ }
  }
  allowedEmails.add('librarian@northsouth.edu');
  allowedTimes.add(canonicalTimeKey('9', '00', 'PM'));
  allowedTimes.add(canonicalTimeKey('10', '30', 'PM'));

  return { allowedUrls, allowedEmails, allowedTimes };
}

export function validateAndFixTimes(
  text: string,
  allowlist: KnowledgeAllowlist
): { text: string; fixedTimes: string[]; flaggedTimes: string[] } {
  const fixedTimes: string[] = [];
  const flaggedTimes: string[] = [];

  const updated = text.replace(TIME_RE, (full, hourRaw: string, minRaw: string | undefined, merRaw: string) => {
    const key = canonicalTimeKey(hourRaw, minRaw, merRaw);
    if (allowlist.allowedTimes.has(key)) {
      return full;
    }
    const oppositeMer = merRaw.toUpperCase() === 'AM' ? 'PM' : 'AM';
    const oppositeKey = canonicalTimeKey(hourRaw, minRaw, oppositeMer);
    if (allowlist.allowedTimes.has(oppositeKey)) {
      const matchedCase = merRaw === merRaw.toLowerCase() ? oppositeMer.toLowerCase() : oppositeMer;
      const fixed = full.replace(/\b(AM|PM)\b/i, matchedCase);
      fixedTimes.push(`${full} -> ${fixed}`);
      return fixed;
    }
    flaggedTimes.push(full);
    return '[unverified time — please confirm with office]';
  });

  return { text: updated, fixedTimes, flaggedTimes };
}

export function isUrlAllowed(urlStr: string, allowlist: KnowledgeAllowlist): boolean {
  const cleaned = normalizeUrlForMatch(urlStr);
  if (!cleaned.startsWith('https://')) return false;
  return allowlist.allowedUrls.has(canonicalKey(cleaned));
}

export function isEmailAllowed(email: string, allowlist: KnowledgeAllowlist): boolean {
  return allowlist.allowedEmails.has(email.toLowerCase().replace(/[.,;:]+$/, ''));
}

// Targeted transliteration map for occasional leaked Bengali/Devanagari words so meaning is preserved.
const LEAKED_SCRIPT_MAP: Array<[string, string]> = [
  // Bengali words seen or common in student replies
  ['যোগাযোগ', 'jogajog'],
  ['প্রতিটি', 'protiti'],
  ['প্রতি', 'proti'],
  ['টি', 'ti'],
  ['টা', 'ta'],
  ['করুন', 'korun'],
  ['করে', 'kore'],
  ['করতে', 'korte'],
  ['এবং', 'ebong'],
  ['কিন্তু', 'kintu'],
  ['জন্য', 'jonno'],
  ['থেকে', 'theke'],
  ['অথবা', 'othoba'],
  ['বা', 'ba'],
  ['না', 'na'],
  ['হয়', 'hoy'],
  ['হয়', 'hoy'],
  ['আছে', 'ache'],
  ['নেই', 'nei'],
  ['আপনি', 'apni'],
  ['আপনার', 'apnar'],
  ['মাধ্যম', 'maddhom'],
  ['মাধ্যমে', 'maddhome'],
  ['পরীক্ষা', 'porikkha'],
  ['প্রযোজ্য', 'projojjo'],
  ['তথ্য', 'tottho'],
  ['নিশ্চিত', 'nishchit'],
  ['সময়', 'shomoy'],
  ['সময়', 'shomoy'],
  // Devanagari Hindi words seen or common when model slips
  ['माध्यम', 'maddhom'],
  ['और', 'ar'],
  ['या', 'ba'],
  ['है', 'ache'],
  ['हैं', 'ache'],
  ['नहीं', 'na'],
  ['प्रति', 'proti'],
  ['करें', 'korun'],
  ['के', 'er'],
  ['में', 'e'],
  ['से', 'theke'],
  ['को', 'ke'],
  ['पर', 'e'],
  ['कि', 'je']
];

export interface SanitizeStats {
  strippedUrls: string[];
  strippedEmails: string[];
  fixedTimes: string[];
  flaggedTimes: string[];
  hadNonLatinScript: boolean;
  nonLatinFound: string[];
}

export function transliterateAndCleanNonLatin(text: string): { text: string; hadNonLatinScript: boolean; nonLatinFound: string[] } {
  const rawMatches = text.match(/[\u0900-\u097F\u0980-\u09FF]+/g);
  const hadNonLatinScript = Boolean(rawMatches && rawMatches.length > 0);
  const nonLatinFound = rawMatches ? [...new Set(rawMatches)] : [];

  if (!hadNonLatinScript) {
    return { text, hadNonLatinScript: false, nonLatinFound: [] };
  }

  let out = text;
  // Longest first so 'প্রতিটি' matches before 'প্রতি' and 'টি'
  const sorted = [...LEAKED_SCRIPT_MAP].sort((a, b) => b[0].length - a[0].length);
  for (const [src, dest] of sorted) {
    if (!out.includes(src)) continue;
    // Add space padding only when glued directly to a Latin letter without breaking hyphenated compounds
    out = out.replaceAll(src, ` ${dest} `);
  }
  // Remove any remaining stray Bengali / Devanagari characters cleanly
  out = out.replace(/[\u0900-\u097F\u0980-\u09FF]+/g, ' ');
  // Normalize spaces around punctuation and collapse extra spaces (keep newlines!)
  out = out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/^[ \t]+|[ \t]+$/gm, '');
  // Smooth "tin ti" when a number/Bangla word got space-padded is still completely readable & intact.
  return { text: out, hadNonLatinScript, nonLatinFound };
}
