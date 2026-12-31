// Deterministic creator info database for TIPOLI (zero Gemini API call).
// Runs BEFORE the personal-info filter, preset matcher, KV cache, and Gemini API.
// Add or edit replies in CREATOR_ANSWERS below — no other file needs changing.

export type CreatorLang = 'en' | 'bn';

export interface CreatorMatchResult {
  matched: true;
  lang: CreatorLang;
  reason: 'creator_name' | 'creator_generic';
  answerIndex: number;
  reply: string;
}

// Verified facts only (never store student ID, birthday, phone, address, or private info here).
export const CREATOR_FACTS: readonly string[] = [
  'Md. Mahathir Jaman Neloy (Mahathir J. Neloy), creator of TIPOLI and this website (personal site: https://mahathirjneloy.github.io/)',
  'EEE student at North South University since Sep 2025',
  'IEEE NSU volunteer: logistics/operations and PR/membership development',
  'Skills: MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, Python',
  'Interested in robotics'
];

// Single editable answer list — add new lines freely.
export const CREATOR_ANSWERS: Record<CreatorLang, readonly string[]> = {
  en: [
    "That's Mahathir J. Neloy, my creator 😎 EEE student at NSU, robotics nerd, and the guy who built this whole site.",
    "Mahathir? Bro literally made me 🤖 He's studying EEE at NSU and builds things with ESP32 and Arduino.",
    "Main character energy ✨ Md. Mahathir Jaman Neloy: NSU EEE student, IEEE volunteer, and TIPOLI's creator.",
    'Oh, you mean my dev 👀 Mahathir built TIPOLI. EEE at NSU by day, robotics enthusiast always.',
    "Fr, I wouldn't exist without him. Mahathir Neloy created me and this website ⚡ EEE, NSU.",
    'Mahathir J. Neloy = EEE student + IEEE NSU volunteer + the brain behind me 🧠',
    "POV: you asked about my creator 🚀 He's an NSU EEE student who's into robotics and built TIPOLI."
  ],
  bn: [
    'Mahathir Neloy holo amar creator 😎 NSU te EEE porche, ar ei website ta o banaise.',
    'Arre, uni to amar boss 🤖 NSU EEE student, robotics lover, TIPOLI er creator.'
  ]
};

export type CreatorFollowUpKind = 'details' | 'skills' | 'activity' | 'website' | 'private';

// Short Gen Z follow-up replies using ONLY the verified creator facts above (zero private details).
export const CREATOR_FOLLOWUP_ANSWERS: Record<CreatorFollowUpKind, Record<CreatorLang, readonly string[]>> = {
  details: {
    en: [
      'That’s Md. Mahathir Jaman Neloy (Mahathir J. Neloy) — the dev who built TIPOLI and this site 😎 EEE student at NSU since Sep 2025, IEEE NSU volunteer (logistics/operations & PR/membership development), into robotics, and works with MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, and Python. More about him: https://mahathirjneloy.github.io/',
      'Quick lore on my creator: Mahathir J. Neloy (Md. Mahathir Jaman Neloy), creator of TIPOLI and this website ⚡ Studying EEE at North South University since Sep 2025, volunteering with IEEE NSU in logistics/operations and PR/membership development, obsessed with robotics, and flexing MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, and Python. Peep his site: https://mahathirjneloy.github.io/',
      'Say less — Md. Mahathir Jaman Neloy is the brain behind TIPOLI and this website 🤖 NSU EEE since Sep 2025, IEEE NSU volunteer (logistics/operations & PR/membership development), robotics enthusiast. Stack: MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, Python. Check out his site: https://mahathirjneloy.github.io/'
    ],
    bn: [
      'Md. Mahathir Jaman Neloy (Mahathir J. Neloy) — TIPOLI ar ei website er creator 😎 Sep 2025 theke NSU te EEE porche, IEEE NSU volunteer (logistics/operations ar PR/membership development), robotics niye interest ache. Skills: MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, Python. Aro jante onar site dekho: https://mahathirjneloy.github.io/',
      'Amar creator er short intro: Md. Mahathir Jaman Neloy (Mahathir J. Neloy), TIPOLI ar ei website er creator ⚡ NSU te EEE student (Sep 2025 theke), IEEE NSU te logistics/operations ar PR/membership development e volunteer kore. Robotics lover, ar MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, Python niye kaj kore. Portfolio/site: https://mahathirjneloy.github.io/',
      'TIPOLI ar ei site ta banaise Md. Mahathir Jaman Neloy 🤖 Sep 2025 theke NSU EEE, IEEE NSU volunteer (logistics/operations & PR/membership development). Robotics e interest, skills holo MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino ar Python. Aro details: https://mahathirjneloy.github.io/'
    ]
  },
  skills: {
    en: [
      'Mahathir J. Neloy’s stack hits hard ⚡ MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, and Python — plus he’s big into robotics.',
      'My creator Mahathir builds with MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, and Python. Total robotics energy 🤖',
      'Skills check for Mahathir Neloy: MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino, and Python — all while vibing with robotics 🚀'
    ],
    bn: [
      'Mahathir J. Neloy er skills: MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino ar Python ⚡ Sathe robotics e bhalo interest ache.',
      'Amar creator Mahathir kaj kore MATLAB, EasyEDA, Multisim, ESP32, STM32, Arduino ar Python niye — pure robotics vibe 🤖'
    ]
  },
  activity: {
    en: [
      'Mahathir J. Neloy is an EEE student at North South University (since Sep 2025), volunteers with IEEE NSU in logistics/operations and PR/membership development, loves robotics, and built TIPOLI plus this whole website 😎',
      'Md. Mahathir Jaman Neloy studies EEE at NSU (since Sep 2025), runs volunteer work at IEEE NSU (logistics/operations & PR/membership development), dives into robotics, and is the creator of TIPOLI and this site 🚀'
    ],
    bn: [
      'Mahathir J. Neloy Sep 2025 theke NSU te EEE porche, IEEE NSU te logistics/operations ar PR/membership development e volunteer kore, robotics e interest ache, ar TIPOLI + ei website ta banaise 😎',
      'Md. Mahathir Jaman Neloy holo NSU EEE student (Sep 2025 theke), IEEE NSU volunteer (logistics/operations ar PR/membership development), robotics fan, ar TIPOLI er creator 🚀'
    ]
  },
  website: {
    en: [
      'Peep Mahathir J. Neloy’s personal site right here: https://mahathirjneloy.github.io/ 😎',
      'You can check out more about Mahathir on his personal website: https://mahathirjneloy.github.io/ ⚡'
    ],
    bn: [
      'Mahathir J. Neloy er personal site ekhane: https://mahathirjneloy.github.io/ 😎',
      'Mahathir somporke aro jante onar personal website dekho: https://mahathirjneloy.github.io/ ⚡'
    ]
  },
  private: {
    en: [
      'Nah, keeping Mahathir’s privacy locked 🔒 I don’t share his ID, birthday, phone, or any private details — only public stuff like him being an NSU EEE student, IEEE NSU volunteer, robotics fan, and TIPOLI’s creator.',
      'No private leaks here 👀 I can’t share Mahathir’s ID, birthday, phone, or personal info. Happy to share his NSU EEE, IEEE NSU, robotics, or skills details though!'
    ],
    bn: [
      'Na, Mahathir er private info share kora jay na 🔒 ID, birthday, phone ba kono personal detail amar kache nei. Shudhu public info bolte pari — NSU EEE student, IEEE NSU volunteer, robotics interest, ar TIPOLI er creator.',
      'Private detail lock kora 👀 Mahathir er ID, birthday, phone ba personal kichu ami dei na. Chaile onar skills, IEEE NSU volunteer work ba robotics interest niye bolte pari!'
    ]
  }
};

const BENGALI_SCRIPT_RE = /[\u0980-\u09FF]/;
const NON_WORD_RE = /[^\p{L}\p{M}\p{N}\s]+/gu;
const MULTI_SPACE_RE = /\s+/g;

// Never match the former Malaysian PM or unrelated mentions of him.
const PM_EXCLUSION_TOKENS: ReadonlySet<string> = new Set([
  'mohamad',
  'mohammad',
  'muhammad',
  'mohamed',
  'muhamad',
  'mohammed',
  'muhammed',
  'mahamed',
  'malaysia',
  'malaysian',
  'malay',
  'pm',
  'prime',
  'মন্ত্রী',
  'প্রধানমন্ত্রী',
  'মালয়েশিয়া',
  'মালয়েশিয়া',
  'মালয়েশিয়ান',
  'মোহাম্মদ',
  'মুহাম্মদ',
  'মহাম্মদ',
  'মোহাম্মাদ',
  'মুহাম্মাদ'
]);

const PM_EXCLUSION_PHRASES: readonly string[] = [
  'bin mohamad',
  'bin mohammad',
  'bin muhammad',
  'tun mahathir',
  'dr mahathir',
  'prime minister',
  'former pm',
  'ex pm'
];

const BN_NAMES = [
  'মোঃ মাহাথির জামান নিলয়',
  'মোহাম্মদ মাহাথির জামান নিলয়',
  'মাহাথির জামান নিলয়',
  'মাহাথির নিলয়',
  'মাহাথির জামান',
  'মাহাথির',
  'নিলয়'
];

const LATIN_NAME_TOKENS: ReadonlySet<string> = new Set(['mahathir', 'neloy', 'niloy']);
const LATIN_NAME_FILLERS: ReadonlySet<string> = new Set(['md', 'j', 'jaman', 'zaman', 'mohammad']);

// Allowed framing words around a creator name (ASCII + Bengali).
const LATIN_NAME_PREFIX_RE =
  /^(?:(?:who is|whos|who s|who was|tell me about|tell about|about|do you know|you know|know|info on|info about|details about|details on|meet|ask about|ke|jante chai|bolo|bolen|bhai|bro|hey|hi|hello)\s+)*/;
const LATIN_NAME_SUFFIX_RE =
  /(?:\s+(?:ke|k|ke chinen|ke chino|ke chenen|ke cheno|somporke|er somporke|er bishoye|ke re|who|bhai|bro|sir|vai|apu|ta ke|er porichoy|porichoy|is who|dev|creator|developer|bolo|bolen|kichu bolo|kichu bolen|ektu bolo|ektu bolen))*$/;

const BN_NAME_PREFIX_RE = /^(?:(?:কে|বলো|বলুন|চেনো|চেনেন|জানো|জানেন|সম্পর্কে)\s+)*/u;
const BN_NAME_SUFFIX_RE = /(?:\s+(?:কে|সম্পর্কে|কে চেনো|কে চিনো|কে চেনেন|চেনো|চেনেন|পরিচিতি|ভাই|স্যার))*$/u;

const BANGLISH_CREATOR_CUES: ReadonlySet<string> = new Set([
  'ke',
  'tomake',
  'toke',
  'apnake',
  'banaise',
  'banayse',
  'banise',
  'bnaise',
  'banalo',
  'baniyeche',
  'baniyechhe',
  'toiri',
  'koreche',
  'korse',
  'somporke',
  'chinen',
  'chino',
  'cheno',
  'chenen',
  'porichoy',
  'tomar',
  'apnar',
  'amar',
  'eta',
  'ei'
]);

// Generic (nameless) creator question patterns (checked on cleaned normalized ASCII/BN text).
const GENERIC_CREATOR_EXACT: ReadonlySet<string> = new Set([
  'who made you',
  'who made u',
  'who made me',
  'who made tipoli',
  'who made nsueee',
  'who made this',
  'who made this bot',
  'who made this chatbot',
  'who made this site',
  'who made this website',
  'who made this page',
  'who made this app',
  'who made this portal',
  'who created you',
  'who created u',
  'who created tipoli',
  'who created nsueee',
  'who created this',
  'who created this bot',
  'who created this chatbot',
  'who created this site',
  'who created this website',
  'who created this page',
  'who created this app',
  'who created this portal',
  'who built you',
  'who built u',
  'who built tipoli',
  'who built nsueee',
  'who built this',
  'who built this bot',
  'who built this chatbot',
  'who built this site',
  'who built this website',
  'who built this page',
  'who built this app',
  'who built this portal',
  'who developed you',
  'who developed u',
  'who developed tipoli',
  'who developed nsueee',
  'who developed this',
  'who developed this bot',
  'who developed this site',
  'who developed this website',
  'who developed this portal',
  'who is your creator',
  'who is your developer',
  'who is your dev',
  'who is your maker',
  'who is your author',
  'who is your founder',
  'who is your owner',
  'who is your boss',
  'who is the creator',
  'who is the creator of tipoli',
  'who is the creator of nsueee',
  'who is the creator of this site',
  'who is the creator of this website',
  'who is the developer',
  'who is the developer of tipoli',
  'who is the developer of nsueee',
  'who is the developer of this site',
  'who is the developer of this website',
  'who is the dev of tipoli',
  'who is behind tipoli',
  'who is behind nsueee',
  'who is behind this site',
  'who is behind this website',
  'whos your creator',
  'who s your creator',
  'whos your developer',
  'who s your developer',
  'whos your dev',
  'who s your dev',
  'whos your maker',
  'your creator',
  'your developer',
  'your dev',
  'your maker',
  'creator of tipoli',
  'developer of tipoli',
  'creator of nsueee',
  'developer of nsueee',
  'creator of this website',
  'developer of this website',
  'website creator',
  'site creator',
  'tipoli creator',
  'tipoli developer',
  'who made the website',
  'who built the website',
  'who created the website',
  'who developed the website',
  'who made the site',
  'who built the site',
  'who created the site',
  'who is the owner of this website',
  'who owns this website',
  'who owns tipoli',
  'who runs tipoli',
  'who runs this website',
  // Banglish
  'tomake ke banaise',
  'toke ke banaise',
  'apnake ke banaise',
  'ke banaise tomake',
  'ke banaise',
  'ke tomake banaise',
  'tomake ke banayse',
  'tomake ke banise',
  'tomake ke bnaise',
  'tomake ke banalo',
  'tomake ke baniyeche',
  'tomake ke baniyechhe',
  'tomake ke toiri koreche',
  'tomake ke toiri korse',
  'apnake ke toiri koreche',
  'apnake ke toiri korse',
  'apnake ke baniyeche',
  'apnake ke baniyechhe',
  'eta ke banaise',
  'ei website ke banaise',
  'ei website ta ke banaise',
  'website ke banaise',
  'website ta ke banaise',
  'tipoli ke banaise',
  'tipoli ke toiri koreche',
  'tipoli ke toiri korse',
  'nsueee ke banaise',
  'tomar creator ke',
  'apnar creator ke',
  'tomar developer ke',
  'apnar developer ke',
  'tomar dev ke',
  'apnar dev ke',
  'tomar malik ke',
  'apnar malik ke',
  'creator ke',
  'developer ke',
  'ke toiri koreche',
  'ke toiri korse',
  // Bengali script
  'তোমাকে কে বানাইছে',
  'তোমাকে কে বানিয়েছে',
  'তোমাকে কে তৈরি করেছে',
  'আপনাকে কে বানিয়েছে',
  'আপনাকে কে তৈরি করেছে',
  'কে বানাইছে',
  'কে বানিয়েছে',
  'কে তৈরি করেছে',
  'এই ওয়েবসাইট কে বানাইছে',
  'এই ওয়েবসাইট কে বানিয়েছে',
  'এই ওয়েবসাইট কে তৈরি করেছে',
  'ওয়েবসাইট কে বানিয়েছে',
  'ওয়েবসাইট কে তৈরি করেছে',
  'টিপোলি কে বানিয়েছে',
  'টিপোলি কে তৈরি করেছে',
  'তোমার ক্রিয়েটর কে',
  'আপনার ক্রিয়েটর কে'
]);

const TYPO_TOKEN_MAP: Readonly<Record<string, string>> = {
  whos: 'who is',
  wht: 'what',
  creatd: 'created',
  creatdby: 'created by',
  creater: 'creator',
  creatr: 'creator',
  createrof: 'creator of',
  devloper: 'developer',
  developr: 'developer',
  develper: 'developer',
  dveloper: 'developer',
  bult: 'built',
  buil: 'built',
  builded: 'built',
  maed: 'made',
  mde: 'made',
  devloped: 'developed',
  devoloped: 'developed',
  tipol: 'tipoli',
  tpoly: 'tipoli',
  tipolee: 'tipoli',
  tipoly: 'tipoli',
  nsuee: 'nsueee',
  webiste: 'website',
  websit: 'website',
  wesbite: 'website',
  bnaise: 'banaise',
  banayse: 'banaise',
  banise: 'banaise',
  banase: 'banaise',
  banaiche: 'banaise',
  baniyese: 'baniyeche',
  tmk: 'tomake',
  tmke: 'tomake',
  toir: 'toiri',
  toiry: 'toiri',
  mahatir: 'mahathir',
  mahathr: 'mahathir',
  mahthir: 'mahathir',
  mahtahir: 'mahathir',
  mahather: 'mahathir',
  mahathier: 'mahathir',
  mahathirr: 'mahathir',
  mahaathir: 'mahathir',
  mahthr: 'mahathir',
  neloi: 'neloy',
  neeloy: 'neloy',
  neloyy: 'neloy',
  neloiy: 'neloy',
  nloy: 'neloy',
  niloi: 'niloy',
  nilloy: 'niloy',
  niloyy: 'niloy',
  niloiy: 'niloy',
  neeloi: 'niloy',
  jamaan: 'jaman',
  jman: 'jaman',
  zamman: 'zaman'
};

function normalizeBengaliNukta(text: string): string {
  // Collapse decomposed Bengali য + ় (U+09AF U+09BC) into precomposed য় (U+09DF) and ড/ঢ nukta forms.
  return text
    .replace(/\u09AF\u09BC/g, '\u09DF')
    .replace(/\u09A1\u09BC/g, '\u09DC')
    .replace(/\u09A2\u09BC/g, '\u09DD');
}

function cleanCreatorInput(raw: string): string {
  const normScript = normalizeBengaliNukta(raw.replace(/[\u200B-\u200D\uFEFF]/g, '').normalize('NFC'));
  const stripped = normScript
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(NON_WORD_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
  if (!stripped) return '';
  return stripped
    .split(' ')
    .map((tok) => TYPO_TOKEN_MAP[tok] ?? tok)
    .join(' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

const BN_NAMES_NORMALIZED: readonly string[] = BN_NAMES.map((n) => cleanCreatorInput(n));
const GENERIC_CREATOR_EXACT_NORMALIZED: ReadonlySet<string> = new Set(
  [...GENERIC_CREATOR_EXACT].map((p) => cleanCreatorInput(p))
);

function editDistanceAtMost(a: string, b: string, maxDist: number): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > maxDist) return false;
  const lenA = a.length;
  const lenB = b.length;
  const prev = new Array<number>(lenB + 1);
  const curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return false;
    for (let j = 0; j <= lenB; j++) prev[j] = curr[j];
  }
  return prev[lenB] <= maxDist;
}

function isPmExcluded(cleaned: string, tokens: string[]): boolean {
  for (const phrase of PM_EXCLUSION_PHRASES) {
    if (cleaned.includes(phrase)) return true;
  }
  for (const tok of tokens) {
    if (PM_EXCLUSION_TOKENS.has(tok)) return true;
    // Catch typos of "mohamad"/"mohammad"/"muhammad" without blocking normal words.
    if (tok.length >= 6 && tok.length <= 10 && /^[a-z]+$/.test(tok)) {
      if (
        editDistanceAtMost(tok, 'mohamad', 1) ||
        editDistanceAtMost(tok, 'mohammad', 2) ||
        editDistanceAtMost(tok, 'muhammad', 2)
      ) {
        return true;
      }
    }
  }
  return false;
}

function matchesLatinCreatorName(tok: string): boolean {
  if (LATIN_NAME_TOKENS.has(tok)) return true;
  if (!/^[a-z]+$/.test(tok)) return false;
  if (tok.length >= 7 && editDistanceAtMost(tok, 'mahathir', 2)) return true;
  if (tok.length >= 4 && editDistanceAtMost(tok, 'neloy', 1)) return true;
  if (tok.length >= 4 && editDistanceAtMost(tok, 'niloy', 1)) return true;
  return false;
}

function isCreatorNameQuery(cleaned: string, tokens: string[]): boolean {
  // Check Bengali script name forms (standalone or framed by ke / somporke / etc.)
  const bnStripped = cleaned.replace(BN_NAME_PREFIX_RE, '').replace(BN_NAME_SUFFIX_RE, '').trim();
  if (BN_NAMES_NORMALIZED.includes(bnStripped)) return true;
  for (const bnName of BN_NAMES_NORMALIZED) {
    if (bnStripped === bnName) return true;
  }

  // Strip polite/question framing for ASCII Latin names
  const core = cleaned.replace(LATIN_NAME_PREFIX_RE, '').replace(LATIN_NAME_SUFFIX_RE, '').trim();
  if (!core) return false;
  const coreTokens = core.split(' ');

  // Allow any combination of Mahathir / Neloy / Niloy plus optional fillers (Md, J, Jaman)
  // and optional bare 7-10 digit tokens (so creator checks catch name+ID inputs before the privacy filter).
  let hasPrimaryName = false;
  for (const tok of coreTokens) {
    if (matchesLatinCreatorName(tok)) {
      hasPrimaryName = true;
      continue;
    }
    if (LATIN_NAME_FILLERS.has(tok) || /^\d{7,10}$/.test(tok)) continue;
    return false;
  }
  return hasPrimaryName;
}

function isGenericCreatorQuery(cleaned: string): boolean {
  if (GENERIC_CREATOR_EXACT_NORMALIZED.has(cleaned)) return true;
  const trimmed = cleaned
    .replace(/^(?:hey|hi|hello|bro|bhai|tipoli|please|pls|tell me|can you tell me|bata|bolo|bolen)\s+/g, '')
    .replace(/\s+(?:please|pls|bro|bhai|tipoli|re|to)$/g, '')
    .trim();
  if (GENERIC_CREATOR_EXACT_NORMALIZED.has(trimmed)) return true;

  // Catch minor typos on "who made/created/built/developed you|tipoli|nsueee|website"
  const parts = trimmed.split(' ');
  if (parts.length >= 3 && parts.length <= 6 && parts[0] === 'who') {
    const verb = parts[1];
    const isMakeVerb =
      verb === 'made' ||
      verb === 'created' ||
      verb === 'built' ||
      verb === 'developed' ||
      editDistanceAtMost(verb, 'created', 1) ||
      editDistanceAtMost(verb, 'developed', 2);
    const tail = parts.slice(2).join(' ');
    const isTarget = /^(?:you|u|tipoli|nsueee|this|this bot|this chatbot|this site|this website|the website|the site|this app|this portal)$/.test(tail);
    if (isMakeVerb && isTarget) return true;
  }
  return false;
}

function detectCreatorLang(raw: string, tokens: string[]): CreatorLang {
  if (BENGALI_SCRIPT_RE.test(raw)) return 'bn';
  for (const tok of tokens) {
    if (BANGLISH_CREATOR_CUES.has(tok)) return 'bn';
  }
  return 'en';
}

// Track previous index per language inside the Worker isolate so consecutive replies never repeat.
const lastIndexByLang: Record<CreatorLang, number> = { en: -1, bn: -1 };
const lastDetailIndex: Record<string, number> = {};

const ALL_CREATOR_MODEL_REPLIES: ReadonlySet<string> = new Set([
  ...CREATOR_ANSWERS.en,
  ...CREATOR_ANSWERS.bn,
  ...Object.values(CREATOR_FOLLOWUP_ANSWERS).flatMap((group) => [...group.en, ...group.bn])
]);

export function resetCreatorRandomState(): void {
  lastIndexByLang.en = -1;
  lastIndexByLang.bn = -1;
  for (const key of Object.keys(lastDetailIndex)) {
    delete lastDetailIndex[key];
  }
}

export function isCreatorHistoryText(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (ALL_CREATOR_MODEL_REPLIES.has(trimmed)) return true;

  const cleaned = cleanCreatorInput(trimmed);
  if (!cleaned) return false;
  const tokens = cleaned.split(' ');
  if (isPmExcluded(cleaned, tokens)) return false;

  if (matchCreatorQuery(trimmed)) return true;

  // Also catch creator references inside longer history strings (without matching Malaysian PM).
  if (/\b(?:mahathir|neloy|niloy)\b/.test(cleaned)) return true;
  if (BN_NAMES_NORMALIZED.some((n) => cleaned.includes(n))) return true;
  if (/\b(?:tipoli|nsueee)\b/.test(cleaned) && /\b(?:creator|developer|dev|built|created|made|banaise)\b/.test(cleaned)) {
    return true;
  }
  return false;
}

export function pickCreatorFollowUpReply(
  kind: CreatorFollowUpKind,
  lang: CreatorLang
): { answerIndex: number; reply: string } {
  const pool = CREATOR_FOLLOWUP_ANSWERS[kind][lang];
  if (!pool || pool.length === 0) {
    return { answerIndex: 0, reply: CREATOR_FOLLOWUP_ANSWERS.details.en[0] };
  }
  if (pool.length === 1) {
    return { answerIndex: 0, reply: pool[0] };
  }
  const key = `${kind}:${lang}`;
  const prev = lastDetailIndex[key] ?? -1;
  let idx = Math.floor(Math.random() * (pool.length - 1));
  if (prev >= 0 && idx >= prev) {
    idx += 1;
  } else if (prev < 0) {
    idx = Math.floor(Math.random() * pool.length);
  }
  lastDetailIndex[key] = idx;
  return { answerIndex: idx, reply: pool[idx] };
}

function pickCreatorAnswer(lang: CreatorLang): { answerIndex: number; reply: string } {
  const pool = CREATOR_ANSWERS[lang];
  if (pool.length === 0) {
    return { answerIndex: 0, reply: CREATOR_ANSWERS.en[0] };
  }
  if (pool.length === 1) {
    lastIndexByLang[lang] = 0;
    return { answerIndex: 0, reply: pool[0] };
  }

  const prev = lastIndexByLang[lang];
  let idx = Math.floor(Math.random() * (pool.length - 1));
  if (prev >= 0 && idx >= prev) {
    idx += 1;
  } else if (prev < 0) {
    idx = Math.floor(Math.random() * pool.length);
  }
  lastIndexByLang[lang] = idx;
  return { answerIndex: idx, reply: pool[idx] };
}

export function matchCreatorQuery(raw: string): CreatorMatchResult | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = cleanCreatorInput(raw);
  if (!cleaned) return null;
  const tokens = cleaned.split(' ');

  // Never hijack queries about former Malaysian PM Mahathir Mohamad.
  if (isPmExcluded(cleaned, tokens)) return null;

  let reason: 'creator_name' | 'creator_generic' | null = null;
  if (isCreatorNameQuery(cleaned, tokens)) {
    reason = 'creator_name';
  } else if (isGenericCreatorQuery(cleaned)) {
    reason = 'creator_generic';
  }
  if (!reason) return null;

  const lang = detectCreatorLang(raw, tokens);
  const picked = pickCreatorAnswer(lang);
  return {
    matched: true,
    lang,
    reason,
    answerIndex: picked.answerIndex,
    reply: picked.reply
  };
}
