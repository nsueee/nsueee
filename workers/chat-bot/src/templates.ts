// Phase 1: 12 typed preset-answer templates (English + polite "apni" Banglish).
// Pure TypeScript — no KV, no database, no network calls.

export type AnswerType =
  | 'fact'
  | 'procedure'
  | 'list'
  | 'eligibility'
  | 'calculation'
  | 'conflict'
  | 'not_available'
  | 'contact'
  | 'greeting'
  | 'out_of_scope'
  | 'privacy_refusal'
  | 'clarify';

export type Lang = 'en' | 'bn';

export type DateState = 'none' | 'past' | 'past_unconfirmed' | 'ongoing' | 'upcoming' | 'unconfirmed';

export interface DateWindow {
  /** YYYY-MM-DD (Asia/Dhaka) */
  startDate: string;
  /** YYYY-MM-DD (Asia/Dhaka), defaults to startDate for single-day milestones */
  endDate?: string;
  /** Human label printed in answers, e.g. "5-7 January 2027" */
  label: string;
  /** True only when verified on an official source (e.g. RDS / Registrar memo). */
  confirmed: boolean;
  /** Short note when unconfirmed or newly verified, e.g. "verified on RDS, 30 December 2026" */
  verificationNote?: string;
  /** What happened / happens on those dates */
  eventEn?: string;
  eventBn?: string;
}

export interface SourceMeta {
  label: string;
  url?: string;
  lastVerified: string; // YYYY-MM-DD
}

export interface BasePayload {
  source?: SourceMeta;
  dateWindow?: DateWindow;
  followUps?: string[];
}

export interface FactPayload extends BasePayload {
  type: 'fact';
  statementEn: string;
  statementBn: string;
  caveatEn?: string;
  caveatBn?: string;
}

export interface ProcedurePayload extends BasePayload {
  type: 'procedure';
  introEn: string;
  introBn: string;
  stepsEn: string[];
  stepsBn: string[];
  caveatEn?: string;
  caveatBn?: string;
}

export interface ListPayload extends BasePayload {
  type: 'list';
  introEn: string;
  introBn: string;
  itemsEn: string[];
  itemsBn: string[];
  caveatEn?: string;
  caveatBn?: string;
}

export interface EligibilityPayload extends BasePayload {
  type: 'eligibility';
  knownRuleEn: string;
  knownRuleBn: string;
  missingDetailsEn: string[];
  missingDetailsBn: string[];
  askEn: string;
  askBn: string;
}

export interface CalculationPayload extends BasePayload {
  type: 'calculation';
  summaryEn: string;
  summaryBn: string;
  linesEn: string[];
  linesBn: string[];
  totalEn?: string;
  totalBn?: string;
  caveatEn?: string;
  caveatBn?: string;
}

export interface ConflictVersion {
  sourceLabel: string;
  sourceUrl: string; // Required per version so every side links to its own source
  valueEn: string;
  valueBn: string;
}

export interface ConflictPayload extends BasePayload {
  type: 'conflict';
  topicEn: string;
  topicBn: string;
  /** Must contain >= 2 versions — never collapse conflicting facts into one settled claim. */
  versions: ConflictVersion[];
  confirmWithEn: string;
  confirmWithBn: string;
}

export interface NotAvailablePayload extends BasePayload {
  type: 'not_available';
  whatEn: string;
  whatBn: string;
  officeEn: string;
  officeBn: string;
  contactEmail?: string;
}

export interface ContactPayload extends BasePayload {
  type: 'contact';
  officeEn: string;
  officeBn: string;
  locationEn: string;
  locationBn: string;
  hoursEn: string;
  hoursBn: string;
  hoursNoteEn?: string;
  hoursNoteBn?: string;
  email?: string;
  extensions?: string;
}

export interface GreetingPayload extends BasePayload {
  type: 'greeting';
  messageEn: string;
  messageBn: string;
}

export interface OutOfScopePayload extends BasePayload {
  type: 'out_of_scope';
  reasonEn: string;
  reasonBn: string;
}

export interface PrivacyRefusalPayload extends BasePayload {
  type: 'privacy_refusal';
  detectedEn: string;
  detectedBn: string;
  safeAlternativeEn?: string;
  safeAlternativeBn?: string;
}

export interface ClarifyPayload extends BasePayload {
  type: 'clarify';
  questionEn: string;
  questionBn: string;
  optionsEn: string[];
  optionsBn: string[];
}

export type AnswerPayload =
  | FactPayload
  | ProcedurePayload
  | ListPayload
  | EligibilityPayload
  | CalculationPayload
  | ConflictPayload
  | NotAvailablePayload
  | ContactPayload
  | GreetingPayload
  | OutOfScopePayload
  | PrivacyRefusalPayload
  | ClarifyPayload;

export interface RenderedAnswer {
  type: AnswerType;
  lang: Lang;
  dateState: DateState;
  text: string;
  sourceLabel?: string;
  sourceUrl?: string;
  lastVerified?: string;
  followUps: string[];
}

/** Returns YYYY-MM-DD in Asia/Dhaka. */
export function getDhakaTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/**
 * Classifies a date window against today's Asia/Dhaka date.
 * Past dates are ALWAYS classified 'past' (never 'upcoming'), even if confirmed=true.
 */
export function resolveDateState(
  window: DateWindow | undefined,
  todayDhaka: string = getDhakaTodayIso()
): DateState {
  if (!window) return 'none';
  const start = window.startDate;
  const end = window.endDate || window.startDate;
  if (end < todayDhaka) {
    return window.confirmed ? 'past' : 'past_unconfirmed';
  }
  if (!window.confirmed) return 'unconfirmed';
  if (start <= todayDhaka && todayDhaka <= end) return 'ongoing';
  return 'upcoming';
}

function formatDateLine(window: DateWindow, state: DateState, lang: Lang): string {
  const note = window.verificationNote ? ` (${window.verificationNote})` : '';
  const eventEn = window.eventEn || 'This date window';
  const eventBn = window.eventBn || 'Ei tarikh';

  if (lang === 'en') {
    if (state === 'past') {
      return `Already ended: ${eventEn} ran ${window.label}${note}. This date has passed.`;
    }
    if (state === 'past_unconfirmed') {
      return `Date has passed (unconfirmed): ${eventEn} was listed as tentative for ${window.label}${note}. It is not confirmed whether it took place.`;
    }
    if (state === 'ongoing') {
      return `Happening now: ${eventEn} runs ${window.label}${note}.`;
    }
    if (state === 'upcoming') {
      return `Upcoming: ${eventEn} runs ${window.label}${note}.`;
    }
    if (state === 'unconfirmed') {
      return `Unconfirmed date: ${eventEn} — listed as ${window.label}${note}, not officially confirmed yet.`;
    }
    return '';
  }

  // Polite "apni" Banglish (Latin letters only, Bangla words only)
  if (state === 'past') {
    return `Shesh hoye geche: ${eventBn} chilo ${window.label}${note}. Ei tarikh par hoye geche.`;
  }
  if (state === 'past_unconfirmed') {
    return `Ei tarikh par hoye geche (nishchit na): ${eventBn} tentative hishebe ${window.label}${note} dekhano chilo. Eta hoyeche kina ta nishchit na.`;
  }
  if (state === 'ongoing') {
    return `Ekhon cholche: ${eventBn} cholche ${window.label}${note}.`;
  }
  if (state === 'upcoming') {
    return `Asche: ${eventBn} hobe ${window.label}${note}.`;
  }
  if (state === 'unconfirmed') {
    return `Nishchit na: ${eventBn} ${window.label}${note} hishebe dekhano ache, kintu official bhabe ekhono confirm hoyni.`;
  }
  return '';
}

function appendMetaLines(lines: string[], source: SourceMeta | undefined, lang: Lang): void {
  if (!source) return;
  const label = lang === 'en'
    ? `Source: ${source.label} (last verified ${source.lastVerified})`
    : `Source: ${source.label} (last verified ${source.lastVerified})`;
  lines.push(label);
  if (source.url) {
    lines.push(source.url);
  }
}

export function renderTemplate(
  payload: AnswerPayload,
  lang: Lang,
  todayDhaka: string = getDhakaTodayIso()
): RenderedAnswer {
  const dateState = resolveDateState(payload.dateWindow, todayDhaka);
  const lines: string[] = [];

  if (payload.dateWindow && dateState !== 'none') {
    lines.push(formatDateLine(payload.dateWindow, dateState, lang));
  }

  switch (payload.type) {
    case 'fact': {
      lines.push(lang === 'en' ? payload.statementEn : payload.statementBn);
      const cav = lang === 'en' ? payload.caveatEn : payload.caveatBn;
      if (cav) lines.push(cav);
      break;
    }

    case 'procedure': {
      lines.push(lang === 'en' ? payload.introEn : payload.introBn);
      const steps = lang === 'en' ? payload.stepsEn : payload.stepsBn;
      steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
      const cav = lang === 'en' ? payload.caveatEn : payload.caveatBn;
      if (cav) lines.push(cav);
      break;
    }

    case 'list': {
      lines.push(lang === 'en' ? payload.introEn : payload.introBn);
      const items = lang === 'en' ? payload.itemsEn : payload.itemsBn;
      items.forEach((item) => lines.push(`- ${item}`));
      const cav = lang === 'en' ? payload.caveatEn : payload.caveatBn;
      if (cav) lines.push(cav);
      break;
    }

    case 'eligibility': {
      lines.push(lang === 'en' ? payload.knownRuleEn : payload.knownRuleBn);
      const ask = lang === 'en' ? payload.askEn : payload.askBn;
      if (ask) {
        lines.push(ask);
      } else {
        const missing = lang === 'en' ? payload.missingDetailsEn : payload.missingDetailsBn;
        if (missing.length > 0) {
          lines.push(lang === 'en' ? 'To check your exact case, please share:' : 'Shothik uttor pete apni ei tottho din:');
          missing.forEach((m) => lines.push(`- ${m}`));
        }
      }
      break;
    }

    case 'calculation': {
      lines.push(lang === 'en' ? payload.summaryEn : payload.summaryBn);
      const calcLines = lang === 'en' ? payload.linesEn : payload.linesBn;
      calcLines.forEach((l) => lines.push(`- ${l}`));
      const total = lang === 'en' ? payload.totalEn : payload.totalBn;
      if (total) lines.push(total);
      const cav = lang === 'en' ? payload.caveatEn : payload.caveatBn;
      if (cav) lines.push(cav);
      break;
    }

    case 'conflict': {
      if (payload.versions.length < 2) {
        throw new Error('Conflict template requires at least 2 versions (never collapse to one settled answer).');
      }
      for (const v of payload.versions) {
        if (!v.sourceUrl || !v.sourceUrl.startsWith('https://')) {
          throw new Error(`Conflict version "${v.sourceLabel}" must include its own https:// sourceUrl.`);
        }
      }
      lines.push(
        lang === 'en'
          ? `Official pages disagree on ${payload.topicEn}:`
          : `${payload.topicBn} niye official page gulote alada tottho ache:`
      );
      for (const v of payload.versions) {
        lines.push(`- ${v.sourceLabel}: ${lang === 'en' ? v.valueEn : v.valueBn} (${v.sourceUrl})`);
      }
      lines.push(
        lang === 'en'
          ? `Please confirm before acting: ${payload.confirmWithEn}`
          : `Kono siddhanto neyar age confirm kore nin: ${payload.confirmWithBn}`
      );
      break;
    }

    case 'not_available': {
      lines.push(
        lang === 'en'
          ? `Not available in our verified notes yet: ${payload.whatEn}.`
          : `${payload.whatBn} ekhono prokash kora hoyni ba amader verified note e nei.`
      );
      const contactPart = payload.contactEmail
        ? `${lang === 'en' ? payload.officeEn : payload.officeBn} (${payload.contactEmail})`
        : lang === 'en'
          ? payload.officeEn
          : payload.officeBn;
      lines.push(
        lang === 'en'
          ? `Please contact ${contactPart}.`
          : `${contactPart} e jogajog korun.`
      );
      break;
    }

    case 'contact': {
      lines.push(lang === 'en' ? payload.officeEn : payload.officeBn);
      lines.push(`- ${lang === 'en' ? 'Location' : 'Sthan'}: ${lang === 'en' ? payload.locationEn : payload.locationBn}`);
      lines.push(`- ${lang === 'en' ? 'Hours' : 'Somoy'}: ${lang === 'en' ? payload.hoursEn : payload.hoursBn}`);
      const hNote = lang === 'en' ? payload.hoursNoteEn : payload.hoursNoteBn;
      if (hNote) lines.push(`- Note: ${hNote}`);
      if (payload.email) lines.push(`- Email: ${payload.email}`);
      if (payload.extensions) lines.push(`- PABX: ${payload.extensions}`);
      break;
    }

    case 'greeting': {
      lines.push(lang === 'en' ? payload.messageEn : payload.messageBn);
      break;
    }

    case 'out_of_scope': {
      lines.push(lang === 'en' ? payload.reasonEn : payload.reasonBn);
      break;
    }

    case 'privacy_refusal': {
      lines.push(
        lang === 'en'
          ? `Please do not share personal details here (${payload.detectedEn}). Messages pass through our Cloudflare Worker to Google's Gemini API, where Google may store or review messages on the free tier. I cannot look up student records.`
          : `Doya kore ekhane personal tottho diben na (${payload.detectedBn}). Message gulo amader Cloudflare Worker diye Google er Gemini API te jay, ar free tier e Google ei message gulo store ba review korte pare. Ami kono student record check korte pari na.`
      );
      const alt = lang === 'en' ? payload.safeAlternativeEn : payload.safeAlternativeBn;
      if (alt) lines.push(alt);
      break;
    }

    case 'clarify': {
      lines.push(lang === 'en' ? payload.questionEn : payload.questionBn);
      const opts = lang === 'en' ? payload.optionsEn : payload.optionsBn;
      if (opts.length > 0) {
        opts.forEach((o) => lines.push(`- ${o}`));
      }
      break;
    }
  }

  // Always omit source footer only on conversational/refusal types without a source
  appendMetaLines(lines, payload.source, lang);

  return {
    type: payload.type,
    lang,
    dateState,
    text: lines.join('\n'),
    sourceLabel: payload.source?.label,
    sourceUrl: payload.source?.url,
    lastVerified: payload.source?.lastVerified,
    followUps: payload.followUps || []
  };
}

/** Format BDT with international commas (e.g., 106,500 BDT). */
export function formatBdt(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} BDT`;
}

export interface TuitionCalcInput {
  credits: number;
  batchIdPrefix: number | null; // e.g. 261, 252, or null if unknown
  waiverPercent?: number; // 0..100, optional
}

const RATE_UP_TO_253_BDT = 6500;
const RATE_261_PLUS_BDT = 8000;
const FIXED_FEES_PER_SEM_BDT = 10500; // 3,000 + 3,000 + 2,000 + 2,500

/**
 * Deterministic tuition calculator computed strictly by code (never by an LLM).
 * Maintainer-verified (30 Dec 2026): up to batch 253 = 6,500 BDT/credit (253 is the last batch);
 * after batch 253 (ID #261+) = 8,000 BDT/credit.
 */
export function buildTuitionCalculationPayload(input: TuitionCalcInput): CalculationPayload | EligibilityPayload {
  const source: SourceMeta = {
    label: 'NSU Tuition & Fees (maintainer-verified batch cutoff, 30 December 2026)',
    url: 'https://www.northsouth.edu/tuition-fees/',
    lastVerified: '2026-12-30'
  };

  if (input.batchIdPrefix === null) {
    return {
      type: 'eligibility',
      knownRuleEn: 'Per-credit tuition is 6,500 BDT up to batch 253 (253 is the last batch at 6,500 BDT) and 8,000 BDT after batch 253 (ID #261 and onwards).',
      knownRuleBn: 'Per-credit tuition fee batch 253 porjonto 6,500 BDT (253 holo 6,500 BDT er shesh batch) ebong 253 er por (ID #261+) 8,000 BDT.',
      missingDetailsEn: ['Your 3-digit ID batch prefix (253 or earlier vs 261+)', 'Any active tuition waiver percentage (if applicable)'],
      missingDetailsBn: ['Apnar batch prefix (253 ba tar ager naki 261+)', 'Kono tuition waiver ache kina (koto percent)'],
      askEn: 'Is your batch prefix 253 or earlier, or 261 or later?',
      askBn: 'Apnar batch prefix ki 253 ba tar ager, naki 261 ba tar porer?',
      source
    };
  }

  if (input.batchIdPrefix > 253 && input.batchIdPrefix < 261) {
    return {
      type: 'eligibility',
      knownRuleEn: `Batch prefix ${input.batchIdPrefix} is between 253 and 261. Per-credit tuition is 6,500 BDT up to batch 253 (last batch at 6,500 BDT) and 8,000 BDT after batch 253 (ID #261+).`,
      knownRuleBn: `Batch prefix ${input.batchIdPrefix} ta 253 ar 261 er majhe. Per-credit tuition batch 253 porjonto 6,500 BDT ebong tar por (ID #261+) 8,000 BDT.`,
      missingDetailsEn: ['Your exact 3-digit Student ID batch prefix'],
      missingDetailsBn: ['Apnar exact 3-digit Student ID batch prefix'],
      askEn: 'Please confirm your exact 3-digit batch prefix on RDS.',
      askBn: 'RDS e apnar exact 3-digit batch prefix confirm korun.',
      source
    };
  }

  if (input.batchIdPrefix <= 253) {
    const waiver = Math.max(0, Math.min(100, input.waiverPercent ?? 0));
    const rawTuition = input.credits * RATE_UP_TO_253_BDT;
    const discount = (rawTuition * waiver) / 100;
    const payableTuition = rawTuition - discount;

    const linesEn = [
      `Tuition: ${input.credits} credits x 6,500 BDT = ${formatBdt(rawTuition)}`,
      ...(waiver > 0 ? [`Tuition waiver (${waiver}% on tuition only): -${formatBdt(discount)}`] : [])
    ];
    const linesBn = [
      `Tuition: ${input.credits} credit x 6,500 BDT = ${formatBdt(rawTuition)}`,
      ...(waiver > 0 ? [`Tuition waiver (${waiver}% shudhu tuition er upor): -${formatBdt(discount)}`] : [])
    ];

    return {
      type: 'calculation',
      summaryEn: `Estimated tuition-only bill for ${input.credits} credits (ID #${input.batchIdPrefix}, up to batch 253 rate):`,
      summaryBn: `${input.credits} credit er jonno estimated tuition fee (ID #${input.batchIdPrefix}, batch 253 porjonto rate):`,
      linesEn,
      linesBn,
      totalEn: `Estimated tuition subtotal: ${formatBdt(payableTuition)}`,
      totalBn: `Estimated tuition subtotal: ${formatBdt(payableTuition)}`,
      caveatEn: 'Batch 253 is the last batch paying 6,500 BDT/credit (verified by maintainer, 30 December 2026). Fixed semester fees for pre-261 batches are not separately listed here, so verify your final bill on RDS.',
      caveatBn: 'Batch 253 holo 6,500 BDT/credit er shesh batch (maintainer verify korechen, 30 December 2026). Pre-261 batch er fixed semester fee alada bhabe ekhane nei, tai final bill RDS e check korun.',
      source
    };
  }

  const waiver = Math.max(0, Math.min(100, input.waiverPercent ?? 0));
  const rawTuition = input.credits * RATE_261_PLUS_BDT;
  const discount = (rawTuition * waiver) / 100;
  const payableTuition = rawTuition - discount;
  const total = payableTuition + FIXED_FEES_PER_SEM_BDT;

  const linesEn = [
    `Tuition: ${input.credits} credits x 8,000 BDT = ${formatBdt(rawTuition)}`,
    ...(waiver > 0 ? [`Tuition waiver (${waiver}% on tuition only): -${formatBdt(discount)}`] : []),
    `Fixed semester fees (computer lab 3,000 + activity 3,000 + library 2,000 + science lab 2,500): ${formatBdt(FIXED_FEES_PER_SEM_BDT)}`
  ];
  const linesBn = [
    `Tuition: ${input.credits} credit x 8,000 BDT = ${formatBdt(rawTuition)}`,
    ...(waiver > 0 ? [`Tuition waiver (${waiver}% shudhu tuition er upor): -${formatBdt(discount)}`] : []),
    `Fixed semester fee (computer lab 3,000 + activity 3,000 + library 2,000 + science lab 2,500): ${formatBdt(FIXED_FEES_PER_SEM_BDT)}`
  ];

  return {
    type: 'calculation',
    summaryEn: `Estimated semester bill for ${input.credits} credits (ID #${input.batchIdPrefix}, post-253 / 261+ rate):`,
    summaryBn: `${input.credits} credit er jonno estimated semester fee (ID #${input.batchIdPrefix}, batch 253 er por / 261+ rate):`,
    linesEn,
    linesBn,
    totalEn: `Estimated total: ${formatBdt(total)}`,
    totalBn: `Estimated mot: ${formatBdt(total)}`,
    caveatEn: 'Excludes admission-time fees, retake rules, late fees, and WoFF fee exemptions. Verify your final bill on RDS.',
    caveatBn: 'Ete admission-time fee, late fee ba WoFF exemption dhora nei. Final bill RDS e check korun.',
    source
  };
}

/**
 * Mandatory conflict payloads (always use the 'conflict' template with a source link per version).
 * Never collapse retake, external credit transfer, or EEE 498 / 498R credits into one settled rule.
 */
export const CONFLICT_PAYLOADS: Record<'retake' | 'external_transfer' | 'eee_498_credits' | 'english_hold', ConflictPayload> = {
  retake: {
    type: 'conflict',
    topicEn: 'course retake eligibility and maximum attempts',
    topicBn: 'course retake niyom ebong koybar retake kora jay',
    versions: [
      {
        sourceLabel: 'Central NSU Academic Policy (19 July 2026)',
        sourceUrl: 'https://www.northsouth.edu/newassets/images/Registrs%20Office/updated-19-07-2026-academic-information-and-policies.pdf',
        valueEn: 'B or lower only, up to 3 times (4th attempt requires Vice-Chancellor approval).',
        valueBn: 'Shudhu B ba tar nicher grade hole retake kora jay, maximum 3 bar (4th bar e Vice-Chancellor approval lage).'
      },
      {
        sourceLabel: 'NSU Grading Policy webpage',
        sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html',
        valueEn: 'Matches central NSU policy (best grade counts in CGPA; all grades appear on transcript).',
        valueBn: 'Central NSU policy er sathe mile (CGPA te best grade count hoy; transcript e shob grade thake).'
      },
      {
        sourceLabel: 'ECE Undergraduate Policies webpage (undated)',
        sourceUrl: 'https://ece.northsouth.edu/undergraduate/academics/policies/',
        valueEn: 'Any grade ("irrespective of their earned grade"), maximum 1 time.',
        valueBn: 'Je kono grade e ("irrespective of their earned grade"), maximum 1 bar.'
      }
    ],
    confirmWithEn: 'ECE Advising (ece@northsouth.edu, SAC 9th Floor) or check RDS before registering.',
    confirmWithBn: 'Register korar age ECE Advising (ece@northsouth.edu, SAC 9th Floor) ba RDS e check korun.'
  },
  external_transfer: {
    type: 'conflict',
    topicEn: 'external credit transfer limits and minimum grades',
    topicBn: 'onno university theke credit transfer limit ar minimum grade',
    versions: [
      {
        sourceLabel: 'Central NSU Academic Policy (19 July 2026)',
        sourceUrl: 'https://www.northsouth.edu/newassets/images/Registrs%20Office/updated-19-07-2026-academic-information-and-policies.pdf',
        valueEn: 'Up to 50% of credits earned at previous institutions; general minimum grade C or above.',
        valueBn: 'Ager university te earned credit er maximum 50%; general minimum grade C ba tar upor.'
      },
      {
        sourceLabel: 'ECE External Transfer webpage (undated)',
        sourceUrl: 'https://ece.northsouth.edu/undergraduate/admission/transfer-students/external-transfer/',
        valueEn: 'Flat maximum 60 semester credit hours; tiered minimum grades (National Public: B; Top-10/BAETE Private: A-; Accredited International: B; ABET: C).',
        valueBn: 'Flat maximum 60 credit; university type onujayi alada minimum grade (National Public: B; Top-10/BAETE Private: A-; Accredited International: B; ABET: C).'
      }
    ],
    confirmWithEn: 'ECE Program Office / Equivalence Committee (ece@northsouth.edu, SAC 9th Floor).',
    confirmWithBn: 'ECE Program Office / Equivalence Committee (ece@northsouth.edu, SAC 9th Floor).'
  },
  eee_498_credits: {
    type: 'conflict',
    topicEn: 'EEE 498 / 498R internship credit requirement and credit value',
    topicBn: 'EEE 498 / 498R internship er credit requirement ar course credit',
    versions: [
      {
        sourceLabel: 'ECE Internship (498R) Guideline',
        sourceUrl: 'https://ece.northsouth.edu/internship/',
        valueEn: 'Requires at least 110 completed credits.',
        valueBn: 'Kompokhe 110 completed credit proyojon.'
      },
      {
        sourceLabel: 'Central NSU Academic Policy (19 July 2026)',
        sourceUrl: 'https://www.northsouth.edu/newassets/images/Registrs%20Office/updated-19-07-2026-academic-information-and-policies.pdf',
        valueEn: 'States a general minimum of 100 credits.',
        valueBn: 'General minimum 100 credit bola ache.'
      },
      {
        sourceLabel: 'ECE BS-EEE program page (course listing)',
        sourceUrl: 'https://ece.northsouth.edu/undergraduate/academics/programs/bs-eee/',
        valueEn: 'Some course listings show 80 completed credits, and list EEE 498 as non-credit (0 credits).',
        valueBn: 'Kichu course listing e 80 completed credit ebong non-credit (0 credit) dekhano ache.'
      },
      {
        sourceLabel: 'NSU Offered Courses sheet (10 Sep 2025; semester code 253 / Fall 2025, filename uses "252")',
        sourceUrl: 'https://www.northsouth.edu/newassets/images/IT/252-offered-courses-list-100925.pdf',
        valueEn: 'Lists EEE 498R as 1.0 credit.',
        valueBn: 'EEE 498R ke 1.0 credit hishebe dekhano ache.'
      }
    ],
    confirmWithEn: 'ECE Advising (ece@northsouth.edu, SAC 9th Floor) or check active RDS listing before applying.',
    confirmWithBn: 'Apply korar age ECE Advising (ece@northsouth.edu, SAC 9th Floor) ba RDS e check korun.'
  },
  english_hold: {
    type: 'conflict',
    topicEn: 'the English completion deadline / registration-hold semester for BS-EEE',
    topicBn: 'BS-EEE te English course sesh korar deadline / registration hold semester',
    versions: [
      {
        sourceLabel: 'Central NSU Academic Policy (19 July 2026)',
        sourceUrl: 'https://www.northsouth.edu/newassets/images/Registrs%20Office/updated-19-07-2026-academic-information-and-policies.pdf',
        valueEn: 'Prints a generic university clause stating students must pass ENG 105 by their 4th term after admission.',
        valueBn: 'Generic university clause e lekha admission er por 4th term er moddhe ENG 105 pass korte hobe.'
      },
      {
        sourceLabel: 'ECE Undergraduate Policies webpage (undated)',
        sourceUrl: 'https://ece.northsouth.edu/undergraduate/academics/policies/',
        valueEn: 'States ECE students must fulfill their English requirement by the 5th semester after admission or face a registration hold on other courses.',
        valueBn: 'Lekha ache admission er por 5th semester er moddhe English requirement sesh na korle onno course e registration hold lagbe.'
      }
    ],
    confirmWithEn: 'ECE Advising (ece@northsouth.edu, SAC 9th Floor) since BS-EEE follows ENG 102 -> ENG 103 -> ENG 111 rather than ENG 105.',
    confirmWithBn: 'ECE Advising (ece@northsouth.edu, SAC 9th Floor), karon BS-EEE te ENG 105 er bodole ENG 102 -> ENG 103 -> ENG 111 thake.'
  }
};

/**
 * Forces retake, external credit transfer, and EEE 498 / 498R credit/eligibility queries
 * (in English or Banglish) to ALWAYS route to the 'conflict' template.
 */
export function resolveMandatoryConflict(query: string): ConflictPayload | null {
  const q = query.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. Retake rules / eligibility / attempts (EN + Banglish) — exclude pure fee/discount/waiver queries
  const isRetakeQuery = /\b(retake|retak|re take|repeat(?:ing)?\s+(?:a\s+)?course|course\s+repeat|improve\s+(?:my\s+)?grade|grade\s+improve|retake\s+(?:dite|kora|newa|niyom|policy|rule|koybar|koy\s+bar)|koy\s*bar\s+retake)\b/i.test(q);
  const isFeeDiscountOnly =
    /\b(fee|fees|discount|tuition|cost|waiver|scholarship|taka)\b/i.test(q) &&
    !/\b(b\+|b-|b\s+paile|times?|koybar|koy\s+bar|eligib\w*|allow\w*|max(?:imum)?|limit|policy|rule|niyom|ekbar|tinbar|how\s+many)\b/i.test(q);
  if (isRetakeQuery && !isFeeDiscountOnly) {
    return CONFLICT_PAYLOADS.retake;
  }

  // 2. External credit transfer (never trap internal CSE/ETE -> EEE major changes)
  const isInternalOnly =
    /\b(internal\s+transfer|major\s+change|change\s+of\s+major|department\s+change|dept\s+change|cse\s+ba\s+ete|ete\s+theke|bba\s+to\s+eee|eco(?:nomics)?\s+to\s+eee)\b/i.test(q) &&
    !/\b(credit\s+tran?sfer|external\s+tran?sfer|onno\s+(?:private|public)?\s*(?:university|varsity)|other\s+university|another\s+university)\b/i.test(q);
  if (
    !isInternalOnly &&
    /\b(credit\s+tran?sfer|external\s+tran?sfer|tran?sfer\s+credits?|credits?\s+(?:can\s+(?:i|we|you)\s+|can\s+)?tran?sfer|onno\s+(?:private|public)?\s*(?:university|varsity)|(?:another|other|different)\s+university.*tran?sfer|tran?sfer\s+from\s+(?:another|other|a\s+different)\s+university)\b/i.test(q)
  ) {
    return CONFLICT_PAYLOADS.external_transfer;
  }

  // 3. EEE 498 / 498R internship credit requirement or info (EN + Banglish)
  // Do NOT hijack pure CGPA/GPA queries ("498R minimum cgpa requirement") or concurrent/form queries!
  const mentions498 = /\b(498r?|intern(?:ship|shp)?|intership|co op|coop)\b/i.test(q);
  const mentionsCgpaOnly = /\b(cgpa|gpa)\b/i.test(q) && !/\b(credits?|koy\s*credit|koto\s*credit|0 credit|1 credit|non credit)\b/i.test(q);
  const mentionsOther498Topic = /\b(concurrent|alongside|same\s+time|chola\s*kalin|theory\s+course|forms?|templates?|templats?)\b/i.test(q);
  const mentionsCreditOrElig = /\b(credits?|koy\s*credit|koto\s*credit|koy\s+cr|koto\s+cr|eligib\w*|minimum|min|lagbe|0 credit|1 credit|non credit|how many|info|about)\b/i.test(q);
  if (mentions498 && mentionsCreditOrElig && !mentionsCgpaOnly && !mentionsOther498Topic) {
    return CONFLICT_PAYLOADS.eee_498_credits;
  }

  // 4. English completion deadline / registration hold semester (EN + Banglish)
  const mentionsEnglish = /\b(english|eng\s*105|eng\s*102|eng\s*103|eng\s*111)\b/i.test(q);
  const mentionsHoldDeadline = /\b(hold|lock|block|deadline|4th\s*term|5th\s*semester|by\s+which\s+semester|kon\s+semester|sesh\s+na\s+korle|sesh\s+korte\s+hoy|baki\s+thakle)\b/i.test(q);
  if (mentionsEnglish && mentionsHoldDeadline) {
    return CONFLICT_PAYLOADS.english_hold;
  }

  return null;
}
