/**
 * High-accuracy Bangla script (বাংলা) -> Banglish converter & voice transcript
 * post-corrector for NSU BS-EEE & TIPOLI.
 *
 * All customizable vocabulary lives in:
 *   src/data/voice-dictionary.json
 * Grow that JSON file over time (or use scripts/add-voice-term.mjs) and run:
 *   node scripts/test-bn-to-banglish.mjs
 */

import voiceDict from '../data/voice-dictionary.json' with { type: 'json' };

const BENGALI_SCRIPT_RE = /[\u0980-\u09FF]/;
const HASANTA = '্';
const NUKTA = '়';

const DIGIT_MAP: Readonly<Record<string, string>> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9'
};

const WORD_MAP: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(voiceDict.words).map(([k, v]) => [k.normalize('NFC'), v])
);

// Compile multi-word phrases longest-first with Unicode-safe trailing boundaries
const PHRASE_RULES: ReadonlyArray<readonly [RegExp, string]> = [...voiceDict.phrases]
  .sort((a, b) => b[0].length - a[0].length)
  .map(([phrase, replacement]) => {
    const escaped = phrase
      .normalize('NFC')
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    return [new RegExp(`${escaped}(?=\\s|[?!.,;:]|$)`, 'g'), replacement] as const;
  });

// Compile English ASR fixes longest-first
const ENGLISH_FIX_RULES: ReadonlyArray<readonly [RegExp, string]> = [...voiceDict.englishFixes]
  .sort((a, b) => b[0].length - a[0].length)
  .map(([phrase, replacement]) => {
    const escaped = phrase
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    return [new RegExp(`\\b${escaped}\\b`, 'gi'), replacement] as const;
  });

// Compositional Bengali suffixes applied to dictionary stems (longest first)
const SUFFIX_RULES: ReadonlyArray<readonly [string, string]> = [
  ['গুলোর', ' gulo er'],
  ['গুলো', ' gulo'],
  ['দেরকে', ' der'],
  ['দের', ' der'],
  ['য়ের', ' er'],
  ['য়ের', ' er'],
  ['এর', ' er'],
  ['তে', ' te'],
  ['য়ে', ' e'],
  ['য়ে', ' e'],
  ['কে', ' ke'],
  ['টা', ' ta'],
  ['টি', ' ti'],
  ['ের', ' er'],
  ['র', ' er'],
  ['ে', ' e']
];

const VOWELS: Readonly<Record<string, string>> = {
  'অ': 'o', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u',
  'ঋ': 'ri', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou'
};

const VOWEL_SIGNS: Readonly<Record<string, string>> = {
  'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u',
  'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou'
};

const CONSONANTS: Readonly<Record<string, string>> = {
  'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng',
  'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n',
  'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ণ': 'n',
  'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
  'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'bh', 'ম': 'm',
  'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h',
  'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y', 'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y', 'ৎ': 't'
};

const DEPT_CODES =
  'EEE|CSE|ETE|ECE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|BUS|BBA|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT';
const BN_DEPT_PATTERN = `${DEPT_CODES}|ইইই|সিএসই|ইটিই|ইসিই|ইএনজি|ম্যাট|এমএটি|সিইই|ইসিও|বিবিএ`;

function lookupWithSuffix(word: string): string | null {
  if (word in WORD_MAP) return WORD_MAP[word];
  for (const [suffix, mappedSuffix] of SUFFIX_RULES) {
    if (word.length > suffix.length && word.endsWith(suffix)) {
      const stem = word.slice(0, -suffix.length);
      if (stem in WORD_MAP) {
        return WORD_MAP[stem] + mappedSuffix;
      }
    }
  }
  return null;
}

function transliterateWordPhonetic(word: string): string {
  const chars = Array.from(word);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    if (i + 1 < chars.length && chars[i + 1] === NUKTA) {
      if (ch === 'ড') ch = 'ড়';
      else if (ch === 'ঢ') ch = 'ঢ়';
      else if (ch === 'য') ch = 'য়';
      i++;
    }

    if (ch in DIGIT_MAP) { out += DIGIT_MAP[ch]; continue; }
    if (ch === '।') { out += '.'; continue; }
    if (ch === 'ক' && chars[i + 1] === HASANTA && chars[i + 2] === 'ষ') {
      out += i === 0 ? 'kh' : 'ksh';
      i += 2;
      continue;
    }
    if (ch === 'জ' && chars[i + 1] === HASANTA && chars[i + 2] === 'ঞ') {
      out += i === 0 ? 'g' : 'gg';
      i += 2;
      continue;
    }
    if (ch === 'ং') { out += 'ng'; continue; }
    if (ch === 'ঃ') { out += 'h'; continue; }
    if (ch === 'ঁ') { continue; }
    if (ch === HASANTA) {
      if (chars[i + 1] === 'য') {
        if (chars[i + 2] === 'া') { out += 'a'; i += 2; }
        else { out += 'y'; i += 1; }
      } else if (chars[i + 1] === 'ব' && out.length === 1) {
        i += 1;
      }
      continue;
    }
    if (ch in VOWELS) { out += VOWELS[ch]; continue; }
    if (ch in VOWEL_SIGNS) { out += VOWEL_SIGNS[ch]; continue; }
    if (ch in CONSONANTS) {
      out += CONSONANTS[ch];
      const next = chars[i + 1];
      const nextIsVowelSign = next !== undefined && next in VOWEL_SIGNS;
      const nextIsHasanta = next === HASANTA;
      const isLast = i === chars.length - 1;
      if (!nextIsVowelSign && !nextIsHasanta && !isLast && next !== undefined && next in CONSONANTS) {
        out += 'o';
      }
      continue;
    }
    out += ch;
  }

  return out;
}

// Safe high-value NSU/EEE terms for edit-distance fuzzy snapping (length >= 6 only to avoid false positives)
const FUZZY_NSU_VOCAB: ReadonlyArray<string> = [
  'prerequisite', 'corequisite', 'tuition', 'scholarship', 'probation',
  'advising', 'registration', 'semester', 'capstone', 'internship',
  'elective', 'retake', 'waiver', 'graduation', 'convocation',
  'transcript', 'certificate', 'provisional', 'migration', 'syllabus',
  'calculator', 'library', 'faculty', 'department', 'deadline',
  'schedule', 'attendance', 'midterm', 'withdraw', 'equivalence',
  'accreditation', 'undertaking', 'installment', 'clearance', 'enrollment',
  'thevenin', 'norton', 'kirchhoff', 'mosfet', 'capacitor',
  'inductor', 'resistor', 'transformer', 'oscilloscope', 'multimeter',
  'breadboard', 'arduino', 'simulink', 'verilog', 'fourier',
  'laplace', 'impedance', 'rectifier', 'amplifier', 'transistor',
  'microcontroller', 'semiconductor', 'electromagnetic', 'telecommunication'
];
const FUZZY_VOCAB_SET = new Set(FUZZY_NSU_VOCAB);
// Common valid English words that could sit 1-2 edits away from a vocab word — never overwrite these
const FUZZY_SKIP_WORDS = new Set([
  'register', 'registered', 'semesterly', 'academic', 'graduate', 'graduated',
  'calculates', 'calculated', 'department', 'departments', 'faculties',
  'prerequisites', 'transform', 'transforms', 'transformed', 'corequisites',
  'scheduling', 'scheduled', 'attending', 'attended', 'midterms', 'withdrawn',
  'equivalent', 'accredited', 'installed', 'enrolled', 'required', 'requires',
  'retaking', 'retaken', 'waivers', 'waived', 'advised', 'advises', 'advisor',
  'advisors', 'tuitions', 'scholarships', 'probations', 'semesters', 'courses',
  'credits', 'syllabus', 'libraries', 'deadlines', 'schedules', 'results',
  'electives', 'internships', 'capstones', 'transcripts', 'certificates',
  'tutorials', 'tutorial', 'transfer', 'transfers', 'versus', 'resistors',
  'capacitors', 'inductors', 'transformers', 'amplifiers', 'transistors',
  'biasing', 'renewal', 'renewed', 'renewing', 'clearance', 'clearances',
  'exclusion', 'excluded', 'inclusion', 'included', 'student', 'students',
  'teacher', 'teachers', 'office', 'offices', 'section', 'sections',
  'change', 'changes', 'changing', 'parking', 'conduct', 'canvas', 'portal'
]);

function editDistanceBounded(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function snapFuzzyNsuWords(text: string): string {
  return text.replace(/\b[a-z]{6,}\b/g, (word) => {
    if (FUZZY_VOCAB_SET.has(word) || FUZZY_SKIP_WORDS.has(word)) return word;
    const maxDist = word.length >= 9 ? 2 : 1;
    let bestWord = '';
    let bestDist = maxDist + 1;
    let tie = false;
    for (const candidate of FUZZY_NSU_VOCAB) {
      // First letter match guard reduces false positives drastically
      if (candidate[0] !== word[0]) continue;
      const d = editDistanceBounded(word, candidate, maxDist);
      if (d < bestDist) {
        bestDist = d;
        bestWord = candidate;
        tie = false;
      } else if (d === bestDist && d <= maxDist) {
        tie = true;
      }
    }
    return !tie && bestWord ? bestWord : word;
  });
}

function postProcessVoiceText(input: string): string {
  let text = input;

  for (const [re, replacement] of ENGLISH_FIX_RULES) {
    text = text.replace(re, replacement);
  }

  text = text
    .replace(/\b([A-DF])\s+plus\b/gi, (_, g: string) => `${g.toUpperCase()}+`)
    .replace(/\b([A-DF])\s+minus\b/gi, (_, g: string) => `${g.toUpperCase()}-`)
    .replace(new RegExp(`\\b(${DEPT_CODES})\\s*[-_]?\\s*(\\d{3})\\s*(?:el|l|L)\\b`, 'gi'), (_, d: string, n: string) => `${d.toUpperCase()} ${n}L`)
    .replace(new RegExp(`\\b(${DEPT_CODES})\\s*[-_]?\\s*(\\d{3})\\s*(?:ar|r|R)\\b`, 'gi'), (_, d: string, n: string) => `${d.toUpperCase()} ${n}R`)
    .replace(new RegExp(`\\b(${DEPT_CODES})\\s*[-_]?\\s*(499)\\s*([abAB])\\b`, 'gi'), (_, d: string, n: string, s: string) => `${d.toUpperCase()} ${n}${s.toUpperCase()}`)
    .replace(new RegExp(`\\b(${DEPT_CODES})\\s*[-_]?\\s*(\\d{3})\\b`, 'gi'), (_, d: string, n: string) => `${d.toUpperCase()} ${n}`)
    .replace(/\b([A-DF])\s*([+-])(?=\s|[?!.,;:]|$)/g, '$1$2')
    .replace(/\.{2,}/g, '.')
    // Strip trailing ASR noise/filler interjections only after punctuation
    .replace(/(?:[.,!?]\s*)+(?:hum|uh|um|umm|hmm|jak|oh|ah|eh)\.?\s*$/i, '')
    .replace(/\s+\?/g, '?')
    .replace(/\s+\./g, '.')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Smart fuzzy snap for misheard NSU/EEE academic terms (e.g., "tution" -> "tuition", "prereqisit" -> "prerequisite")
  return snapFuzzyNsuWords(text);
}

export function hasBanglaScript(text: string): boolean {
  return BENGALI_SCRIPT_RE.test(text);
}

/**
 * Converts Bangla script (or mixed Bangla + English) into clean Banglish.
 */
export function banglaToBanglish(input: string): string {
  if (!input) return input;
  if (!hasBanglaScript(input)) return postProcessVoiceText(input);

  let text = input
    .normalize('NFC')
    .replace(/[০-৯]/g, (d) => DIGIT_MAP[d] ?? d)
    .replace(/।/g, '.');

  for (const [re, replacement] of PHRASE_RULES) {
    text = text.replace(re, replacement);
  }

  // Handle spoken "ফেজ 1/2/3" after digits have been converted
  text = text.replace(/ফেজ\s*[-–]?\s*([123])/g, 'phase $1');

  // Normalize hyphenated Bengali suffixes (never touch grade signs like A-, B-, C-)
  text = text
    .replace(/([\u0980-\u09FF]+)\s*[-–]\s*(এর|য়ের|য়ের|তে|য়ে|য়ে|কে|র|এ)(?=\s|[?!.,;:]|$)/g, '$1 $2')
    .replace(/([A-Za-z0-9]{2,})\s*[-–]\s*([\u0980-\u09FF]+)/g, '$1 $2');

  // Replace spoken Bengali letter suffixes after course codes BEFORE single-word transliteration
  text = text
    .replace(new RegExp(`(?:^|(?<=\\s))(${BN_DEPT_PATTERN})\\s*(\\d{3})\\s*এল(?=\\s|[?!.,;:]|$)`, 'g'), (_, d: string, n: string) => `${WORD_MAP[d] ?? d} ${n}L`)
    .replace(new RegExp(`(?:^|(?<=\\s))(${BN_DEPT_PATTERN})\\s*(\\d{3})\\s*আর(?=\\s|[?!.,;:]|$)`, 'g'), (_, d: string, n: string) => `${WORD_MAP[d] ?? d} ${n}R`)
    .replace(new RegExp(`(?:^|(?<=\\s))(${BN_DEPT_PATTERN})\\s*(499)\\s*এ(?=\\s|[?!.,;:]|$)`, 'g'), (_, d: string, n: string) => `${WORD_MAP[d] ?? d} ${n}A`)
    .replace(new RegExp(`(?:^|(?<=\\s))(${BN_DEPT_PATTERN})\\s*(499)\\s*বি(?=\\s|[?!.,;:]|$)`, 'g'), (_, d: string, n: string) => `${WORD_MAP[d] ?? d} ${n}B`)
    .replace(/\b(499)\s*এ(?=\s|[?!.,;:]|$)/g, '$1A')
    .replace(/\b(499)\s*বি(?=\s|[?!.,;:]|$)/g, '$1B');

  text = text.replace(/[\u0980-\u09FF]+/g, (word) => {
    const mapped = lookupWithSuffix(word);
    if (mapped !== null) return mapped;
    return transliterateWordPhonetic(word);
  });

  return postProcessVoiceText(text);
}

/**
 * Unified voice transcript normalizer for BOTH English ('en') and Bangla ('bn') modes.
 */
export function normalizeVoiceTranscript(raw: string, lang: 'en' | 'bn'): string {
  if (!raw) return '';
  if (lang === 'bn' || hasBanglaScript(raw)) {
    return banglaToBanglish(raw);
  }
  return postProcessVoiceText(raw);
}
