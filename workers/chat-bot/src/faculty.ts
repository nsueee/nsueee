// Deterministic NSU faculty lookup for ECE (98) and Mathematics & Physics / DMP (28).
// Handles English, Banglish, and mixed questions directly with zero Gemini API calls.
// Pure TypeScript, zero external dependencies (ES2022 + WebWorker + Node TS stripping).

import {
  ALL_FACULTY,
  DMP_FACULTY,
  DMP_FACULTY_SOURCE_LABEL,
  DMP_FACULTY_SOURCE_URL,
  ECE_FACULTY,
  ECE_FACULTY_SOURCE_LABEL,
  ECE_FACULTY_SOURCE_URL,
  FACULTY_LAST_VERIFIED,
  type FacultyDepartment,
  type FacultyMember
} from './faculty-data.ts';
import type { Lang, RenderedAnswer } from './templates.ts';

export interface FacultyMatchResult {
  matchedId: string;
  lang: Lang;
  rendered: RenderedAnswer;
  followUps: string[];
}

interface IndexedFaculty {
  member: FacultyMember;
  initialLower: string;
  nameLower: string;
  nameTokens: string[];
  nonPrefixTokens: string[];
}

const SEPS_FACULTY_SOURCE_URL = 'https://www.northsouth.edu/faculty-members/seps/';
const SEPS_FACULTY_SOURCE_LABEL = 'NSU SEPS Faculty Directories (ECE & DMP)';

const TOTAL_COUNT = ALL_FACULTY.length;
const ECE_TOTAL = ECE_FACULTY.length;
const ECE_REGULAR = ECE_FACULTY.filter((m) => m.category === 'Faculty');
const ECE_ADJUNCT = ECE_FACULTY.filter((m) => m.category === 'Faculty (Adjunct)');
const ECE_ON_LEAVE = ECE_FACULTY.filter((m) => m.category === 'Faculty (On Leave)');
const ECE_WITH_INITIALS = ECE_FACULTY.filter((m) => m.initials.length > 0);
const ECE_MISSING_INITIALS = ECE_FACULTY.filter((m) => m.initials.length === 0);

const DMP_TOTAL = DMP_FACULTY.length;
const DMP_ACTIVE = DMP_FACULTY.filter((m) => m.category === 'Faculty');
const DMP_ON_LEAVE = DMP_FACULTY.filter((m) => m.category === 'Faculty (On Leave)');
const DMP_WITH_INITIALS = DMP_FACULTY.filter((m) => m.initials.length > 0);
const DMP_MISSING_INITIALS = DMP_FACULTY.filter((m) => m.initials.length === 0);

const CURRENT_ECE_CHAIR = ECE_FACULTY.find((m) => m.initials === 'SfM1')!;
const FORMER_ECE_CHAIR_DIR = ECE_FACULTY.find((m) => m.initials === 'mtn')!;
const DMP_CHAIR = DMP_FACULTY.find((m) => m.initials === 'Mla')!;
const DEAN_MEMBER = ECE_FACULTY.find((m) => m.initials === 'Szz')!;
const CONTROLLER_MEMBER = ECE_FACULTY.find((m) => m.initials === 'KAS')!;
const UG_COORD_EEE_MEMBER = ECE_FACULTY.find((m) => m.initials === 'FMA')!;
const UG_COORD_CSE_MEMBER = ECE_FACULTY.find((m) => m.initials === 'NJL')!;
const GRAD_COORD_MEMBER = ECE_FACULTY.find((m) => m.initials === 'MSK1')!;
const LAB_COORD_MEMBER = ECE_FACULTY.find((m) => m.initials === 'NLH')!;
const WEB_COORD_MEMBER = ECE_FACULTY.find((m) => m.initials === 'MLE')!;
const OSA_DIRECTOR_MEMBER = ECE_FACULTY.find((m) => m.initials === 'IqR')!;

const HONORIFIC_PREFIXES = new Set([
  'dr', 'prof', 'professor', 'mr', 'ms', 'mrs', 'engr', 'md', 'mohammad', 'muhammad', 'muhammed', 'm', 'ul', 'al', 'e'
]);

// Initials that overlap everyday words/fillers — require explicit faculty framing or ALL-CAPS/mixed-case.
const AMBIGUOUS_INITIALS = new Set(['hai', 'sus', 'mun', 'umm', 'ack', 'ata']);

// Course codes & academic/policy keywords that should NEVER be swallowed by faculty lookup.
const COURSE_CODE_RE =
  /\b(?:EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT|PAD|INB|CEG)\s*[-_]?\s*\d{3}[A-Z]?\b|\b(?:498R?|499[AB]?)\b/i;

const NON_FACULTY_TOPIC_RE =
  /\b(?:tuition|fee|fees|taka|tk|beton|bdt|waiver|waivar|scholarship|scholership|retake|repeat|probation|probassion|cgpa|gpa|credit|credits|cr|prereq|prerequisite|transfer|advising|registration|register|drop|withdraw|exam|exams|midterm|final|grade|grades|grading|holiday|chuti\s+calendar|calendar|notice|notices|event|events|workshop|ieee|acm|pes|wie|ias|insb|internship|intern|coop|co-op|capstone|senior\s+design|convocation|convacation|graduation|transcript|certificate|caution\s+money|office\s+hours?|hours|location|floor|room|extension|ext|pabx|email|mail|hotline|phone|helpdesk|canvas|rds|proctor|registrar|fao|financial\s+aid|conduct|smoking|cigarette|vape|proxy|hazira|cheating|nokol|plagiarism|parking|syllabus|calculator|cover\s+page|assignment|lab\s+report|lab\s+manual|lab\s+slot|lab\s+room|hardware\s+lab|form|refund|payment|admission|orientation|phase\s*[123]|spring|summer|fall|batch|261|253|252|251|242|241|2025|2026|2027|st|mw|ra)\b/i;

const BANGLISH_FACULTY_CUE_RE =
  /\b(?:ke|kei|kar|kake|er|nam|naam|puro|pura|porichoy|podobi|somporke|shomporke|bepare|niye|bolo|bolen|bolte|bujhay|bujhbo|mane|ki|kina|koyjon|koto|kotojon|ache|achen|achhen|chuti|chutite|kon|konta|shob|sob|dao|din|den|dekhao|dekhan|bortoman|age|ei|oi|koyta|koy|apu|bhai|vai|vaia|bhaiya|kothay|naki|hoy|hoyni|pare|paren|lagbe|dite|korte|jante|chai|chaichi|ami|amake|amar|apni|apnar|kono|tar|eta|ekhono|janen|holo|hocche|re|mile)\b/i;

const BENGALI_SCRIPT_RE = /[\u0980-\u09FF]/;

const EXPLICIT_FACULTY_CUE_RE =
  /\b(?:initial|initials|initiall|initail|short\s+form|code|abbreviation|abbr|faculty|facalty|fclty|teacher|teachers|sir|sirr|mam|maam|ma'am|madam|miss|apu|bhai|vai|dr|prof|professor|proff|associate|assistant|lecturer|lecturar|adjunct|adjenct|full[\s-]*time|regular|permanent|designation|rank|podobi|position|status|full\s+name|ful\s+name|full\s+form|ful\s+form|puro\s+na+m|pura\s+na+m|er\s+na+m|er\s+dept|er\s+department|kon\s+dept|kon\s+department|which\s+dept|which\s+department|what\s+dept|what\s+department|who\s+is|who's|whos|who\s+iz|who\s+uses|who\s+has|whose\s+initial|do\s+you\s+know|expand|lookup|identify|define|ke\s+ei|er\s+full|bolte\s+kake|mane\s+ki|mane\s+kon|kake\s+bole|on\s+leave|chuti\s*te|chutite|porichoy|somporke|shomporke|bepare|niye|about|tell\s+me\s+about|info\s+(?:on|about)|profile|bio|intro|stand(?:ing)?\s+for|teaches?|teach|teaching|means?\s+who)\b/i;

// Never intercept subjective teacher-review / grading-style queries (we have no review data!).
const REVIEW_GUARD_RE =
  /\b(?:review|reviews|rating|ratings|strict|easy\s+grader|hard\s+grader|generous|lenient|good\s+teacher|good\s+faculty|best\s+teacher|best\s+faculty|worst\s+teacher|worst\s+faculty|kemon\s+poray|bhalo\s+poray|bhalo\s+faculty|kemon\s+grade|kemon\s+sir|kemon\s+mam|grading\s+kemon|curve|tough|friendly|how\s+is\s+(?!the\s+weather))/i;

const LEAVE_ASK_RE = /\b(?:on\s+leave|study\s+leave|leave\s+e|leave\s+te|leave|chuti\s*te|chutite)\b/i;
const ADJUNCT_ASK_RE = /\b(?:adjunct|adjenct|part[\s-]*time|parttime|visiting)\b/i;
const FULLTIME_ASK_RE = /\b(?:full[\s-]*time|fulltime|regular|permanent)\b/i;
const DEPT_WHICH_ASK_RE = /\b(?:which\s+dept|which\s+department|what\s+dept|what\s+department|kon\s+dept|kon\s+department|er\s+dept|er\s+department|department\s+konta)\b/i;
const RANK_CHECK_RE = /\b(?:associate\s+professor|assistant\s+professor|senior\s+lecturer|professor|lecturer)\b/i;
const IN_ECE_ASK_RE = /\b(?:in\s+ece|ece\s+faculty|ece\s+teacher|ece\s+er|teach(?:es|ing)?\s+in\s+ece|from\s+ece|belong\s+to\s+ece|department\s+of\s+ece|ki\s+ece)\b/i;
const IN_DMP_ASK_RE = /\b(?:in\s+(?:dmp|math|maths|physics|mathematics)|(?:dmp|math|maths|physics|mathematics)(?:\s+(?:and|&)\s+physics)?\s+(?:faculty|teacher|er|department)|teach(?:es|ing)?\s+in\s+(?:dmp|math|physics|mathematics)|from\s+(?:dmp|math|physics|mathematics)|belong\s+to\s+(?:dmp|math|physics|mathematics)|ki\s+(?:dmp|math|physics|mathematics))\b/i;
const DMP_MENTION_RE = /\b(?:dmp|math|maths|mathematics|physics)\b/i;
const ECE_MENTION_RE = /\bece\b/i;
const WHERE_WHEN_HOW_RE = /\b(?:where\s+is|where's|when\s+is|when\s+are|how\s+to|how\s+do|how\s+can|how\s+much|kothay|kothai|kobe|kokhon|kivabe|kemne)\b/i;
const OFFICE_WORD_RE = /\b(?:office|counter|desk|building|level|floor|room|hours?|email|mail|phone|ext|extension|pabx|hotline|contact|address|number|deadline|date|schedule)\b/i;

// Common English/Banglish/NSU words that must NEVER trigger unknown-initial fallback ("Who is SVS?").
const RESERVED_NON_INITIAL_WORDS = new Set([
  'he', 'she', 'him', 'her', 'you', 'your', 'me', 'my', 'we', 'us', 'our', 'it', 'its', 'they', 'them',
  'is', 'am', 'are', 'was', 'were', 'be', 'do', 'does', 'did', 'the', 'and', 'for', 'not', 'but',
  'all', 'any', 'one', 'two', 'who', 'why', 'how', 'now', 'new', 'old', 'his', 'out', 'has', 'had',
  'can', 'may', 'yes', 'no', 'nah', 'ok', 'okay', 'hi', 'hey', 'yo', 'gm', 'gn', 'bye', 'lol', 'wtf',
  'idk', 'fyi', 'brb', 'god', 'man', 'boy', 'guy', 'bro', 'dad', 'mom', 'sis', 'cat', 'dog', 'red',
  'blue', 'bot', 'api', 'app', 'web', 'pdf', 'csv', 'txt', 'png', 'jpg', 'zip', 'url', 'dns', 'tls',
  'ssl', 'sql', 'xml', 'json', 'html', 'css', 'php', 'cpu', 'gpu', 'ram', 'rom', 'usb', 'led', 'lcd',
  'dsp', 'pwm', 'adc', 'dac', 'pll', 'fft', 'dft', 'spi', 'i2c', 'gps', 'gsm', 'lte', 'rf', 'emf',
  'bjt', 'mosfet', 'jfet', 'igbt', 'cmos', 'opamp', 'kvl', 'kcl', 'uart', 'gpio', 'pcb', 'smd',
  'vlsi', 'fpga', 'asic', 'cmrr', 'snr', 'thd', 'rms', 'mmf', 'hvdc', 'hvac', 'scada', 'plc',
  'ups', 'smps', 'scr', 'pid', 'dso', 'dmm', 'alu', 'fsm', 'lfr',
  'vswr', 'gbwp', 'ldo', 'mppt', 'vfd', 'mcb', 'mccb', 'rccb', 'elcb', 'spd',
  'acsr', 'xlpe', 'gis', 'ais', 'avr', 'svc', 'facts', 'ask', 'fsk', 'psk',
  'qpsk', 'qam', 'ofdm', 'mimo', 'tdma', 'fdma', 'cdma', 'ber', 'eirp', 'rfid',
  'nfc', 'ble', 'can', 'rs485', 'dma', 'isr', 'rtos', 'hdl', 'vhdl', 'rtl',
  'soc', 'sram', 'dram', 'eeprom', 'esd', 'emi', 'emc', 'eda', 'lti', 'vco',
  'baete', 'ieb', 'amieb', 'mieb', 'fieb', 'pgcb', 'bpdb', 'dpdc', 'desco', 'breb',
  'nesco', 'wzpdcl', 'rds', 'lms', 'sgpa', 'seps', 'audi', 'lpf', 'hpf', 'bpf',
  'fir', 'iir', 'sop', 'pos', 'uga', 'ga', 'opac',
  'bob', 'sam', 'tom', 'dan', 'joe', 'max', 'ben', 'ray', 'lee', 'kim', 'jim', 'tim', 'amy', 'ann',
  'eva', 'mia', 'zoe', 'eli', 'leo', 'ian', 'jon', 'ron', 'ted', 'ali', 'raj', 'ram', 'dev', 'jai',
  'usa', 'uk', 'bd', 'eu', 'un', 'imf', 'bbc', 'cnn', 'nba', 'nfl', 'fifa', 'ceo', 'cto', 'cfo',
  'coo', 'hr', 'pr', 'pm', 'mp', 'dm', 'id', 'cr', 'ta', 'ra', 'st', 'mw', 'it', 'ai', 'ml', 'dl',
  'cv', 'nlp', 'cs', 'ee', 'ece', 'eee', 'cse', 'ete', 'dmp', 'mat', 'phy', 'che', 'bio', 'eng', 'ban', 'ben',
  'his', 'phi', 'lba', 'cee', 'eco', 'bba', 'bus', 'act', 'fin', 'mkt', 'mgt', 'mis', 'arc', 'pbh',
  'mic', 'bbt', 'law', 'env', 'pol', 'soc', 'ant', 'geo', 'pad', 'inb', 'ceg', 'nsu', 'sac', 'nac',
  'lib', 'oit', 'rds', 'fao', 'cpc', 'osa', 'coe', 'ssc', 'hsc', 'gpa', 'cgpa', 'ged', 'fyp', 'noc',
  'moi', 'bdt', 'tk', 'acm', 'pes', 'wie', 'ias', 'ras', 'insb', 'ieee', 'vc', 'pvc', 'pro', 'ugc',
  'dean', 'head', 'lab', 'labs', 'exam', 'fee', 'fees', 'cg', 'map', 'info', 'help', 'menu',
  'name', 'rank', 'sir', 'mam', 'madam', 'miss', 'prof', 'dr', 'mr', 'ms', 'mrs', 'engr', 'boss',
  'ami', 'apni', 'tumi', 'tor', 'tar', 'kar', 'ke', 'ki', 'kon', 'koy', 'eta', 'ota', 'eita', 'oita',
  'bhai', 'vai', 'apu', 'na', 'ha', 'ji', 'ei', 'oi', 'se', 'ar', 'ba', 'je', 'ja', 'er', 'te',
  'ne', 'de', 'to', 'so', 'go', 'up', 'in', 'on', 'at', 'by', 'of', 'or', 'if', 'as', 'an',
  'this', 'that', 'here', 'from', 'with', 'what', 'when', 'have', 'will', 'been', 'math', 'maths',
  'good', 'best', 'real', 'fake', 'true', 'tipoli', 'nsueee', 'chair', 'elon', 'jobs', 'bill',
  'mark', 'musk', 'zuck', 'hasina', 'yunus', 'tareq', 'modi', 'biden', 'trump', 'obama', 'messi',
  'cr7', 'kohli', 'sakib', 'tamim', 'baba', 'dada', 'mama', 'chacha', 'nana', 'kaka'
]);

const NAME_QUERY_NOISE = new Set([
  'who', 'whos', 'what', 'whats', 'which', 'tell', 'me', 'about', 'info', 'details', 'detail',
  'information', 'on', 'of', 'for', 'is', 'are', 'was', 'does', 'do', 'did', 'the', 'a', 'an',
  'in', 'at', 'from', 'to', 'and', 'or', 'if', 'can', 'could', 'please', 'pls', 'plz', 'give',
  'show', 'find', 'search', 'know', 'check', 'teaches', 'teach', 'teaching', 'belong', 'belongs',
  'initial', 'initials', 'initiall', 'initail', 'short', 'form', 'code', 'abbreviation', 'abbr',
  'full', 'ful', 'name', 'naam', 'nam', 'naamm', 'meaning', 'stand', 'stands',
  'faculty', 'facalty', 'fclty', 'member', 'members', 'teacher', 'teachers', 'staff',
  'designation', 'rank', 'position', 'title', 'status', 'podobi', 'porichoy', 'role', 'post',
  'active', 'regular', 'permanent', 'adjunct', 'adjenct', 'part', 'time', 'visiting',
  'leave', 'chuti', 'chutite', 'study', 'still', 'currently', 'now', 'department', 'dept', 'ece', 'dmp', 'nsu',
  'math', 'maths', 'mathematics', 'physics',
  'sir', 'sirr', 'mam', 'maam', 'madam', 'miss', 'apu', 'bhai', 'vai', 'vaia', 'bhaiya',
  'dr', 'prof', 'professor', 'proff', 'associate', 'assistant', 'senior', 'lecturer', 'lecturar',
  'mr', 'ms', 'mrs', 'engr', 'er', 'ta', 'ti', 'te', 'ke', 'kei', 'k', 'kar', 'kake', 'ki', 'kina',
  'kon', 'konta', 'ei', 'oi', 'eta', 'ota', 're', 'hocche', 'holo', 'mile', 'dept', 'department',
  'puro', 'pura', 'somporke', 'shomporke', 'bepare', 'niye', 'kichu', 'ekhono', 'janen', 'parben',
  'bolo', 'bolen', 'bolte', 'bujhay', 'mane', 'kake', 'bole', 'dao', 'din', 'den', 'dekhao', 'dekhan',
  'amar', 'ami', 'apni', 'apnar', 'jante', 'chai', 'chaichi', 'kono', 'ache', 'achen', 'achhen', 'hoy',
  'hobe', 'tar', 'bortoman', 'age', 's', 'profile', 'bio', 'intro', 'expand', 'lookup', 'identify',
  'define', 'share', 'need', 'want', 'means', 'whose', 'uses', 'has', 'does', 'you', 'your', 'any',
  'the', 'this', 'that', 'name'
]);

const BY_INITIAL_LOWER = new Map<string, IndexedFaculty[]>();
const INDEXED_FACULTY: IndexedFaculty[] = [];

function normalizeAlphaNum(str: string): string {
  return str
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/['’"`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

for (const member of ALL_FACULTY) {
  const nameLower = normalizeAlphaNum(member.name);
  const nameTokens = nameLower.split(' ').filter(Boolean);
  const nonPrefixTokens = nameTokens.filter((t) => !HONORIFIC_PREFIXES.has(t));
  const initialLower = member.initials.toLowerCase();
  const entry: IndexedFaculty = {
    member,
    initialLower,
    nameLower,
    nameTokens,
    nonPrefixTokens
  };
  INDEXED_FACULTY.push(entry);
  if (initialLower) {
    const existing = BY_INITIAL_LOWER.get(initialLower);
    if (existing) existing.push(entry);
    else BY_INITIAL_LOWER.set(initialLower, [entry]);
  }
}

function deptFullName(dept: FacultyDepartment): string {
  return dept === 'DMP'
    ? 'Mathematics & Physics (DMP), NSU'
    : 'Electrical and Computer Engineering (ECE), NSU';
}

function deptSource(dept: FacultyDepartment | 'BOTH', member?: FacultyMember): { label: string; url: string } {
  if (dept === 'DMP') {
    const url = member && member.url.startsWith('https://www.northsouth.edu/')
      ? member.url
      : DMP_FACULTY_SOURCE_URL;
    return { label: DMP_FACULTY_SOURCE_LABEL, url };
  }
  if (dept === 'ECE') {
    // Keep clickable link on www.northsouth.edu while ece.northsouth.edu SSL cert is expired.
    return { label: ECE_FACULTY_SOURCE_LABEL, url: ECE_FACULTY_SOURCE_URL };
  }
  return { label: SEPS_FACULTY_SOURCE_LABEL, url: SEPS_FACULTY_SOURCE_URL };
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 2) return 3;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function normalizeNameForPhonetic(token: string): string {
  return token
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'o')
    .replace(/ai/g, 'e')
    .replace(/iy/g, 'i')
    .replace(/yi/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
}

function detectFacultyLang(raw: string, baseIsBanglish: boolean): Lang {
  if (baseIsBanglish || BENGALI_SCRIPT_RE.test(raw)) return 'bn';
  const cleaned = raw
    .toLowerCase()
    .replace(/['’"`]/g, '')
    .replace(/[^a-z0-9\s?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (BANGLISH_FACULTY_CUE_RE.test(cleaned)) return 'bn';
  if (/\b[a-z]{2,5}\d?\s+k\s*\??$/i.test(cleaned)) return 'bn';
  return 'en';
}

function makeAnswer(
  matchedId: string,
  lang: Lang,
  text: string,
  source: { label: string; url: string },
  followUps: string[] = []
): FacultyMatchResult {
  const fullText = `${text}\nSource: ${source.label} (last verified ${FACULTY_LAST_VERIFIED})\n${source.url}`;
  return {
    matchedId,
    lang,
    rendered: {
      type: 'fact',
      lang,
      dateState: 'none',
      text: fullText,
      sourceLabel: source.label,
      sourceUrl: source.url,
      lastVerified: FACULTY_LAST_VERIFIED,
      followUps
    },
    followUps
  };
}

function formatStatusLabel(category: FacultyMember['category'], lang: Lang): string {
  if (category === 'Faculty (Adjunct)') return 'Adjunct Faculty';
  if (category === 'Faculty (On Leave)') return lang === 'bn' ? 'On Leave (chuti te)' : 'On Leave';
  return 'Active regular faculty';
}

function formatMemberCard(member: FacultyMember, lang: Lang, lead?: string): string {
  const initDisplay = member.initials
    ? `[${member.initials}]`
    : lang === 'bn'
      ? '[Directory te initial deya nei]'
      : '[No initial listed on directory]';
  const desigDisplay = member.designation
    ? member.designation
    : lang === 'bn'
      ? 'Directory te podobi deya nei'
      : 'Designation not listed on directory';
  const statusDisplay = formatStatusLabel(member.category, lang);

  const lines: string[] = [];
  if (lead) lines.push(lead);
  lines.push(`${initDisplay} ${member.name}`);
  lines.push(`- ${lang === 'bn' ? 'Podobi' : 'Designation'}: ${desigDisplay}`);
  lines.push(`- Department: ${deptFullName(member.department)}`);
  lines.push(`- Status: ${statusDisplay}`);

  const note = lang === 'bn' ? member.noteBn : member.noteEn;
  if (note) lines.push(`- ${note}`);

  if (member.department === 'ECE' && member.initials === 'SFM') {
    lines.push(
      lang === 'bn'
        ? '- Tip: Bortoman ECE Department Chair Dr. Sifat Momen er initial holo [SfM1].'
        : '- Tip: Current ECE Department Chair Dr. Sifat Momen uses the initial [SfM1].'
    );
  }
  if (member.department === 'ECE' && (member.initials === 'Aqu' || member.initials === 'AUQ')) {
    lines.push(
      lang === 'bn'
        ? '- Note: NSU ECE te Dr. Atiqur Rahman name 2 jon alada Professor achen ([Aqu] ebong [AUQ]).'
        : '- Note: Two distinct ECE Professors share the name Dr. Atiqur Rahman ([Aqu] and [AUQ]).'
    );
  }
  return lines.join('\n');
}

function buildYesNoLead(member: FacultyMember, raw: string, lang: Lang): string | undefined {
  if (DEPT_WHICH_ASK_RE.test(raw)) {
    return lang === 'bn'
      ? `${member.name} NSU er ${deptFullName(member.department)} department er faculty.`
      : `${member.name} is listed in ${deptFullName(member.department)}.`;
  }

  const isYesNo = /^(?:is|does|are)\b|\b(?:ki|kina)\b/i.test(raw.trim());
  if (!isYesNo) return undefined;

  if (LEAVE_ASK_RE.test(raw)) {
    const onLeave = member.category === 'Faculty (On Leave)';
    if (lang === 'bn') {
      return onLeave
        ? `Ji, ${member.name} bortomane NSU ${member.department} directory te On Leave hishebe achen.`
        : `Na, ${member.name} NSU ${member.department} directory te On Leave hishebe nei (status: ${formatStatusLabel(member.category, lang)}).`;
    }
    return onLeave
      ? `Yes, ${member.name} is currently listed as On Leave on the NSU ${member.department} faculty directory.`
      : `No, ${member.name} is not listed as On Leave on the NSU ${member.department} faculty directory (status: ${formatStatusLabel(member.category, lang)}).`;
  }

  if (ADJUNCT_ASK_RE.test(raw)) {
    const isAdj = member.category === 'Faculty (Adjunct)';
    if (lang === 'bn') {
      return isAdj
        ? `Ji, ${member.name} NSU ${member.department} department er Adjunct faculty.`
        : `Na, ${member.name} Adjunct faculty na (status: ${formatStatusLabel(member.category, lang)}).`;
    }
    return isAdj
      ? `Yes, ${member.name} is listed as Adjunct faculty in the NSU ${member.department} department.`
      : `No, ${member.name} is not listed as Adjunct faculty (status: ${formatStatusLabel(member.category, lang)}).`;
  }

  if (FULLTIME_ASK_RE.test(raw)) {
    const isFullTime = member.category !== 'Faculty (Adjunct)';
    if (lang === 'bn') {
      return isFullTime
        ? `Ji, ${member.name} NSU ${member.department} er full-time/regular directory te achen (status: ${formatStatusLabel(member.category, lang)}).`
        : `Na, ${member.name} Adjunct faculty hishebe list kora achen.`;
    }
    return isFullTime
      ? `Yes, ${member.name} is listed as regular/full-time faculty in ${member.department} (status: ${formatStatusLabel(member.category, lang)}).`
      : `No, ${member.name} is listed as Adjunct faculty in ${member.department}.`;
  }

  const rankMatch = raw.match(RANK_CHECK_RE);
  if (rankMatch && member.designation) {
    const askedRank = rankMatch[0].toLowerCase().replace(/\s+/g, ' ');
    const actualRank = member.designation.toLowerCase();
    const isExactMatch =
      askedRank === 'professor'
        ? /^professor\b/.test(actualRank)
        : askedRank === 'lecturer'
          ? /^lecturer\b/.test(actualRank)
          : actualRank.includes(askedRank);
    if (lang === 'bn') {
      return isExactMatch
        ? `Ji, ${member.name} er podobi ${member.designation}.`
        : `Na, ${member.name} er listed podobi holo ${member.designation}.`;
    }
    return isExactMatch
      ? `Yes, ${member.name} is listed as ${member.designation}.`
      : `No, ${member.name} is listed as ${member.designation}.`;
  }

  const asksDmp = IN_DMP_ASK_RE.test(raw);
  const asksEce = IN_ECE_ASK_RE.test(raw);
  if (asksDmp && !asksEce) {
    if (member.department === 'DMP') {
      return lang === 'bn'
        ? `Ji, ${member.name} NSU Mathematics & Physics (DMP) department er faculty.`
        : `Yes, ${member.name} is listed in the NSU Department of Mathematics & Physics (DMP).`;
    }
    return lang === 'bn'
      ? `Na, ${member.name} Mathematics & Physics (DMP) department e nei; tini ${deptFullName(member.department)} er faculty.`
      : `No, ${member.name} is not in Mathematics & Physics (DMP); they are listed in ${deptFullName(member.department)}.`;
  }
  if (asksEce && !asksDmp) {
    if (member.department === 'ECE') {
      return lang === 'bn'
        ? `Ji, ${member.name} NSU ECE department er faculty directory te achen.`
        : `Yes, ${member.name} is listed in the NSU ECE department faculty directory.`;
    }
    return lang === 'bn'
      ? `Na, ${member.name} ECE department e nei; tini ${deptFullName(member.department)} er faculty.`
      : `No, ${member.name} is not in ECE; they are listed in ${deptFullName(member.department)}.`;
  }

  return undefined;
}

function formatCompactList(members: readonly FacultyMember[], includeDept = false): string[] {
  return members.map((m) => {
    const init = m.initials ? `[${m.initials}]` : '[No initial]';
    const rank = m.designation ? ` — ${m.designation}` : '';
    const dept = includeDept ? ` (${m.department})` : '';
    return `- ${init} ${m.name}${rank}${dept}`;
  });
}

function findCloseInitials(queryLower: string): FacultyMember[] {
  const scored: Array<{ member: FacultyMember; dist: number }> = [];
  for (const entry of INDEXED_FACULTY) {
    if (!entry.initialLower) continue;
    const d = levenshtein(queryLower, entry.initialLower);
    const sameFirst2 =
      queryLower.length >= 2 &&
      entry.initialLower.length >= 2 &&
      queryLower.slice(0, 2) === entry.initialLower.slice(0, 2);
    if (d <= 1 || (d === 2 && sameFirst2)) {
      scored.push({ member: entry.member, dist: d });
    }
  }
  scored.sort((a, b) => a.dist - b.dist || a.member.initials.localeCompare(b.member.initials));
  return scored.slice(0, 3).map((s) => s.member);
}

function defaultFollowUps(lang: Lang): string[] {
  return lang === 'bn'
    ? ['ECE chair ke?', 'Math & Physics chair ke?']
    : ['Who is the ECE Chair?', 'Who is the Math & Physics Chair?'];
}

function matchSummaryOrRoleQuery(raw: string, norm: string, lang: Lang): FacultyMatchResult | null {
  const hasOfficeOrPlace = OFFICE_WORD_RE.test(norm) || WHERE_WHEN_HOW_RE.test(norm);
  const asksWhoOrWhich = /\b(?:who|whos|which|name|nam|naam|initial|initials|ke|kei|kar|kon|konta|list|how\s+many|total|count|koyjon|koyta|kotojon|koto)\b/i.test(norm);
  const hasLeaveCue = /\b(?:on\s+leave|study\s+leave|chuti\s*te|chutite)\b/i.test(norm);
  const hasAdjunctCue = /\b(?:adjunct|adjenct|part[\s-]*time|parttime)\b/i.test(norm);
  const mentionsDmp = DMP_MENTION_RE.test(norm);
  const mentionsEce = ECE_MENTION_RE.test(norm);
  const normWords = new Set(norm.split(' ').filter(Boolean));

  const hasSpecificMember = (): boolean =>
    INDEXED_FACULTY.some((e) => {
      if (e.initialLower && normWords.has(e.initialLower)) return true;
      return e.nonPrefixTokens.some((t) => t.length >= 4 && !NAME_QUERY_NOISE.has(t) && normWords.has(t));
    });

  // 1a. Math & Physics (DMP) Chair
  if (
    !hasOfficeOrPlace &&
    mentionsDmp &&
    /\b(?:chair|chairman|chairperson|head)\b/i.test(norm) &&
    !/\badvising\b/i.test(norm)
  ) {
    const lead = lang === 'bn'
      ? 'NSU Department of Mathematics & Physics (DMP) er Chair:'
      : 'Chair of the NSU Department of Mathematics & Physics (DMP):';
    return makeAnswer(
      'faculty:role:dmp_chair',
      lang,
      formatMemberCard(DMP_CHAIR, lang, lead),
      deptSource('DMP', DMP_CHAIR),
      lang === 'bn' ? ['DMP te koyjon faculty ache?', 'ECE chair ke?'] : ['How many faculty members are in Math & Physics?', 'Who is the ECE Chair?']
    );
  }

  // 1b. Current ECE Chair / Chairman / Department Head
  if (
    !hasOfficeOrPlace &&
    !mentionsDmp &&
    /\b(?:(?:ece|eee)\s+(?:department\s+)?(?:er\s+)?(?:chair|chairman|chairperson|head)|(?:chair|chairman|chairperson|head)\s+(?:of|for)\s+(?:the\s+)?(?:ece|eee)|current\s+(?:ece\s+)?(?:chair|chairman|chairperson)|bortoman\s+(?:ece\s+)?(?:chair|chairman|head)|chair\s+er\s+(?:nam|naam|initial|initials)|chairman\s+er\s+(?:nam|naam|initial|initials)|^(?:who\s+is\s+(?:the\s+)?(?:chair|chairman|chairperson|head)|(?:chair|chairman|chairperson|head)\s+ke))\b/i.test(norm) &&
    !/\badvising\b/i.test(norm)
  ) {
    const lead = lang === 'bn'
      ? 'Bortoman NSU ECE Department Chair:'
      : 'Current NSU ECE Department Chair:';
    const text = [
      formatMemberCard(CURRENT_ECE_CHAIR, lang, lead),
      lang === 'bn'
        ? `Ullekh: ECE directory page e ekhono [${FORMER_ECE_CHAIR_DIR.initials}] ${FORMER_ECE_CHAIR_DIR.name} ke "${FORMER_ECE_CHAIR_DIR.designation}" hishebe dekhano ache (age chilen Chair).`
        : `Note: The live directory page still lists [${FORMER_ECE_CHAIR_DIR.initials}] ${FORMER_ECE_CHAIR_DIR.name} as "${FORMER_ECE_CHAIR_DIR.designation}" (previously Chair).`
    ].join('\n');
    return makeAnswer(
      'faculty:role:chair',
      lang,
      text,
      deptSource('ECE'),
      lang === 'bn' ? ['mtn ke?', 'Math & Physics chair ke?'] : ['Who is MTN?', 'Who is the Math & Physics Chair?']
    );
  }

  // 2. SEPS Dean
  if (
    !hasOfficeOrPlace &&
    /\b(?:who\s+is\s+(?:the\s+)?(?:seps\s+|ece\s+)?dean|dean\s+(?:of\s+)?(?:seps|ece)|seps\s+dean|dean\s+er\s+(?:nam|naam|initial|initials)|dean\s+ke)\b/i.test(norm)
  ) {
    return makeAnswer(
      'faculty:role:dean',
      lang,
      formatMemberCard(DEAN_MEMBER, lang, lang === 'bn' ? 'NSU ECE directory onujayi Dean:' : 'Dean listed on the NSU ECE directory:'),
      deptSource('ECE'),
      defaultFollowUps(lang)
    );
  }

  // 3. Controller of Examinations (identity/initial queries only)
  if (
    !hasOfficeOrPlace &&
    /\b(?:who\s+is\s+(?:the\s+)?controller(?:\s+of\s+examinations?)?|controller(?:\s+of\s+examinations?)?\s+(?:ke|er\s+nam|er\s+naam|er\s+initial|er\s+initials|initial|initials))\b/i.test(norm)
  ) {
    return makeAnswer(
      'faculty:role:controller',
      lang,
      formatMemberCard(
        CONTROLLER_MEMBER,
        lang,
        lang === 'bn' ? 'NSU ECE directory onujayi Controller of Examinations:' : 'Controller of Examinations listed on the NSU ECE directory:'
      ),
      deptSource('ECE'),
      defaultFollowUps(lang)
    );
  }

  // 4. Coordinators & OSA Director
  if (!hasOfficeOrPlace && /\b(?:undergraduate|undergrad|ug)\s+coordinator\b/i.test(norm)) {
    if (/\bcse\b/i.test(norm) && !/\b(?:eee|ete)\b/i.test(norm)) {
      return makeAnswer('faculty:role:ug_cse', lang, formatMemberCard(UG_COORD_CSE_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
    }
    if (/\b(?:eee|ete)\b/i.test(norm) && !/\bcse\b/i.test(norm)) {
      return makeAnswer('faculty:role:ug_eee', lang, formatMemberCard(UG_COORD_EEE_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
    }
    const text = [
      'NSU ECE Undergraduate Coordinators:',
      ...formatCompactList([UG_COORD_EEE_MEMBER, UG_COORD_CSE_MEMBER])
    ].join('\n');
    return makeAnswer('faculty:role:ug_both', lang, text, deptSource('ECE'), defaultFollowUps(lang));
  }
  if (!hasOfficeOrPlace && /\b(?:eee|ete)\s+coordinator\b/i.test(norm)) {
    return makeAnswer('faculty:role:ug_eee', lang, formatMemberCard(UG_COORD_EEE_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
  }
  if (!hasOfficeOrPlace && /\bcse\s+coordinator\b/i.test(norm)) {
    return makeAnswer('faculty:role:ug_cse', lang, formatMemberCard(UG_COORD_CSE_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
  }
  if (!hasOfficeOrPlace && /\b(?:graduate|grad|ms)\s+coordinator\b/i.test(norm)) {
    return makeAnswer('faculty:role:grad_coord', lang, formatMemberCard(GRAD_COORD_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
  }
  if (!hasOfficeOrPlace && /\blab\s+coordinator\b/i.test(norm) && asksWhoOrWhich) {
    return makeAnswer('faculty:role:lab_coord', lang, formatMemberCard(LAB_COORD_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
  }
  if (!hasOfficeOrPlace && /\bweb\s+coordinator\b/i.test(norm)) {
    return makeAnswer('faculty:role:web_coord', lang, formatMemberCard(WEB_COORD_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
  }
  if (!hasOfficeOrPlace && /\b(?:director.*student\s+affairs|osa\s+director|student\s+affairs\s+director)\b/i.test(norm)) {
    return makeAnswer('faculty:role:osa_dir', lang, formatMemberCard(OSA_DIRECTOR_MEMBER, lang), deptSource('ECE'), defaultFollowUps(lang));
  }

  // 4b. Combined coordinators list
  if (!hasOfficeOrPlace && /\b(?:all\s+)?(?:ece\s+)?coordinators\b/i.test(norm)) {
    const text = [
      lang === 'bn' ? 'NSU ECE department er coordinator ra:' : 'NSU ECE department coordinators:',
      ...formatCompactList([UG_COORD_EEE_MEMBER, UG_COORD_CSE_MEMBER, GRAD_COORD_MEMBER, LAB_COORD_MEMBER, WEB_COORD_MEMBER])
    ].join('\n');
    return makeAnswer('faculty:role:coordinators', lang, text, deptSource('ECE'), defaultFollowUps(lang));
  }

  // 5a. Combined ECE + DMP faculty count
  if (
    mentionsDmp &&
    mentionsEce &&
    /\b(?:how\s+many|total|combined|number\s+of|count\s+of|koyjon|koyta|kotojon|koto|mot|mile)\b/i.test(norm) &&
    /\b(?:faculty|faculties|teachers?|professors?|lecturers?)\b/i.test(norm)
  ) {
    const text = lang === 'bn'
      ? [
          `NSU ECE ar Mathematics & Physics (DMP) mile mot ${TOTAL_COUNT} jon faculty member list kora ache (verified ${FACULTY_LAST_VERIFIED}):`,
          `- ECE: ${ECE_TOTAL} jon (${ECE_REGULAR.length} regular, ${ECE_ADJUNCT.length} adjunct, ${ECE_ON_LEAVE.length} on leave)`,
          `- Mathematics & Physics (DMP): ${DMP_TOTAL} jon (${DMP_ACTIVE.length} active, ${DMP_ON_LEAVE.length} on study leave)`
        ].join('\n')
      : [
          `Combined saved faculty count across NSU ECE and Mathematics & Physics (DMP): ${TOTAL_COUNT} members (verified ${FACULTY_LAST_VERIFIED}):`,
          `- ECE: ${ECE_TOTAL} (${ECE_REGULAR.length} regular, ${ECE_ADJUNCT.length} adjunct, ${ECE_ON_LEAVE.length} on leave)`,
          `- Mathematics & Physics (DMP): ${DMP_TOTAL} (${DMP_ACTIVE.length} active, ${DMP_ON_LEAVE.length} on study leave)`
        ].join('\n');
    return makeAnswer('faculty:summary:combined_count', lang, text, deptSource('BOTH'), defaultFollowUps(lang));
  }

  // 5b. Math & Physics (DMP) faculty count
  if (
    mentionsDmp &&
    !mentionsEce &&
    /\b(?:how\s+many|total|number\s+of|count\s+of|koyjon|koyta|kotojon|koto)\b/i.test(norm) &&
    /\b(?:faculty|faculties|teachers?|professors?|lecturers?|on\s+leave)\b/i.test(norm)
  ) {
    const text = lang === 'bn'
      ? [
          `NSU Mathematics & Physics (DMP) faculty directory te mot ${DMP_TOTAL} jon faculty member list kora ache (verified ${FACULTY_LAST_VERIFIED}):`,
          `- Active full-time faculty: ${DMP_ACTIVE.length} jon`,
          `- On Study Leave (chuti te): ${DMP_ON_LEAVE.length} jon`,
          `- Initial deya ache: ${DMP_WITH_INITIALS.length} jon | Initial deya nei: ${DMP_MISSING_INITIALS.length} jon`,
          'Jekono faculty er initial ba naam likhe jiggesh korte paren (jemon: "Mla ke?" ba "Hasina Akter er initial ki?").'
        ].join('\n')
      : [
          `The NSU Mathematics & Physics (DMP) faculty directory lists ${DMP_TOTAL} faculty members (verified ${FACULTY_LAST_VERIFIED}):`,
          `- Active full-time faculty: ${DMP_ACTIVE.length}`,
          `- On Study Leave: ${DMP_ON_LEAVE.length}`,
          `- With initials listed: ${DMP_WITH_INITIALS.length} | Without initials listed: ${DMP_MISSING_INITIALS.length}`,
          'Ask me about any faculty member by initial or name (for example: "Who is Mla?" or "What is Hasina Akter\'s initial?").'
        ].join('\n');
    return makeAnswer(
      'faculty:summary:dmp_count',
      lang,
      text,
      deptSource('DMP'),
      lang === 'bn' ? ['DMP on leave faculty list', 'Math & Physics chair ke?'] : ['Which Math & Physics faculty are on leave?', 'Who is the Math & Physics Chair?']
    );
  }

  // 5b. ECE faculty count
  if (
    !mentionsDmp &&
    /\b(?:how\s+many|total|number\s+of|count\s+of|koyjon|koyta|kotojon|koto)\b/i.test(norm) &&
    /\b(?:faculty|faculties|teachers?|professors?|lecturers?|adjunct|on\s+leave)\b/i.test(norm) &&
    (mentionsEce || /\bfaculty\b/i.test(norm))
  ) {
    const text = lang === 'bn'
      ? [
          `NSU ECE faculty directory te mot ${ECE_TOTAL} jon faculty member list kora ache (verified ${FACULTY_LAST_VERIFIED}):`,
          `- Active regular faculty: ${ECE_REGULAR.length} jon`,
          `- Adjunct faculty: ${ECE_ADJUNCT.length} jon`,
          `- On Leave (chuti te): ${ECE_ON_LEAVE.length} jon`,
          `- Initial deya ache: ${ECE_WITH_INITIALS.length} jon | Initial deya nei: ${ECE_MISSING_INITIALS.length} jon`,
          `Echara Mathematics & Physics (DMP) er ${DMP_TOTAL} jon faculty o save kora ache.`
        ].join('\n')
      : [
          `The NSU ECE faculty directory lists ${ECE_TOTAL} faculty members (verified ${FACULTY_LAST_VERIFIED}):`,
          `- Active regular faculty: ${ECE_REGULAR.length}`,
          `- Adjunct faculty: ${ECE_ADJUNCT.length}`,
          `- On Leave: ${ECE_ON_LEAVE.length}`,
          `- With initials listed: ${ECE_WITH_INITIALS.length} | Without initials listed: ${ECE_MISSING_INITIALS.length}`,
          `I also have ${DMP_TOTAL} Mathematics & Physics (DMP) faculty members saved.`
        ].join('\n');
    return makeAnswer(
      'faculty:summary:count',
      lang,
      text,
      deptSource('ECE'),
      lang === 'bn' ? ['On leave faculty list', 'DMP te koyjon faculty ache?'] : ['Which ECE faculty are on leave?', 'How many faculty members are in Math & Physics?']
    );
  }

  // 6a. DMP On Leave faculty list
  if (
    mentionsDmp &&
    !mentionsEce &&
    hasLeaveCue &&
    /\b(?:faculty|faculties|teachers?|list|who|which|all|ke|kon|shob|sob|ache|achen|chuti)\b/i.test(norm) &&
    !hasSpecificMember()
  ) {
    const text = [
      lang === 'bn'
        ? `NSU Mathematics & Physics (DMP) directory te ${DMP_ON_LEAVE.length} jon faculty On Study Leave e achen:`
        : `NSU Mathematics & Physics (DMP) directory lists ${DMP_ON_LEAVE.length} faculty members on Study Leave:`,
      ...formatCompactList(DMP_ON_LEAVE)
    ].join('\n');
    return makeAnswer('faculty:list:dmp_on_leave', lang, text, deptSource('DMP'), defaultFollowUps(lang));
  }

  // 6b. ECE On Leave faculty list
  if (
    !mentionsDmp &&
    hasLeaveCue &&
    /\b(?:faculty|faculties|teachers?|list|who|which|all|ke|kon|shob|sob|ache|achen|chuti)\b/i.test(norm) &&
    !hasSpecificMember()
  ) {
    const text = [
      lang === 'bn'
        ? `NSU ECE directory te bortomane ${ECE_ON_LEAVE.length} jon faculty On Leave hishebe achen:`
        : `NSU ECE directory currently lists ${ECE_ON_LEAVE.length} faculty members as On Leave:`,
      ...formatCompactList(ECE_ON_LEAVE)
    ].join('\n');
    return makeAnswer('faculty:list:on_leave', lang, text, deptSource('ECE'), defaultFollowUps(lang));
  }

  // 7. Adjunct faculty list (ECE; DMP directory has no separate Adjunct list)
  if (
    hasAdjunctCue &&
    /\b(?:faculty|faculties|teachers?|list|who|which|all|ke|kon|shob|sob|ache|achen)\b/i.test(norm) &&
    !hasSpecificMember()
  ) {
    if (mentionsDmp && !mentionsEce) {
      const text = lang === 'bn'
        ? 'NSU Mathematics & Physics (DMP) directory te alada kono Adjunct faculty list nei (mot 28 jon full-time faculty list kora ache).'
        : 'The NSU Mathematics & Physics (DMP) directory does not list a separate Adjunct faculty section (all 28 listed entries are full-time faculty).';
      return makeAnswer('faculty:list:dmp_adjunct_none', lang, text, deptSource('DMP'), defaultFollowUps(lang));
    }
    const text = [
      lang === 'bn'
        ? `NSU ECE directory te ${ECE_ADJUNCT.length} jon Adjunct faculty achen:`
        : `NSU ECE directory lists ${ECE_ADJUNCT.length} Adjunct faculty members:`,
      ...formatCompactList(ECE_ADJUNCT)
    ].join('\n');
    return makeAnswer('faculty:list:adjunct', lang, text, deptSource('ECE'), defaultFollowUps(lang));
  }

  // 8. Faculty without initials listed
  if (/\b(?:without|missing|no)\s+initials?\b|\binitial(?:s)?\s+(?:nei|nai|missing)\b/i.test(norm)) {
    if (mentionsDmp && !mentionsEce) {
      const text = [
        lang === 'bn'
          ? `Ei ${DMP_MISSING_INITIALS.length} jon DMP faculty er initial directory ba profile page e deya nei:`
          : `This ${DMP_MISSING_INITIALS.length} Mathematics & Physics (DMP) faculty member does not have initials listed on the directory or profile page:`,
        ...formatCompactList(DMP_MISSING_INITIALS)
      ].join('\n');
      return makeAnswer('faculty:list:dmp_missing_initials', lang, text, deptSource('DMP'), defaultFollowUps(lang));
    }
    const text = [
      lang === 'bn'
        ? `Ei ${ECE_MISSING_INITIALS.length} jon ECE faculty er initial directory ba profile page e deya nei:`
        : `These ${ECE_MISSING_INITIALS.length} ECE faculty members do not have initials listed on the directory or profile page:`,
      ...formatCompactList(ECE_MISSING_INITIALS)
    ].join('\n');
    return makeAnswer('faculty:list:missing_initials', lang, text, deptSource('ECE'), defaultFollowUps(lang));
  }

  // 9a. DMP faculty list / directory
  if (
    !hasOfficeOrPlace &&
    mentionsDmp &&
    !mentionsEce &&
    /\b(?:faculty|faculties|directory|list|members?|teachers?)\b/i.test(norm) &&
    !hasSpecificMember()
  ) {
    const text = [
      lang === 'bn'
        ? `NSU Mathematics & Physics (DMP) directory te mot ${DMP_TOTAL} jon faculty achen (${DMP_ACTIVE.length} active, ${DMP_ON_LEAVE.length} on study leave):`
        : `NSU Mathematics & Physics (DMP) faculty directory (${DMP_TOTAL} members: ${DMP_ACTIVE.length} active, ${DMP_ON_LEAVE.length} on study leave):`,
      ...formatCompactList(DMP_FACULTY)
    ].join('\n');
    return makeAnswer('faculty:summary:dmp_directory', lang, text, deptSource('DMP'), defaultFollowUps(lang));
  }

  // 9b. General ECE faculty list / directory
  if (
    !hasOfficeOrPlace &&
    !mentionsDmp &&
    /\b(?:(?:all|list\s+of|show|full|shob|sob)\s+(?:the\s+)?(?:nsu\s+)?ece\s+faculty|ece\s+faculty\s+(?:list|directory|members?)|faculty\s+list\s+(?:of\s+)?ece|faculty\s+directory)\b/i.test(norm)
  ) {
    const text = lang === 'bn'
      ? [
          `NSU ECE faculty directory te mot ${ECE_TOTAL} jon faculty member ache (${ECE_REGULAR.length} regular, ${ECE_ADJUNCT.length} adjunct, ${ECE_ON_LEAVE.length} on leave).`,
          'Puro list dekhte nicher official link e jan, othoba jekono faculty er initial ba naam ekhane likhun (jemon: "Who is RtK?", "mtn ke?", "Mla ke?").'
        ].join('\n')
      : [
          `The NSU ECE faculty directory lists ${ECE_TOTAL} faculty members (${ECE_REGULAR.length} regular, ${ECE_ADJUNCT.length} adjunct, ${ECE_ON_LEAVE.length} on leave).`,
          'Open the official directory link below for the full table, or type any initial or name here (for example: "Who is RtK?", "mtn ke?", or "Who is Mla?").'
        ].join('\n');
    return makeAnswer(
      'faculty:summary:directory',
      lang,
      text,
      deptSource('ECE'),
      lang === 'bn' ? ['On leave faculty list', 'DMP faculty list'] : ['Which ECE faculty are on leave?', 'Math & Physics faculty list']
    );
  }

  void raw;
  return null;
}

function extractInitialCandidateFromFraming(raw: string): { candidate: string; hasStrongFraming: boolean; isRawAllCaps: boolean } | null {
  const trimmed = raw.trim().replace(/[?!.,;:]+$/g, '').trim();

  const bareMatch = trimmed.match(/^\[?([A-Za-z]{2,4}\d?)\]?$/);
  if (bareMatch) {
    const tok = bareMatch[1];
    return { candidate: tok, hasStrongFraming: false, isRawAllCaps: tok === tok.toUpperCase() && /[A-Z]/.test(tok) };
  }

  const cleaned = trimmed
    .replace(/[\[\]()]/g, ' ')
    .replace(/['’]s\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const deptSuffix = '(?:ece|dmp|math(?:s|ematics)?(?:\\s*(?:and|&)\\s*physics)?|physics|nsu)';
  const honSuffix = '(?:sir|sirr|mam|maam|madam|miss|apu|vai|bhai|vaia|bhaiya)';

  const patterns: RegExp[] = [
    // EN identity / info / expand / role / department patterns
    new RegExp(`^(?:can\\s+you\\s+(?:tell|show)\\s+me\\s+|could\\s+you\\s+tell\\s+me\\s+|do\\s+you\\s+know\\s+|i\\s+want\\s+to\\s+know\\s+(?:about\\s+)?|please\\s+tell\\s+me\\s+)?(?:who\\s+is|whos|who\\s+iz|what\\s+is|whats|tell\\s+me\\s+about|info\\s+(?:on|about)|about|search|find|check|lookup|identify|expand|define|show|info)?\\s*(?:the\\s+|faculty\\s+|dr\\.?\\s+|prof\\.?\\s+|mr\\.?\\s+|ms\\.?\\s+|sir\\s+|mam\\s+|madam\\s+)?([A-Za-z]{2,4}\\d?)(?:\\s+(?:${honSuffix}|faculty|facalty|fclty|teacher|initial|initials|professor|lecturer|in\\s+${deptSuffix}|from\\s+${deptSuffix}|of\\s+${deptSuffix}|${deptSuffix}\\s+faculty|${deptSuffix}|at\\s+nsu|full\\s+name|full\\s+form|meaning|designation|rank|status|profile|bio|intro|info|details)(?:\\s+(?:please|pls|plz))?)?$`, 'i'),
    new RegExp(`^(?:what\\s+(?:is|are)\\s+(?:the\\s+)?|give\\s+(?:me\\s+)?|tell\\s+(?:me\\s+)?|show\\s+(?:me\\s+)?|i\\s+need\\s+)?(?:full\\s+name|ful\\s+name|full\\s+form|ful\\s+form|meaning|designation|rank|position|title|status|department|dept|profile|bio|intro|info|details)\\s+(?:of|for|about)\\s+(?:faculty\\s+|dr\\.?\\s+|prof\\.?\\s+|mr\\.?\\s+|ms\\.?\\s+)?([A-Za-z]{2,4}\\d?)(?:\\s+(?:${honSuffix}|faculty|in\\s+${deptSuffix}|${deptSuffix}))?$`, 'i'),
    new RegExp(`^(?:which|what)\\s+(?:dept|department)\\s+(?:is|does)\\s+([A-Za-z]{2,4}\\d?)\\s+(?:in|from|belong\\s+to|teach\\s+in)$`, 'i'),
    /^([A-Za-z]{2,4}\d?)\s+means?\s+who$/i,
    /^(?:who\s+(?:uses|has)\s+(?:the\s+)?initials?|whose\s+initials?\s+(?:is|are))\s+([A-Za-z]{2,4}\d?)$/i,
    new RegExp(`^what\\s+does\\s+([A-Za-z]{2,4}\\d?)\\s+stand\\s+for(?:\\s+in\\s+(?:nsu\\s+)?${deptSuffix})?$`, 'i'),
    new RegExp(`^(?:is|does)\\s+([A-Za-z]{2,4}\\d?)\\s+(?:a\\s+|an\\s+|still\\s+)?(?:in\\s+${deptSuffix}|${deptSuffix}\\s+faculty|${deptSuffix}\\s+teacher|from\\s+${deptSuffix}|of\\s+${deptSuffix}|an?\\s+${deptSuffix}\\s+faculty|teach(?:ing|es)?\\s+in\\s+${deptSuffix}|on\\s+leave|on\\s+study\\s+leave|adjunct|part[\\s-]*time|full[\\s-]*time|regular|permanent|active|at\\s+nsu|(?:associate|assistant)\\s+professor|senior\\s+lecturer|professor|lecturer|faculty|teacher|nsu\\s+${deptSuffix})(?:\\s+(?:faculty|member|professor|lecturer|in\\s+${deptSuffix}|now|currently))?$`, 'i'),
    new RegExp(`^(?:faculty|facalty|fclty|initial|initials|initiall|initail|dr\\.?|prof\\.?|mr\\.?|ms\\.?)\\s+([A-Za-z]{2,4}\\d?)(?:\\s+(?:${honSuffix}|full\\s+name|full\\s+form|info|details|profile|bio|name|designation|rank|status|dept|department|in\\s+${deptSuffix}|${deptSuffix}))?$`, 'i'),
    new RegExp(`^([A-Za-z]{2,4}\\d?)\\s+(?:${honSuffix}|faculty|facalty|fclty|teacher|initial|initials|initiall|initail|full\\s+name|ful\\s+name|full\\s+form|ful\\s+form|short\\s+form|code|name|naamm|meaning|designation|rank|position|title|status|dept|department|profile|bio|intro|info|details|professor|lecturer|adjunct|on\\s+leave|leave|in\\s+${deptSuffix}|${deptSuffix}\\s+faculty|${deptSuffix})(?:\\s+(?:name|info|details|profile|status|full\\s+name|full\\s+form|rank|designation|please|pls|plz|in\\s+${deptSuffix}|${deptSuffix}))?$`, 'i'),
    /^who\s+is\s+([A-Za-z]{2,4}\d?)\s+in\s+(?:nsu\s+)?(?:ece|dmp|math|physics)$/i,
    /^([A-Za-z]{2,4}\d?)\s+(?:sir|mam|madam)\s+is\s+who$/i,

    // Banglish question patterns (all common variations!)
    new RegExp(`^(?:ke\\s+ei|kei|ke|kar\\s+initial|initial|initials|ei\\s+initial)\\s+([A-Za-z]{2,4}\\d?)(?:\\s+(?:${honSuffix}|kar|ta\\s+kar|faculty|ta|ti))?$`, 'i'),
    /^ei\s+([A-Za-z]{2,4}\d?)\s+(?:initial\s+)?(?:ta\s+)?kar$/i,
    new RegExp(`^([A-Za-z]{2,4}\\d?)\\s+(?:${honSuffix}|faculty|teacher)?\\s*(?:er\\s+)?(?:full\\s+name|ful\\s+name|full\\s+form|ful\\s+form|short\\s+form|code|puro\\s+na+m|pura\\s+na+m|na+m\\s+ta|na+m|porichoy|designation|rank|podobi|position|dept|department|profile|bio|info|details|status|somporke|shomporke|bepare|initial|initials)\\s*(?:ki|konta|kichu|bolo|bolen|bolte\\s+parben|janen|dao|din|den|dekhao|dekhan|koto|ache|achen|kin?a)?$`, 'i'),
    new RegExp(`^([A-Za-z]{2,4}\\d?)\\s+(?:${honSuffix}|faculty|teacher)?\\s*(?:somporke|shomporke|bepare|niye)\\s+(?:kichu\\s+)?(?:bolo|bolen|dao|din|den|jante\\s+chai|janen)$`, 'i'),
    new RegExp(`^([A-Za-z]{2,4}\\d?)\\s+(?:${honSuffix}|faculty|teacher)?\\s*(?:ta\\s+|ti\\s+)?(?:ke|k|ke\\s+(?:eta|ei|re|bhai|vai|apu)|hocche\\s+ke|holo\\s+ke|kar|kar\\s+initial|kon\\s+sir|kon\\s+mam|kon\\s+madam|kon\\s+miss|kon\\s+apu|kon\\s+faculty|kon\\s+teacher|kon\\s+(?:dept|department)\\s+er|bolte\\s+kake\\s+bujhay|mane\\s+ki|mane\\s+kon\\s+(?:sir|mam|madam)|kake\\s+bole|initial\\s+ta\\s+kar|initial\\s+kar|ki\\s+${deptSuffix}(?:\\s+er|\\s+te|\\s+department\\s+er|\\s+faculty)?|ki\\s+faculty|ki\\s+teacher|ki\\s+(?:associate\\s+|assistant\\s+)?professor|ki\\s+(?:senior\\s+)?lecturer|ki\\s+adjunct|ki\\s+part[\\s-]*time|ki\\s+full[\\s-]*time|ki\\s+regular|ki\\s+permanent|ki\\s+on\\s+leave|ki\\s+study\\s+leave\\s+e|ki\\s+leave\\s+e|ki\\s+chuti\\s*te|ki\\s+chutite|ki\\s+active|ki\\s+ekhono\\s+ach(?:e|en))$`, 'i'),
    new RegExp(`^([A-Za-z]{2,4}\\d?)\\s+${honSuffix}\\s+(?:er\\s+)?(?:full\\s+name|full\\s+form|puro\\s+na+m|pura\\s+na+m|na+m|porichoy|somporke|shomporke|bepare|dept|department)\\s*(?:ki|konta|bolo|bolen|dao|din|den|janen)?$`, 'i'),
    /^([A-Za-z]{2,4}\d?)\s+er\s+(?:na+m|na+m\s+ta|full\\s+name|full\\s+form|short\\s+form|puro\\s+na+m|pura\\s+na+m|porichoy|dept|department|podobi|rank|status|info|details)\s*(?:ki|konta|bolen|bolo|dao|din|den|janen)?$/i
  ];

  for (const re of patterns) {
    const m = cleaned.match(re);
    if (m && m[1]) {
      const tok = m[1];
      return {
        candidate: tok,
        hasStrongFraming: true,
        isRawAllCaps: tok === tok.toUpperCase() && /[A-Z]/.test(tok)
      };
    }
  }

  return null;
}

function matchByInitial(raw: string, lang: Lang): FacultyMatchResult | null {
  const extracted = extractInitialCandidateFromFraming(raw);
  if (!extracted) return null;

  const { candidate, hasStrongFraming, isRawAllCaps } = extracted;
  const lower = candidate.toLowerCase();
  const matches = BY_INITIAL_LOWER.get(lower);
  if (!matches || matches.length === 0) return null;

  // Guard initials like "hai", "sus", "mun", "umm", "ack", "ata" when typed bare in lowercase.
  const isMixedCase = /[a-z]/.test(candidate) && /[A-Z]/.test(candidate);
  if (AMBIGUOUS_INITIALS.has(lower) && !hasStrongFraming && !isRawAllCaps && !isMixedCase) {
    return null;
  }

  if (matches.length === 1) {
    const member = matches[0].member;
    const lead = buildYesNoLead(member, raw, lang);
    return makeAnswer(
      `faculty:${member.initials}`,
      lang,
      formatMemberCard(member, lang, lead),
      deptSource(member.department, member),
      defaultFollowUps(lang)
    );
  }

  // Cross-department collision safeguard (if future departments share an initial).
  const members = matches.map((m) => m.member);
  const text = [
    lang === 'bn'
      ? `[${candidate.toUpperCase()}] initial e ${members.length} jon faculty member pawa geche:`
      : `Found ${members.length} faculty members with initial [${candidate.toUpperCase()}]:`,
    ...formatCompactList(members, true)
  ].join('\n');
  return makeAnswer(`faculty:multi-init:${lower}`, lang, text, deptSource('BOTH'), defaultFollowUps(lang));
}

function matchByName(raw: string, norm: string, lang: Lang): FacultyMatchResult | null {
  const rawTokens = norm.split(' ').filter(Boolean);
  const queryNameTokens = rawTokens.filter((t) => t.length >= 2 && !NAME_QUERY_NOISE.has(t));
  if (queryNameTokens.length === 0) return null;
  if (queryNameTokens.length > 5) return null;

  const hasExplicitCue = EXPLICIT_FACULTY_CUE_RE.test(norm);
  const candidates: Array<{ entry: IndexedFaculty; matchedCount: number; exactCount: number; coverage: number }> = [];

  for (const entry of INDEXED_FACULTY) {
    let matchedCount = 0;
    let exactCount = 0;

    for (const qt of queryNameTokens) {
      if (entry.nameTokens.includes(qt)) {
        matchedCount += 1;
        exactCount += 1;
      } else if (qt.length >= 4) {
        const qPhon = normalizeNameForPhonetic(qt);
        const fuzzyHit = entry.nonPrefixTokens.some((nt) => {
          if (nt.length < 4) return false;
          if (qPhon === normalizeNameForPhonetic(nt)) return true;
          return qt.length >= 5 && nt.length >= 5 && levenshtein(qt, nt) <= 1;
        });
        if (fuzzyHit) matchedCount += 1;
      }
    }

    if (matchedCount === 0) continue;
    const required = queryNameTokens.length <= 2 ? queryNameTokens.length : Math.ceil(queryNameTokens.length * 0.75);
    if (matchedCount < required) continue;

    if (queryNameTokens.length === 1) {
      const onlyTok = queryNameTokens[0];
      if (onlyTok.length < 4 || !hasExplicitCue) continue;
      if (RESERVED_NON_INITIAL_WORDS.has(onlyTok)) continue;
    }

    candidates.push({
      entry,
      matchedCount,
      exactCount,
      coverage: matchedCount / Math.max(1, queryNameTokens.length)
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort(
    (a, b) =>
      b.matchedCount - a.matchedCount ||
      b.exactCount - a.exactCount ||
      a.entry.nameTokens.length - b.entry.nameTokens.length ||
      a.entry.member.name.localeCompare(b.entry.member.name)
  );

  const bestMatched = candidates[0].matchedCount;
  const bestExact = candidates[0].exactCount;
  const top = candidates.filter((c) => c.matchedCount === bestMatched && c.exactCount === bestExact);

  if (top.length === 1) {
    const m = top[0].entry.member;
    const idKey = m.initials
      ? `faculty:${m.initials}`
      : `faculty:name:${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const lead = buildYesNoLead(m, raw, lang);
    return makeAnswer(idKey, lang, formatMemberCard(m, lang, lead), deptSource(m.department, m), defaultFollowUps(lang));
  }

  if (top.length <= 6) {
    const members = top.map((t) => t.entry.member);
    const uniqueDepts = new Set(members.map((m) => m.department));
    const includeDept = uniqueDepts.size > 1;
    const sameNameCheck = new Set(members.map((m) => normalizeAlphaNum(m.name))).size === 1;
    const src = includeDept ? deptSource('BOTH') : deptSource(members[0].department);

    const header = sameNameCheck
      ? lang === 'bn'
        ? `NSU ${members[0].department} department e "${members[0].name}" name ${members.length} jon alada faculty member achen:`
        : `There are ${members.length} distinct ${members[0].department} faculty members named ${members[0].name}:`
      : lang === 'bn'
        ? `Ei name er sathe mile emon ${members.length} jon NSU faculty member pawa geche:`
        : `Found ${members.length} matching NSU faculty members:`;
    const text = [header, ...formatCompactList(members, includeDept)].join('\n');
    const idKey = `faculty:multi:${queryNameTokens.join('-')}`;
    return makeAnswer(idKey, lang, text, src, defaultFollowUps(lang));
  }

  const text = lang === 'bn'
    ? `NSU ECE o DMP directory te ei name er sathe ${top.length} jon faculty mileche. Doya kore puro naam ba initial likhun (jemon: "Dr. Riasat Khan" ba "RtK").`
    : `${top.length} NSU ECE and Math & Physics faculty members match that name. Please share the full name or initial (for example: "Dr. Riasat Khan" or "RtK").`;
  return makeAnswer(`faculty:ambiguous:${queryNameTokens.join('-')}`, lang, text, deptSource('BOTH'), defaultFollowUps(lang));
}

function matchUnknownInitial(raw: string, lang: Lang): FacultyMatchResult | null {
  const extracted = extractInitialCandidateFromFraming(raw);
  if (!extracted) return null;

  const { candidate, hasStrongFraming, isRawAllCaps } = extracted;
  if (!hasStrongFraming) return null;

  const lower = candidate.toLowerCase();
  if (RESERVED_NON_INITIAL_WORDS.has(lower)) return null;
  if (lower.length < 2 || lower.length > 5) return null;

  const hasDigit = /\d/.test(candidate);
  const hasNoVowel = !/[aeiou]/i.test(candidate);
  const hasMixedCase = /[a-z]/.test(candidate) && /[A-Z]/.test(candidate);
  const hasExplicitFacultyWord =
    /\b(?:initial|initials|initiall|initail|faculty|facalty|fclty|teacher|sir|sirr|mam|maam|madam|miss|full\s+name|ful\s+name|full\s+form|ful\s+form|puro\s+na+m|pura\s+na+m|er\s+na+m|ke|k|kar|porichoy|bolte\s+kake|mane\s+ki|kake\s+bole|in\s+(?:ece|dmp|math|physics)|(?:ece|dmp|math|physics)\s+faculty|teach(?:es|ing)?\s+in\s+(?:ece|dmp|math|physics))\b/i.test(raw);

  if (!isRawAllCaps && !hasDigit && !hasNoVowel && !hasMixedCase && !hasExplicitFacultyWord) {
    return null;
  }

  const hasOnlyWhoIs = /^who(?:\s+is|'s|s|\s+iz)\s+[a-z]+\s*\??$/i.test(raw.trim());
  if (hasOnlyWhoIs && !isRawAllCaps && !hasDigit && !hasNoVowel && !hasMixedCase) {
    return null;
  }

  const display = candidate.toUpperCase();
  const close = findCloseInitials(lower);
  const lines: string[] = [];
  if (lang === 'bn') {
    lines.push(
      `"${display}" NSU ECE (${ECE_TOTAL} jon) ba Mathematics & Physics (${DMP_TOTAL} jon) faculty directory te (check: ${FACULTY_LAST_VERIFIED}) pawa jayni. Tini onno kono NSU department er hote paren, notun join kore thakte paren, ba website e ekhono list hoyni.`
    );
    if (close.length > 0) {
      lines.push('Mil thaka initials:');
      lines.push(...formatCompactList(close, true));
    }
    lines.push('Puro directory dekhte nicher link e check korun.');
  } else {
    lines.push(
      `"${display}" is not listed in the NSU ECE (${ECE_TOTAL} members) or Mathematics & Physics (${DMP_TOTAL} members) faculty directories (checked ${FACULTY_LAST_VERIFIED}). They may belong to another NSU department, have joined recently, or not be listed online yet.`
    );
    if (close.length > 0) {
      lines.push('Similar initials:');
      lines.push(...formatCompactList(close, true));
    }
    lines.push('You can verify on the official directory link below.');
  }

  return makeAnswer(`faculty:not_found:${lower}`, lang, lines.join('\n'), deptSource('BOTH'), defaultFollowUps(lang));
}

export function buildFacultyKnowledgeDoc(): string {
  const formatLine = (m: FacultyMember): string => {
    const init = m.initials ? `[${m.initials}]` : '[No initial listed]';
    const rank = m.designation || '(designation not listed on directory)';
    const note = m.noteEn ? ` (${m.noteEn})` : '';
    return `${init} ${m.name} — ${rank}${note}`;
  };
  return [
    'TITLE: NSU ECE and Mathematics & Physics (DMP) Faculty Directories',
    `LAST_UPDATED: ${FACULTY_LAST_VERIFIED}`,
    `SOURCE: ${SEPS_FACULTY_SOURCE_URL}`,
    '',
    '=== ECE FACULTY OVERVIEW ===',
    `TOTAL_LISTED: ${ECE_TOTAL} faculty members (${ECE_REGULAR.length} regular active, ${ECE_ADJUNCT.length} Adjunct, ${ECE_ON_LEAVE.length} On Leave; ${ECE_WITH_INITIALS.length} with initials, ${ECE_MISSING_INITIALS.length} without initials)`,
    'CURRENT_CHAIR_NOTE: Maintainer update (30 December 2026) confirms Dr. Sifat Momen [SfM1] is the current ECE Department Chair (previously MTN). The live directory table still shows Dr. Mohammad Abdul Matin [mtn] as Professor & Chair and Dr. Sifat Momen [SfM1] as Professor.',
    'DUPLICATE_NAME_NOTE: Two distinct ECE professors are named Dr. Atiqur Rahman — [Aqu] and [AUQ].',
    `OFFICIAL_LINK: ${ECE_FACULTY_SOURCE_URL}`,
    '',
    '=== ECE REGULAR FACULTY ===',
    ...ECE_REGULAR.map(formatLine),
    `OFFICIAL_LINK: ${ECE_FACULTY_SOURCE_URL}`,
    '',
    '=== ECE ADJUNCT FACULTY ===',
    ...ECE_ADJUNCT.map(formatLine),
    `OFFICIAL_LINK: ${ECE_FACULTY_SOURCE_URL}`,
    '',
    '=== ECE FACULTY ON LEAVE ===',
    ...ECE_ON_LEAVE.map(formatLine),
    `OFFICIAL_LINK: ${ECE_FACULTY_SOURCE_URL}`,
    '',
    '=== MATHEMATICS & PHYSICS (DMP) FACULTY OVERVIEW ===',
    `TOTAL_LISTED: ${DMP_TOTAL} faculty members (${DMP_ACTIVE.length} active full-time, ${DMP_ON_LEAVE.length} On Study Leave; ${DMP_WITH_INITIALS.length} with initials, ${DMP_MISSING_INITIALS.length} without initials)`,
    `OFFICIAL_LINK: ${DMP_FACULTY_SOURCE_URL}`,
    '',
    '=== DMP ACTIVE FACULTY ===',
    ...DMP_ACTIVE.map(formatLine),
    `OFFICIAL_LINK: ${DMP_FACULTY_SOURCE_URL}`,
    '',
    '=== DMP FACULTY ON STUDY LEAVE ===',
    ...DMP_ON_LEAVE.map(formatLine),
    `OFFICIAL_LINK: ${DMP_FACULTY_SOURCE_URL}`,
    `OFFICIAL_LINK: ${SEPS_FACULTY_SOURCE_URL}`,
    ''
  ].join('\n');
}

export function findFacultyMemberInText(text: string, role: 'user' | 'model'): FacultyMember | null {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;

  if (role === 'model') {
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    // 1. Prefer the card header line (first 2 lines) so embedded notes (e.g. mtn mentioning SfM1) never hijack resolution.
    for (const line of lines.slice(0, 2)) {
      const initHeader = line.match(/^\[([A-Za-z0-9]{2,5})\]\s+(.+)$/);
      if (initHeader) {
        const hit = BY_INITIAL_LOWER.get(initHeader[1].toLowerCase());
        if (hit && hit.length === 1) return hit[0].member;
        if (hit && hit.length > 1) {
          const restNorm = normalizeAlphaNum(initHeader[2]);
          const exact = hit.find((e) => restNorm.includes(e.nameLower));
          if (exact) return exact.member;
          return hit[0].member;
        }
      }
      if (/^\[(?:Directory te initial|No initial listed)/i.test(line)) {
        const lineNorm = normalizeAlphaNum(line);
        const byName = INDEXED_FACULTY
          .filter((e) => lineNorm.includes(e.nameLower))
          .sort((a, b) => b.nameLower.length - a.nameLower.length);
        if (byName.length > 0) return byName[0].member;
      }
    }

    // 2. Fallback: scan non-note, non-source lines for a unique full faculty name.
    const bodyLines = lines.filter(
      (l) => !/^(?:Note|Tip|Ullekh|Source|-\s*Note|-\s*Tip|https?:)/i.test(l)
    );
    const bodyNorm = normalizeAlphaNum(bodyLines.join(' '));
    if (bodyNorm) {
      const matches = INDEXED_FACULTY
        .filter((e) => e.nameLower.length >= 8 && bodyNorm.includes(e.nameLower))
        .sort((a, b) => b.nameLower.length - a.nameLower.length);
      if (matches.length > 0) {
        const topName = matches[0].nameLower;
        const sameName = matches.filter((m) => m.nameLower === topName);
        if (sameName.length === 1) return sameName[0].member;
      }
    }
    return null;
  }

  // User turn: only resolve when the query uniquely identifies ONE faculty member or single-person role.
  const hit = matchFacultyQuery(trimmed, false);
  if (!hit) return null;
  const roleMap: Readonly<Record<string, FacultyMember>> = {
    'faculty:role:chair': CURRENT_ECE_CHAIR,
    'faculty:role:dmp_chair': DMP_CHAIR,
    'faculty:role:dean': DEAN_MEMBER,
    'faculty:role:controller': CONTROLLER_MEMBER,
    'faculty:role:ug_eee': UG_COORD_EEE_MEMBER,
    'faculty:role:ug_cse': UG_COORD_CSE_MEMBER,
    'faculty:role:grad_coord': GRAD_COORD_MEMBER,
    'faculty:role:lab_coord': LAB_COORD_MEMBER,
    'faculty:role:web_coord': WEB_COORD_MEMBER,
    'faculty:role:osa_dir': OSA_DIRECTOR_MEMBER
  };
  if (roleMap[hit.matchedId]) return roleMap[hit.matchedId];
  if (hit.matchedId.startsWith('faculty:') && !/^faculty:(?:multi|ambiguous|not_found|summary|list|role):/.test(hit.matchedId)) {
    const rest = hit.matchedId.slice('faculty:'.length);
    if (rest.startsWith('name:')) {
      const slug = rest.slice('name:'.length);
      const found = INDEXED_FACULTY.find(
        (e) => e.member.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') === slug
      );
      return found ? found.member : null;
    }
    const found = BY_INITIAL_LOWER.get(rest.toLowerCase());
    return found && found.length === 1 ? found[0].member : null;
  }
  return null;
}

export function buildFacultyFollowUpAnswer(
  member: FacultyMember,
  rawQuery: string,
  lang: Lang
): FacultyMatchResult {
  const norm = normalizeAlphaNum(rawQuery);
  const src = deptSource(member.department, member);
  const desigDisplay = member.designation
    ? member.designation
    : lang === 'bn'
      ? 'Directory te podobi deya nei'
      : 'Designation not listed on directory';
  const initDisplay = member.initials
    ? `[${member.initials}]`
    : lang === 'bn'
      ? 'Directory te initial deya nei'
      : 'No initial listed on directory';
  const statusDisplay = formatStatusLabel(member.category, lang);
  const idKey = member.initials
    ? `faculty:followup:${member.initials}`
    : `faculty:followup:name:${member.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const note = lang === 'bn' ? member.noteBn : member.noteEn;

  // Private / personal contact asks (we don't store phone/email/office/room/ID/birthday for faculty either).
  if (/\b(?:phone|mobile|cell|number|email|mail|office|room|chamber|desk|address|birthday|birth\s*date|dob|age|password|student\s*id|nid)\b/i.test(norm)) {
    const text = lang === 'bn'
      ? `${member.name} er office/room, email, phone ba private info amar kache save kora nei. Official directory link e public profile check korte paren.`
      : `I don't have office/room, email, phone, or private contact details saved for ${member.name}. You can check their public profile on the official directory link below.`;
    return makeAnswer(idKey, lang, text, src, []);
  }

  // Designation / rank / title / position
  if (/\b(?:designation|rank|position|title|podobi|role|post|chair|chairman|chairperson|dean|coordinator)\b/i.test(norm)) {
    const yesNoLead = buildYesNoLead(member, rawQuery, lang);
    const lines: string[] = [];
    if (yesNoLead) {
      lines.push(yesNoLead);
    } else if (/\b(?:chair|chairman|chairperson)\b/i.test(norm) && /\b(?:is\s+(?:he|she)|uni\s+ki|tini\s+ki)\b/i.test(norm)) {
      const isEceChair = member.initials === CURRENT_ECE_CHAIR.initials;
      const isDmpChair = member.initials === DMP_CHAIR.initials;
      if (lang === 'bn') {
        lines.push(
          isEceChair
            ? `Ji, ${member.name} bortoman NSU ECE Department Chair (directory podobi: ${desigDisplay}).`
            : isDmpChair
              ? `Ji, ${member.name} NSU Mathematics & Physics (DMP) er Chair (podobi: ${desigDisplay}).`
              : `Na, ${member.name} er listed podobi holo ${desigDisplay} (${deptFullName(member.department)}).`
        );
      } else {
        lines.push(
          isEceChair
            ? `Yes, ${member.name} is the current NSU ECE Department Chair (directory designation: ${desigDisplay}).`
            : isDmpChair
              ? `Yes, ${member.name} is the Chair of NSU Mathematics & Physics (DMP) (designation: ${desigDisplay}).`
              : `No, ${member.name} is listed as ${desigDisplay} (${deptFullName(member.department)}).`
        );
      }
    } else {
      lines.push(
        lang === 'bn'
          ? `${initDisplay} ${member.name} er podobi: ${desigDisplay} (${deptFullName(member.department)}).`
          : `${initDisplay} ${member.name}'s designation is ${desigDisplay} (${deptFullName(member.department)}).`
      );
    }
    if (note) lines.push(`- ${note}`);
    return makeAnswer(idKey, lang, lines.join('\n'), src, []);
  }

  // Initial / short form
  if (/\b(?:initial|initials|initiall|initail|short\s+form|code)\b/i.test(norm)) {
    const text = lang === 'bn'
      ? `${member.name} er initial: ${initDisplay} (${deptFullName(member.department)}).`
      : `${member.name}'s initial is ${initDisplay} (${deptFullName(member.department)}).`;
    return makeAnswer(idKey, lang, text, src, []);
  }

  // Department
  if (/\b(?:dept|department)\b/i.test(norm)) {
    const yesNoLead = buildYesNoLead(member, rawQuery, lang);
    const text = yesNoLead
      ? yesNoLead
      : lang === 'bn'
        ? `${initDisplay} ${member.name} NSU er ${deptFullName(member.department)} department er faculty.`
        : `${initDisplay} ${member.name} is in ${deptFullName(member.department)}.`;
    return makeAnswer(idKey, lang, text, src, []);
  }

  // Status / leave / adjunct / regular
  if (/\b(?:status|on\s+leave|leave|chuti|chutite|adjunct|part\s*time|full\s*time|regular|permanent|active)\b/i.test(norm)) {
    const yesNoLead = buildYesNoLead(member, rawQuery, lang);
    const text = yesNoLead
      ? yesNoLead
      : lang === 'bn'
        ? `${initDisplay} ${member.name} er status: ${statusDisplay} (${deptFullName(member.department)}).`
        : `${initDisplay} ${member.name}'s status is ${statusDisplay} (${deptFullName(member.department)}).`;
    return makeAnswer(idKey, lang, text, src, []);
  }

  // Courses taught / schedule (never invent teaching assignments not stored in directory!)
  if (/\b(?:courses?|class|classes|subjects?|teach|teaches|teaching|section|sections|schedule|poran|poray)\b/i.test(norm)) {
    const text = lang === 'bn'
      ? `${member.name} kon kon course poran ba section schedule amar kache save kora nei. RDS ba official NSU directory check korun.`
      : `I don't have teaching assignments or course schedules saved for ${member.name}. Please check RDS or the official NSU directory link below.`;
    return makeAnswer(idKey, lang, text, src, []);
  }

  // Skills / interests (never invent faculty skills not in directory!)
  if (/\b(?:skills?|tech\s+stack|tools?|software|languages?|hobbies?|interests?|robotics)\b/i.test(norm)) {
    const text = [
      lang === 'bn'
        ? `${member.name} er skills ba personal interest amar kache save kora nei — shudhu directory info ache:`
        : `I don't have skills or personal interests listed for ${member.name} — here's the saved directory info:`,
      formatMemberCard(member, lang)
    ].join('\n');
    return makeAnswer(idKey, lang, text, src, []);
  }

  // Default: full saved faculty card (details / bio / profile / who is he / what does he do)
  const lead = buildYesNoLead(member, rawQuery, lang);
  return makeAnswer(idKey, lang, formatMemberCard(member, lang, lead), src, []);
}

export function matchFacultyQuery(rawQuery: string, baseIsBanglish: boolean = false): FacultyMatchResult | null {
  const trimmed = rawQuery.trim();
  if (!trimmed || trimmed.length > 120) return null;

  if (COURSE_CODE_RE.test(trimmed)) return null;

  const norm = normalizeAlphaNum(trimmed);
  if (!norm) return null;

  if (WHERE_WHEN_HOW_RE.test(norm)) return null;
  if (REVIEW_GUARD_RE.test(norm)) return null;

  const lang = detectFacultyLang(trimmed, baseIsBanglish);

  const hasExplicitFacultyFraming =
    EXPLICIT_FACULTY_CUE_RE.test(norm) ||
    /\b(?:chair|chairman|chairperson|dean|coordinator|director)\b/i.test(norm);
  if (NON_FACULTY_TOPIC_RE.test(norm) && !hasExplicitFacultyFraming) {
    return null;
  }

  const summaryHit = matchSummaryOrRoleQuery(trimmed, norm, lang);
  if (summaryHit) return summaryHit;

  const initialHit = matchByInitial(trimmed, lang);
  if (initialHit) return initialHit;

  if (!OFFICE_WORD_RE.test(norm)) {
    const nameHit = matchByName(trimmed, norm, lang);
    if (nameHit) return nameHit;
  }

  if (!OFFICE_WORD_RE.test(norm)) {
    const unknownHit = matchUnknownInitial(trimmed, lang);
    if (unknownHit) return unknownHit;
  }

  return null;
}

void TOTAL_COUNT;
