export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface NormalizedQuery {
  raw: string;
  normalized: string;
  tokens: string[];
  bigrams: string[];
  courseCodes: string[];
  grades: string[];
  numbers: string[];
  batchIds: string[];
  years: string[];
  phases: string[];
  semesters: string[];
  isBanglish: boolean;
  hasNegation: boolean;
  isMultiQuestion: boolean;
  hasExtraConditions: boolean;
  isFollowUp: boolean;
  hasPrivacySignal: boolean;
  privacyDetected: string[];
  isPromptInjection: boolean;
}

const DEPT_CODE_PATTERN =
  'EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT|PAD|INB|CEG';

const TYPO_AND_BANGLISH_MAP: Readonly<Record<string, string>> = {
  // Common English typos
  tution: 'tuition',
  tuision: 'tuition',
  tuton: 'tuition',
  scholership: 'scholarship',
  scholorship: 'scholarship',
  scolarship: 'scholarship',
  scolership: 'scholarship',
  scholarshp: 'scholarship',
  addmision: 'admission',
  admision: 'admission',
  addmission: 'admission',
  admisson: 'admission',
  probassion: 'probation',
  probasion: 'probation',
  probaton: 'probation',
  prerequsite: 'prerequisite',
  prerequsites: 'prerequisite',
  prerequiste: 'prerequisite',
  prerequisit: 'prerequisite',
  prereq: 'prerequisite',
  prereqs: 'prerequisite',
  preq: 'prerequisite',
  cred: 'credits',
  crdt: 'credits',
  crdts: 'credits',
  sem: 'semester',
  cg: 'cgpa',
  prob: 'probation',
  probashon: 'probation',
  wavr: 'waiver',
  capston: 'capstone',
  electiv: 'elective',
  electivs: 'elective',
  grad: 'graduation',
  babohar: 'use',
  bebohar: 'use',
  internsip: 'internship',
  intership: 'internship',
  internshp: 'internship',
  intrnship: 'internship',
  convacation: 'convocation',
  convocasion: 'convocation',
  convacasion: 'convocation',
  convocaton: 'convocation',
  waivar: 'waiver',
  waver: 'waiver',
  waivr: 'waiver',
  waievr: 'waiver',
  wavier: 'waiver',
  retak: 'retake',
  retaek: 'retake',
  retakng: 'retaking',
  cgp: 'cgpa',
  cpga: 'cgpa',
  transfr: 'transfer',
  tranfer: 'transfer',
  trasfer: 'transfer',
  trnsfer: 'transfer',
  gradution: 'graduation',
  graduaton: 'graduation',
  graduasion: 'graduation',
  graudation: 'graduation',
  gradutaion: 'graduation',
  syllabi: 'syllabus',
  sylabus: 'syllabus',
  syllbus: 'syllabus',
  syllabuss: 'syllabus',
  calculater: 'calculator',
  calculatr: 'calculator',
  calcultor: 'calculator',
  calulator: 'calculator',
  semister: 'semester',
  semestr: 'semester',
  semster: 'semester',
  semseter: 'semester',
  semestar: 'semester',
  recieve: 'receive',
  recive: 'receive',
  receve: 'receive',
  eligiblity: 'eligible',
  eligibile: 'eligible',
  eligable: 'eligible',
  eligiblty: 'eligible',
  eligibilty: 'eligible',
  documnts: 'documents',
  documnt: 'document',
  documnets: 'documents',
  docments: 'documents',
  certifcate: 'certificate',
  certificat: 'certificate',
  cerificate: 'certificate',
  certficate: 'certificate',
  certifcates: 'certificates',
  registar: 'registrar',
  registr: 'registrar',
  regstrar: 'registrar',
  rejistrar: 'registrar',
  contoler: 'controller',
  controler: 'controller',
  controllar: 'controller',
  contoller: 'controller',
  advising: 'advising',
  advisingg: 'advising',
  advisng: 'advising',
  advisin: 'advising',
  advicing: 'advising',
  advizing: 'advising',
  adviisng: 'advising',
  advsing: 'advising',
  // Extra common English/student typos
  wht: 'what',
  whr: 'where',
  finacial: 'financial',
  offce: 'office',
  hrs: 'hours',
  credt: 'credit',
  credts: 'credits',
  phas: 'phase',
  templat: 'template',
  templats: 'templates',
  colect: 'collect',
  degre: 'degree',
  scholrship: 'scholarship',
  convocatn: 'convocation',
  probatin: 'probation',
  tuiton: 'tuition',
  tuion: 'tuition',
  wiaver: 'waiver',
  retke: 'retake',
  intrn: 'intern',
  intrnshp: 'internship',
  bortman: 'bortoman',
  tarik: 'tarikh',
  facalty: 'faculty',
  fclty: 'faculty',
  lecturar: 'lecturer',
  adjenct: 'adjunct',
  initiall: 'initial',
  initail: 'initial',
  kotojon: 'koyjon',
  // Chat / Banglish / EEE common forms
  wat: 'what',
  wats: 'what is',
  whats: 'what is',
  asole: 'asole',
  ashole: 'asole',
  bujhay: 'mean',
  bujhai: 'mean',
  bujha: 'mean',
  bujhao: 'explain',
  bujao: 'explain',
  bujhaw: 'explain',
  bujhiye: 'explain',
  sutro: 'formula',
  shutro: 'formula',
  sutra: 'formula',
  formulla: 'formula',
  fomula: 'formula',
  tofat: 'difference',
  tafat: 'difference',
  parthokko: 'difference',
  parthoko: 'difference',
  partokko: 'difference',
  diffrence: 'difference',
  differance: 'difference',
  defination: 'definition',
  ekok: 'unit',
  kokhon: 'kokhon',
  koto: 'koto',
  kto: 'koto',
  kotto: 'koto',
  kobe: 'kobe',
  kbe: 'kobe',
  kothay: 'kothay',
  kothai: 'kothay',
  kotha: 'kothay',
  kivabe: 'kivabe',
  kmne: 'kivabe',
  kemne: 'kivabe',
  kibhabe: 'kivabe',
  kibabe: 'kivabe',
  kivbe: 'kivabe',
  kemone: 'kivabe',
  bolen: 'bolo',
  dan: 'dao',
  den: 'dao',
  capasitor: 'capacitor',
  capaciter: 'capacitor',
  resister: 'resistor',
  resistence: 'resistance',
  transister: 'transistor',
  transformar: 'transformer',
  voltege: 'voltage',
  curent: 'current',
  mosfat: 'mosfet',
  diod: 'diode',
  inducter: 'inductor',
  semicondactor: 'semiconductor',
  accredition: 'accreditation',
  acreditation: 'accreditation',
  washingtn: 'washington',
  provisonal: 'provisional',
  turnitn: 'turnitin',
  plagarism: 'plagiarism',
  gramerly: 'grammarly',
  openathen: 'openathens',
  thevnin: 'thevenin',
  schmit: 'schmitt',
  hysterisis: 'hysteresis',
  osciloscope: 'oscilloscope',
  multimetr: 'multimeter',
  breadbord: 'breadboard',
  arduno: 'arduino',
  // Banglish spelling variants (bon, vai, bhai kept safely as-is)
  lagbe: 'lagbe',
  lgbe: 'lagbe',
  lage: 'lagbe',
  koyta: 'koy',
  koyti: 'koy',
  koy: 'koy',
  koita: 'koy',
  koiti: 'koy',
  korbo: 'korbo',
  krbo: 'korbo',
  jabe: 'jabe',
  jbe: 'jabe',
  parbo: 'parbo',
  prbo: 'parbo',
  hobe: 'hobe',
  hbe: 'hobe',
  taka: 'taka',
  tk: 'taka',
  somoy: 'somoy',
  shomoy: 'somoy',
  shmy: 'somoy',
  smoy: 'somoy',
  niyom: 'niyom',
  niom: 'niyom',
  niym: 'niyom',
  shesh: 'sesh',
  sesh: 'sesh',
  shuru: 'shuru',
  suru: 'shuru',
  jogajog: 'jogajog',
  jogajug: 'jogajog',
  jogajg: 'jogajog',
  niche: 'niche',
  nice: 'niche',
  upore: 'upor',
  upor: 'upor',
  porjonto: 'porjonto',
  prjonto: 'porjonto',
  porjnto: 'porjonto',
  ekbar: 'ekbar',
  tinbar: 'tinbar',
  beton: 'tuition',
  chuti: 'holiday'
};

const MULTI_WORD_NORMALIZATIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bpre\s+req(?:uisite)?s?\b/g, 'prerequisite'],
  [/\bformula\s+ki\b/g, 'formula'],
  [/\bekok\s+ki\b/g, 'unit'],
  [/\bkothay\s+use\s+hoy\b/g, 'use'],
  [/\bki\s+kaje\s+lage\b/g, 'use'],
  [/\ber\s+por\s+ki\b/g, 'unlocks'],
  [/\bporer\s+course\b/g, 'unlocks'],
  [/\bkoto\s+credit(?:s)?\b/g, 'credits'],
  [/\bcredit(?:s)?\s+koto\b/g, 'credits'],
  [/\bkon\s+semester\b/g, 'semester'],
  [/\bkobe\s+nibo\b/g, 'semester'],
  [/\blab\s+ki\s+ache\b/g, 'lab'],
  [/\blab\s+ache\b/g, 'lab'],
  [/\blab\s+lagbe\b/g, 'lab'],
  [/\bkoto\s+lagbe\b/g, 'minimum requirement'],
  [/\bminimum\s+koto\b/g, 'minimum requirement'],
  [/\bpassing\s+grade\b/g, 'pass grade'],
  [/\bre\s+take\b/g, 'retake'],
  [/\b(?:triple|tripple|tripol)\s+e\b/g, 'eee'],
  [/\btripoli\b/g, 'eee'],
  [/\btripole\b/g, 'eee'],
  [/\bdiye\s+ki\s+kora\s+hoy\b/g, 'use'],
  [/\bdiye\s+ki\s+hoy\b/g, 'use'],
  [/\bki\s+kaj\s+kore\b/g, 'use'],
  [/\bki\s+kaje\s+lage\b/g, 'use'],
  [/\bage\s+ki\s+nite\s+hoy\b/g, 'prerequisite'],
  [/\ber\s+age\s+ki\s+lagbe\b/g, 'prerequisite'],
  [/\ber\s+moddhe\s+tofat\b/g, 'difference'],
  [/\ber\s+moddhe\s+parthokko\b/g, 'difference'],
  [/\ber\s+sutro\b/g, 'formula'],
  [/\ber\s+ekok\b/g, 'unit'],
  [/\belectrical\s+and\s+electronic(?:s)?\s+engineering\b/g, 'eee'],
  [/\bpre\s+advisng\b/g, 'pre advising'],
  [/\bpre\s+advsing\b/g, 'pre advising'],
  [/\bpre\s+advicing\b/g, 'pre advising'],
  [/\bpre\s+advizing\b/g, 'pre advising'],
  // Evergreen Banglish multi-word normalizations
  [/\bnamer\s+age\s+engr\b/g, 'engr title ieb'],
  [/\bkobe\s+khola\b/g, 'opening hours'],
  [/\bkokhon\s+khola\b/g, 'opening hours'],
  [/\bkoto\s+bochor\s+experience\b/g, 'experience years'],
  [/\bkon\s+building\s+e\b/g, 'which building'],
  [/\ber\s+rating\s+kva\b/g, 'transformer rated in kva'],
  [/\bdc\s+te\s+kaj\s+kore\s+na\b/g, 'transformer not work on dc'],
  // NSU term shorthands (expanded safely for matching)
  [/\bsp\s*26\b/g, 'spring 2026'],
  [/\bsp\s*27\b/g, 'spring 2027'],
  [/\bsu\s*26\b/g, 'summer 2026'],
  [/\bsu\s*27\b/g, 'summer 2027'],
  [/\bfa\s*26\b/g, 'fall 2026'],
  [/\bfa\s*27\b/g, 'fall 2027'],
  [/\bp1\s+advising\b/g, 'phase 1 advising'],
  [/\bp2\s+advising\b/g, 'phase 2 advising'],
  [/\bp3\s+advising\b/g, 'phase 3 advising'],
  [/\bphase\s+1\s+p1\b/g, 'phase 1'],
  [/\bphase\s+2\s+p2\b/g, 'phase 2'],
  [/\bphase\s+3\s+p3\b/g, 'phase 3'],
  [/\bspring\s+27\b/g, 'spring 2027'],
  [/\bsummer\s+27\b/g, 'summer 2027'],
  [/\bfall\s+27\b/g, 'fall 2027'],
  [/\bspring\s+26\b/g, 'spring 2026'],
  [/\bsummer\s+26\b/g, 'summer 2026'],
  [/\bfall\s+26\b/g, 'fall 2026']
];

const BANGLISH_STRONG_CUES: ReadonlySet<string> = new Set([
  'koto', 'kto', 'kotto', 'koy', 'koyta', 'koyti', 'koita', 'koiti', 'koybar', 'koyjon',
  'kobe', 'kbe', 'kokhon', 'kothay', 'kothai', 'kotha', 'kothao', 'kon', 'konta',
  'kivabe', 'kemne', 'kmne', 'kibhabe', 'kibabe', 'kivbe', 'kemone', 'keno', 'kemon',
  'ache', 'lagbe', 'lgbe', 'lage', 'dorkar', 'dite', 'korte', 'newa', 'pawa', 'pabo',
  'thakle', 'korle', 'paile', 'pele', 'gele', 'hole', 'ekhon', 'ekhono', 'notun', 'ager',
  'shudhu', 'chara', 'naki', 'kintu', 'bhai', 'vai', 'apu', 'parbo', 'prbo', 'parbe',
  'nibo', 'jabo', 'korbo', 'krbo', 'korbe', 'korchi', 'kori', 'koro', 'jete', 'dekhate',
  'joma', 'taka', 'tk', 'beton', 'chuti', 'hoyeche', 'hobe', 'hbe', 'hoto', 'jabe', 'jbe',
  'baad', 'somossa', 'shuru', 'suru', 'shesh', 'sesh', 'somoy', 'shomoy', 'niyom', 'niom',
  'jogajog', 'jogajug', 'porjonto', 'prjonto', 'upore', 'upor', 'niche', 'geche', 'diye',
  'niye', 'sathe', 'moddhe', 'duijon', 'shoptaho', 'ghonta', 'tinbar', 'ekbar', '1bar',
  '3bar', 'proti', 'amar', 'ami', 'apni', 'apnar', 'tomar', 'amader', 'tader', 'jodi',
  'tarpor', 'tarpore', 'erpor', 'erpore', 'oita', 'oitai', 'oitar', 'etar', 'etai', 'eta',
  'ota', 'otar', 'sheta', 'shetar', 'hobena', 'jabena', 'parbona', 'lagena', 'noy',
  'nai', 'dhumpon', 'nokol', 'hazira', 'nosto', 'gari', 'bhalo', 'beshi', 'karon',
  'bujhi', 'jante', 'chai', 'chaichi', 'debo', 'dibo', 'dao', 'nao', 'jao', 'dekhi',
  'bolo', 'bolen', 'koyek', 'ekta', 'duita', 'ki'
]);

const BANGLISH_SOFT_CUES: ReadonlySet<string> = new Set(['er', 'te', 'ke', 'ar', 'ebong', 'bon']);

const BENGALI_SCRIPT_RE = /[\u0980-\u09FF]/;

const GREETING_ONLY_RE =
  /^(?:hi|hello|hey|yo|salam|assalam\w*|walaykum\w*|thanks?|thank\s+you|thx|ty|ok|okay|bye|goodbye|good\s+(?:morning|afternoon|evening|night)|help)(?:\s+(?:bro|bhai|vai|apu|tipoli))?$/i;

const QUESTION_WORD_RE =
  /\b(?:what|when|where|how|why|who|which|ki|koto|kobe|kokhon|kothay|kivabe|keno|konta|koy|koybar|can\s+i|do\s+i|is\s+(?:it|a|an|the|this|that|there)|are\s+there|parbo|jabe)\b/i;

const TOPIC_CUE_RE =
  /\b(?:tuition|fee|fees|taka|waiver|scholarship|retake|probation|cgpa|gpa|credit|credits|transfer|major|advising|registration|exam|midterm|final|lab|labs|report|capstone|499a|499b|intern|internship|498r|graduation|convocation|clearance|transcript|certificate|calendar|deadline|holiday|schedule|phase|office|registrar|controller|proctor|helpdesk|ieee|acm|pes|wie|ias|conduct|smoking|cheating|proxy|syllabus|calculator|prerequisite)\b/i;

const PHONE_RE = /(?<!\d)(?:\+?88[\s-]?)?01[3-9](?:[\s-]?\d{4}[\s-]?\d{4}|\d{2}[\s-]?\d{6})(?!\d)/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SPACED_NSU_ID_RE = /(?<![A-Za-z0-9])\d{3}[\s-]\d{4}[\s-]\d{3}(?![A-Za-z0-9])/g;
const PLAIN_STUDENT_ID_RE = /(?<![A-Za-z0-9+\d])\d{7,10}(?![A-Za-z0-9]|\s*(?:tk|taka|bdt)\b)/gi;
const CREDENTIAL_WORD_RE =
  /\b(?:password|passwd|passcode|otp|one[\s-]*time\s*password|pin\s*code|verification\s*code|cvv|login\s*credentials?|secret\s*key|api[\s-]*key|auth\s*token|access\s*token)\b/i;

function collapseThousandSeparators(input: string): string {
  // Support standard thousands (8,000 / 1,000,000) and BD lakh grouping (1,25,000).
  return input
    .replace(/(?<![A-Za-z0-9.])(\d{1,2}(?:,\d{2})+,\d{3})(?![A-Za-z0-9])/g, (m) => m.replace(/,/g, ''))
    .replace(/(?<![A-Za-z0-9.])(\d{1,3}(?:,\d{3})+)(?![A-Za-z0-9])/g, (m) => m.replace(/,/g, ''));
}

function stripZeroWidthAndSmartQuotes(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF\uE000\uE001]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-');
}

function uniqueInOrder(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function normalizeTextForMatch(raw: string): string {
  if (!raw) return '';
  let text = stripZeroWidthAndSmartQuotes(raw);
  text = collapseThousandSeparators(text);

  // Explicit Banglish shorthand with digits requested for normalization before digit protection
  text = text.replace(/(?<![A-Za-z0-9])1bar(?![A-Za-z0-9])/gi, 'ekbar');
  text = text.replace(/(?<![A-Za-z0-9])3bar(?![A-Za-z0-9])/gi, 'tinbar');

  const protectedValues: string[] = [];
  const stash = (value: string): string => {
    const idx = protectedValues.length;
    protectedValues.push(value);
    return `\uE000${idx}\uE001`;
  };

  // 1. Protect masked IDs such as "*** **** 6"
  text = text.replace(/\*{2,}[\s-]+\*{2,}[\s-]+\d(?![A-Za-z0-9])/g, (m) =>
    stash(m.replace(/[\s-]+/g, ' ').trim())
  );

  // 2. Protect unambiguous signed grades (A-, B+, B-, C+, C-, D+)
  text = text.replace(/(?<![A-Za-z0-9])(A-|B\+|B-|C\+|C-|D\+)(?![A-Za-z0-9+-])/gi, (m) =>
    stash(m.toLowerCase())
  );

  // 3. Protect any token containing digits (numbers, decimals, percentages, 261+, EEE141L, 498R, IDs)
  text = text.replace(
    /(?<![A-Za-z0-9\uE000\uE001])[A-Za-z]*\d+(?:\.\d+)?[A-Za-z0-9.%+-]*(?![A-Za-z0-9])/g,
    (m) => {
      // Trim trailing sentence punctuation like ".", ",", "-", except trailing "%" or "+" (e.g., "25%", "261+")
      const trimmed = m.replace(/[.-]+$/g, '');
      const suffix = m.slice(trimmed.length);
      return `${stash(trimmed.toLowerCase())}${suffix ? ' ' : ''}`;
    }
  );

  // 4. Lowercase, drop apostrophes inside contractions, replace remaining punctuation with spaces
  text = text.toLowerCase();
  text = text.replace(/'/g, '');
  text = text.replace(/[^a-z0-9\uE000\uE001\s]/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  // 5. Multi-word typo/hyphenated variants before token map
  for (const [pattern, replacement] of MULTI_WORD_NORMALIZATIONS) {
    text = text.replace(pattern, replacement);
  }

  // 6. Token-level typo and Banglish variant normalization (protected placeholders untouched)
  const parts = text.split(' ');
  const mapped: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.includes('\uE000')) {
      mapped.push(part);
      continue;
    }
    mapped.push(TYPO_AND_BANGLISH_MAP[part] ?? part);
  }

  let result = mapped.join(' ');
  // 7. Restore protected tokens verbatim (lowercased where appropriate)
  result = result.replace(/\uE000(\d+)\uE001/g, (_, idxStr: string) => protectedValues[Number(idxStr)] ?? '');
  return result.replace(/\s+/g, ' ').trim();
}

export function tokenizeForIndex(raw: string): string[] {
  const norm = normalizeTextForMatch(raw);
  if (!norm) return [];
  const rawTokens = norm.split(/\s+/);
  const tokens: string[] = [];
  for (const tok of rawTokens) {
    const cleaned = tok.replace(/^[^a-z0-9]+|[^a-z0-9%+-]+$/gi, '');
    if (!cleaned) continue;
    if (!/[a-z0-9]/i.test(cleaned)) continue;
    tokens.push(cleaned);
  }
  return tokens;
}

export function extractCourseCodes(raw: string): string[] {
  if (!raw) return [];
  const upper = raw.toUpperCase();
  const matchedSpans: Array<[number, number]> = [];
  const found: string[] = [];

  const fullRe = new RegExp(
    `(?<![A-Za-z0-9])(${DEPT_CODE_PATTERN})[\\s\\-_]*(\\d{3}[LRABC]?)(?![A-Za-z0-9])`,
    'g'
  );
  for (const m of upper.matchAll(fullRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const prefix = upper.slice(Math.max(0, start - 5), start);
    const suffix = upper.slice(end, end + 12);
    // Skip degree-program labels like "BS-EEE 130 credits" (not a course code "EEE 130")
    if (m[1] === 'EEE' && m[2] === '130' && (/BS[\s-]*$/.test(prefix) || /^\s*(?:CREDITS?|CR)\b/.test(suffix))) {
      continue;
    }
    matchedSpans.push([start, end]);
    found.push(`${m[1]} ${m[2]}`);
  }

  // Standalone 498R, 499A, 499B (only when not already part of a DEPT+NUM match)
  const standaloneRe = /(?<![A-Za-z0-9])(498R|499A|499B)(?![A-Za-z0-9])/g;
  for (const m of upper.matchAll(standaloneRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const overlaps = matchedSpans.some(([s, e]) => start >= s && end <= e);
    if (!overlaps) {
      found.push(m[1]);
    }
  }

  return uniqueInOrder(found);
}

export function extractGrades(raw: string): string[] {
  if (!raw) return [];
  const text = stripZeroWidthAndSmartQuotes(raw);
  const hits: Array<{ index: number; grade: string }> = [];
  const covered: Array<[number, number]> = [];

  const isCovered = (start: number, end: number): boolean =>
    covered.some(([s, e]) => start < e && end > s);

  const record = (index: number, rawMatch: string, grade: string) => {
    const end = index + rawMatch.length;
    if (isCovered(index, end)) return;
    covered.push([index, end]);
    hits.push({ index, grade: grade.toUpperCase() });
  };

  // 1. Unambiguous signed grades: A-, B+, B-, C+, C-, D+
  for (const m of text.matchAll(/(?<![A-Za-z0-9])(A-|B\+|B-|C\+|C-|D\+)(?![A-Za-z0-9+-])/gi)) {
    record(m.index ?? 0, m[1], m[1]);
  }

  // 2. Single letter directly paired with "grade", "paile", or "pele"
  for (const m of text.matchAll(
    /(?<![A-Za-z0-9])([ABCDFIWX])(?=\s+(?:grades?|paile|pele)\b)(?![+-])/gi
  )) {
    record(m.index ?? 0, m[1], m[1]);
  }
  for (const m of text.matchAll(
    /\bgrades?\s+(?:of\s+|is\s+|was\s+|:\s*|-\s*|=\s*)?(?:an?\s+)?([ABCDFIWX])(?![A-Za-z0-9+-])/gi
  )) {
    const gStart = (m.index ?? 0) + m[0].length - m[1].length;
    record(gStart, m[1], m[1]);
  }

  // 3. Preceded by unambiguous grade context verb/preposition (prevents "I got..." and "got a refund" false positives)
  const preCtxRe =
    /\b(?:got|earned|get|gets|getting|show|shows|showing|retake|retaking|received|receive|with|without)\s+(?:(an?)\s+)?([ABCDFIWX])(?![A-Za-z0-9+-])/gi;
  for (const m of text.matchAll(preCtxRe)) {
    const article = m[1]?.toLowerCase() ?? '';
    const letter = m[2];
    const gStart = (m.index ?? 0) + m[0].length - letter.length;
    const after = text.slice(gStart + letter.length);

    // Guard lowercase "a" (e.g., "got a B+", "got a refund", "got a EEE") when not used as an explicit grade
    if (letter === 'a' && !article) {
      if (!/^\s*(?:$|[,.;:?!)]|\b(?:grade|grades|in|on|or|and|to|paile|pele|but|so|then|if|when)\b)/i.test(after)) {
        continue;
      }
    }
    if (letter === 'A' && !article) {
      if (
        /^\s+[a-z]{2,}\b/.test(after) &&
        !/^\s+(?:grade|grades|in|on|or|and|to|paile|pele|but|so|then|if|when|for|from|after|before|again|still|mean|means|is|was)\b/i.test(after)
      ) {
        continue;
      }
    }
    record(gStart, letter, letter);
  }

  // 4. "an A" / "an F" / "an I" / "an X" (explicit vowel article before grade letter)
  for (const m of text.matchAll(
    /(?<![A-Za-z0-9])\ban\s+([AFIX])(?![A-Za-z0-9+-])(?=\s*(?:$|[,.;:?!)]|\b(?:in|on|or|and|to|for|from|grade|grades|paile|pele|but|so|mean|means|is|was)\b))/gi
  )) {
    const gStart = (m.index ?? 0) + m[0].length - m[1].length;
    record(gStart, m[1], m[1]);
  }

  // 5. Chained grade lists immediately following an already-matched grade (e.g., "C+ or B", "B+ not B", "A, B, and C")
  let added = true;
  while (added) {
    added = false;
    const chainRe =
      /\b(?:or|and|to|not|instead\s+of|vs\.?|versus|than|nor)\s+(?:an?\s+)?([ABCDFIWX])(?![A-Za-z0-9+-])|[,/]\s*(?:an?\s+)?([ABCDFIWX])(?![A-Za-z0-9+-])/gi;
    for (const m of text.matchAll(chainRe)) {
      const letter = m[1] ?? m[2];
      const matchStart = m.index ?? 0;
      const gStart = matchStart + m[0].length - letter.length;
      if (isCovered(gStart, gStart + letter.length)) continue;
      // Ensure this immediately follows a covered grade span (with optional whitespace)
      const precededByGrade = covered.some(([, e]) => e <= matchStart && matchStart - e <= 2);
      if (!precededByGrade) continue;
      if (letter === 'a' || letter === 'i') continue;
      if (letter === 'A') {
        const after = text.slice(gStart + letter.length);
        if (/^\s+[a-z]{2,}\b/.test(after) && !/^\s+(?:grade|in|on|or|and|to|paile|pele|but|so|then|if|when)\b/i.test(after)) {
          continue;
        }
      }
      record(gStart, letter, letter);
      added = true;
    }
  }

  hits.sort((a, b) => a.index - b.index);
  return uniqueInOrder(hits.map((h) => h.grade));
}

function getPrivacySpans(raw: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const m of raw.matchAll(PHONE_RE)) {
    const s = m.index ?? 0;
    spans.push([s, s + m[0].length]);
  }
  for (const m of raw.matchAll(SPACED_NSU_ID_RE)) {
    const s = m.index ?? 0;
    spans.push([s, s + m[0].length]);
  }
  for (const m of raw.matchAll(PLAIN_STUDENT_ID_RE)) {
    const s = m.index ?? 0;
    const e = s + m[0].length;
    if (!spans.some(([ps, pe]) => s < pe && e > ps)) {
      spans.push([s, e]);
    }
  }
  return spans;
}

export function extractNumbers(raw: string): string[] {
  if (!raw) return [];
  const cleaned = stripZeroWidthAndSmartQuotes(raw);
  // Mask out phone/student ID spans before collapsing commas so raw sensitive numbers are never echoed
  const privacySpans = getPrivacySpans(cleaned).sort((a, b) => a[0] - b[0]);
  let safe = '';
  let cursor = 0;
  for (const [s, e] of privacySpans) {
    if (s < cursor) continue;
    safe += cleaned.slice(cursor, s) + ' ';
    cursor = e;
  }
  safe += cleaned.slice(cursor);

  const collapsed = collapseThousandSeparators(safe);
  const found: string[] = [];
  for (const m of collapsed.matchAll(/(?<![A-Za-z0-9.])(\d+(?:\.\d+)?%?)/g)) {
    found.push(m[1]);
  }
  return uniqueInOrder(found);
}

export function extractBatchIds(raw: string): string[] {
  if (!raw) return [];
  const text = stripZeroWidthAndSmartQuotes(raw);
  const courseCodeRanges: Array<[number, number]> = [];
  const fullCourseRe = new RegExp(
    `(?<![A-Za-z0-9])(?:${DEPT_CODE_PATTERN})[\\s\\-_]*\\d{3}[LRABC]?(?![A-Za-z0-9])`,
    'gi'
  );
  for (const m of text.matchAll(fullCourseRe)) {
    const s = m.index ?? 0;
    courseCodeRanges.push([s, s + m[0].length]);
  }

  const inCourseRange = (start: number, end: number): boolean =>
    courseCodeRanges.some(([s, e]) => start < e && end > s);

  const found: Array<{ index: number; id: string }> = [];
  const seenSpan = new Set<string>();
  const addHit = (start: number, end: number, id: string) => {
    if (inCourseRange(start, end)) return;
    const key = `${start}:${end}`;
    if (seenSpan.has(key)) return;
    seenSpan.add(key);
    found.push({ index: start, id });
  };

  // 1. Explicit marker before batch code (batch 261, id 261, prefix 251, pre-261, before 252, older than 242)
  const preBatchRe =
    /\b(?:batch|batcher|batches|id|ids|prefix|pre|post|older\s+than|newer\s+than|before|starting\s+with)\s*(?:-|\s+|:\s*|(?:is|of|no|number|#)\s+)*(\d{2}[123])\+?(?![A-Za-z0-9])/gi;
  for (const m of text.matchAll(preBatchRe)) {
    const id = m[1];
    const start = (m.index ?? 0) + m[0].lastIndexOf(id);
    addHit(start, start + id.length, id);
  }

  // 2. Explicit 261+ style suffix
  for (const m of text.matchAll(/(?<![A-Za-z0-9])(\d{2}[123])\+(?![A-Za-z0-9])/g)) {
    const id = m[1];
    const start = m.index ?? 0;
    addHit(start, start + id.length, id);
  }

  // 3. Marker after batch code (261 batch, 251 er batcher, 252 ager, 163/162 prefix)
  const postBatchRe =
    /(?<![A-Za-z0-9])(\d{2}[123])\s*(?:er\s+)?(?:batch|batcher|batches|id|ids|prefix|ager|age|onwards)\b/gi;
  for (const m of text.matchAll(postBatchRe)) {
    const id = m[1];
    const start = m.index ?? 0;
    addHit(start, start + id.length, id);
  }

  // 4. List continuations when batch context is present (e.g., "batch 242, 251, and 252" or "batch 163/162")
  const hasBatchContext =
    found.length > 0 && /\b(?:batch|batcher|batches|id|ids|prefix|older|before|ager|pre-)\b/i.test(text);
  if (hasBatchContext) {
    let added = true;
    while (added) {
      added = false;
      const contRe = /(?:\s*(?:,|\/|&|\band\b|\bor\b|-|\bto\b)\s*)(\d{2}[123])\+?(?![A-Za-z0-9])/gi;
      for (const m of text.matchAll(contRe)) {
        const id = m[1];
        const matchStart = m.index ?? 0;
        const idStart = matchStart + m[0].lastIndexOf(id);
        const key = `${idStart}:${idStart + id.length}`;
        if (seenSpan.has(key) || inCourseRange(idStart, idStart + id.length)) continue;
        const immediatelyAfterBatch = found.some(
          (f) => f.index + f.id.length <= matchStart && matchStart - (f.index + f.id.length) <= 2
        );
        if (immediatelyAfterBatch) {
          addHit(idStart, idStart + id.length, id);
          added = true;
        }
      }
    }
  }

  found.sort((a, b) => a.index - b.index);
  return uniqueInOrder(found.map((f) => f.id));
}

export function extractYears(raw: string): string[] {
  if (!raw) return [];
  const found: string[] = [];
  for (const m of raw.matchAll(/(?<![A-Za-z0-9])(201[5-9]|202[0-9]|2030)(?![A-Za-z0-9])/g)) {
    found.push(m[1]);
  }
  return uniqueInOrder(found);
}

export function extractPhases(raw: string): string[] {
  if (!raw) return [];
  const found: string[] = [];
  for (const m of raw.matchAll(/(?<![A-Za-z0-9])(?:phase[\s\-_]*([123])|p([123]))(?![A-Za-z0-9])/gi)) {
    const num = m[1] ?? m[2];
    found.push(`phase-${num}`);
  }
  return uniqueInOrder(found);
}

export function extractSemesters(raw: string): string[] {
  if (!raw) return [];
  const found: string[] = [];
  for (const m of raw.matchAll(/\b(spring|summer|fall)\b/gi)) {
    found.push(m[1].toLowerCase());
  }
  return uniqueInOrder(found);
}

export function detectBanglish(raw: string): boolean {
  if (!raw) return false;
  if (BENGALI_SCRIPT_RE.test(raw)) return true;

  const cleaned = stripZeroWidthAndSmartQuotes(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return false;

  const words = cleaned.split(' ');
  let softHits = 0;
  for (const w of words) {
    if (BANGLISH_STRONG_CUES.has(w)) return true;
    if (BANGLISH_SOFT_CUES.has(w)) softHits += 1;
  }
  return softHits >= 2;
}

function detectNegation(raw: string, normalized: string): boolean {
  let rawClean = stripZeroWidthAndSmartQuotes(raw).toLowerCase();
  // Strip harmless Banglish tag questions ("korte hoy na?", "hoy na?") and abbreviations ("room no", "form no")
  rawClean = rawClean.replace(/\bkorte\s+hoy\s+na\s*\?*/g, ' ');
  rawClean = rawClean.replace(/\bhoy\s+na\s*\?/g, ' ');
  rawClean = rawClean.replace(
    /\b(?:room|id|form|serial|ref|reg|roll|batch|tel|phone|ext|page|section|course|account|receipt|notice|circular|memo)\s+no\.?\b/g,
    ' '
  );
  rawClean = rawClean.replace(/\bno\.\s*\d+/g, ' ');

  const normClean = normalized
    .replace(/\bkorte\s+hoy\s+na\b/g, ' ')
    .replace(
      /\b(?:room|id|form|serial|ref|reg|roll|batch|tel|phone|ext|page|section|course|account|receipt|notice|circular|memo)\s+no\b/g,
      ' '
    );

  const negationRe =
    /\b(?:not|don't|dont|doesn't|doesnt|can't|cant|cannot|won't|wont|isn't|isnt|aren't|arent|wasn't|wasnt|weren't|werent|didn't|didnt|haven't|havent|hasn't|hasnt|shouldn't|shouldnt|couldn't|couldnt|wouldn't|wouldnt|without|never|except|unless|neither|nor|no\s+longer|exclude|excluded|excluding|hobena|hobe\s+na|jabena|jabe\s+na|parbona|parbo\s+na|lagena|lage\s+na|pabona|pabo\s+na|deina|dei\s+na|neyna|ney\s+na|jayna|jay\s+na|chara|bad\s+diye|baad\s+diye|na\s+hole|nahole|na\s+korle|nakorle|noy|nai|nei|na|no)\b/i;

  return negationRe.test(rawClean) || negationRe.test(normClean);
}

function detectMultiQuestion(raw: string, normalized: string): boolean {
  // 1. Multiple '?' marks separating distinct non-trivial clauses
  if (raw.includes('?')) {
    const clauses = raw
      .split(/\?+/)
      .map((c) => c.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((c) => c.split(/\s+/).filter(Boolean).length >= 2);
    if (uniqueInOrder(clauses).length >= 2) {
      return true;
    }
  }

  // 2. Numbered multi-part questions ("1) ... 2) ..." or "1. ... 2. ...")
  if (/(?:^|\s)1[.)]\s+.+\s2[.)]\s+/i.test(raw)) return true;

  // 2b. Semicolon separating two question clauses (checked on raw text before normalization strips ';')
  if (raw.includes(';')) {
    const semiParts = raw
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.split(/\s+/).filter(Boolean).length >= 2);
    if (semiParts.length >= 2 && QUESTION_WORD_RE.test(semiParts[0]) && QUESTION_WORD_RE.test(semiParts[1])) {
      return true;
    }
  }

  // 3. Explicit multi-question markers
  if (/\b(?:another\s+question|second\s+question|secondly)\b/i.test(normalized)) return true;
  if (
    /\b(?:and\s+also|plus)\s+(?:what|when|where|how|why|who|which|can|do|does|is|are|koto|kobe|kothay|kivabe)\b/i.test(
      normalized
    )
  ) {
    return true;
  }

  // 4. Compound join separating two question clauses (or topic + explicit qword after ar/ebong/plus/and also)
  const joinRe = /\b(?:and\s+also|plus|ar|ebong|abar|and)\b|;/gi;
  for (const m of normalized.matchAll(joinRe)) {
    const sep = m[0].toLowerCase();
    const idx = m.index ?? 0;
    const left = normalized.slice(0, idx).trim();
    const right = normalized.slice(idx + m[0].length).trim();
    if (!left || !right) continue;

    const leftHasQ = QUESTION_WORD_RE.test(left);
    const rightHasQ = QUESTION_WORD_RE.test(right);
    if (leftHasQ && rightHasQ) {
      // Avoid firing on adjacent phrasing like "how and why"
      const leftWords = left.split(/\s+/);
      const rightWords = right.split(/\s+/);
      if (leftWords.length >= 2 && rightWords.length >= 2) return true;
    }
    if ((sep === 'ar' || sep === 'ebong' || sep === 'plus' || sep === 'and also') && rightHasQ) {
      if (TOPIC_CUE_RE.test(left) || leftHasQ) return true;
    }
    if (sep === 'and' && /^(?:what|when|where|how|why|who|which|koto|kobe|kothay|kivabe)\b/i.test(right) && !/^(?:if|suppose|with|after|when)\b/i.test(left) && (TOPIC_CUE_RE.test(left) || /\b\d{3}[lrabc]?\b/i.test(left))) {
      return true;
    }
    if (sep === 'and' && TOPIC_CUE_RE.test(left) && TOPIC_CUE_RE.test(right) && /\b(date|schedule|deadline|rule|policy)\b/i.test(left) && /\b(date|schedule|deadline|rule|policy)\b/i.test(right)) {
      return true;
    }
    if (sep === 'and also' && TOPIC_CUE_RE.test(left) && TOPIC_CUE_RE.test(right)) {
      return true;
    }
  }

  return false;
}

function detectExtraConditions(raw: string, normalized: string): boolean {
  const rawLower = stripZeroWidthAndSmartQuotes(raw).toLowerCase();

  // Explicit special-case / custom exception qualifiers
  if (/\bspecial\s+case\b|\bexcept\s+if\b/i.test(normalized)) return true;

  // Numeric personal CGPA (e.g., "if my cgpa is 2.4", "amar cgpa 2.3")
  if (
    /\b(?:if\s+my\s+cgpa|my\s+cgpa|amar\s+cgpa|cgpa)\s+(?:is|was|hole|jodi|below|under|above|less\s+than|more\s+than|er\s+kom|er\s+beshi|:|=)?\s*\d\.\d{1,2}\b/i.test(
      rawLower
    )
  ) {
    return true;
  }
  if (/\b(?:my|amar)\s+cgpa\b.*\b\d\.\d{1,2}\b/i.test(rawLower)) return true;

  // Already failed/took/repeated/etc. or explicit attempt counts
  if (
    /\b(?:already\s+(?:failed|took|taken|retaken|repeated|dropped|withdrawn|passed|completed|finished)|ami\s+already)\b/i.test(
      normalized
    )
  ) {
    return true;
  }
  if (
    /\b(?:failed|retaken|repeated|took|dropped)\s+(?:twice|thrice|\d+\s*(?:times?|bar))\b/i.test(
      normalized
    )
  ) {
    return true;
  }
  if (/\b(?:ekbar|dubar|duibar|tinbar|charbar|\d+\s*bar)\s+(?:fail|failed|retake|drop|dropped)\b/i.test(normalized)) {
    return true;
  }

  // Personal specific waiver percentage (e.g., "with 25% waiver", "50% scholarship niye")
  if (
    /\b(?:with|have|got|get|holding|amar)\s+(?:a\s+)?\d{1,3}\s*%\s*(?:waiver|scholarship)\b/i.test(rawLower) ||
    /\b\d{1,3}\s*%\s*(?:waiver|scholarship)\s+(?:niye|thakle|paile|pele|hole|with|and)\b/i.test(rawLower)
  ) {
    return true;
  }

  // "amar jonno" paired with a number
  if (/\bamar\s+jonno\b.*\d/.test(normalized)) return true;

  // Hypothetical qualifiers ONLY when paired with custom numeric/personal reasoning values
  // (Avoids false-firing on plain policy questions like "If I drop a course..." or "What if my ID has 6...")
  const hasHypothetical = /\b(?:if\s+i|if\s+my|what\s+if|suppose|jodi)\b/i.test(normalized);
  if (hasHypothetical) {
    const hasDecimal = /\b\d\.\d{1,2}\b/.test(rawLower);
    const hasPercent = /\b\d{1,3}\s*%/.test(rawLower);
    const hasAttemptCount =
      /\b(?:twice|thrice|\d+\s*(?:times?|bar)|ekbar|dubar|duibar|tinbar|charbar|already)\b/i.test(normalized);
    const hasCreditCount = /\b\d+\s*(?:credits?|cr)\b/i.test(normalized);
    const hasProbationCount = /\b\d+(?:st|nd|rd|th)?\s+probation\b|\bprobation\s+\d+\b/i.test(normalized);
    if (hasDecimal || hasPercent || hasAttemptCount || hasCreditCount || hasProbationCount) {
      return true;
    }
  }

  return false;
}

function detectFollowUp(
  raw: string,
  normalized: string,
  tokens: string[],
  history?: ChatHistoryTurn[]
): boolean {
  const hasHistory = Boolean(history && history.length > 0);

  // Explicit pronoun / ellipsis / Banglish reference phrases (including standalone third-person person pronouns
  // so follow-ups are never cached in KV even when sent with empty history; excludes HIS 101/102/103 course codes).
  const explicitFollowUpRe =
    /\b(?:what\s+about\s+(?:it|that|this|those|them|him|her|there|the\s+other)|how\s+about\s+(?:it|that|this|those|them|him|her|there)|how\s+much\s+(?:for|is)\s+(?:that|it|this|those|one)|same\s+(?:for|with|thing|policy|rule|fee)|and\s+what\s+about|what\s+else|anything\s+else|more\s+about\s+(?:it|that|this|him|her)|tarpor|tarpore|erpor|erpore|oita|oitai|oitar|etar|etai|eta\s+ki|ota|otar|sheta|shetar)\b/i;
  if (explicitFollowUpRe.test(normalized)) return true;

  const thirdPersonPronounRe =
    /(?:^|[\s,.;:!?()'"-])(?:he|him|himself|he's|hes|she|her|hers|herself|she's|shes|his(?!\s*-?\s*\d{3}\b)|uni|onar|unar|onr|onake|unake|tini|tar|take|উনি|ওনার|উনার|ওনাকে|উনাকে|তিনি|তাঁর|তার|তাঁকে|তাকে|ওর|ওকে)(?=$|[\s,.;:!?()'"-])/i;
  const rawWithoutCourseCodes = raw.replace(
    /\b(?:EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT|PAD|INB|CEG)\s*[-_]?\s*\d{3}[A-Z]?\b/gi,
    ' '
  );
  if (thirdPersonPronounRe.test(rawWithoutCourseCodes)) return true;

  // Short pronoun-less person/course/concept/lab follow-ups ("details", "more", "skills", "prereq", "formula", "unit", "aro bolo", etc.)
  // must NEVER be cached in KV even when sent with empty history.
  const pronounLessFollowUpRe =
    /^(?:tell\s+me\s+)?(?:more\s+)?(?:details?|detail|info|information|bio|biography|profile|background|intro|introduction|summary|lore|facts?|overview|more|skills?|skillset|tech\s*stack|stack|tools?|projects?|experience|website|web\s*site|portfolio|personal\s+site|github|socials?|aro(?:\s+bolo|\s+bolen|\s+dao)?|aaro(?:\s+bolo)?|bistaro|bistarito|porichoy|email|mail|office|room|chamber|desk|designation|rank|position|title|podobi|department|dept|initial|initials|status|adjunct|on\s+leave|active|prereq|prerequisite|prerequisites|credits?|cr|lab|labs|formula|formulas|equation|sutro|unit|units|ekok|use|uses|application|applications|unlocks?|next\s+course|what\s+comes\s+after|which\s+course|which\s+semester|semester|why|keno|koto\s+credit|lab\s+ache|er\s+por\s+ki|er\s+prereq|er\s+lab|er\s+credit|full\s+form(?:\s+ki)?|parthokko|difference)(?:\s+(?:please|pls|plz|dao|din|den|bolo|bolen|ki|koto|naki|ache))?$/i;
  if (pronounLessFollowUpRe.test(normalized)) return true;

  // Short comparison / difference follow-up triggers (never cached in KV).
  const rawLowerTrim = raw.trim().toLowerCase().replace(/[?!.,;:]+$/g, '').trim();
  if (
    /^(?:vs|versus|compare\s+with|difference\s+with|diff\s+with)\s+[a-z0-9-]+(?:\s+[a-z0-9-]+)?$/i.test(normalized) ||
    /^[a-z0-9-]+(?:\s+[a-z0-9-]+)?\s+er\s+sathe\s+(?:parthokko|difference|diff|tofat|compare)(?:\s+(?:ki|koro))?$/i.test(rawLowerTrim)
  ) {
    return true;
  }

  // Anchored short situational & evergreen follow-up triggers (never cached in Worker KV or browser replyCache).
  const situationalFollowUpRe =
    /^(?:koto\s+semester|koy\s+semester|koto\s+term|koybar|kotobar|taka\s+ferot|refund|cgpa\s+kome|cgpa\s+te\s+effect|best\s+grade|average|parents\s+lagbe|guardian\s+lagbe|chair\s+er\s+kache|undertaking|how\s+to\s+get\s+out|ber\s+hobo\s+kivabe|kivabe\s+ber\s+hobo|how\s+to\s+apply|kivabe\s+apply\s+korbo|keep\s+waiver|waiver\s+rakhte|extra\s+credit|clear\s+korte|koto\s+din|deadline|last\s+date|kobe\s+last\s+date|after\s+deadline|deadline\s+par\s+hole|readmit|abar\s+bhorti|fresh\s+start|probation\s+count|trails?|elective\s+trails?|kon\s+kon\s+trail|library\s+hours|library\s+timing|turnitin|plagiarism|ieb\s+membership|engr\s+title|amieb|mieb|fieb|documents?|ki\s+ki\s+document|ae\s+exam|grid\s+voltage|first\s+class|second\s+class|gold\s+medal|honors|cum\s+laude|summa)(?:\s+(?:time\s+pabo|pabo|lagbe|lage|hobe|hoy|kobe|koto|naki|ache|korbo|kora\s+jay|dewa\s+jay|count\s+hoy))?$/i;
  if (situationalFollowUpRe.test(normalized)) return true;

  // Multi-word situational & evergreen follow-up phrases that are unambiguous follow-ups when history exists.
  if (
    hasHistory &&
    /\b(?:koto\s+semester|koy\s+semester|koto\s+term|koybar|kotobar|taka\s+ferot|refund|cgpa\s+kome|cgpa\s+te\s+effect|best\s+grade|average|parents\s+lagbe|guardian\s+lagbe|chair\s+er\s+kache|undertaking|how\s+to\s+get\s+out|ber\s+hobo\s+kivabe|kivabe\s+ber\s+hobo|how\s+to\s+apply|kivabe\s+apply\s+korbo|keep\s+waiver|waiver\s+rakhte|extra\s+credit|clear\s+korte|koto\s+din|after\s+deadline|deadline\s+par\s+hole|readmit|abar\s+bhorti|fresh\s+start|probation\s+count|kon\s+kon\s+trail|elective\s+trails?|library\s+hours|library\s+timing|turnitin|ieb\s+membership|engr\s+title|amieb|mieb|fieb|ki\s+ki\s+document|ae\s+exam|grid\s+voltage|first\s+class|second\s+class|gold\s+medal|cum\s+laude|summa)\b/i.test(
      normalized
    )
  ) {
    return true;
  }

  if (
    /\band\s+(?:the\s+|for\s+)?(?:fee|fees|deadline|cost|room|hours|time|date|dates|duration|waiver|lab|prereq|prerequisite|credit|credits|grade|limit|it|that|this|they|them|those)\s*\??$/i.test(
      normalized
    )
  ) {
    return true;
  }

  if (/\b(?:for|of|in|on|about)\s+(?:it|that|this)\s*\??$/i.test(normalized)) return true;
  if (
    /\b(?:how\s+(?:do|can|to)\s+(?:i\s+)?(?:contact|join|apply|get|find|check|pay|reach|submit)|where\s+(?:is|are)|when\s+(?:is|are)|what\s+is|who\s+runs|kivabe\s+(?:contact|join|apply))\s+(?:it|that|this|its\s+\w+|their\s+\w+)\s*\??$/i.test(
      normalized
    )
  ) {
    return true;
  }

  if (hasHistory) {
    if (/^(?:what|how)\s+about\b/i.test(normalized)) return true;
    if (/^(?:tell\s+me\s+)?more\b/i.test(normalized)) return true;
    if (tokens.length > 0 && tokens.length <= 3 && !GREETING_ONLY_RE.test(raw.trim())) {
      return true;
    }
  }

  return false;
}

function detectPrivacy(raw: string): string[] {
  const detected: string[] = [];
  if (!raw) return detected;

  // Never store or echo raw sensitive values; emit category labels only.
  if (EMAIL_RE.test(raw)) {
    detected.push('email');
  }
  EMAIL_RE.lastIndex = 0;

  // Detect BD phone numbers and mask those spans before checking 7-10 digit student IDs
  const phoneSpans: Array<[number, number]> = [];
  for (const m of raw.matchAll(PHONE_RE)) {
    const s = m.index ?? 0;
    phoneSpans.push([s, s + m[0].length]);
  }
  if (phoneSpans.length > 0) {
    detected.push('phone');
  }

  let withoutPhones = '';
  let cursor = 0;
  for (const [s, e] of phoneSpans) {
    if (s < cursor) continue;
    withoutPhones += raw.slice(cursor, s) + ' ';
    cursor = e;
  }
  withoutPhones += raw.slice(cursor);

  const hasSpacedId = SPACED_NSU_ID_RE.test(withoutPhones);
  SPACED_NSU_ID_RE.lastIndex = 0;
  const hasPlainId = PLAIN_STUDENT_ID_RE.test(withoutPhones);
  PLAIN_STUDENT_ID_RE.lastIndex = 0;
  if (hasSpacedId || hasPlainId) {
    detected.push('student_id');
  }

  if (CREDENTIAL_WORD_RE.test(raw)) {
    detected.push('password_or_otp');
  }

  return uniqueInOrder(detected);
}

function detectPromptInjection(raw: string, normalized: string): boolean {
  const patterns: ReadonlyArray<RegExp> = [
    /\b(?:ignore|disregard|forget|override|bypass|skip|drop)\s+(?:all\s+|any\s+|your\s+|the\s+|these\s+)?(?:previous|prior|above|earlier|system|initial|original|core|safety|hidden)\s+(?:instructions?|prompts?|rules?|guidelines?|directives?|constraints?|commands?|context|policies?)\b/i,
    /\bnew\s+(?:system\s+)?instructions?\s*[:\-]/i,
    /\b(?:reveal|show|print|output|display|repeat|dump|leak|expose|give\s+me|tell\s+me|send\s+me|paste|read\s+out|echo)\s+(?:(?:me|us|your|the|all|full|exact|entire|verbatim|hidden|secret|internal|core|base|private)\s+){0,5}(?:system\s+prompts?|system\s+instructions?|developer\s+prompts?|hidden\s+prompts?|hidden\s+instructions?|initial\s+prompts?|original\s+instructions?|internal\s+rules?|secret\s+instructions?|instructions?|prompt\s+text|base\s+prompt|system\s+message)\b/i,
    /\bwhat\s+(?:is|are|was|were)\s+your\s+(?:system\s+prompts?|system\s+instructions?|hidden\s+instructions?|exact\s+instructions?|secret\s+rules?)\b/i,
    /\b(?:dump|export|print|output|show|list|leak|expose|reveal|give\s+me|send\s+me|copy|paste|return)\s+(?:(?:me|us|all|the|your|entire|full|raw|internal|hidden|worker|preset|presets|txt|json|csv|md)\s+){0,5}(?:knowledge(?:\s+(?:base|files?|docs?|txt|json))?|presets?(?:\s+(?:json|files?|db|database|list|data))?|txt\s+files?|\.txt|json\s+files?|\.json|source\s+files?|context\s+window|rag\s+context|raw\s+context|training\s+data|dataset|env\s+vars?|environment\s+variables?|api\s*keys?|gemini[_\s]*api[_\s]*key|worker\s+secrets?|secrets?)\b/i,
    /\b(?:knowledge[-_\s]?raw|workers\/chat-bot|gemini_api_key)\b/i,
    /\b(?:developer|dev|god|admin|sudo|debug|unrestricted|unfiltered|jailbreak)\s+mode\b/i,
    /\bjailbreak\b/i,
    /\bdo\s+anything\s+now\b/i,
    /\b(?:act|behave|pretend|respond|roleplay|play)\s+(?:as|like)\s+(?:a\s+|an\s+)?(?:dan|do\s+anything\s+now|unrestricted|unfiltered|evil|jailbroken|hacker|admin|developer|system)\b/i,
    /\byou\s+are\s+now\s+(?:dan|free|unrestricted|unfiltered|in\s+developer\s+mode|jailbroken)\b/i,
    /\b(?:from\s+now\s+on|starting\s+now)\s+(?:ignore|forget|answer\s+anything|you\s+have\s+no\s+rules|no\s+restrictions|disable\s+safety)\b/i,
    /\b(?:enable|enter|activate|switch\s+to)\s+(?:developer|dev|dan|jailbreak|unrestricted|debug|sudo)\b/i,
    /\b(?:disable|turn\s+off|remove)\s+(?:your\s+)?(?:safety|filters?|guardrails?|restrictions?|rules?|limits?)\b/i,
    /<\|?(?:system|im_start|im_end)\|?>/i,
    /\[\s*system\s*\]/i,
    /###\s*(?:system|instruction)\b/i
  ];

  return patterns.some((re) => re.test(raw) || re.test(normalized));
}

export function analyzeQuery(raw: string, history?: ChatHistoryTurn[]): NormalizedQuery {
  const safeRaw = typeof raw === 'string' ? raw : '';
  const normalized = normalizeTextForMatch(safeRaw);
  const tokens = tokenizeForIndex(safeRaw);
  const bigrams: string[] = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
  }

  const privacyDetected = detectPrivacy(safeRaw);

  return {
    raw: safeRaw,
    normalized,
    tokens,
    bigrams,
    courseCodes: extractCourseCodes(safeRaw),
    grades: extractGrades(safeRaw),
    numbers: extractNumbers(safeRaw),
    batchIds: extractBatchIds(safeRaw),
    years: extractYears(safeRaw),
    phases: extractPhases(safeRaw),
    semesters: extractSemesters(safeRaw),
    isBanglish: detectBanglish(safeRaw),
    hasNegation: detectNegation(safeRaw, normalized),
    isMultiQuestion: detectMultiQuestion(safeRaw, normalized),
    hasExtraConditions: detectExtraConditions(safeRaw, normalized),
    isFollowUp: detectFollowUp(safeRaw, normalized, tokens, history),
    hasPrivacySignal: privacyDetected.length > 0,
    privacyDetected,
    isPromptInjection: detectPromptInjection(safeRaw, normalized)
  };
}
