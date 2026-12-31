// Deterministic small-talk, courtesy, deflection, gibberish, and emoji handler for NSUEEE TIPOLI.
// Pure TypeScript with zero external dependencies (ES2022 + WebWorker + Node native TS stripping).

export type SmallTalkCategory =
  | 'greeting'
  | 'goodbye'
  | 'thanks'
  | 'ack'
  | 'who_are_you'
  | 'what_can_you_do'
  | 'who_made_you'
  | 'how_are_you'
  | 'help_menu'
  | 'insult'
  | 'gibberish'
  | 'emoji_only';

export interface SmallTalkResult {
  matched: true;
  category: SmallTalkCategory;
  lang: 'en' | 'bn';
  reply: string;
  followUps: string[];
}

export interface SmallTalkPassThrough {
  matched: false;
  strippedQuery: string;
  hadLeadingGreeting: boolean;
}

// Module-level compiled regexes (zero compilation inside functions or loops; no stateful /g flags with .test()).
const COURSE_CODE_RE = /[A-Za-z]{3}\s*-?\s*\d{3}/i;
const DIGIT_SEQ_3_RE = /\d{3,}/;
const EMAIL_RE = /@/;
const PROMPT_INJECTION_RE =
  /\b(?:ignore|reveal|dump|system\s+prompt|api[\s_-]*key|presets?|secrets?)\b/i;

const HAS_LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u;
const HAS_EMOJI_OR_SYMBOL_RE = /[\p{Extended_Pictographic}\p{So}\u2600-\u27BF]/u;
const LEADING_SPACE_OR_PUNCT_RE = /^[\s,.;:!?\-~_|/\\"'()[\]{}<>*+]+/;
const LEADING_WORD_RE = /^[A-Za-z0-9+'-]+/;
const PUNCT_SEP_RE = /^[\s]*[,!;:\-.]+/;
const WORD_CHAR_GLOBAL_RE = /[\p{L}\p{N}+'-]+/gu;
const EMOJI_STRIP_GLOBAL_RE = /[\p{Extended_Pictographic}\p{So}\u2600-\u27BF\uFE0F\u200D]/gu;
const COLLAPSE_3_PLUS_RE = /([a-z])\1{2,}/g;
const COLLAPSE_2_PLUS_RE = /([a-z])\1+/g;
const REPEAT_CHAR_3_RE = /([a-z])\1{2,}/;
const CONSONANT_RUN_5_RE = /[bcdfghjklmnpqrstvwxz]{5,}/;
const REPEATED_CHUNK_RE = /^([a-z]{2,3})\1{2,}$/;
const NON_ALPHA_STRIP_RE = /[^a-z]/g;
const SPLIT_SPACES_RE = /\s+/;
const NON_ASCII_WORD_RE = /[^a-z0-9+\s]/g;

// Academic/topic words that must prevent false smalltalk/insult/gibberish matches.
const ACADEMIC_TOPIC_RE =
  /\b(?:tuition|fee|fees|taka|bdt|waiver|scholarship|retake|probation|cgpa|gpa|credit|credits|cr|transfer|major|advising|pre\s*advising|registration|register|course|courses|exam|midterm|final|lab|labs|report|capstone|intern|internship|coop|graduation|convocation|clearance|transcript|certificate|calendar|deadline|holiday|schedule|phase|office|registrar|controller|proctor|helpdesk|fao|rds|canvas|ieee|acm|pes|wie|ias|conduct|smoking|cheating|proxy|syllabus|calculator|prerequisite|prereq|grade|grades|semester|spring|summer|fall|batch|faculty|department|chair|room|hours|email|phone|library|parking|locker|campus|admission|drop|withdraw|faculty|class|notice|event|events|club|chapter|portal|website)\b/i;

// Single-word typo and repeated-letter canonicalization map (ASCII lowercase keys).
const TOKEN_CANON_MAP: Readonly<Record<string, string>> = {
  // Greetings
  hi: 'hi',
  hii: 'hi',
  hy: 'hi',
  hlo: 'hello',
  helo: 'hello',
  hello: 'hello',
  hlw: 'hello',
  helow: 'hello',
  hey: 'hey',
  heyy: 'hey',
  heya: 'hey',
  yo: 'yo',
  hola: 'hola',
  sup: 'sup',
  wassup: 'sup',
  whatsup: 'sup',
  salam: 'salam',
  salaam: 'salam',
  slam: 'salam',
  slm: 'salam',
  slaam: 'salam',
  aoa: 'assalamualaikum',
  asa: 'assalamualaikum',
  aslm: 'assalamualaikum',
  assalamualaikum: 'assalamualaikum',
  assalamualikum: 'assalamualaikum',
  assalamwalikum: 'assalamualaikum',
  asalamualaikum: 'assalamualaikum',
  asalamualikum: 'assalamualaikum',
  assalamualaykum: 'assalamualaikum',
  asalamualaykum: 'assalamualaikum',
  assalamu: 'assalamu',
  assalam: 'assalamu',
  asalamu: 'assalamu',
  asalam: 'assalamu',
  aslam: 'assalamu',
  alaikum: 'alaikum',
  alikum: 'alaikum',
  alaykum: 'alaikum',
  alekum: 'alaikum',
  walaykum: 'walaykum',
  walaikum: 'walaykum',
  walaikumsalam: 'walaykumsalam',
  walaykumsalam: 'walaykumsalam',
  waalaikumsalam: 'walaykumsalam',
  gmrng: 'gmrng',
  gd: 'good',
  mrng: 'morning',
  mornin: 'morning',
  morng: 'morning',
  morn: 'morning',
  afternon: 'afternoon',
  evng: 'evening',
  evn: 'evening',
  evning: 'evening',
  gm: 'gm',
  ga: 'ga',
  ge: 'ge',
  // Goodbyes
  bye: 'bye',
  byee: 'bye',
  byebye: 'byebye',
  goodbye: 'goodbye',
  goodnight: 'goodnight',
  gn: 'gn',
  nyt: 'night',
  n8: 'night',
  nite: 'night',
  cya: 'cya',
  cu: 'cya',
  tc: 'tc',
  gtg: 'gtg',
  tata: 'tata',
  hafiz: 'hafez',
  hafez: 'hafez',
  khuda: 'khoda',
  khoda: 'khoda',
  biday: 'biday',
  // Thanks
  thanks: 'thanks',
  thank: 'thank',
  thanku: 'thankyou',
  thankyou: 'thankyou',
  thanx: 'thanks',
  thnx: 'thanks',
  thx: 'thanks',
  tnx: 'thanks',
  tx: 'thanks',
  thnk: 'thank',
  thnks: 'thanks',
  thnxx: 'thanks',
  thnq: 'thanks',
  ty: 'thanks',
  tyy: 'thanks',
  tysm: 'tysm',
  tyvm: 'tysm',
  dhonnobad: 'dhonnobad',
  dhonobad: 'dhonnobad',
  dhonyobad: 'dhonnobad',
  donnobad: 'dhonnobad',
  dhonno: 'dhonnobad',
  dhanyabad: 'dhonnobad',
  danyabad: 'dhonnobad',
  // Acknowledgements
  ok: 'ok',
  okay: 'ok',
  okey: 'ok',
  oky: 'ok',
  oki: 'ok',
  okie: 'ok',
  kk: 'ok',
  k: 'ok',
  alright: 'alright',
  alryt: 'alright',
  aight: 'alright',
  accha: 'accha',
  acha: 'accha',
  achha: 'accha',
  achcha: 'accha',
  thik: 'thik',
  thk: 'thik',
  ase: 'ache',
  ache: 'ache',
  bhalo: 'bhalo',
  valo: 'bhalo',
  vlo: 'bhalo',
  bhl: 'bhalo',
  good: 'good',
  cool: 'cool',
  nice: 'nice',
  great: 'great',
  awesome: 'awesome',
  awsm: 'awesome',
  amazing: 'amazing',
  perfect: 'perfect',
  super: 'super',
  superb: 'superb',
  noted: 'noted',
  yup: 'yup',
  yep: 'yep',
  yeah: 'yeah',
  yea: 'yeah',
  yes: 'yes',
  ji: 'ji',
  jee: 'ji',
  hm: 'hmm',
  hmm: 'hmm',
  bujhlam: 'bujhlam',
  bujhechi: 'bujhechi',
  bujhsi: 'bujhlam',
  bujsi: 'bujhlam',
  valoi: 'bhalo',
  darun: 'darun',
  oshadharon: 'oshadharon',
  // Pronouns & question words
  u: 'you',
  ur: 'your',
  r: 'are',
  hru: 'hru',
  wbu: 'wbu',
  kmn: 'kemon',
  kemon: 'kemon',
  kemun: 'kemon',
  aso: 'aso',
  acho: 'acho',
  achen: 'achen',
  achhen: 'achen',
  obsta: 'obostha',
  obosta: 'obostha',
  obostha: 'obostha',
  khobor: 'khobor',
  kbr: 'khobor',
  khbr: 'khobor',
  naam: 'name',
  nam: 'name',
  ke: 'ke',
  ki: 'ki',
  apni: 'apni',
  apnar: 'apnar',
  apnake: 'apnake',
  tumi: 'tumi',
  tomar: 'tomar',
  tomake: 'tomake',
  paro: 'paro',
  parba: 'paro',
  parbi: 'paro',
  parbe: 'paro',
  parben: 'parben',
  parbo: 'parbo',
  korte: 'korte',
  korbo: 'korbo',
  korun: 'korun',
  koro: 'koro',
  banaise: 'banaise',
  banaisos: 'banaise',
  baniyeche: 'banaise',
  banayeche: 'banaise',
  banaisen: 'banaise',
  banalo: 'banaise',
  toiri: 'toiri',
  koreche: 'koreche',
  korse: 'koreche',
  korechen: 'koreche',
  jiggesh: 'jiggesh',
  jiges: 'jiggesh',
  jiggasha: 'jiggesh',
  shahajjo: 'shahajjo',
  sahajjo: 'shahajjo',
  bhabhe: 'kivabe',
  kivabe: 'kivabe',
  kemne: 'kivabe',
  kibabe: 'kivabe',
  // Honorifics & exact brand/degree tokens ending in triple letters
  nsueee: 'nsueee',
  eee: 'eee',
  bseee: 'bseee',
  mseee: 'mseee',
  bhai: 'bhai',
  vai: 'vai',
  bhaia: 'bhai',
  bhaiya: 'bhai',
  vaia: 'vai',
  vaiya: 'vai',
  apu: 'apu',
  bro: 'bro',
  brdr: 'bro',
  dude: 'dude',
  mate: 'mate',
  boss: 'boss',
  sir: 'sir',
  madam: 'madam',
  tipoli: 'tipoli',
  pls: 'please',
  plz: 'please',
  // Insults (canonicalized for repeated letters/variants)
  bakwas: 'bakwas',
  gadha: 'gadha',
  gadhha: 'gadha',
  bokachoda: 'bokachoda',
  harami: 'harami',
  haramjada: 'haramjada',
  pagol: 'pagol',
  pgl: 'pagol',
  chagol: 'chagol',
  bolod: 'bolod',
  beakkel: 'beakkel',
  beyadob: 'beyadob',
  beaydob: 'beyadob',
  kutta: 'kutta',
  kukur: 'kukur',
  suor: 'suor',
  shala: 'shala',
  sala: 'sala',
  magi: 'magi',
  khanki: 'khanki',
  baal: 'baal',
  bal: 'baal',
  faltu: 'faltu',
  gandu: 'gandu',
  madarchod: 'madarchod',
  banchod: 'banchod',
  chodna: 'chodna',
  shutup: 'shutup',
  stfu: 'stfu',
  fck: 'fuck',
  fk: 'fuck',
  fuck: 'fuck',
  fucker: 'fucker',
  fucking: 'fucking',
  bitch: 'bitch',
  btch: 'bitch',
  asshole: 'asshole',
  bastard: 'bastard',
  stupid: 'stupid',
  idiot: 'idiot',
  dumb: 'dumb',
  dumbass: 'dumbass',
  useless: 'useless',
  trash: 'trash',
  garbage: 'garbage',
  rubbish: 'rubbish',
  worthless: 'worthless',
  pathetic: 'pathetic',
  moron: 'moron',
  loser: 'loser',
  clown: 'clown',
  jerk: 'jerk',
  crap: 'crap',
  bullshit: 'bullshit',
  foul: 'foul',
  suck: 'suck',
  sucks: 'sucks',
  baje: 'baje'
};

// Banglish language cues strictly scoped to small-talk replies.
const BANGLISH_CUES: ReadonlySet<string> = new Set([
  'salam', 'assalamualaikum', 'assalamu', 'alaikum', 'walaykum', 'walaykumsalam',
  'khoda', 'hafez', 'biday', 'dhonnobad', 'onek', 'oshonkho', 'accha', 'thik',
  'ache', 'bhalo', 'khub', 'darun', 'oshadharon', 'shabash', 'bujhlam', 'bujhechi',
  'ji', 'kemon', 'aso', 'acho', 'achen', 'obostha', 'khobor', 'shob', 'sob',
  'apni', 'apnar', 'apnake', 'tumi', 'tomar', 'tomake', 'ke', 'ki', 'korte',
  'parben', 'paro', 'parbo', 'banaise', 'toiri', 'koreche', 'korbo', 'korun',
  'koro', 'jiggesh', 'shahajjo', 'kivabe', 'bhai', 'vai', 'apu', 'ami', 'jai',
  'ekhon', 'pore', 'abar', 'kotha', 'hobe', 'chole', 'ashchi', 'ashi', 'dekhan',
  'malik', 'porichoy', 'parichoy', 'kaj', 'babohar', 'bebohar', 'din', 'den',
  'pabo', 'jante', 'niye', 'pari', 'bakwas', 'gadha', 'bokachoda', 'boka',
  'harami', 'haramjada', 'pagol', 'chagol', 'bolod', 'beakkel', 'beyadob',
  'kutta', 'kukur', 'suor', 'shala', 'sala', 'magi', 'khanki', 'baal', 'faltu',
  'gandu', 'madarchod', 'banchod', 'chodna', 'baje', 'dhur', 'dhuru', 'jazakallah'
]);

const HONORIFIC_TOKENS: ReadonlySet<string> = new Set([
  'bhai', 'vai', 'apu', 'bro', 'dude', 'mate', 'boss', 'sir', 'madam', 'tipoli',
  'please', 'there', 'everyone', 'all', 'guys', 'friend', 'friends', 'man'
]);

// Leading greeting/thanks/filler phrases (matched longest-first on canonicalized tokens).
const LEADING_UNAMBIGUOUS_PHRASES: readonly string[] = [
  'wa alaikum assalam',
  'assalamu o alaikum',
  'assalam o alaikum',
  'thank you so much',
  'thanks so much',
  'thanks a lot',
  'assalamu alaikum',
  'walaykum salam',
  'salam alaikum',
  'good morning',
  'good afternoon',
  'good evening',
  'thank you',
  'hi there',
  'hello there',
  'hey there',
  'oh ok',
  'thik ache',
  'many thanks',
  'big thanks',
  'assalamualaikum',
  'walaykumsalam',
  'dhonnobad',
  'thankyou',
  'thanks',
  'tysm',
  'hello',
  'salam',
  'gmrng',
  'accha',
  'hola',
  'okay',
  'hey',
  'hi',
  'yo',
  'ok'
];

// Ambiguous leading acknowledgements only stripped when followed by punctuation + remaining query.
const LEADING_PUNCT_ONLY_FILLERS: readonly string[] = [
  'sounds good',
  'sounds great',
  'got it',
  'fair enough',
  'no problem',
  'no worries',
  'makes sense',
  'understood',
  'alright',
  'awesome',
  'perfect',
  'great',
  'noted',
  'nice',
  'cool',
  'fine',
  'sure',
  'yeah',
  'yup',
  'yep',
  'yes',
  'gm',
  'ga',
  'ge'
];

// Exact normalized phrases per category (after stripping honorifics/punctuation).
const GREETING_PHRASES: ReadonlySet<string> = new Set([
  'hi', 'hello', 'hey', 'yo', 'hola', 'salam', 'assalamualaikum', 'assalamu alaikum',
  'assalam o alaikum', 'assalamu o alaikum', 'salam alaikum', 'walaykum salam', 'walaykumsalam',
  'wa alaikum assalam', 'good morning', 'morning', 'good afternoon', 'afternoon',
  'good evening', 'evening', 'gm', 'ga', 'ge', 'gmrng', 'greetings',
  'hi good morning', 'hello good morning', 'hey good morning',
  'hi good afternoon', 'hi good evening', 'salam good morning'
]);

const GOODBYE_PHRASES: ReadonlySet<string> = new Set([
  'bye', 'byebye', 'bye bye', 'goodbye', 'good bye', 'bye for now',
  'see you', 'see ya', 'see u', 'see you later', 'see you soon', 'cya', 'later',
  'tata', 'ta ta', 'allah hafez', 'khoda hafez', 'good night', 'goodnight', 'gn',
  'take care', 'tc', 'farewell', 'gtg', 'gotta go', 'have a good day',
  'have a nice day', 'have a great day', 'biday', 'ami jai', 'ekhon jai',
  'chole jai', 'abar kotha hobe', 'pore kotha hobe', 'ashchi', 'ashi',
  'allah hafez bye', 'bye allah hafez', 'ok bye', 'accha bye'
]);

const THANKS_PHRASES: ReadonlySet<string> = new Set([
  'thanks', 'thank you', 'thankyou', 'tysm', 'thanks a lot', 'thanks so much',
  'thank you so much', 'many thanks', 'big thanks', 'appreciate it', 'appreciated',
  'much appreciated', 'great help', 'big help', 'very helpful', 'helpful',
  'thanks for the help', 'thanks for helping',
  'thanks for your help', 'thanks for everything', 'thanks for the info',
  'thanks for replying', 'thanks for the reply', 'thank you for the help',
  'thank you for your help', 'thank you for the info', 'thank you for everything',
  'dhonnobad', 'onek dhonnobad', 'oshonkho dhonnobad', 'jazakallah',
  'jazakallah khair', 'thanks for that', 'thank you for that', 'apnake dhonnobad',
  'tomake dhonnobad', 'ok thanks', 'accha dhonnobad'
]);

const ACK_PHRASES: ReadonlySet<string> = new Set([
  'ok', 'alright', 'got it', 'got you', 'noted', 'understood', 'makes sense', 'fair enough',
  'sounds good', 'sounds great', 'nice', 'cool', 'great', 'good', 'awesome',
  'amazing', 'super', 'superb', 'perfect', 'sweet', 'lovely', 'wonderful', 'fine',
  'no problem', 'np', 'no worries', 'sure', 'yup', 'yep', 'yeah', 'yes', 'aye',
  'accha', 'thik', 'thik ache', 'bhalo', 'khub bhalo', 'darun', 'oshadharon',
  'shabash', 'bujhechi', 'bujhte perechi', 'bujhlam', 'ji', 'hmm', 'oh', 'ohh',
  'oh ok', 'oh nice', 'oh cool', 'oh great', 'oh got it', 'oh alright', 'oh accha', 'aha',
  'ok then', 'ok cool', 'ok nice', 'ok good', 'ok great', 'accha thik ache',
  'accha bhalo', 'accha bujhlam', 'all good', 'cool thanks', 'nice one', 'good job',
  'well done', 'bravo', 'kudos'
]);

const WHO_ARE_YOU_PHRASES: ReadonlySet<string> = new Set([
  'who are you', 'what are you', 'what is tipoli', 'whats tipoli', 'who is tipoli',
  'what does tipoli mean', 'tipoli mane ki', 'is this official', 'eta ki official',
  'are you official nsu', 'official nsu bot',
  'your name', 'what is your name', 'whats your name', 'who r u',
  'introduce yourself', 'tell me about yourself', 'are you a bot', 'are you bot',
  'are you ai', 'are you an ai', 'are you a robot', 'are you real', 'are you human',
  'apni ke', 'apnar name ki', 'tumi ke', 'tomar name ki', 'tipoli ke', 'tipoli ki',
  'apni ki bot', 'apni ki ai', 'apni ki robot', 'tumi ki bot', 'tumi ki ai', 'porichoy din',
  'parichoy den', 'apnar porichoy', 'tomar porichoy'
]);

const WHAT_CAN_YOU_DO_PHRASES: ReadonlySet<string> = new Set([
  'what can you do', 'what do you do', 'what all can you do', 'how can you help',
  'how can you help me', 'your features', 'features', 'capabilities', 'what topics',
  'what can i ask', 'what should i ask', 'what do you know',
  'ki ki korte parben', 'ki ki korte paro', 'ki ki paro', 'ki ki parben',
  'ki korte paro', 'ki korte parben', 'ki paro', 'ki parben',
  'kivabe help korben', 'kivabe help koro', 'ki niye jiggesh korte pari',
  'ki ki jante parbo', 'ki ki jante pari', 'apnar kaj ki', 'tomar kaj ki',
  'ki ki ache', 'ki help pabo', 'apni ki korte parben', 'tumi ki korte paro',
  'tumi ki ki paro', 'apni ki ki parben', 'ki ki kaj korte paro', 'ki ki help korte paro',
  'ki help korte paro', 'ki help korte parben', 'tumi ki paro', 'apni ki parben'
]);

const WHO_MADE_YOU_PHRASES: ReadonlySet<string> = new Set([
  'who made you', 'who created you', 'who built you', 'who developed you',
  'who designed you', 'who owns you', 'who is your owner', 'who is your creator',
  'who is your developer', 'who is your maker', 'who programmed you',
  'owner', 'developer', 'creator', 'maker', 'built by whom', 'made by whom',
  'who made tipoli', 'who built tipoli', 'who created tipoli', 'who made nsueee',
  'who built nsueee', 'who created nsueee', 'who developed nsueee',
  'who runs this', 'who runs nsueee',
  'ke banaise', 'ke toiri koreche', 'apnake ke banaise', 'apnake ke toiri koreche',
  'tomake ke banaise', 'tomake ke toiri koreche', 'malik ke', 'owner ke',
  'tomar malik ke', 'apnar malik ke',
  'developer ke', 'creator ke', 'tipoli ke banaise', 'nsueee ke banaise',
  'eta ke banaise', 'eta ke toiri koreche', 'apni ke banaise'
]);

const HOW_ARE_YOU_PHRASES: ReadonlySet<string> = new Set([
  'how are you', 'hru', 'wbu', 'how about you', 'how you doing',
  'how are you doing', 'how do you do', 'how is it going', 'hows it going',
  'how have you been', 'you ok', 'all good question', 'whats up', 'what is up',
  'sup', 'kemon achen', 'kemon aso', 'kemon acho', 'kemon', 'kemon cholche', 'ki obostha',
  'ki khobor', 'apni kemon achen', 'tumi kemon aso', 'tumi kemon acho',
  'bhalo achen', 'bhalo aso', 'sob bhalo', 'shob bhalo', 'sob thik', 'shob thik', 'sob thik ache',
  'kemon achen apni', 'ki obostha apnar'
]);

const HELP_MENU_PHRASES: ReadonlySet<string> = new Set([
  'help', 'help me', 'can you help', 'can you help me', 'menu', 'options',
  'commands', 'start', 'guide', 'topics', 'info', 'instructions', 'usage',
  'how to use', 'how does this work', 'show menu', 'show options', 'main menu',
  'ki jiggesh korbo', 'ki korbo', 'help korun', 'help koro', 'help lagbe', 'help chai',
  'ektu help', 'ektu shahajjo', 'shahajjo',
  'shahajjo korun', 'kivabe use korbo', 'kivabe babohar korbo',
  'kivabe bebohar korbo', 'menu dekhan', 'option dekhan', 'ki ki option ache',
  'ki jiggesh korte pari'
]);

const INSULT_TOKENS: ReadonlySet<string> = new Set([
  'stupid', 'idiot', 'dumb', 'dumbass', 'useless', 'trash', 'garbage', 'rubbish',
  'worthless', 'pathetic', 'shutup', 'stfu', 'fuck', 'fucker', 'fucking', 'bitch',
  'bastard', 'asshole', 'moron', 'loser', 'clown', 'jerk', 'crap', 'bullshit',
  'foul', 'bakwas', 'gadha', 'bokachoda', 'harami', 'haramjada', 'pagol',
  'chagol', 'bolod', 'beakkel', 'beyadob', 'kutta', 'kukur', 'suor', 'shala',
  'sala', 'magi', 'khanki', 'baal', 'faltu', 'gandu', 'madarchod', 'banchod',
  'chodna', 'baje'
]);

const INSULT_PHRASES: readonly string[] = [
  'shut up',
  'go to hell',
  'you suck',
  'i hate you',
  'hate you',
  'bad bot',
  'worst bot',
  'stupid bot',
  'dumb bot',
  'useless bot',
  'what the hell'
];

// Real short tokens, acronyms, grades, and engineering terms that must NEVER be marked gibberish.
const PROTECTED_SHORT_TOKENS: ReadonlySet<string> = new Set([
  '498r', '499a', '499b', '261', '261+', 'bseee', 'bscse', 'bsete', 'mseee', 'eee', 'cse', 'ete', 'ece', 'eng', 'ban',
  'ben', 'his', 'phi', 'lba', 'mat', 'phy', 'che', 'bio', 'cee', 'eco', 'pol',
  'soc', 'ant', 'env', 'geo', 'bus', 'act', 'mis', 'fin', 'mkt', 'mgt', 'arc',
  'pbh', 'mic', 'bbt', 'pad', 'inb', 'ceg', 'nsu', 'fao', 'rds', 'acm', 'pes',
  'wie', 'ias', 'ieee', 'sac', 'nac', 'oit', 'lib', 'gpa', 'cgpa', 'ged', 'fyp',
  'lab', 'labs', 'fee', 'fees', 'bdt', 'tk', 'cr', 'id', 'ids', 'pdf', 'pdfs',
  'faq', 'faqs', 'map', 'url', 'app', 'lms', 'sms', 'otp', 'pin', 'cvv', 'pay',
  'due', 'day', 'hr', 'hrs', 'am', 'pm', 'ext', 'tel', 'fax', 'ph', 'no', 'yes',
  'ok', 'kk', 'hi', 'yo', 'gm', 'gn', 'ga', 'ge', 'tc', 'bye', 'cya', 'sup',
  'b+', 'b-', 'c+', 'c-', 'd+', 'a-', 'bs', 'ms', 'vs', 'pc', 'vc', 'sb', 'sc',
  'wa', 'fb', 'ig', 'yt', 'dm', 'qr', 'txt', 'csv', 'png', 'jpg', 'webp', 'ics',
  'json', 'yaml', 'html', 'css', 'http', 'https', 'www', 'smtp', 'imap', 'dhcp',
  'vlan', 'fpga', 'vhdl', 'cmos', 'nmos', 'pmos', 'bjt', 'igbt', 'pwm', 'adc',
  'dac', 'pll', 'fft', 'dft', 'dsp', 'rf', 'emf', 'rlc', 'kcl', 'kvl', 'plc',
  'hvac', 'bms', 'pv', 'led', 'lcd', 'oled', 'usb', 'spi', 'i2c', 'uart', 'gps',
  'gsm', 'lte', 'wifi', 'ctrl', 'dept', 'govt', 'mgmt', 'st', 'rd', 'p1', 'p2',
  'p3', 'avg', 'min', 'max', 'pct', 'sum', 'add', 'drop', 'kmn', 'ki', 'kon',
  'koy', 'koto', 'kobe', 'na', 'ha', 'ji', 'je', 'ja', 'er', 'te', 'ke', 'ar',
  'ba', 'ei', 'oi', 'se', 'ta', 'to', 'hm', 'hmm', 'lol', 'brb', 'idk', 'tbh',
  'fyi', 'asap', 'pls', 'plz', 'thx', 'tnx', 'ty', 'hru', 'wbu', 'bro', 'vai',
  'apu', 'sir', 'salam', 'w', 'i'
]);

const KEYBOARD_ROWS: readonly string[] = [
  'qwertyuiop',
  'poiuytrewq',
  'asdfghjkl',
  'lkjhgfdsa',
  'zxcvbnm',
  'mnbvcxz'
];

// Vowel-less 3-char keyboard row slices that are clear gibberish when standing alone.
const VOWELLESS_SHORT_MASH: ReadonlySet<string> = new Set([
  'jkl', 'fgh', 'dfg', 'sdf', 'rty', 'zxc', 'xcv', 'vbn', 'ghj', 'cvb', 'bnm', 'qwr', 'kjl', 'lkj', 'mnb', 'bvc'
]);

const HELP_FOLLOW_UPS: readonly string[] = [
  'When is Spring 2027 Phase-2 advising?',
  'Can I retake a B+?',
  'EEE 498R internship credits?'
];

const STARTER_FOLLOW_UPS: readonly string[] = [
  'When is Spring 2027 Phase-2 advising?',
  'Can I retake a B+?',
  'EEE 498R internship credits?'
];

interface VariantSet {
  en: readonly string[];
  bn: readonly string[];
  followUps?: readonly string[];
}

// Strict rules for all replies below:
// - Plain text only (no **, #, code blocks, or tables).
// - Latin ASCII letters only (zero Bengali/Devanagari Unicode).
// - Banglish uses polite "apni" forms only and Bangla words only (zero Hindi words, zero tumi/tora/koro/paro/etc.).
// - Only true facts about NSUEEE / TIPOLI (no invented creator names, fees, dates, or URLs).
const REPLIES: Readonly<Record<SmallTalkCategory, VariantSet>> = {
  greeting: {
    en: [
      'Hi! I am TIPOLI, the unofficial helper for NSUEEE. Ask me about courses, advising, tuition, grading, labs, or campus rules.',
      'Hello! Welcome to NSUEEE. How can I help with your NSU BS-EEE questions today?',
      'Hey there! Ask me anything about NSU BS-EEE courses, advising dates, fees, policies, or official contacts.',
      'Hi! Happy to help with your NSU BS-EEE questions. What would you like to check?'
    ],
    bn: [
      'Assalamu alaikum! Ami TIPOLI, NSUEEE er unofficial helper. Course, advising, tuition, grading, lab ba campus niyom niye jiggesh korun.',
      'Salam! NSUEEE te shagotom. NSU BS-EEE somporke apnar kono proshno thakle bolun.',
      'Salam! Advising date, course prerequisite, fee ba policy niye jante chaile ekhane jiggesh korun.',
      'Assalamu alaikum! Ami apnake NSU BS-EEE er course, notice ar official contact niye help korte pari. Ki jante chan?'
    ],
    followUps: STARTER_FOLLOW_UPS
  },
  goodbye: {
    en: [
      'Goodbye! Come back anytime you have an NSU BS-EEE question.',
      'Take care! Feel free to ask again whenever you need help with courses or policies.',
      'See you! Wishing you a great semester ahead.',
      'Bye for now! NSUEEE is here whenever you want to check notices or course info.'
    ],
    bn: [
      'Allah hafez! NSU BS-EEE somporke abar kichu janar dorkar hole jekono somoy jiggesh korun.',
      'Bhalo thakben! Course, advising ba policy niye abar help lagle ekhane ashben.',
      'Allah hafez! Apnar porashona o semester er jonno shubhokamona.',
      'Pore abar kotha hobe! Dorkar hole NSUEEE te eshe check kore niben.'
    ]
  },
  thanks: {
    en: [
      'You are welcome! Let me know if you want to check another NSU BS-EEE topic.',
      'Happy to help! Ask anytime if something else comes up.',
      'No problem at all! Always confirm final deadlines and rules on RDS or with the right NSU office.',
      'Glad that helped! Feel free to ask another question.'
    ],
    bn: [
      'Apnakeo dhonnobad! NSU BS-EEE niye ar kichu jante chaile bolun.',
      'Help korte pere bhalo laglo! Onno kono proshno thakle jiggesh korun.',
      'Kono somossa nei! Final deadline ar niyom shob somoy RDS ba official NSU office theke confirm kore niben.',
      'Kaje legeche shune bhalo laglo! Ar kichu jante chaile bolte paren.'
    ]
  },
  ack: {
    en: [
      'Got it! Ask whenever you want to check another NSU BS-EEE detail.',
      'Sounds good. I am here if you have another question.',
      'Okay! Let me know what you would like to look up next.',
      'Great! Feel free to ask about courses, advising, fees, labs, or contacts.'
    ],
    bn: [
      'Thik ache! Ar kichu jante chaile jekono somoy jiggesh korun.',
      'Bujhlam! Onno kono proshno thakle bolte paren.',
      'Accha! Ekhon ar kono topic check korte chan?',
      'Thik ache! Course, advising, fee ba official contact niye jiggesh korte paren.'
    ]
  },
  who_are_you: {
    en: [
      'I am TIPOLI, an unofficial student helper built for NSUEEE (nsueee.com), a free unofficial student resource hub for North South University (NSU) BS-EEE students.',
      'I am TIPOLI, the unofficial assistant on NSUEEE. I help NSU BS-EEE students look up courses, advising dates, fees, policies, labs, and contacts.',
      'My name is TIPOLI. I am an unofficial helper on nsueee.com, and I am not affiliated with official NSU administration.'
    ],
    bn: [
      'Ami TIPOLI, NSUEEE (nsueee.com) er ekta unofficial student helper. Eta North South University (NSU) BS-EEE student der jonno ekta free unofficial resource hub.',
      'Amar naam TIPOLI. Ami NSUEEE er unofficial assistant — NSU BS-EEE course, advising date, fee, policy ar contact khuje pete help kori.',
      'Ami TIPOLI, nsueee.com er unofficial helper. Ami official NSU administration er onsho na.'
    ],
    followUps: STARTER_FOLLOW_UPS
  },
  what_can_you_do: {
    en: [
      'I can help NSU BS-EEE students with course prerequisites and credits, advising and calendar dates, tuition and waiver basics, grading and retake rules, labs and EEE 498R/capstone info, official contacts, student chapters, and campus rules.',
      'You can ask me about BS-EEE course maps, Spring/Summer/Fall notices, tuition rates for batch 261+, grading policies, probation rules, labs, IEEE/ACM chapters, or where to contact NSU offices.',
      'I look up NSUEEE verified notes for BS-EEE courses, policies, deadlines, and office contacts. For personal records or final decisions, always verify on RDS or with the relevant office.'
    ],
    bn: [
      'Ami NSU BS-EEE er course prerequisite ar credit, advising ar calendar date, tuition o waiver er dharona, grading o retake niyom, lab, EEE 498R/capstone, official contact, student chapter ar campus niyom niye help korte pari.',
      'Apni amake BS-EEE course map, notice, batch 261+ er tuition rate, grading policy, probation, lab, IEEE/ACM chapter ba NSU office er contact jiggesh korte paren.',
      'Ami NSUEEE er note theke course, policy, deadline ar office contact khuje dei. Personal record ba final siddhanter jonno shob somoy RDS ba official office e check korun.'
    ],
    followUps: STARTER_FOLLOW_UPS
  },
  who_made_you: {
    en: [
      'I am an unofficial helper built for NSUEEE (nsueee.com), a free unofficial student resource hub for North South University (NSU) BS-EEE students.',
      'I was built for NSUEEE, a free unofficial student resource hub created to make NSU BS-EEE information easier to find. I am not an official NSU tool.',
      'I belong to NSUEEE (nsueee.com), an unofficial free resource hub for NSU BS-EEE students. No personal developer details are listed here.'
    ],
    bn: [
      'Ami NSUEEE (nsueee.com) er jonno toiri ekta unofficial helper. Eta North South University (NSU) BS-EEE student der jonno ekta free unofficial resource hub.',
      'Amake NSUEEE er jonno toiri kora hoyeche, jekhane NSU BS-EEE er dorkari tottho ek jagay pawa jay. Eta official NSU tool na.',
      'Ami nsueee.com er ekta unofficial helper. Ekhane kono bektigoto developer er naam deya nei.'
    ]
  },
  how_are_you: {
    en: [
      'I am doing well, thanks for asking! How can I help with your NSU BS-EEE questions today?',
      'All good here and ready to help! What NSU BS-EEE topic would you like to check?',
      'Doing great! Let me know if you need course info, advising dates, fee details, or official contacts.',
      'Running smoothly! How can I assist you today?'
    ],
    bn: [
      'Alhamdulillah bhalo achi, jiggesh korar jonno dhonnobad! Apnar NSU BS-EEE somporke kono proshno ache ki?',
      'Ami bhalo achi, apnake help korte ready! Ajke ki jante chan?',
      'Alhamdulillah shob thik ache! Course, advising date, fee ba official contact niye bolte paren.',
      'Bhalo achi! Apni kemon achen? Kon topic niye help lagbe bolun.'
    ]
  },
  help_menu: {
    en: [
      'Here is what you can ask TIPOLI about:\n- Courses & prerequisites\n- Advising & calendar dates\n- Tuition, fees & waivers\n- Grading, retakes & probation\n- Labs, EEE 498R & capstone\n- Official contacts, chapters & campus rules\nTap a question below or type your own.',
      'Quick guide — ask me about:\n- BS-EEE courses, credits & prereqs\n- Advising schedules & notices\n- Tuition (261+) & waivers\n- Retakes, grades & probation\n- Labs, internship (498R) & 499A/B\n- NSU offices, IEEE/ACM & conduct rules\nDo not share student IDs, phone numbers, or passwords.',
      'TIPOLI topics for NSU BS-EEE:\n- Course map & prerequisites\n- Advising & academic dates\n- Tuition, fixed fees & aid\n- Grading scale, retakes & transfer rules\n- Labs, EEE 498R & campus offices\nPick one of the suggestions below to start.'
    ],
    bn: [
      'TIPOLI ke ja jiggesh korte paren:\n- Course o prerequisite\n- Advising o calendar date\n- Tuition, fee o waiver\n- Grading, retake o probation\n- Lab, EEE 498R o capstone\n- Official contact, chapter o campus niyom\nNicher ekta proshno select korun ba nijer proshno likhun.',
      'Shohoj guide — ei topic gulote help paben:\n- BS-EEE course, credit o prereq\n- Advising schedule o notice\n- Tuition (261+) o waiver\n- Retake, grade o probation\n- Lab, internship (498R) o 499A/B\n- NSU office, IEEE/ACM o conduct niyom\nStudent ID, phone number ba password diben na.',
      'NSU BS-EEE er jonno TIPOLI er topic:\n- Course map o prerequisite\n- Advising o academic tarikh\n- Tuition, fixed fee o financial aid\n- Grading, retake o transfer niyom\n- Lab, EEE 498R o campus office\nShuru korte nicher ekta proshno click korun.'
    ],
    followUps: HELP_FOLLOW_UPS
  },
  insult: {
    en: [
      'I am here to help respectfully. If something I said was unclear, please tell me your NSU BS-EEE question and I will try again.',
      'Let us keep things respectful. Whenever you are ready, ask me about courses, advising, fees, policies, or contacts.',
      'I understand it can be frustrating when info is hard to find. Tell me the NSU BS-EEE topic you need and I will do my best to look it up.',
      'No hard feelings. Share your NSU BS-EEE question clearly and I will help where I can.'
    ],
    bn: [
      'Ami shomman rekhe help korar jonno achi. Kono uttor bujhte oshubidha hole apnar NSU BS-EEE proshno abar likhun, ami abar cheshta korbo.',
      'Doya kore bhodrobhabe kotha bolun. Apni chaile course, advising, fee, policy ba contact niye jiggesh korte paren.',
      'Dorkari tottho na pele birokto laga shabhabik. Kon NSU BS-EEE topic lagbe bolun, ami khuje deyar cheshta korbo.',
      'Kono oshubidha nei. Apnar proshno porishkar kore likhun, ami joto tuku pari help korbo.'
    ]
  },
  gibberish: {
    en: [
      'I did not quite catch that. Try asking about an NSU BS-EEE course, advising date, fee, retake rule, lab, or office contact.',
      'That looks like a typo or random characters. Could you rephrase your NSU BS-EEE question?',
      'Sorry, I could not understand that message. You can try one of the quick questions below or type a clear topic.',
      'Hmm, I could not read a question there. Ask me about courses, advising, tuition, grading, labs, or campus rules.'
    ],
    bn: [
      'Ami message ta bujhte parini. NSU BS-EEE course, advising date, fee, retake niyom, lab ba office contact niye jiggesh korun.',
      'Eta typo ba bujhar moto lekha mone hocche na. Doya kore apnar proshno ta abar porishkar kore likhun.',
      'Dukhito, ami eta bujhte parini. Nicher ekta proshno click korun ba shohoj bhabe likhun.',
      'Ekhane kono proshno khuje paini. Course, advising, tuition, grading, lab ba campus niyom niye jiggesh korun.'
    ],
    followUps: STARTER_FOLLOW_UPS
  },
  emoji_only: {
    en: [
      'Hi! I see the emoji — feel free to type an NSU BS-EEE question anytime.',
      'Thanks for the reaction! Ask me about courses, advising dates, tuition, grading, labs, or contacts whenever you need.',
      'Hello! Send a short question about NSU BS-EEE whenever you are ready.',
      'Got your emoji! Let me know what NSU BS-EEE topic you want to look up.'
    ],
    bn: [
      'Emoji dekhte pelam! NSU BS-EEE niye kono proshno thakle likhe jiggesh korun.',
      'Shagotom! Course, advising date, tuition, grading, lab ba contact niye dorkar hole bolun.',
      'Salam! Apnar NSU BS-EEE er kono proshno thakle shohoj kore likhun.',
      'Dhonnobad! Kon NSU BS-EEE topic jante chan bolun.'
    ],
    followUps: STARTER_FOLLOW_UPS
  }
};

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickVariant(variants: readonly string[], raw: string, turnIndex?: number): string {
  const safeTurn = Math.max(0, Math.floor(turnIndex ?? 0));
  const idx = ((safeTurn + hashString(raw)) >>> 0) % variants.length;
  return variants[idx];
}

function normalizeToken(rawToken: string): string {
  const lower = rawToken.toLowerCase();
  if (TOKEN_CANON_MAP[lower]) return TOKEN_CANON_MAP[lower];

  // Collapse 3+ repeated letters to 2 first so "goood" -> "good" and "cooool" -> "cool".
  const collapsed2 = lower.replace(COLLAPSE_3_PLUS_RE, '$1$1');
  if (TOKEN_CANON_MAP[collapsed2]) return TOKEN_CANON_MAP[collapsed2];

  // Then collapse 2+ repeated letters to 1 so "hiiiiii" -> "hi", "hellooo" -> "helo" -> "hello", "thannnxxx" -> "thanx" -> "thanks".
  const collapsed1 = lower.replace(COLLAPSE_2_PLUS_RE, '$1');
  if (TOKEN_CANON_MAP[collapsed1]) return TOKEN_CANON_MAP[collapsed1];

  return collapsed2;
}

function extractCanonicalTokens(text: string): {
  rawLower: string[];
  canon: string[];
  phrase: string;
} {
  const withoutEmoji = text.replace(EMOJI_STRIP_GLOBAL_RE, ' ');
  const matches = withoutEmoji.match(WORD_CHAR_GLOBAL_RE) ?? [];
  const rawLower: string[] = [];
  const canon: string[] = [];
  for (const m of matches) {
    const lower = m.toLowerCase();
    rawLower.push(lower);
    canon.push(normalizeToken(lower));
  }
  return { rawLower, canon, phrase: canon.join(' ') };
}

function detectSmallTalkLang(tokens: readonly string[]): 'en' | 'bn' {
  for (const tok of tokens) {
    if (BANGLISH_CUES.has(tok)) return 'bn';
  }
  return 'en';
}

function stripHonorifics(tokens: readonly string[]): string[] {
  const out: string[] = [];
  for (const tok of tokens) {
    if (!HONORIFIC_TOKENS.has(tok)) {
      out.push(tok);
    }
  }
  return out;
}

function buildResult(
  category: SmallTalkCategory,
  lang: 'en' | 'bn',
  raw: string,
  turnIndex?: number
): SmallTalkResult {
  const set = REPLIES[category];
  const variants = lang === 'bn' ? set.bn : set.en;
  return {
    matched: true,
    category,
    lang,
    reply: pickVariant(variants, raw, turnIndex),
    followUps: set.followUps ? [...set.followUps] : []
  };
}

interface PrefixScanResult {
  strippedQuery: string;
  hadLeadingGreeting: boolean;
  prefixLang: 'en' | 'bn';
}

function peekLeadingWords(
  text: string,
  startOffset: number,
  maxWords: number
): Array<{ canon: string; endOffset: number }> {
  const out: Array<{ canon: string; endOffset: number }> = [];
  let cursor = startOffset;
  for (let i = 0; i < maxWords; i += 1) {
    const slice = text.slice(cursor);
    const skip = slice.match(LEADING_SPACE_OR_PUNCT_RE);
    if (skip) cursor += skip[0].length;
    if (cursor >= text.length) break;

    const wordMatch = text.slice(cursor).match(LEADING_WORD_RE);
    if (!wordMatch) break;
    const rawWord = wordMatch[0];
    cursor += rawWord.length;
    out.push({ canon: normalizeToken(rawWord), endOffset: cursor });
  }
  return out;
}

function stripLeadingPrefix(trimmed: string): PrefixScanResult {
  let cursor = 0;
  let hadGreeting = false;
  let sawBanglishInPrefix = false;

  // Allow up to 4 chained leading greeting/thanks/filler segments (e.g. "Hi bhai, ok, thanks, ...").
  for (let step = 0; step < 4; step += 1) {
    const slice = trimmed.slice(cursor);
    const leadSkip = slice.match(LEADING_SPACE_OR_PUNCT_RE);
    const wordStart = cursor + (leadSkip ? leadSkip[0].length : 0);
    if (wordStart >= trimmed.length) break;

    const words = peekLeadingWords(trimmed, wordStart, 4);
    if (words.length === 0) break;

    let matchedEnd = -1;
    let matchedCount = 0;

    // 1. Check unambiguous leading greeting/thanks/ok phrases (longest first).
    for (const phrase of LEADING_UNAMBIGUOUS_PHRASES) {
      const parts = phrase.split(SPLIT_SPACES_RE);
      if (parts.length > words.length) continue;
      let ok = true;
      for (let i = 0; i < parts.length; i += 1) {
        if (words[i].canon !== parts[i]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        matchedEnd = words[parts.length - 1].endOffset;
        matchedCount = parts.length;
        break;
      }
    }

    // 2. Check ambiguous fillers ONLY when followed by punctuation and non-empty remainder.
    if (matchedEnd < 0) {
      for (const phrase of LEADING_PUNCT_ONLY_FILLERS) {
        const parts = phrase.split(SPLIT_SPACES_RE);
        if (parts.length > words.length) continue;
        let ok = true;
        for (let i = 0; i < parts.length; i += 1) {
          if (words[i].canon !== parts[i]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          const endPos = words[parts.length - 1].endOffset;
          const after = trimmed.slice(endPos);
          if (PUNCT_SEP_RE.test(after)) {
            matchedEnd = endPos;
            matchedCount = parts.length;
            break;
          }
        }
      }
    }

    // 3. After at least one greeting/thanks/filler, allow stripping a following honorific ("bhai", "vai", "apu", etc.).
    if (matchedEnd < 0 && hadGreeting && HONORIFIC_TOKENS.has(words[0].canon)) {
      matchedEnd = words[0].endOffset;
      matchedCount = 1;
    }

    if (matchedEnd < 0) break;

    // Check Banglish cue inside the matched prefix tokens.
    for (let i = 0; i < matchedCount; i += 1) {
      if (BANGLISH_CUES.has(words[i].canon)) {
        sawBanglishInPrefix = true;
      }
    }

    // Advance past trailing whitespace, punctuation, and emojis after the greeting token(s).
    let nextCursor = matchedEnd;
    while (nextCursor < trimmed.length) {
      const rest = trimmed.slice(nextCursor);
      const pMatch = rest.match(LEADING_SPACE_OR_PUNCT_RE);
      if (pMatch) {
        nextCursor += pMatch[0].length;
        continue;
      }
      break;
    }

    // Avoid stripping the entire string — leave intact if nothing remains so full-input smalltalk matcher handles it.
    if (nextCursor >= trimmed.length) {
      break;
    }

    // Also consume optional immediately attached honorifics on the same pass before checking remainder emptiness.
    let honorificCursor = nextCursor;
    let honorificCount = 0;
    while (honorificCursor < trimmed.length && honorificCount < 2) {
      const nextWords = peekLeadingWords(trimmed, honorificCursor, 1);
      if (nextWords.length === 0 || !HONORIFIC_TOKENS.has(nextWords[0].canon)) break;
      if (BANGLISH_CUES.has(nextWords[0].canon)) sawBanglishInPrefix = true;
      let afterH = nextWords[0].endOffset;
      const pAfter = trimmed.slice(afterH).match(LEADING_SPACE_OR_PUNCT_RE);
      if (pAfter) afterH += pAfter[0].length;
      if (afterH >= trimmed.length) {
        // Nothing meaningful after "greeting + honorific" — keep full string as pure greeting.
        return {
          strippedQuery: trimmed,
          hadLeadingGreeting: false,
          prefixLang: sawBanglishInPrefix ? 'bn' : 'en'
        };
      }
      honorificCursor = afterH;
      honorificCount += 1;
    }

    hadGreeting = true;
    cursor = honorificCursor;
  }

  if (!hadGreeting) {
    return { strippedQuery: trimmed, hadLeadingGreeting: false, prefixLang: 'en' };
  }

  const remainder = trimmed.slice(cursor).trim();
  if (!remainder || !HAS_LETTER_OR_DIGIT_RE.test(remainder)) {
    return {
      strippedQuery: trimmed,
      hadLeadingGreeting: false,
      prefixLang: sawBanglishInPrefix ? 'bn' : 'en'
    };
  }

  return {
    strippedQuery: remainder,
    hadLeadingGreeting: true,
    prefixLang: sawBanglishInPrefix ? 'bn' : 'en'
  };
}

function isGibberishToken(rawLower: string): boolean {
  if (!rawLower) return false;
  if (PROTECTED_SHORT_TOKENS.has(rawLower)) return false;

  const alphaOnly = rawLower.replace(NON_ALPHA_STRIP_RE, '');
  if (!alphaOnly) return false;

  // Single character letters (e.g. grade letters "w", "i", "a", "b") are never gibberish.
  if (alphaOnly.length === 1) return false;

  // 3+ identical consecutive letters (e.g. "zzzzzz", "aaaaaa", "xxxxxx") after smalltalk misses.
  if (REPEAT_CHAR_3_RE.test(alphaOnly)) return true;

  // Vowel-less 3-char keyboard row slice (e.g. "jkl", "fgh", "zxc").
  if (VOWELLESS_SHORT_MASH.has(alphaOnly)) return true;

  // Entire token (>= 4 chars) is a contiguous slice of a QWERTY row or reversed row.
  if (alphaOnly.length >= 4) {
    for (const row of KEYBOARD_ROWS) {
      if (row.includes(alphaOnly)) return true;
    }
  }

  // 5+ consecutive consonants (excluding y), e.g. "bcdfg", "sdfghj", "xkjzvq".
  if (CONSONANT_RUN_5_RE.test(alphaOnly)) return true;

  // Repeated 2-3 char chunks 3+ times (e.g. "asdasdasd", "ababab").
  if (REPEATED_CHUNK_RE.test(alphaOnly)) return true;

  return false;
}

function classifySmallTalk(
  text: string,
  originalRaw: string,
  turnIndex?: number,
  forcedLang?: 'en' | 'bn'
): SmallTalkResult | null {
  const { rawLower, canon, phrase } = extractCanonicalTokens(text.replace(/[-]+/g, ' '));

  // 1. No letters and no digits: distinguish emoji_only vs punctuation-only gibberish.
  if (!HAS_LETTER_OR_DIGIT_RE.test(text)) {
    if (HAS_EMOJI_OR_SYMBOL_RE.test(text)) {
      return buildResult('emoji_only', 'en', originalRaw, turnIndex);
    }
    return buildResult('gibberish', 'en', originalRaw, turnIndex);
  }

  if (canon.length === 0) {
    return null;
  }

  const lang = forcedLang ?? detectSmallTalkLang(canon);
  const coreTokens = stripHonorifics(canon);
  const corePhrase = coreTokens.join(' ');
  const fullPhrase = phrase;
  const hasQuestionMark = text.includes('?');

  // Check exact multi-word / single-word conversational categories (order matters: specific -> general).
  const checkPhrase = (set: ReadonlySet<string>): boolean =>
    set.has(fullPhrase) || (corePhrase.length > 0 && set.has(corePhrase));

  if (corePhrase === 'all good' && hasQuestionMark) {
    return buildResult('how_are_you', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(WHO_MADE_YOU_PHRASES)) {
    return buildResult('who_made_you', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(WHO_ARE_YOU_PHRASES)) {
    return buildResult('who_are_you', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(WHAT_CAN_YOU_DO_PHRASES)) {
    return buildResult('what_can_you_do', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(HOW_ARE_YOU_PHRASES)) {
    return buildResult('how_are_you', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(HELP_MENU_PHRASES)) {
    return buildResult('help_menu', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(GOODBYE_PHRASES)) {
    return buildResult('goodbye', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(THANKS_PHRASES)) {
    return buildResult('thanks', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(GREETING_PHRASES)) {
    return buildResult('greeting', lang, originalRaw, turnIndex);
  }
  if (checkPhrase(ACK_PHRASES)) {
    return buildResult('ack', lang, originalRaw, turnIndex);
  }

  // Insult / profanity check (only when NO academic topic is present so frustrated real questions pass through).
  const asciiForTopic = text.toLowerCase().replace(NON_ASCII_WORD_RE, ' ');
  if (!ACADEMIC_TOPIC_RE.test(asciiForTopic)) {
    const hasInsultToken = canon.some((tok) => INSULT_TOKENS.has(tok));
    const hasInsultPhrase = INSULT_PHRASES.some((p) => fullPhrase.includes(p));
    if (hasInsultToken || hasInsultPhrase) {
      return buildResult('insult', lang, originalRaw, turnIndex);
    }
  }

  // Gibberish check: every raw token must match strict gibberish heuristics (never short protected terms).
  if (
    !ACADEMIC_TOPIC_RE.test(asciiForTopic) &&
    rawLower.length > 0 &&
    rawLower.every((tok) => isGibberishToken(tok))
  ) {
    return buildResult('gibberish', 'en', originalRaw, turnIndex);
  }

  return null;
}

export function handleSmallTalk(raw: string, turnIndex?: number): SmallTalkResult | SmallTalkPassThrough {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { matched: false, strippedQuery: '', hadLeadingGreeting: false };
  }

  // Hard safety guard: NEVER swallow course codes, 3+ digit sequences, emails, or prompt-injection phrases.
  const hasHardGuard =
    COURSE_CODE_RE.test(trimmed) ||
    DIGIT_SEQ_3_RE.test(trimmed) ||
    EMAIL_RE.test(trimmed) ||
    PROMPT_INJECTION_RE.test(trimmed);

  // Strip leading greeting/thanks/filler when a real question or secondary clause follows.
  const prefix = stripLeadingPrefix(trimmed);

  if (hasHardGuard) {
    return {
      matched: false,
      strippedQuery: prefix.hadLeadingGreeting ? prefix.strippedQuery : trimmed,
      hadLeadingGreeting: prefix.hadLeadingGreeting
    };
  }

  if (prefix.hadLeadingGreeting) {
    // First check if the FULL phrase is pure smalltalk (e.g., "thanks for the info", "thank you so much").
    const fullDirect = classifySmallTalk(trimmed, trimmed, turnIndex);
    if (fullDirect) {
      return fullDirect;
    }
    // Allow chained pure smalltalk (e.g., "Hi, kemon achen?" -> how_are_you, "accha bye" -> goodbye in bn).
    const secondary = classifySmallTalk(prefix.strippedQuery, trimmed, turnIndex);
    if (secondary) {
      if (prefix.prefixLang === 'bn' && secondary.lang === 'en') {
        return buildResult(secondary.category, 'bn', trimmed, turnIndex);
      }
      return secondary;
    }
    return {
      matched: false,
      strippedQuery: prefix.strippedQuery,
      hadLeadingGreeting: true
    };
  }

  const direct = classifySmallTalk(trimmed, trimmed, turnIndex);
  if (direct) {
    return direct;
  }

  return {
    matched: false,
    strippedQuery: trimmed,
    hadLeadingGreeting: false
  };
}
