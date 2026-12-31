// General third-person follow-up resolver ("he/him/his/she/her/uni/onar/...").
// Resolves pronouns to the LAST person mentioned in chat history:
// - creator (Md. Mahathir Jaman Neloy) -> short Gen Z verified details (never private info)
// - NSU faculty member -> verified directory details (designation, dept, initial, status, card)
// - no person in history -> politely ask who they mean (NEVER suggest the ECE Chair)
// Pure TypeScript, zero external dependencies, zero Gemini calls.

import {
  isCreatorHistoryText,
  matchCreatorQuery,
  pickCreatorFollowUpReply,
  type CreatorFollowUpKind,
  type CreatorLang
} from './creator.ts';
import { buildFacultyFollowUpAnswer, findFacultyMemberInText } from './faculty.ts';
import type { FacultyMember } from './faculty-data.ts';
import type { ChatHistoryTurn } from './normalize.ts';
import type { Lang } from './templates.ts';

export type ResolvedPerson =
  | { kind: 'creator' }
  | { kind: 'faculty'; member: FacultyMember };

export type PersonFollowUpMatch = {
  matched: true;
  target: 'creator' | 'faculty' | 'no_person';
  matchedId: string;
  lang: Lang;
  reply: string;
  sourceLabel?: string;
  sourceUrl?: string;
  lastVerified?: string;
  followUps: string[];
};

const BENGALI_SCRIPT_RE = /[\u0980-\u09FF]/;
const COURSE_CODE_RE =
  /\b(?:EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT|PAD|INB|CEG)\s*[-_]?\s*\d{3}[A-Z]?\b/i;

// Strong third-person singular human pronouns (English + Banglish + Bengali script).
// Negative lookahead on "his" prevents matching History course codes ("HIS 101", "HIS103").
const STRONG_PRONOUN_RE =
  /(?:^|[\s,.;:!?()'"-])(?:he|him|himself|he's|hes|she|her|hers|herself|she's|shes|his(?!\s*-?\s*\d{3}\b)|uni|onar|unar|onr|onake|unake|tini|tar|take)(?=$|[\s,.;:!?()'"-])/i;

const BN_PRONOUN_RE =
  /(?:^|[\s,.;:!?()'"-])(?:উনি|ওনার|উনার|ওনাকে|উনাকে|তিনি|তাঁর|তার|তাঁকে|তাকে|ওর|ওকে)(?=$|[\s,.;:!?()'"-])/;

// Ambiguous Banglish pronouns ("or", "oke") only count when paired with person/detail words.
const AMBIGUOUS_BN_PRONOUN_RE = /\b(?:or|oke)\b/i;

const BANGLISH_CUE_RE =
  /\b(?:uni|onar|unar|onr|onake|unake|tini|tar|take|somporke|shomporke|bepare|niye|bolo|bolen|bolte|dao|din|den|ki|ke|kake|koi|kothay|kothai|podobi|porichoy|bistaro|bistarito|kaj|poren|pore|kore|korche|koren|jane|janen|pare|paren|agroh|agroho|skill|naam|nam|na|ache|achen|achhen|naki|holo|hocche|jante|chai|bujhi|eta|oi|kichu|ektu)\b/i;

// Person-reference / bio / role / skill / faculty-field / private-detail cues.
const PERSON_DETAIL_INTENT_RE =
  /\b(?:details?|detail|info|information|bio|biography|profile|background|intro|introduction|about|more|summary|lore|facts?|overview|describe|tell\s+(?:me\s+)?(?:more|about)|explain|who\s+is|who's|whos|what\s+about|how\s+about|somporke|shomporke|bepare|porichoy|bistaro|bistarito|kichu\s+bolo|ektu\s+bolo|skills?|skillset|tech\s*stack|stack|tools?|software|languages?|programming|coding|hardware|frameworks?|experience|projects?|know|knows|use|uses|work|works|working|doing|do|does|study|studying|studies|major|dept|department|club|volunteer|volunteering|ieee|acm|role|activities|activity|hobby|hobbies|interest|interests|interested|passion|robotics|robot|designation|rank|position|title|podobi|post|status|initial|initials|short\s+form|full\s+name|name|naam|nam|chair|chairman|chairperson|dean|coordinator|leave|chuti|chutite|adjunct|part\s*time|full\s*time|regular|permanent|active|faculty|teacher|student|batch|joined|join|since|when\s+did|where\s+does|where\s+is|kaj|poren|pore|kore|korche|koren|jane|janen|pare|paren|agroho|phone|mobile|cell|number|contact|email|mail|address|birthday|bday|birth\s*date|dob|age|student\s*id|id|password|nid|gf|girlfriend|private|personal)\b/i;

const BN_DETAIL_INTENT_RE =
  /(?:সম্পর্কে|পরিচয়|পরিচিতি|বিস্তারিত|বলো|বলুন|জানো|জানেন|কে|কি|কী|কাজ|পদবি|স্কিল|পড়ে|পড়েন|করে|করেন|কোন|ডিপার্টমেন্ট|ইনিশিয়াল|নাম|ফোন|ইমেইল|জন্মদিন|বয়স|আইডি|ঠিকানা)/;

// Non-person academic policy queries containing "he/she/his" (e.g., "can he retake a B+?").
const ACADEMIC_POLICY_GUARD_RE =
  /\b(?:retake|repeat|probation|waiver|scholarship|tuition|fee|fees|refund|withdraw|drop|cgpa|gpa|credit\s+transfer|convocation|clearance|transcript|proxy|cheating|smoking|plagiarism|midterm|final\s+exam|advising|registration|phase\s*[123])\b/i;

const PM_EXCLUSION_RE =
  /\b(?:mohamad|mohammad|muhammad|mohamed|muhamad|mohammed|muhammed|malaysia|malaysian|prime\s+minister|former\s+pm|ex\s+pm|tun\s+mahathir|dr\s+mahathir)\b/i;

const CREATOR_PRIVATE_RE =
  /\b(?:phone|mobile|cell|number|email|mail|address|birthday|bday|birth\s*date|dob|age|student\s*id|\bid\b|password|nid|gf|girlfriend|personal\s+(?:info|details?|data)|private\s+(?:info|details?|data)|home\s+address|roll)\b|ফোন|ইমেইল|জন্মদিন|বয়স|আইডি|ঠিকানা/i;

const CREATOR_SKILLS_RE =
  /\b(?:skills?|skillset|tech\s*stack|stack|tools?|software|languages?|programming|coding|hardware|frameworks?|matlab|easyeda|multisim|esp32|stm32|arduino|python|robotics|robot|interests?|interested|hobbies?|hobby|passion|what\s+(?:can|does)\s+(?:he|she)\s+know|what\s+does\s+(?:he|she)\s+use|jane|janen|pare|paren|agroho)\b|স্কিল|রোবটিক্স/i;

const CREATOR_ACTIVITY_RE =
  /\b(?:what\s+does\s+(?:he|she)\s+(?:do|study)|what\s+is\s+(?:he|she)\s+(?:doing|studying)|what'?s\s+(?:he|she)\s+(?:doing|studying)|where\s+does\s+(?:he|she)\s+study|major|dept|department|club|volunteer|volunteering|ieee|activities|activity|role|work|works|joined|join|since|when\s+did|student|batch|kaj|poren|pore|kore|korche|koren)\b|কাজ|পড়ে|পড়েন/i;

const NO_PERSON_REPLIES: Record<Lang, readonly string[]> = {
  en: [
    'Who do you mean? 🤔 Drop a name, a faculty initial, or ask about my creator first!',
    'Not sure who you’re asking about 👀 Mention a faculty member’s name/initial or my creator, and I got you.'
  ],
  bn: [
    'Kake bujhachhen clear na 🤔 Kono naam ba faculty initial likhun, ba age amar creator er kotha jiggesh korun!',
    'Kon manusher kotha bolchen bujhte parlam na 👀 Naam, faculty initial, ba amar creator er kotha likhle ami help korte parbo.'
  ]
};

export function hasThirdPersonPronoun(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  if (BN_PRONOUN_RE.test(raw)) return true;
  if (COURSE_CODE_RE.test(raw)) {
    const withoutCodes = raw.replace(new RegExp(COURSE_CODE_RE.source, 'gi'), ' ');
    if (STRONG_PRONOUN_RE.test(withoutCodes)) return true;
    return AMBIGUOUS_BN_PRONOUN_RE.test(withoutCodes) && PERSON_DETAIL_INTENT_RE.test(withoutCodes);
  }
  if (STRONG_PRONOUN_RE.test(raw)) return true;
  if (AMBIGUOUS_BN_PRONOUN_RE.test(raw) && PERSON_DETAIL_INTENT_RE.test(raw)) return true;
  return false;
}

function detectFollowUpLang(raw: string, baseIsBanglish: boolean): Lang {
  if (baseIsBanglish || BENGALI_SCRIPT_RE.test(raw) || BN_PRONOUN_RE.test(raw)) return 'bn';
  const cleaned = raw.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, ' ');
  if (BANGLISH_CUE_RE.test(cleaned)) return 'bn';
  return 'en';
}

function classifyCreatorFollowUpKind(raw: string): CreatorFollowUpKind {
  // Check private questions first so "his phone" / "his id" never leaks anything.
  if (CREATOR_PRIVATE_RE.test(raw)) return 'private';
  if (CREATOR_SKILLS_RE.test(raw) && !/\b(?:details?|detail|bio|profile|background|about|somporke|shomporke|porichoy|who\s+is)\b/i.test(raw)) {
    return 'skills';
  }
  if (CREATOR_ACTIVITY_RE.test(raw) && !/\b(?:details?|detail|bio|profile|background|somporke|shomporke|porichoy|skills?|tech\s*stack)\b/i.test(raw)) {
    return 'activity';
  }
  return 'details';
}

export function isPersonFollowUpQuery(
  raw: string,
  baseIsBanglish: boolean = false
): { matched: true; lang: Lang } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 140) return null;
  if (PM_EXCLUSION_RE.test(trimmed)) return null;
  if (COURSE_CODE_RE.test(trimmed)) return null;

  // Must reference a third-person singular pronoun ("he/him/his/she/her/uni/onar/...").
  if (!hasThirdPersonPronoun(trimmed)) return null;

  // Do not hijack generic academic policy questions that happen to use "he/she/his".
  if (ACADEMIC_POLICY_GUARD_RE.test(trimmed)) return null;

  const words = trimmed
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  // Accept if it asks any person-detail/role/skill/field/private intent, OR is a short pronoun question (e.g. "who he?", "uni ke?").
  const hasIntent =
    PERSON_DETAIL_INTENT_RE.test(trimmed) ||
    BN_DETAIL_INTENT_RE.test(trimmed) ||
    words.length <= 4;
  if (!hasIntent) return null;

  // Avoid matching a bare unrelated short sentence containing "or" (handled by hasThirdPersonPronoun).
  return {
    matched: true,
    lang: detectFollowUpLang(trimmed, baseIsBanglish)
  };
}

export function resolveLastPersonInHistory(history: ChatHistoryTurn[]): ResolvedPerson | null {
  if (!Array.isArray(history) || history.length === 0) return null;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const turn = history[i];
    if (!turn || typeof turn.text !== 'string') continue;
    const text = turn.text.trim();
    if (!text) continue;

    // Never resolve back to a "who do you mean?" clarification turn.
    if (
      turn.role === 'model' &&
      (NO_PERSON_REPLIES.en.includes(text) || NO_PERSON_REPLIES.bn.includes(text))
    ) {
      continue;
    }

    if (turn.role === 'model') {
      if (isCreatorHistoryText(text)) return { kind: 'creator' };
      const faculty = findFacultyMemberInText(text, 'model');
      if (faculty) return { kind: 'faculty', member: faculty };
      continue;
    }

    // User turn
    if (matchCreatorQuery(text) || isCreatorHistoryText(text)) return { kind: 'creator' };
    const faculty = findFacultyMemberInText(text, 'user');
    if (faculty) return { kind: 'faculty', member: faculty };
  }

  return null;
}

export function matchPersonFollowUp(
  raw: string,
  history: ChatHistoryTurn[],
  baseIsBanglish: boolean = false
): PersonFollowUpMatch | null {
  const probe = isPersonFollowUpQuery(raw, baseIsBanglish);
  if (!probe) return null;

  const lang = probe.lang;
  const lastPerson = resolveLastPersonInHistory(history);

  if (lastPerson?.kind === 'creator') {
    const kind = classifyCreatorFollowUpKind(raw);
    const picked = pickCreatorFollowUpReply(kind, lang as CreatorLang);
    return {
      matched: true,
      target: 'creator',
      matchedId: `creator:followup:${kind}`,
      lang,
      reply: picked.reply,
      followUps: []
    };
  }

  if (lastPerson?.kind === 'faculty') {
    const hit = buildFacultyFollowUpAnswer(lastPerson.member, raw, lang);
    return {
      matched: true,
      target: 'faculty',
      matchedId: hit.matchedId,
      lang: hit.lang,
      reply: hit.rendered.text,
      sourceLabel: hit.rendered.sourceLabel,
      sourceUrl: hit.rendered.sourceUrl,
      lastVerified: hit.rendered.lastVerified,
      followUps: []
    };
  }

  // No person in chat history -> ask who they mean, and NEVER suggest the ECE Chair.
  const pool = NO_PERSON_REPLIES[lang];
  const reply = pool[Math.floor(Math.random() * pool.length)];
  return {
    matched: true,
    target: 'no_person',
    matchedId: 'followup:no_person',
    lang,
    reply,
    followUps: []
  };
}
