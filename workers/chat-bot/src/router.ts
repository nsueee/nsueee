export interface KnowledgeDoc {
  file: string;
  content: string;
}

export interface KnowledgeSection {
  id: string;
  file: string;
  heading: string;
  body: string;
  lower: string;
  courseCodes: string[];
  chars: number;
}

export interface SelectedSection {
  id: string;
  file: string;
  heading: string;
  chars: number;
  text: string;
}

export interface RouteResult {
  sections: SelectedSection[];
  contextText: string;
  totalChars: number;
  detectedBanglish: boolean;
  detectedCodes: string[];
}

const DEFAULT_MAX_CONTEXT_CHARS = 20000;

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’"`]/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractCourseCodes(text: string): string[] {
  const found = new Set<string>();
  const upper = text.toUpperCase();

  // Explicit Dept + Number codes, e.g. EEE 141, EEE141L, 498R, BAN 205, BEN205
  const fullRe = /\b(EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|BUS|ACT)\s*-?\s*(\d{3}[A-Z]?)\b/g;
  for (const m of upper.matchAll(fullRe)) {
    const dept = m[1];
    const num = m[2];
    const norm = `${dept} ${num}`;
    found.add(norm);
    // Cross-aliases used in site dataset vs official notices
    if (norm === 'BAN 205') found.add('BEN 205');
    if (norm === 'BEN 205') found.add('BAN 205');
    if (norm === 'EEE 498R') found.add('EEE 498');
    if (norm === 'EEE 498') found.add('EEE 498R');
    if (norm === 'EEE 336') found.add('CSE 332');
    if (norm === 'CSE 332') found.add('EEE 336');
    if (norm === 'CEE 110') found.add('EEE 154');
    if (norm === 'EEE 154') found.add('CEE 110');
  }

  // Standalone 498R / 499A / 499B / 499 / 299 / 424 / 116 / 154 / 336 mentions
  const shortRe = /\b(498R|498|499A|499B|499|299|424|432|336)\b/g;
  for (const m of upper.matchAll(shortRe)) {
    const tok = m[1];
    if (tok === '498R' || tok === '498') {
      found.add('EEE 498');
      found.add('EEE 498R');
    } else if (tok === '499A') {
      found.add('EEE 499A');
    } else if (tok === '499B') {
      found.add('EEE 499B');
    } else if (tok === '499') {
      found.add('EEE 499A');
      found.add('EEE 499B');
    } else if (tok === '299') {
      found.add('EEE 299');
    } else if (tok === '424') {
      found.add('EEE 424');
    } else if (tok === '432') {
      found.add('EEE 432');
    } else if (tok === '336') {
      found.add('EEE 336');
      found.add('CSE 332');
    }
  }

  // Bare 105 / 101 / 102 / 103 only when preceded by dept code already captured above; no noisy guessing.
  // Special case: "261" is a batch code, never a course.
  return [...found];
}

const BANGLISH_CUES = [
  'koto', 'koy', 'koyta', 'koybar', 'kobe', 'kokhon', 'kothay', 'kotha', 'kon ', 'kivabe', 'kemne',
  'keno', 'konta', 'ache', 'lagbe', 'dorkar', 'dite', 'korte', 'newa', 'pawa', 'thakle', 'korle',
  'paile', 'na korle', 'gele', 'ekhon', 'ekhono', 'notun', 'ager', 'shudhu', 'chara', 'naki',
  'kintu', 'bhai', 'vai', 'apu', 'parbo', 'nibo', 'jabo', 'korbo', 'jete', 'dekhate', 'joma',
  'taka', 'hoyeche', 'hobe', 'ber hoyeche', 'baad', 'somossa', 'hole', 'shuru', 'kotha ache',
  'pore', 'geche', 'tar', 'er ', 'te ', 'ke ', 'diye', 'niye', 'sathe', 'moddhe', 'bon ',
  'duijon', 'shoptaho', 'ghonta', 'tinbar', 'ekbar', 'proti', 'mot ', 'amar', 'ami ', 'apni'
];

export function hasBanglish(query: string): boolean {
  const padded = ` ${normalizeText(query)} `;
  return BANGLISH_CUES.some((cue) => padded.includes(` ${cue}`) || (cue.endsWith(' ') && padded.includes(` ${cue}`)));
}

export function indexKnowledgeDocs(docs: KnowledgeDoc[]): KnowledgeSection[] {
  const sections: KnowledgeSection[] = [];
  for (const doc of docs) {
    // 08-banglish-glossary is used by the router and optionally included in short cue form, not dumped blindly.
    const text = doc.content.replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    let heading = '';
    let buf: string[] = [];

    const flush = () => {
      if (!heading) {
        buf = [];
        return;
      }
      const body = buf.join('\n').trim();
      if (!body) {
        buf = [];
        return;
      }
      const id = `${doc.file}::${heading}`;
      const combined = `${heading}\n${body}`;
      sections.push({
        id,
        file: doc.file,
        heading,
        body,
        lower: normalizeText(combined),
        courseCodes: doc.file.startsWith('02-') ? extractCourseCodes(heading) : extractCourseCodes(combined),
        chars: combined.length
      });
      buf = [];
    };

    for (const line of lines) {
      if (line.startsWith('=== ') && line.endsWith(' ===')) {
        flush();
        heading = line.slice(4, -4).trim();
      } else if (heading) {
        buf.push(line);
      }
    }
    flush();
  }
  return sections;
}

interface TopicRule {
  test: RegExp;
  include: Array<{ filePrefix: string; headingIncludes?: string }>;
  weight: number;
}

const TOPIC_RULES: TopicRule[] = [
  // Tuition, fixed fees, refunds, late payment, batch 261
  {
    test: /\b(tuition|fee|fees|taka|beton|cost|bdt|per credit|261|fixed fee|computer lab fee|science lab fee|library fee|activity fee|refund|late fee|late payment|payment|bank|caution|cheque|koto taka)\b/i,
    include: [{ filePrefix: '03-', headingIncludes: 'TUITION AND FEES' }],
    weight: 10
  },
  // Financial aid, waivers, scholarships, siblings, WoFF, renewal, alumni MS waiver
  {
    test: /\b(waiver|scholarship|financial aid|fao|sibling|bhai bon|woff|freedom fighter|muktijoddha|merit|need based|renew|renewal|500|alumni|ms eee|work study|prime bank|quota|discount|percent)\b/i,
    include: [
      { filePrefix: '03-', headingIncludes: 'WAIVERS AND SCHOLARSHIPS' },
      { filePrefix: '09-', headingIncludes: 'FINANCIAL AID OFFICE' }
    ],
    weight: 10
  },
  // External credit transfer & internal change of major
  {
    test: /\b(transfer|change of major|major change|department change|dept change|onno department|onno private|private university|public university|equivalence|exclude|exclusion|27 credit|60 credit|50%|50 percent)\b/i,
    include: [{ filePrefix: '03-', headingIncludes: 'CREDIT TRANSFER AND CHANGE OF MAJOR' }],
    weight: 10
  },
  // Retakes, grades, GPA/CGPA, probation, W/I, withdraw, drop, add, absence, credit limit
  {
    test: /\b(retake|repeat|improve|probation|cgpa|gpa|grade|grading|scale|points?|marks?|full time|credit limit|overload|max credit|maximum credit|add drop|drop|withdraw|withdrawing|w grade|i grade|incomplete|absent|absence|miss(ing)? class|b\+|b-|a-|best grade|tinbar|ekbar|koybar)\b/i,
    include: [
      { filePrefix: '03-', headingIncludes: 'RETAKE POLICY AND RETAKE FEES' },
      { filePrefix: '10-', headingIncludes: 'GRADING SCALE' },
      { filePrefix: '10-', headingIncludes: 'SITE ACADEMIC POLICY FAQS' }
    ],
    weight: 10
  },
  // Drop / W also pairs with calendar rule & tuition refund so conflicts stay visible!
  {
    test: /\b(drop|withdraw|w grade|refund|installment)\b/i,
    include: [
      { filePrefix: '06-', headingIncludes: 'GENERAL OFFICIAL NSU CALENDAR RULES' },
      { filePrefix: '03-', headingIncludes: 'TUITION AND FEES' }
    ],
    weight: 9
  },
  // "I" grade in 498R vs general; keep 03 internship note handy only if specifically about I + 498
  // English requirement / ENG 105
  {
    test: /\b(eng ?105|eng ?102|eng ?103|eng ?111|english|composition|public speaking|registration block|locked|lock|fourth term|4th term|5th semester)\b/i,
    include: [
      { filePrefix: '03-', headingIncludes: 'BS-EEE ENGLISH REQUIREMENT' },
      { filePrefix: '10-', headingIncludes: 'GRADING SCALE' },
      { filePrefix: '10-', headingIncludes: 'SITE ACADEMIC POLICY FAQS' }
    ],
    weight: 10
  },
  // Course status / replaced / legacy courses
  {
    test: /\b(phi ?101|phi ?104|lba ?101|lba ?102|his ?101|his ?102|his ?103|eng ?115|ban ?205|ben ?205|mat ?116|eee ?154|cee ?110|eee ?299|eee ?424|cse ?225|cse ?332|eee ?336|eee ?432|drawing|pre calculus|world civilization|emergence|bangladesh history|literature|old curriculum|legacy|mandatory ged|replaced|baad)\b/i,
    include: [{ filePrefix: '03-', headingIncludes: 'CURRENT STATUS OF SPECIFIC COURSES' }],
    weight: 11
  },
  // Capstone EEE 499A / 499B
  {
    test: /\b(capstone|senior design|499a|499b|499|eee ?499)\b/i,
    include: [
      { filePrefix: '03-', headingIncludes: 'CAPSTONE (EEE 499A AND EEE 499B)' },
      { filePrefix: '02-', headingIncludes: 'COURSE: EEE 499A' },
      { filePrefix: '02-', headingIncludes: 'COURSE: EEE 499B' }
    ],
    weight: 11
  },
  // Internship / Directed Research 498 / 498R
  {
    test: /\b(intern|internship|co op|coop|498r|498|directed research|direct research|remote|work hours|koy ghonta|koy shoptaho|manager|exit viva|noc|loa|inf 001)\b/i,
    include: [
      { filePrefix: '03-', headingIncludes: 'INTERNSHIP AND DIRECTED RESEARCH' },
      { filePrefix: '02-', headingIncludes: 'COURSE: EEE 498' }
    ],
    weight: 11
  },
  // Graduation clearance, degree analysis, convocation, transcript, certificate, caution money
  {
    test: /\b(graduat|convocation|28th|clearance|degree analysis|degree application|provisional|transcript|certificate|caution money|3rd last digit|digit 6|6 thakle|sims|medium of instruction|migration|exit survey|110 credit|waiver rds|rds e show)\b/i,
    include: [
      { filePrefix: '03-', headingIncludes: 'GRADUATION CLEARANCE AND DEGREE APPLICATION' },
      { filePrefix: '09-', headingIncludes: 'OFFICE OF THE CONTROLLER' },
      { filePrefix: '09-', headingIncludes: 'OFFICE OF THE REGISTRAR' },
      { filePrefix: '06-', headingIncludes: 'SPRING 2027' }
    ],
    weight: 12
  },
  // ECE labs: rooms, hours, slots, safety, issuance, reports, theory+lab
  {
    test: /\b(lab|labs|laboratory|laboratories|sac ?50\d|sac ?801|lib ?60\d|eee ?\d{3}l|cse ?115l|hardware lab|time slot|open thake|open access|safety|dress code|component|damage|nosto|joma|weekly report|lab report|manual|coregistr|together|equipment|oscilloscope|matlab|verilog|fpga)\b/i,
    include: [
      { filePrefix: '05-', headingIncludes: 'ECE LAB ROOMS AND COURSES USING EACH ROOM' },
      { filePrefix: '05-', headingIncludes: 'LAB OPERATING HOURS AND SESSION SCHEDULES' },
      { filePrefix: '05-', headingIncludes: 'LAB SAFETY AND OPERATIONAL RULES' },
      { filePrefix: '05-', headingIncludes: 'LAB REPORT AND SUBMISSION RULES' }
    ],
    weight: 10
  },
  // Lab overview / equipment (from site labs.json)
  {
    test: /\b(lab list|which labs|equipment|software|simulator|sub lab|teaching lab|research lab|optics|robotics lab|machine intelligence|tnr|hci)\b/i,
    include: [
      { filePrefix: '05-', headingIncludes: 'OFFICIAL ECE TEACHING AND RESEARCH LABORATORIES' },
      { filePrefix: '11-' }
    ],
    weight: 6
  },
  // 2027 Calendar, advising, exam dates, holidays, ST/MW/RA, Fall 2026 notices
  {
    test: /\b(calendar|2027|spring 2027|summer 2027|fall 2027|orientation|class start|class shuru|holiday|chuti|midterm|final exam|final|exam|grade submission|advising|phase ?1|phase ?2|phase ?3|pre advising|registration|st mw ra|\bst\b|\bmw\b|\bra\b|deadline|schedule|notice|fall 2026)\b/i,
    include: [
      { filePrefix: '06-', headingIncludes: 'OVERALL 2027 ACADEMIC CALENDAR' },
      { filePrefix: '06-', headingIncludes: 'SPRING 2027' },
      { filePrefix: '06-', headingIncludes: 'SUMMER 2027' },
      { filePrefix: '06-', headingIncludes: 'FALL 2027' },
      { filePrefix: '06-', headingIncludes: 'GENERAL OFFICIAL NSU CALENDAR RULES' },
      { filePrefix: '12-', headingIncludes: 'SITE NOTICES' }
    ],
    weight: 10
  },
  // IEEE & ACM Chapters
  {
    test: /\b(ieee|insb|pes|wie|ias|acm|chapter|club|student branch|member|membership|join|recruit|recruitment|dash\.nsuacmsc|ieeensusb|event|events|workshop|webinar|sdv|ppis|innovation challenge)\b/i,
    include: [
      { filePrefix: '12-', headingIncludes: 'CHAPTER FACEBOOK LINKS' },
      { filePrefix: '12-', headingIncludes: 'ARCHIVED EVENTS ON SITE' }
    ],
    weight: 7
  },
  {
    test: /\b(ieee|insb|student branch|chapter|join|recruit|event)\b/i,
    include: [{ filePrefix: '07-', headingIncludes: 'IEEE NSU STUDENT BRANCH' }],
    weight: 9
  },
  {
    test: /\b(pes|power policy|ppis|ppic|dollar|\$1|energy society|ieee chapter)\b/i,
    include: [{ filePrefix: '07-', headingIncludes: 'IEEE NSU PES SBC' }],
    weight: 11
  },
  {
    test: /\b(wie|women in engineering|empower|mentorship)\b/i,
    include: [{ filePrefix: '07-', headingIncludes: 'IEEE NSU WIE AG' }],
    weight: 11
  },
  {
    test: /\b(ias|industry applications|mega week)\b/i,
    include: [{ filePrefix: '07-', headingIncludes: 'IEEE NSU IAS SBC' }],
    weight: 11
  },
  {
    test: /\b(acm|nsuacmsc|acm sc|sig|team corporate|innovation challenge)\b/i,
    include: [{ filePrefix: '07-', headingIncludes: 'NSU ACM STUDENT CHAPTER' }],
    weight: 11
  },
  // Contacts & Office locations/hours/emails/extensions
  {
    test: /\b(contact|office|floor|room|hour|hours|email|extension|ext|pabx|hotline|phone|where is|kothay|location|building|sac 9|admin building|library building|ece office|department office|dept office|secretary)\b/i,
    include: [{ filePrefix: '09-' }],
    weight: 8
  },
  {
    test: /\b(it helpdesk|helpdesk|canvas|rds|password|login|virtual it|1400|01784)\b/i,
    include: [{ filePrefix: '09-', headingIncludes: 'IT OFFICE AND CANVAS HELPDESK' }],
    weight: 12
  },
  {
    test: /\b(proctor|disciplinary|complaint|open door)\b/i,
    include: [{ filePrefix: '09-', headingIncludes: 'PROCTOR OFFICE' }],
    weight: 12
  },
  {
    test: /\b(registrar|profile|photo|ssc|admin building level 3|5000)\b/i,
    include: [{ filePrefix: '09-', headingIncludes: 'OFFICE OF THE REGISTRAR' }],
    weight: 11
  },
  {
    test: /\b(controller|c of e|exam office|2210|6830)\b/i,
    include: [{ filePrefix: '09-', headingIncludes: 'OFFICE OF THE CONTROLLER' }],
    weight: 11
  },
  {
    test: /\b(advising office|advising room|program officer|faculty advisor|940|942|943|938|cpc|career)\b/i,
    include: [
      { filePrefix: '09-', headingIncludes: 'ACADEMIC ADVISING' },
      { filePrefix: '09-', headingIncludes: 'ECE DEPARTMENT OFFICE' }
    ],
    weight: 11
  },
  // Code of conduct (strict trigger to avoid polluting regular lab/chapter queries)
  {
    test: /\b(smok(e|ing)|dhumpon|cigarette|vape|tobacco|alcohol|drug|weapon|knife|gun|proxy|hazira|cheating|nokol|plagiarism|cop(y|ying) exam|ragging|bully|harass|misconduct|behaviour|behavior|respect|social media|facebook post|promotion|property|theft|vandalism|bribe|parking|gari|code of conduct|punish|penalty|penalties|expel|expulsion|suspend|suspension|fine|warning letter|appeal|ta rule|teaching assistant)\b/i,
    include: [
      { filePrefix: '04-', headingIncludes: 'CONDUCT OVERVIEW' },
      { filePrefix: '04-', headingIncludes: 'PENALTY DEFINITIONS' }
    ],
    weight: 10
  },
  {
    test: /\b(faculty|initial|initials|professor|lecturer|adjunct|on leave|chair|chairman|coordinator|dean|sir|mam|madam|dmp|mathematics|physics|math faculty)\b/i,
    include: [{ filePrefix: '13-' }],
    weight: 9
  },
  // Site guide / tools / credits / electives overview
  {
    test: /\b(nsueee|this website|this site|ei site|cover page|assignment maker|lab cover|calculator|tool|tools|report outdated|submit resource|form|unofficial|who made|privacy|saved|localstorage)\b/i,
    include: [{ filePrefix: '01-' }],
    weight: 10
  },
  {
    test: /\b(total credit|how many credits|130|elective trail|trails|how many courses|curriculum summary|semester breakdown|open elective|degree credit|core course)\b/i,
    include: [{ filePrefix: '02-', headingIncludes: 'CURRICULUM SUMMARY' }],
    weight: 10
  }
];

const CONDUCT_CATEGORY_RULES: Array<{ test: RegExp; headingIncludes: string }> = [
  { test: /\b(smok\w*|dhumpon|cigarette\w*|vap\w*|tobacco|alcohol|drug\w*|weapon\w*|knife|gun\w*)\b/i, headingIncludes: 'Smoking, alcohol and weapons' },
  { test: /\b(proxy|hazira|attendance|id card|parking|gari|vehicle\w*)\b/i, headingIncludes: 'Attendance, ID card and parking' },
  { test: /\b(cheat\w*|nokol|plagiar\w*|exam\w*|script\w*|impersonat\w*|copy\w*)\b/i, headingIncludes: 'Exams and honesty' },
  { test: /\b(behav\w*|respect|ragging|bull\w*|harass\w*|fight\w*|threat\w*|insult\w*|dress|noise|misconduct)\b/i, headingIncludes: 'Behaviour and respect' },
  { test: /\b(social media|facebook|instagram|nsu name|logo|promot\w*|poster\w*|defam\w*|online)\b/i, headingIncludes: 'Social media, NSU name and promotions' },
  { test: /\b(property|money|theft|steal\w*|damage\w*|vandal\w*|brib\w*|fake receipt|forg\w*)\b/i, headingIncludes: 'Property and money' },
  { test: /\b(club\w*|ta|teaching assistant|society|fund\w*)\b/i, headingIncludes: 'Clubs and TAs' }
];

export function selectKnowledge(
  query: string,
  sections: KnowledgeSection[],
  maxContextChars: number = DEFAULT_MAX_CONTEXT_CHARS
): RouteResult {
  const normQ = normalizeText(query);
  const detectedCodes = extractCourseCodes(query);
  const detectedBanglish = hasBanglish(query);
  const scores = new Map<string, number>();

  const bump = (sec: KnowledgeSection, pts: number) => {
    scores.set(sec.id, (scores.get(sec.id) || 0) + pts);
  };

  const matchRule = (rule: TopicRule) => {
    if (!rule.test.test(query) && !rule.test.test(normQ)) return;
    for (const target of rule.include) {
      for (const sec of sections) {
        if (!sec.file.startsWith(target.filePrefix)) continue;
        if (target.headingIncludes && !sec.heading.toUpperCase().includes(target.headingIncludes.toUpperCase())) continue;
        bump(sec, rule.weight);
      }
    }
  };

  for (const rule of TOPIC_RULES) {
    matchRule(rule);
  }

  // Only include specific Code of Conduct categories when conduct-related words match
  // (Prevents lab ID card issuance questions or club join questions from pulling disciplinary rules.)
  const isConductIntent = /\b(conduct|rule|rules|offence|offense|penalty|penalties|punish\w*|fine|expel\w*|expulsion|suspend\w*|suspension|warning|smok\w*|dhumpon|cigarette\w*|vap\w*|alcohol|weapon\w*|proxy|hazira|cheat\w*|nokol|plagiar\w*|ragging|harass\w*|bull\w*|misconduct|parking|gari|social media|defam\w*|theft|vandal\w*|forg\w*|brib\w*|appeal|complaint)\b/i.test(normQ);
  if (isConductIntent) {
    for (const cr of CONDUCT_CATEGORY_RULES) {
      if (cr.test.test(query) || cr.test.test(normQ)) {
        for (const sec of sections) {
          if (sec.file.startsWith('04-') && sec.heading.toLowerCase().includes(cr.headingIncludes.toLowerCase())) {
            bump(sec, 12);
          }
        }
      }
    }
  }

  // Don't pull all 09-contacts sections when a single office was clearly matched
  const hasSpecificOffice =
    /\b(it helpdesk|helpdesk|canvas|rds|proctor|registrar|controller|c of e|financial aid|fao|advising office|advising room|ece office|ece department|department office)\b/i.test(normQ);
  if (hasSpecificOffice) {
    // Boost specifically named offices above the generic "office/room/floor" bump
    const boosts: Array<[RegExp, string]> = [
      [/\b(it helpdesk|helpdesk|canvas|rds|1400|01784)\b/i, 'IT OFFICE AND CANVAS HELPDESK'],
      [/\b(proctor)\b/i, 'PROCTOR OFFICE'],
      [/\b(financial aid|fao)\b/i, 'FINANCIAL AID OFFICE'],
      [/\b(registrar)\b/i, 'OFFICE OF THE REGISTRAR'],
      [/\b(controller|c of e)\b/i, 'OFFICE OF THE CONTROLLER'],
      [/\b(advising)\b/i, 'ACADEMIC ADVISING'],
      [/\b(ece department|ece office|department office)\b/i, 'ECE DEPARTMENT OFFICE']
    ];
    for (const [rx, targetHeading] of boosts) {
      if (rx.test(normQ)) {
        for (const sec of sections) {
          if (sec.file.startsWith('09-') && sec.heading.toUpperCase().includes(targetHeading)) {
            bump(sec, 12);
          }
        }
      }
    }
  }

  // Exact course-code matching (very high priority, avoids pulling all 98 courses!)
  if (detectedCodes.length > 0) {
    for (const sec of sections) {
      if (sec.file.startsWith('02-')) {
        const hit = detectedCodes.some((code) => sec.courseCodes.includes(code));
        if (hit) bump(sec, 18);
      } else if (sec.file.startsWith('03-') || sec.file.startsWith('05-')) {
        const hit = detectedCodes.some((code) => {
          const codeRe = new RegExp(`\\b${code.replace(' ', '\\s*')}\\b`, 'i');
          return codeRe.test(sec.body) || codeRe.test(sec.heading);
        });
        if (hit) bump(sec, 12);
      }
    }
  }

  // Lab equipment/software site lookup (11-labs-site.txt) when user mentions specific lab names
  const queryTokens = normQ
    .split(' ')
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  if (queryTokens.length > 0) {
    for (const sec of sections) {
      if (sec.file.startsWith('08-')) continue; // Glossary handled separately
      if (sec.file.startsWith('02-') && detectedCodes.length === 0 && !/trail|credit|elective|curriculum|capstone|intern/i.test(normQ)) {
        // Avoid dumping random individual courses on non-course questions unless title strongly matches
        let titleHits = 0;
        const hLow = normalizeText(sec.heading);
        for (const tok of queryTokens) {
          if (hLow.includes(tok)) titleHits += 1;
        }
        if (titleHits >= 2) bump(sec, titleHits * 4);
        continue;
      }
      if (sec.file.startsWith('04-') && !isConductIntent) continue;

      let hits = 0;
      for (const tok of queryTokens) {
        if (sec.lower.includes(tok)) hits += 1;
      }
      if (hits >= 2) {
        bump(sec, Math.min(hits * 1.5, 9));
      }
    }
  }

  // Rank candidates and prune low-relevance tail so we only send truly relevant sections
  const rawRanked = sections
    .filter((sec) => !sec.file.startsWith('08-') && (scores.get(sec.id) || 0) > 0)
    .sort((a, b) => {
      const diff = (scores.get(b.id) || 0) - (scores.get(a.id) || 0);
      if (diff !== 0) return diff;
      return a.chars - b.chars;
    });

  const topScore = rawRanked.length > 0 ? (scores.get(rawRanked[0].id) || 0) : 0;
  // Keep strong matches (score >= 40% of top score, min 6) plus any directly matched course/conflict sections
  const minScore = Math.max(6, topScore * 0.38);
  const ranked = rawRanked.filter((sec) => {
    const sc = scores.get(sec.id) || 0;
    if (sc >= minScore) return true;
    // Always retain matched 02-course blocks when explicit course codes were mentioned
    if (detectedCodes.length > 0 && sec.file.startsWith('02-') && sec.courseCodes.some((c) => detectedCodes.includes(c))) {
      return true;
    }
    return false;
  });

  // Fallback for very general questions ("help", "hi", "what can you do?")
  if (ranked.length === 0) {
    const fallbackSections = sections.filter(
      (s) =>
        (s.file.startsWith('01-') && s.heading === 'ABOUT NSUEEE') ||
        (s.file.startsWith('01-') && s.heading === 'WEBSITE PAGES AND FREE TOOLS') ||
        (s.file.startsWith('01-') && s.heading === 'OFFICIAL EVERGREEN NSU LINKS')
    );
    ranked.push(...fallbackSections);
  }

  const chosen: SelectedSection[] = [];
  let totalChars = 0;
  const maxSections = detectedCodes.length >= 2 ? 9 : 6;

  // Keep highest-relevance sections within context budget
  for (const sec of ranked) {
    if (chosen.length >= maxSections) break;
    const text = `[FILE: ${sec.file} | SECTION: ${sec.heading}]\n${sec.body}`;
    if (chosen.length > 0 && totalChars + text.length > maxContextChars) continue;
    chosen.push({
      id: sec.id,
      file: sec.file,
      heading: sec.heading,
      chars: text.length,
      text
    });
    totalChars += text.length;
  }

  // Keep a small note of relevant glossary terms only if Banglish detected and room remains
  if (detectedBanglish) {
    const glossary = sections.filter((s) => s.file.startsWith('08-') && s.heading === 'NSU ACADEMIC AND ADMIN BANGLISH MAPPING');
    if (glossary.length > 0 && totalChars + glossary[0].chars < maxContextChars + 2600) {
      const g = glossary[0];
      const text = `[FILE: ${g.file} | SECTION: ${g.heading}]\n${g.body}`;
      chosen.push({ id: g.id, file: g.file, heading: g.heading, chars: text.length, text });
      totalChars += text.length;
    }
  }

  return {
    sections: chosen,
    contextText: chosen.map((s) => s.text).join('\n\n---\n\n'),
    totalChars,
    detectedBanglish,
    detectedCodes
  };
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our',
  'out', 'has', 'how', 'who', 'did', 'get', 'may', 'new', 'now', 'old', 'see', 'way', 'its', 'let',
  'put', 'say', 'she', 'too', 'use', 'what', 'when', 'where', 'which', 'with', 'from', 'that', 'this',
  'have', 'will', 'your', 'does', 'into', 'than', 'then', 'about', 'after', 'before', 'also', 'need',
  'want', 'tell', 'know', 'nsu', 'eee', 'bseee', 'student', 'course', 'courses', 'koto', 'kobe', 'koy',
  'koyta', 'kothay', 'kivabe', 'ache', 'lagbe', 'dite', 'korte', 'hobe', 'hoy', 'hole', 'korle', 'naki',
  'shudhu', 'chara', 'bhai', 'vai', 'amar', 'ami', 'ekhon', 'kon', 'konta', 'theke', 'jonno', 'niye',
  'diye', 'parbo', 'nibo', 'jabo', 'korbo', 'kore', 'ar', 'ba', 'ki', 'er', 'te'
]);
