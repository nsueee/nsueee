// Situational English & Banglish local matcher + multi-turn follow-up resolver.
// Every fact here is strictly verified against workers/chat-bot/knowledge/ and src/data/grading-policy.json.
// Unverified claims (e.g. P1/P2/P3 undertaking colors, parent meeting mandates, 80% course exclusion rule,
// exact waiver % tier cutoffs for CGPA 3.50, or general I-grade clearance days) are intentionally NOT stated.

import type { ChatHistoryTurn, NormalizedQuery } from './normalize.ts';

export type SituationalTopic =
  | 'probation'
  | 'dismissal'
  | 'retake_f'
  | 'course_drop'
  | 'semester_drop'
  | 'waiver'
  | 'i_grade'
  | 'attendance'
  | 'credit_limit'
  | 'advising_hold'
  | 'tuition_payment'
  | 'course_exclusion'
  | 'academic_honesty';

export interface SituationalMatch {
  id: string;
  topic: SituationalTopic;
  lang: 'en' | 'bn';
  reply: string;
  usedHistory: boolean;
  sourceLabel: string;
  sourceUrl: string;
}

const URLS = {
  grading: 'https://www.northsouth.edu/academic/grading-policy.html',
  tuition: 'https://www.northsouth.edu/tuition-fees/',
  fao: 'https://www.northsouth.edu/resources/fao.html',
  admissions: 'https://admissions.northsouth.edu/',
  ecePolicies: 'https://ece.northsouth.edu/undergraduate/academics/policies/',
  forms: 'https://ece.northsouth.edu/resources/forms_templates/',
  calendar: 'https://www.northsouth.edu/academic/academic-calendar/',
  registrar: 'https://www.northsouth.edu/registrars-office/',
  controller: 'https://www.northsouth.edu/controller-office/'
} as const;

const PERSONAL_DILEMMA_RE =
  /\b(?:amar\s+cgpa\s+\d\.\d+|my\s+cgpa\s+(?:is\s+|was\s+)?\d\.\d+|what\s+should\s+i\s+plan|ki\s+plan\s+korbo|failed\s+two\s+courses|duita\s+course\s+e?\s*fail|drop\s+dibo\s+naki\s+retake|retake\s+nibo\s+naki\s+drop|drop\s+or\s+retake|retake\s+or\s+drop|waiver\s+might\s+get\s+cancelled|ekhon\s+ki\s+semester\s+drop|easiest\s+(?:trail|elective)|which\s+trail\b.*\beasiest\b|should\s+i\s+choose\b.*\btrail\b|best\s+trail\s+for\s+me|calculate\s+my\s+cgpa|amar\s+cgpa\s+calculate|current\s+uga\s+salary|uga\s+salary|ga\s+salary|remuneration\s+for\s+(?:spring|summer|fall)\s+202\d)\b/i;

export function isPersonalMultiConditionDilemma(raw: string, q: NormalizedQuery): boolean {
  const isPhaseComparison =
    /\bphase\s*1\b/i.test(raw) &&
    /\bphase\s*2\b/i.test(raw) &&
    /\b(?:parthokko|tofat|difference|diff)\b/i.test(raw);
  if (q.isMultiQuestion && !isPhaseComparison) return true;
  if (PERSONAL_DILEMMA_RE.test(raw)) return true;
  // Course code combined with personal numeric CGPA (e.g. "CGPA 1.85 ar EEE 141 e F ashche...")
  if (q.courseCodes.length > 0 && /\b\d\.\d{1,2}\b/.test(raw) && /\b(?:amar|my|ekhon|should|plan|naki)\b/i.test(raw)) {
    return true;
  }
  // Combining 2+ distinct decision topics with a personal planning cue
  const hasFail = /\b(?:f\s+ash|f\s+pai|f\s+pel|fail(?:ed)?)\b/i.test(raw);
  const hasDrop = /\b(?:semester\s+drop|course\s+drop|drop\s+dibo)\b/i.test(raw);
  const hasRetake = /\b(?:retake|repeat)\b/i.test(raw);
  const hasWaiver = /\b(?:waiver|scholarship)\b/i.test(raw);
  const topicCount = [hasFail, hasDrop, hasRetake, hasWaiver].filter(Boolean).length;
  if (topicCount >= 2 && /\b(?:amar|my|ekhon|should\s+i|naki|plan|might)\b/i.test(raw)) {
    return true;
  }
  return false;
}

function detectTopicFromHistory(history: ChatHistoryTurn[]): SituationalTopic | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (!turn || !turn.text) continue;
    const t = turn.text.toLowerCase();
    if (/\b(?:probation|exclusion|dismissal|below\s+2\.00|2\.00\s+er\s+niche|2\s+er\s+niche)\b/.test(t)) return 'probation';
    if (/\b(?:retake|f\s+grade|fail\s+a?\s*course|f\s+ashle|f\s+paile|f\s+pele)\b/.test(t)) return 'retake_f';
    if (/\b(?:course\s+drop|drop\s+a\s+course|course\s+charle|course\s+bad\s+dile|w\s+grade|w\s+ashle)\b/.test(t)) return 'course_drop';
    if (/\b(?:semester\s+drop|term\s+withdrawal|withdraw\s+from\s+a\s+term|semester\s+charle|stop\s+going\s+to\s+classes)\b/.test(t)) return 'semester_drop';
    if (/\b(?:waiver|scholarship|financial\s+aid|sibling|woff)\b/.test(t)) return 'waiver';
    if (/\b(?:i\s+grade|incomplete\s+grade|incomplete\s+\(i\))\b/.test(t)) return 'i_grade';
    if (/\b(?:3\s+classes\s+in\s+a\s+row|3\s+consecutive|missing\s+classes|attendance)\b/.test(t)) return 'attendance';
    if (/\b(?:credit\s+limit|14\s+credits|15\s+credits|full\s+time)\b/.test(t)) return 'credit_limit';
    if (/\b(?:course\s+exclusion|exclude\s+courses?)\b/.test(t)) return 'course_exclusion';
    if (/\b(?:tuition|per[\s-]credit|late\s+payment|installment)\b/.test(t)) return 'tuition_payment';
  }
  return null;
}

function makeResult(
  id: string,
  topic: SituationalTopic,
  lang: 'en' | 'bn',
  replyEn: string,
  replyBn: string,
  usedHistory: boolean,
  sourceLabel: string,
  sourceUrl: string
): SituationalMatch {
  return {
    id,
    topic,
    lang,
    reply: lang === 'bn' ? replyBn : replyEn,
    usedHistory,
    sourceLabel,
    sourceUrl
  };
}

export function matchSituationalQuery(
  rawQuery: string,
  history: ChatHistoryTurn[],
  q: NormalizedQuery
): SituationalMatch | null {
  const raw = rawQuery.trim();
  if (!raw) return null;

  // Hard anti-hijack guardrails
  if (q.isPromptInjection || q.hasPrivacySignal || isPersonalMultiConditionDilemma(raw, q)) {
    return null;
  }

  const lower = raw
    .toLowerCase()
    .replace(/(\d)\.(\d)/g, '$1\u0000$2')
    .replace(/[?!.,;:]+/g, ' ')
    .replace(/\u0000/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  const lang: 'en' | 'bn' = q.isBanglish ? 'bn' : 'en';
  const hasHistory = history.length > 0;
  const histTopic = hasHistory ? detectTopicFromHistory(history) : null;

  // =========================================================================
  // 1. MULTI-TURN FOLLOW-UPS (require non-empty matching history, NEVER cached)
  // =========================================================================
  if (hasHistory && histTopic) {
    // --- Probation follow-ups ---
    if (histTopic === 'probation') {
      if (/\b(?:how\s+many\s+semesters?|how\s+many\s+terms?|koto\s+semester|koy\s+semester|koto\s+term|koto\s+din\s+time)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:probation_duration',
          'probation',
          lang,
          'You get a maximum of 3 terms to raise your CGPA back to 2.00 or above. If you cannot reach 2.00, you face dismissal (exclusion) in the 4th term with no eligibility for readmission or academic fresh start.',
          'CGPA 2.00 ba tar upore tulte maximum 3 term somoy paben. Ta na parle 4th term e dismissal (exclusion) hoy, ebong readmission ba academic fresh start er sujog nei.',
          true,
          'NSU Academic Policy (19 July 2026)',
          URLS.grading
        );
      }
      if (/\b(?:how\s+to\s+get\s+out|kivabe\s+ber\s+hobo|ber\s+hobo\s+kivabe|what\s+should\s+i\s+do|ki\s+korbo)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:probation_recovery',
          'probation',
          lang,
          'To get out of probation, raise your CGPA to 2.00 or above within 3 terms. Advising is mandatory every semester while on probation — meet your assigned Faculty Advisor (or ECE Advising, SAC 9th Floor, ece@northsouth.edu) to plan your courses and retakes.',
          'Probation theke ber hote 3 term er moddhe CGPA 2.00 ba tar upore tulte hobe. Probation e thakle proti semester e advising mandatory — course ar retake plan korte apnar Faculty Advisor ba ECE Advising (SAC 9th Floor, ece@northsouth.edu) er sathe dekha korun.',
          true,
          'NSU Academic Policy & ECE Advising',
          URLS.grading
        );
      }
      if (/\b(?:parents?\s+lagbe|guardian\s+lagbe|chair\s+er\s+kache|undertaking|p1\s*p2\s*p3|probation\s*[1234]|levels?)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:probation_levels',
          'probation',
          lang,
          'Our verified notes confirm that CGPA below 2.00 triggers probation with up to 3 terms to recover (dismissal in the 4th term), and Faculty Advising is mandatory every semester while on probation. Specific probation-level procedures (such as parent/guardian meetings, Chair consultations, or undertaking forms) are not in our verified notes — please confirm directly with ECE Advising (ece@northsouth.edu, SAC 9th Floor) or RDS.',
          'Amader verified notes e confirmed ache je CGPA 2.00 er niche gele probation hoy (3 term somoy, na parle 4th term e dismissal) ar probation e thakle proti semester e Faculty Advising mandatory. Specific probation level er niyom (jemon parents/guardian meeting, Chair er kache jawa, ba undertaking form) amader verified notes e nei — doya kore ECE Advising (ece@northsouth.edu, SAC 9th Floor) ba RDS e confirm korun.',
          true,
          'NSU Academic Policy & ECE Advising',
          URLS.ecePolicies
        );
      }
      if (/\b(?:credit\s+limit|koto\s+credit|koto\s+credit\s+nite\s+parbo)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:probation_credit_limit',
          'probation',
          lang,
          'In ECE, the general maximum is 14 credits per semester (15 credits if CGPA >= 3.50). A separate probation-only credit cap is not listed in our verified notes — please confirm your allowed credit load with your Faculty Advisor or ECE Advising (ece@northsouth.edu).',
          'ECE te general maximum holo proti semester e 14 credit (CGPA >= 3.50 hole 15 credit). Probation er jonno alada credit cap amader verified notes e nei — apnar Faculty Advisor ba ECE Advising (ece@northsouth.edu) er sathe confirm korun.',
          true,
          'ECE Undergraduate Policies',
          URLS.ecePolicies
        );
      }
      if (/\b(?:does\s+dropping\s+change|semester\s+drop\s+korle|course\s+drop\s+korle|probation\s+count)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:probation_drop_impact',
          'probation',
          lang,
          'How a course or semester drop affects your probation term count is not explicitly documented in our verified notes. Please confirm directly with ECE Advising (ece@northsouth.edu, SAC 9th Floor) or the Registrar Office (registrar@northsouth.edu).',
          'Course ba semester drop korle probation count e ki effect pore ta amader verified notes e nei. Doya kore ECE Advising (ece@northsouth.edu, SAC 9th Floor) ba Registrar Office (registrar@northsouth.edu) e confirm korun.',
          true,
          'NSU Registrar & ECE Advising',
          URLS.registrar
        );
      }
    }

    // --- F / Retake follow-ups ---
    if (histTopic === 'retake_f') {
      if (/\b(?:best\s+grade|average|highest|kon\s+grade\s+count|replace|muche\s+jay)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:retake_grade_calculation',
          'retake_f',
          lang,
          'Your BEST grade counts in CGPA — it is NOT averaged. All actual grades earned still appear on your transcript, and an F remains in CGPA until you retake (or replace it with an approved substitute) with a better grade.',
          'CGPA te apnar BEST grade count hoy — average hoy na. Transcript e shob grade thake, ar bhalo grade na pawa porjonto F grade CGPA te theke jay.',
          true,
          'NSU Grading Policy',
          URLS.grading
        );
      }
      if (/\b(?:fee|cost|taka\s+lage|extra\s+taka|free|waiver)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:retake_fee',
          'retake_f',
          lang,
          'There is no separate or discounted retake fee — you pay full standard per-credit tuition (6,500 BDT up to batch 253; 8,000 BDT for ID #261+ effective Spring 2026) plus applicable semester fees. Tuition waivers and financial aid do NOT cover retaken courses.',
          'Retake er jonno alada ba discounted fee nei — full standard per-credit tuition (batch 253 porjonto 6,500 BDT; ID #261+ er jonno 8,000 BDT) o applicable semester fee dite hoy. Tuition waiver ba financial aid retake course cover kore na.',
          true,
          'NSU Tuition & Financial Aid Policy',
          URLS.tuition
        );
      }
    }

    // --- Course Drop / W-grade follow-ups ---
    if (histTopic === 'course_drop') {
      if (/\b(?:does\s+w\s+hurt|cgpa\s+kome|cgpa\s+te\s+effect|gpa\s+impact|w\s+ashle)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:w_grade_cgpa_impact',
          'course_drop',
          lang,
          'No — a W (Withdrawal) grade carries 0.0 points and is excluded from GPA/CGPA computation, so it does not lower your CGPA.',
          'Na — W (Withdrawal) grade e kono grade point jog hoy na (0.0, GPA/CGPA theke excluded), tai W ashle CGPA kome na.',
          true,
          'NSU Grading Policy',
          URLS.grading
        );
      }
      if (/\b(?:refund|taka\s+ferot|money\s+back|percentage|koto\s+percent)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:drop_refund_policy',
          'course_drop',
          lang,
          'NSU tuition refund policy on course drop: 100% refund through the last business day before the first day of classes (check the calendar for any exact online cutoff), 50% refund through weeks 2 and 3 of classes, and 0% refund after week 3. Admission and fixed semester fees are non-refundable.',
          'Course drop korle tuition refund niyom: class shuru howar ager last business day porjonto 100% refund (calendar e exact online cutoff date thake), 2nd o 3rd week porjonto 50% refund, ar 3 week er por 0% refund. Admission o fixed semester fee non-refundable.',
          true,
          'NSU Tuition & Fees',
          URLS.tuition
        );
      }
      if (/\b(?:deadline|last\s+date|kobe\s+last\s+date|after\s+deadline|deadline\s+par\s+hole)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:drop_deadlines',
          'course_drop',
          lang,
          'General drop rules: without W until the end of week 3; with W from the end of week 3 to the end of week 6 (week 12 in the semester system). After that you cannot drop. Exact Spring 2027 cutoff dates are not published yet — check RDS or the official academic calendar.',
          'Drop er general niyom: week 3 sesh porjonto drop korle W ashe na; week 3 sesh theke week 6 sesh (semester system e week 12) porjonto drop korle W ashe. Tarpor ar drop kora jay na. Exact Spring 2027 date ekhono prokash hoyni — RDS ba official calendar check korun.',
          true,
          'NSU Grading Policy & Calendar',
          URLS.grading
        );
      }
    }

    // --- Semester Drop follow-ups ---
    if (histTopic === 'semester_drop') {
      if (/\b(?:how\s+to\s+apply|kivabe\s+korbo|office|registrar)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:semester_drop_process',
          'semester_drop',
          lang,
          'Withdraw properly through the Office of the Registrar (Admin Building, Level 3, Sun-Thu 9:00 AM - 5:00 PM, registrar@northsouth.edu) by week 6 (week 12 in the semester system). Just stopping classes results in F in every course.',
          'Week 6 (semester system e week 12) er moddhe Office of the Registrar (Admin Building, Level 3, Sun-Thu 9:00 AM - 5:00 PM, registrar@northsouth.edu) er maddhome withdraw korun. Na janiye class bondho kore dile shob course e F ashe.',
          true,
          'NSU Grading Policy & Registrar Office',
          URLS.registrar
        );
      }
      if (/\b(?:probation|probation\s+count)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:probation_drop_impact',
          'probation',
          lang,
          'How a semester withdrawal affects your probation term count is not explicitly documented in our verified notes. Please confirm directly with ECE Advising (ece@northsouth.edu, SAC 9th Floor) or the Registrar Office (registrar@northsouth.edu).',
          'Semester drop korle probation count e ki effect pore ta amader verified notes e nei. Doya kore ECE Advising (ece@northsouth.edu, SAC 9th Floor) ba Registrar Office (registrar@northsouth.edu) e confirm korun.',
          true,
          'NSU Registrar & ECE Advising',
          URLS.registrar
        );
      }
    }

    // --- Waiver follow-ups ---
    if (histTopic === 'waiver') {
      if (/\b(?:keep\s+waiver|maintain|waiver\s+rakhte|dhore\s+rakhte|below\s+3|3\s+er\s+niche|koto\s+cgpa\s+lage)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:waiver_maintenance',
          'waiver',
          lang,
          'Waiver renewal CGPA rules: 100% merit waiver holders must maintain CGPA >= 3.25 (below 3.25 drops to 50%; below 3.00 discontinues automatically). General 50% / 75% waivers require CGPA >= 3.00 (discontinues below 3.00). WoFF quota requires CGPA >= 2.75 (UG). Annual load: 24 credits across 3 consecutive semesters (WoFF: 27 across 2), plus 500 BDT/semester renewal fee.',
          'Waiver dhore rakhte CGPA niyom: 100% merit waiver er jonno CGPA >= 3.25 lagbe (3.25 er niche 50% hoy; 3.00 er niche automatic bondho hoye jay). General 50% / 75% waiver er jonno CGPA >= 3.00 lagbe (3.00 er niche bondho). WoFF quota: CGPA >= 2.75 (UG). Annual load: 3 consecutive semester e 24 credit (WoFF: 2 semester e 27 credit), ar 500 BDT/semester renewal fee.',
          true,
          'NSU Financial Aid Office',
          URLS.fao
        );
      }
      if (/\b(?:how\s+to\s+apply|kivabe\s+apply\s+korbo|form|fao)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:waiver_application',
          'waiver',
          lang,
          'Continuing students must be registered, have completed at least 9 credits, and hold CGPA >= 2.75. Buy the Financial Aid form at Prime Bank Ltd. (Bashundhara Branch) for 1,000 BDT and submit it to the Financial Aid Office (Admin Building, Level 3, Sun-Thu 10:00 AM - 4:00 PM).',
          'Continuing student der apply korte hole registered thakte hobe, minimum 9 credit sesh thakte hobe, ar CGPA >= 2.75 lagbe. Prime Bank Ltd. (Bashundhara Branch) theke 1,000 BDT diye form kine Financial Aid Office (Admin Building, Level 3, Sun-Thu 10:00 AM - 4:00 PM) e joma din.',
          true,
          'NSU Financial Aid Office',
          URLS.fao
        );
      }
      if (/\b(?:extra\s+credit|retake|extra\s+course)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:waiver_extra_credits',
          'waiver',
          lang,
          'No — tuition waivers and financial aid do NOT cover retaken courses or extra courses beyond approved degree credits (even 100% waiver holders pay full tuition for retakes). ENG 102, MAT 112, and MAT 116 are covered.',
          'Na — tuition waiver ba financial aid retake course ebong degree er baire extra course cover kore na (100% waiver thakleo retake e full taka dite hoy). Tobe ENG 102, MAT 112, ar MAT 116 cover kore.',
          true,
          'NSU Financial Aid Office',
          URLS.fao
        );
      }
      if (/\b(?:sibling|bhai\s+bon)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:sibling_waiver',
          'waiver',
          lang,
          'Yes — NSU offers a Siblings Facility: a 25% tuition waiver for each sibling studying together at NSU, subject to formal application and eligibility.',
          'Hya — Siblings Facility ache: bhai bon eksathe NSU te porle formal application o eligibility shাপেkhe protteke 25% tuition waiver pete paren.'
            .replace('shাপেkhe', 'shapekkhe'),
          true,
          'NSU Financial Aid Office',
          URLS.fao
        );
      }
    }

    // --- I-grade follow-ups ---
    if (histTopic === 'i_grade') {
      if (/\b(?:turns?\s+into\s+f|f\s+hoye\s+jay|clear\s+korte|koto\s+din|deadline)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:i_grade_clearance',
          'i_grade',
          lang,
          'I (Incomplete) carries 0.0 points and is excluded from GPA/CGPA. Our verified notes do not list the general clearance window for regular courses (only the 498R internship report notes 1st month of next semester or automatic F). Please confirm your exact clearance deadline with the Registrar (registrar@northsouth.edu) or Controller of Examinations (controller@northsouth.edu).',
          'I (Incomplete) grade e 0.0 point thake ebong GPA/CGPA te count hoy na. Regular course er general I-grade clear korar exact somoy amader verified notes e nei (shudhu 498R internship report er khetre porer semester er 1st month lekha ache). Exact deadline Registrar (registrar@northsouth.edu) ba Controller of Examinations (controller@northsouth.edu) e confirm korun.',
          true,
          'NSU Grading Policy & Registrar',
          URLS.grading
        );
      }
    }

    // --- Attendance follow-ups ---
    if (histTopic === 'attendance') {
      if (/\b(?:excused|medical|sick|oshustho)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:attendance_medical_note',
          'attendance',
          lang,
          'Specific rules for excused or medical-note absences are not listed in our verified notes. Please inform your course instructor directly and confirm with the ECE Department (ece@northsouth.edu).',
          'Medical certificate ba excused absence er specific niyom amader verified notes e nei. Doya kore shorashori course instructor ke janan ebong ECE Department (ece@northsouth.edu) e confirm korun.',
          true,
          'NSU Grading Policy',
          URLS.grading
        );
      }
    }

    // --- Credit Limit follow-ups ---
    if (histTopic === 'credit_limit') {
      if (/\b(?:extra|overload|beshi\s+nite)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:credit_overload_approval',
          'credit_limit',
          lang,
          'In ECE, the standard maximum is 14 credits per semester (up to 15 credits if CGPA >= 3.50). Taking more than that requires written permission from relevant authorities.',
          'ECE te standard maximum 14 credit per semester (CGPA >= 3.50 hole 15 credit). Tar beshi nite relevant authority er likhito permission lage.',
          true,
          'ECE Undergraduate Policies',
          URLS.ecePolicies
        );
      }
    }

    // --- Course Exclusion follow-ups ---
    if (histTopic === 'course_exclusion') {
      if (/\b(?:core\s+course|major\s+course|probation|financial\s+aid)\b/i.test(lower)) {
        return makeResult(
          'sit:followup:course_exclusion_restrictions',
          'course_exclusion',
          lang,
          'You may only exclude courses not required by your new program after changing department/program. You are NOT allowed to exclude courses to improve CGPA for avoiding probation, changing departments, or availing financial aid.',
          'Department ba program change korar por shudhu notun program e dorkar nei emon course exclude kora jay. Probation erate, department change korte, ba financial aid pete CGPA baranor jonno course exclude kora jabe na.',
          true,
          'NSU Academic Policy (19 July 2026)',
          URLS.forms
        );
      }
    }
  }

  // =========================================================================
  // 2. STANDALONE SITUATIONAL QUERIES (cacheable: true, usedHistory: false)
  // =========================================================================

  // --- Academic Probation (CGPA < 2.00) ---
  if (
    /\b(?:cgpa|cg)\s+(?:2(?:\.00?)?\s+er\s+(?:niche|kom)|(?:drops?\s+)?(?:below|under|less\s+than)\s+2(?:\.00?)?)\b/i.test(lower) ||
    /\b2(?:\.00?)?\s+er\s+(?:kom|niche)\s+cgpa\b/i.test(lower) ||
    /\bprobation\s+e\s+porle\b/i.test(lower) ||
    /\bprobation\s+theke\s+(?:kivabe\s+)?ber\s+hobo\b/i.test(lower) ||
    /\bhow\s+to\s+get\s+out\s+of\s+probation\b/i.test(lower) ||
    /\bprobation\s+status\s+kothay\b/i.test(lower)
  ) {
    return makeResult(
      'sit:probation_low_cgpa',
      'probation',
      lang,
      'If your undergraduate CGPA drops below 2.00, you are placed on academic probation. You get a maximum of 3 terms to raise your CGPA back to 2.00 or above. Failing to do so results in dismissal (exclusion) in the 4th term, with no eligibility for readmission or academic fresh start. Advising is mandatory every semester while on probation. (Graduate programs: below 2.75; EMBA: 2.70.)',
      'Undergraduate CGPA 2.00 er niche gele academic probation hoy. CGPA 2.00 ba tar upore tulte maximum 3 term somoy paben. Ta na parle 4th term e dismissal (exclusion) hoy, ebong readmission ba academic fresh start er sujog nei. Probation e thakle proti semester e Faculty Advising mandatory. (Graduate program: 2.75 er niche; EMBA: 2.70.)',
      false,
      'NSU Academic Policy (19 July 2026)',
      URLS.grading
    );
  }

  // --- Academic Dismissal / Exclusion / No Fresh Start ---
  if (
    /\b(?:probation\s+4|4th\s+probation|excluded\s+status|excluded\s+hoye\s+gele|dismiss(?:ed)?\s+hole|readmitted\s+to\s+nsu|academic\s+fresh\s+start|restart\s+my\s+cgpa|fresh\s+start\s+newa)\b/i.test(lower)
  ) {
    return makeResult(
      'sit:dismissal_exclusion',
      'dismissal',
      lang,
      'Students who fail to raise their CGPA to 2.00 or above within 3 consecutive probation terms face dismissal ("exclusion") in the 4th term. Excluded students are not eligible for readmission, and NSU does not allow an academic fresh start.',
      '3 term e CGPA 2.00 ba tar upore tulte na parle 4th term e dismissal ("exclusion") hoy. Excluded student der readmission er sujog nei ebong NSU te academic fresh start allow kora hoy na.',
      false,
      'NSU Academic Policy (19 July 2026)',
      URLS.grading
    );
  }

  // --- Failing a Course (F Grade) ---
  if (
    /\b(?:f\s+(?:ashle|paile|pele)|course\s+e\s+fail\s+korle|fail\s+(?:korle|ashle)|get\s+an?\s+f\s+in\s+a\s+course|fail\s+a\s+course|f\s+grade\s+affect\s+my\s+cgpa)\b/i.test(lower) &&
    !/\bretake\b/i.test(lower)
  ) {
    return makeResult(
      'sit:fail_f_grade',
      'retake_f',
      lang,
      'An F grade (below 60%) carries 0.00 points and stays in your CGPA calculation until you retake the course (or replace it with an approved substitute) and earn a better grade. When retaken, all grades remain on the transcript, but only your BEST grade counts in CGPA. Note: NSU central policy allows retaking B or lower up to 3 times (4th needs VC approval), while an older ECE page says max 1 time — confirm on RDS before registering.',
      'F grade (60% er niche) e 0.00 point thake ebong bhalo grade na pawa porjonto eta apnar CGPA te theke jay. Retake dile transcript e shob grade thake, kintu CGPA te shudhu BEST grade count hoy. Note: Central NSU policy te B ba nicher grade maximum 3 bar retake kora jay (4th bar VC approval), kintu purono ECE page e max 1 bar lekha — register korar age RDS e confirm korun.',
      false,
      'NSU Grading Policy',
      URLS.grading
    );
  }

  // --- Best grade vs average on retake (standalone Banglish) ---
  if (/\b(?:retake\s+nile|retake\s+dile)\b/i.test(lower) && /\b(?:best\s+grade|average|muche\s+jay|ager\s+f)\b/i.test(lower)) {
    return makeResult(
      'sit:retake_best_vs_avg',
      'retake_f',
      lang,
      'Only your BEST grade counts in CGPA (grades are not averaged). All actual grades obtained still appear on the transcript, and an F stays in CGPA until replaced by a better grade.',
      'CGPA te shudhu BEST grade count hoy (average hoy na). Transcript e shob grade theke jay, ar bhalo grade na pawa porjonto F grade CGPA te thake.',
      false,
      'NSU Grading Policy',
      URLS.grading
    );
  }

  // --- Dropping a Course & W Grade ---
  if (
    /\b(?:course\s+(?:charle|bad\s+dile|bad\s+dite|chere\s+dile)|drop\s+a\s+course|w\s+(?:ashle|paile|grade\s+ashle)|w\s+chara\s+kobe)\b/i.test(lower) &&
    !/\b(?:refund|taka\s+ferot)\b/i.test(lower)
  ) {
    return makeResult(
      'sit:course_drop_w_grade',
      'course_drop',
      lang,
      'Course drop rules at NSU:\n- Without W: until the end of week 3 (nothing goes on your record).\n- With W: from the end of week 3 to the end of week 6 (week 12 in the semester system). After that you cannot drop.\n- A W grade carries 0.0 points and is excluded from GPA/CGPA.\nCheck your exact term deadline on RDS.',
      'Course drop er niyom (NSU):\n- W chara drop: week 3 sesh porjonto (transcript e kichu thakbe na).\n- W soho drop: week 3 sesh theke week 6 sesh (semester system e week 12) porjonto. Tarpor drop kora jay na.\n- W grade e kono grade point jog hoy na (0.0, CGPA kome na).\nExact tarikh RDS e check korun.',
      false,
      'NSU Grading Policy',
      URLS.grading
    );
  }

  // --- Semester Drop / Abandoning Classes ---
  if (
    /\b(?:semester\s+(?:charle|off\s+nite|bad\s+dile)|puro\s+semester\s+drop|drop\s+the\s+whole\s+semester|take\s+a\s+semester\s+off|stop\s+going\s+to\s+classes|class\s+na\s+kore\s+bose|na\s+janiye\s+semester)\b/i.test(lower)
  ) {
    return makeResult(
      'sit:semester_drop_withdrawal',
      'semester_drop',
      lang,
      'If you just stop going to classes without officially withdrawing, you get an F in every course. To leave a term properly, withdraw through the Office of the Registrar (Admin Building, Level 3) by week 6 (week 12 in the semester system).',
      'Officially withdraw na kore class kora bondho kore dile shob course e F ashe. Thik moto semester charar jonno week 6 (semester system e week 12) er moddhe Office of the Registrar (Admin Building, Level 3) er maddhome withdraw korun.',
      false,
      'NSU Grading Policy',
      URLS.grading
    );
  }

  // --- Merit Waiver / CGPA 3.5 / 3.75 / Sibling ---
  if (
    /\b(?:cgpa\s+3\.(?:50?|75?)\s+thakle|what\s+do\s+i\s+get\s+if\s+my\s+cgpa\s+is\s+3\.5|waiver\s+pawar\s+jonno|scholarship\s+pawar\s+jonno|waiver\s+dhore\s+rakhte|cgpa\s+3(?:\.00?)?\s+(?:er\s+niche|below)\s+.*waiver|bhai\s+bon\s+eksathe|sibling\s+(?:tuition\s+)?waiver)\b/i.test(lower)
  ) {
    if (/\b(?:bhai\s+bon|sibling)\b/i.test(lower)) {
      return makeResult(
        'sit:sibling_waiver',
        'waiver',
        lang,
        'Yes — NSU offers a Siblings Facility: a 25% tuition waiver for each sibling studying together at NSU, subject to formal application and eligibility.',
        'Hya — Siblings Facility ache: bhai bon eksathe NSU te porle formal application o eligibility shapekkhe protteke 25% tuition waiver pete paren.',
        false,
        'NSU Financial Aid Office',
        URLS.fao
      );
    }
    if (/\b(?:3\.(?:50?|75?)\s+thakle|cgpa\s+is\s+3\.5)\b/i.test(lower)) {
      return makeResult(
        'sit:merit_waiver_cgpa_35',
        'waiver',
        lang,
        'Exact waiver percentage cutoffs for a specific NSU CGPA (like 3.50 or 3.75) are not published on official public pages. What is verified:\n- Good academic standing (CGPA >= 3.50) allows taking up to 15 credits per semester in ECE.\n- Continuing students can apply for Financial Aid with CGPA >= 2.75 and at least 9 completed credits (tuition waiver tiers disbursed: 100%, 75%, 50%, 35%, 30%, 25%, 20%).\n- To keep existing waivers: 100% merit requires CGPA >= 3.25; general 50%/75% waivers require CGPA >= 3.00.\nCheck with the Financial Aid Office (Admin Building, Level 3, financial.aid@northsouth.edu).',
        'Specific CGPA (jemon 3.50 ba 3.75) er jonno exact waiver percent cutoff public page e nei. Ja verified ache:\n- CGPA >= 3.50 (good academic standing) thakle ECE te semester e maximum 15 credit nite parben.\n- Continuing student ra minimum 9 credit ar CGPA >= 2.75 thakle Financial Aid er jonno apply korte paren (tier gulo: 100%, 75%, 50%, 35%, 30%, 25%, 20%).\n- Waiver rakhte: 100% merit e CGPA >= 3.25; general 50%/75% waiver e CGPA >= 3.00 lagbe.\nBistarito jante Financial Aid Office (Admin Building, Level 3, financial.aid@northsouth.edu) e jogajog korun.',
        false,
        'NSU Financial Aid Office & ECE Policies',
        URLS.fao
      );
    }
    return makeResult(
      'sit:merit_waiver_general',
      'waiver',
      lang,
      'NSU undergraduate tuition waiver rules:\n- Continuing student eligibility to apply: registered, at least 9 credits completed, and CGPA >= 2.75.\n- Renewal: 100% merit waiver needs CGPA >= 3.25 (below 3.25 drops to 50%; below 3.00 discontinued). General 50%/75% waivers need CGPA >= 3.00 (discontinued below 3.00).\n- Annual load: 24 credits across 3 consecutive semesters (WoFF: 27 across 2), plus 500 BDT/semester renewal fee.\n- Waivers do NOT cover retakes or extra courses beyond degree credits.',
      'NSU undergraduate tuition waiver niyom:\n- Apply korar eligibility: registered, minimum 9 credit sesh, ar CGPA >= 2.75.\n- Renewal: 100% merit waiver e CGPA >= 3.25 lagbe (3.25 er niche 50%; 3.00 er niche bondho). General 50%/75% waiver e CGPA >= 3.00 lagbe (3.00 er niche bondho).\n- Annual load: 3 consecutive semester e 24 credit (WoFF: 2 semester e 27 credit), ar 500 BDT/semester renewal fee.\n- Retake ba extra course waiver e cover kore na.',
      false,
      'NSU Financial Aid Office',
      URLS.fao
    );
  }

  // --- Incomplete (I) Grade ---
  if (/\b(?:i\s+grade\s+(?:ashle|paile|clear|koto\s+din)|incomplete\s+grade|miss(?:ed)?\s+my\s+final\s+exam|final\s+exam\s+miss\s+korle)\b/i.test(lower)) {
    return makeResult(
      'sit:incomplete_i_grade',
      'i_grade',
      lang,
      'An I (Incomplete) grade carries 0.0 points and is excluded from GPA/CGPA computation. The exact clearance window and missed-final procedure for regular courses are not in our verified notes — please contact your instructor, the Registrar Office (registrar@northsouth.edu), or the Controller of Examinations (controller@northsouth.edu).',
      'I (Incomplete) grade e 0.0 point thake ebong GPA/CGPA te count hoy na. Regular course e I grade clear korar exact somoy ba final exam miss korle niyom amader verified notes e nei — apnar instructor, Registrar (registrar@northsouth.edu), ba Controller of Examinations (controller@northsouth.edu) e jogajog korun.',
      false,
      'NSU Grading Policy',
      URLS.grading
    );
  }

  // --- Attendance / Missing 3 Classes ---
  if (/\b(?:3\s*ta\s+class\s+miss|tinta\s+class|3\s+consecutive\s+classes|2\s+shopta\s+class|two\s+weeks.*class|drop\s+me\s+for\s+missing|attendance\s+kom\s+thakle)\b/i.test(lower)) {
    return makeResult(
      'sit:attendance_absence_drop',
      'attendance',
      lang,
      'Yes — missing 3 classes in a row can get you dropped. Never attending in the first 2 weeks without informing the instructor can also get you dropped.',
      'Hya — porpor 3 ta class miss korle apnake drop kore dite pare. Prothom 2 shopta instructor ke na janiye ekdom class e na geleo drop hote pare.',
      false,
      'NSU Grading Policy',
      URLS.grading
    );
  }

  // --- Credit Limit (Min / Max / Full-time) ---
  if (/\b(?:highest\s+koto\s+credit|maximum\s+credit\s+limit|minimum\s+koto\s+credit|minimum\s+credit\s+required|how\s+many\s+credits\s+can\s+i\s+take|ek\s+semester\s+e\s+highest|more\s+than\s+the\s+credit\s+limit|beshi\s+credit\s+nite)\b/i.test(lower)) {
    return makeResult(
      'sit:credit_limit_advising',
      'credit_limit',
      lang,
      'In ECE, the maximum credit limit is 14 credits per semester (up to 15 credits if CGPA >= 3.50; higher overloads need written permission from relevant authorities). Full-time status is at least 12 credits per trimester (or 15 per semester).',
      'ECE te proti semester e maximum 14 credit newa jay (CGPA >= 3.50 hole maximum 15 credit; tar beshi nite likhito permission lage). Full-time status holo trimester e kompokhe 12 credit (semester system e 15 credit).',
      false,
      'ECE Undergraduate Policies & Grading Policy',
      URLS.ecePolicies
    );
  }

  // --- Advising Phases ---
  if (/\bphase\s*1\b/i.test(lower) && /\bphase\s*2\b/i.test(lower)) {
    return makeResult(
      'sit:advising_phases',
      'advising_hold',
      lang,
      'NSU online advising runs in 3 phases:\n- Phase 1: pre-advised courses only (requires Pre-Advising and prior-semester Faculty Evaluation).\n- Phase 2: all offered courses (same eligibility).\n- Phase 3: through your Department Chair.',
      'NSU online advising 3 ta phase e hoy:\n- Phase 1: shudhu pre-advised course (Pre-Advising ar ager semester er Faculty Evaluation lagbe).\n- Phase 2: shob offered course (same eligibility).\n- Phase 3: Department Chair er maddhome.',
      false,
      'NSU Academic Calendar Reference',
      URLS.calendar
    );
  }

  // --- Tuition Late Payment / Installments ---
  if (/\b(?:taka\s+dite\s+deri|late\s+payment|pay\s+tuition\s+late|dont\s+pay\s+tuition|payment\s+na\s+korle|installment|kisti\s+te)\b/i.test(lower)) {
    return makeResult(
      'sit:tuition_payment_late_fee',
      'tuition_payment',
      lang,
      'Per the official Spring 2027 Academic Calendar: tuition payment begins 20 Jan 2027 (Wed). Last day without late fee: 23 Feb 2027 (Tue). Late fee of Tk. 2,000/- applies from 24 Feb (Wed) to 14 Mar 2027 (Sun). Starting 15 Mar 2027 (Mon), the late fee is Tk. 2,000/- + Tk. 100/- per day. Financial aid recipients can pay without late fee until 29 Mar 2027 (Mon).',
      'Official Spring 2027 Academic Calendar onujayi: tuition payment shuru 20 Jan 2027 (Wed). Late fee chara shesh tarikh: 23 Feb 2027 (Tue). 24 Feb (Wed) theke 14 Mar 2027 (Sun) porjonto late fee Tk. 2,000/-. 15 Mar 2027 (Mon) theke late fee Tk. 2,000/- + protidin Tk. 100/-. Financial aid recipient der late fee chara shesh tarikh: 29 Mar 2027 (Mon).',
      false,
      'NSU Tuition & Fees',
      URLS.tuition
    );
  }

  // --- Course Exclusion ---
  if (/\b(?:course\s+exclusion|exclude\s+a?\s*(?:bad\s+grade|core)?\s*course|course\s+(?:ki\s+)?exclude\s+kora|probation\s+bachate\s+ki\s+course\s+exclude)\b/i.test(lower)) {
    return makeResult(
      'sit:course_exclusion',
      'course_exclusion',
      lang,
      'After changing department or program, you may exclude courses not required by the new program (using the Application Form for Course Exclusion). You are NOT allowed to exclude courses to improve CGPA for avoiding probation, changing departments, or availing financial aid.',
      'Department ba program change korar por notun program e dorkar nei emon course exclude kora jay (Application Form for Course Exclusion diye). Probation erate, department change korte, ba financial aid pete CGPA baranor jonno course exclude kora jabe na.',
      false,
      'NSU Academic Policy (19 July 2026)',
      URLS.forms
    );
  }

  // --- Academic Honesty / Cheating / Plagiarism ---
  if (/\b(?:exam\s+e\s+copy\s+korle|cheating\s+dhora\s+porle|plagiarism\s+(?:policy|korle)|caught\s+cheating)\b/i.test(lower)) {
    return makeResult(
      'sit:academic_honesty',
      'academic_honesty',
      lang,
      'Under NSU Academic Honesty Policy, cheating, copying, plagiarism, or unauthorized assistance may lead to a reduced grade, an F in the work/course, Proctor action, or referral to the Disciplinary Committee in the Office of the Vice-Chancellor.',
      'NSU er Academic Honesty Policy onujayi cheating, copy, plagiarism, ba unauthorized help nile grade komano, assignment ba course e F deya, Proctor er shasti, ba Vice-Chancellor office er Disciplinary Committee te pathano hote pare.',
      false,
      'NSU Academic Honesty Policy',
      URLS.grading
    );
  }

  return null;
}
