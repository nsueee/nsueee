import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const COURSES_PATH = path.join(ROOT, 'src', 'data', 'courses.json');
const PRESETS_DIR = path.join(ROOT, 'workers', 'chat-bot', 'presets');
const OUT_PATH = path.join(PRESETS_DIR, 'batch-03-a-courses-labs.json');

const LAST_VERIFIED = '2026-12-30';

// Verified official URLs only (from src/data/courses.json, 05-labs-extra.txt, and knowledge-raw/gemini-research.txt)
const URL_BSEEE = 'https://ece.northsouth.edu/undergraduate/academics/programs/bs-eee/';
const URL_MAT116 = 'https://ece.northsouth.edu/courses/mat-116/';
const URL_CEE110 = 'https://ece.northsouth.edu/courses/cee-110/';
const URL_CSE225 = 'https://ece.northsouth.edu/courses/cse-225/';
const URL_CSE332 = 'https://ece.northsouth.edu/courses/cse-332/';
const URL_EEE299 = 'https://ece.northsouth.edu/courses/eee-299/';
const URL_EEE424 = 'https://ece.northsouth.edu/courses/eee-424-mobile-and-wireless-communication-system/';
const URL_LBA101 = 'https://ece.northsouth.edu/courses/lba-101/';
const URL_LBA102 = 'https://ece.northsouth.edu/courses/lba-102/';
const URL_LABS_DIR = 'https://ece.northsouth.edu/resources/laboratories/';
const URL_RESEARCH_LABS = 'https://ece.northsouth.edu/research-labs/';
const URL_PABX_2026 = 'https://www.northsouth.edu/newassets/images/IT/pabx-directory-02122026.pdf';
const URL_OFFERED_SUM25 = 'https://www.northsouth.edu/newassets/images/IT/252-offered-courses-list.pdf';
const URL_OFFERED_FALL25_1009 = 'https://www.northsouth.edu/newassets/images/IT/252-offered-courses-list-100925.pdf';
const URL_OFFERED_FALL25_1109 = 'https://www.northsouth.edu/newassets/images/IT/252-offered-courses-list-110925-v1.pdf';

const ALLOWED_URLS = new Set([
  URL_BSEEE,
  URL_MAT116,
  URL_CEE110,
  URL_CSE225,
  URL_CSE332,
  URL_EEE299,
  URL_EEE424,
  URL_LBA101,
  URL_LBA102,
  URL_LABS_DIR,
  URL_RESEARCH_LABS,
  URL_PABX_2026,
  URL_OFFERED_SUM25,
  URL_OFFERED_FALL25_1009,
  URL_OFFERED_FALL25_1109
]);

const coursesRaw = JSON.parse(fs.readFileSync(COURSES_PATH, 'utf8'));
const courseMap = new Map(coursesRaw.map((c) => [c.code, c]));

function getCourse(code) {
  const c = courseMap.get(code);
  if (!c) throw new Error(`Course not found in courses.json: ${code}`);
  return c;
}

function compactCode(code) {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function fmtCredits(cr) {
  return typeof cr === 'number' ? `${cr} ${cr === 1 ? 'credit' : 'credits'}` : String(cr);
}

function fmtCreditsBn(cr) {
  return typeof cr === 'number' ? `${cr} credit` : String(cr);
}

function fmtPrereqEn(c) {
  if (!c.prerequisites || c.prerequisites.length === 0) {
    if (c.creditsRequired) return `${c.creditsRequired} completed credits`;
    if (c.prerequisiteRule && c.prerequisiteRule !== 'None') return c.prerequisiteRule;
    return 'None';
  }
  const joined = c.prerequisites.map((group) => group.join(' or ')).join(' and ');
  if (c.creditsRequired) return `${joined} and ${c.creditsRequired} completed credits`;
  return joined;
}

function fmtPrereqBn(c) {
  if (!c.prerequisites || c.prerequisites.length === 0) {
    if (c.creditsRequired) return `${c.creditsRequired} completed credit`;
    if (c.prerequisiteRule && c.prerequisiteRule !== 'None') return c.prerequisiteRule;
    return 'kono prerequisite nei';
  }
  const joined = c.prerequisites.map((group) => group.join(' ba ')).join(' ebong ');
  if (c.creditsRequired) return `${joined} ebong ${c.creditsRequired} completed credit`;
  return joined;
}

/**
 * Helper to build standard verified fact entries directly from src/data/courses.json.
 * No prerequisite, credit, or semester is invented — every fact reads from courseMap.
 */
function buildCourseFact(opts) {
  const c = getCourse(opts.code);
  const labC = opts.labCode ? getCourse(opts.labCode) : null;
  const sourceUrl = opts.sourceUrl || URL_BSEEE;
  const sourceLabel = opts.sourceLabel || 'ECE BS-EEE 130-Credit Program Page';

  const codeDisplay = labC ? `${c.code} / ${labC.code}` : c.code;
  const crSummaryEn = labC
    ? `${fmtCredits(c.credits)} lecture + ${fmtCredits(labC.credits)} lab`
    : fmtCredits(c.credits);
  const crSummaryBn = labC
    ? `${fmtCreditsBn(c.credits)} lecture + ${fmtCreditsBn(labC.credits)} lab`
    : fmtCreditsBn(c.credits);

  const semTextEn =
    c.semester === 'UNVERIFIED'
      ? 'semester UNVERIFIED'
      : c.semester === null
        ? `${c.trail || 'major elective'} (semester varies by offering)`
        : `Semester ${c.semester}`;
  const semTextBn =
    c.semester === 'UNVERIFIED'
      ? 'semester UNVERIFIED'
      : c.semester === null
        ? `${c.trail || 'major elective'} (offering onujayi semester thik hoy)`
        : `Semester ${c.semester}`;

  const labNoteEn = labC
    ? `Companion lab ${labC.code} (${fmtCredits(labC.credits)}) must be registered together with theory.`
    : c.lab === 'yes'
      ? 'Includes a mandatory lab component.'
      : c.lab === 'UNVERIFIED'
        ? 'Lab requirement status is UNVERIFIED in the dataset.'
        : 'No lab component required.';
  const labNoteBn = labC
    ? `Companion lab ${labC.code} (${fmtCreditsBn(labC.credits)}) theory er sathe eksathe register korte hoy.`
    : c.lab === 'yes'
      ? 'Ete mandatory lab component ache.'
      : c.lab === 'UNVERIFIED'
        ? 'Lab requirement status dataset e UNVERIFIED.'
        : 'Kono lab component lage na.';

  const prereqEn = fmtPrereqEn(c);
  const prereqBn = fmtPrereqBn(c);

  const aliasTextEn = c.aliases && c.aliases.length > 0 ? ` Cross-listed / legacy alias: ${c.aliases.join(', ')}.` : '';
  const aliasTextBn = c.aliases && c.aliases.length > 0 ? ` Alias: ${c.aliases.join(', ')}.` : '';

  const statementEn =
    opts.statementEn ||
    `${codeDisplay} (${c.title}) is a ${crSummaryEn} ${c.category} course typically placed in ${semTextEn}. Prerequisite: ${prereqEn}. ${labNoteEn}${aliasTextEn}`;
  const statementBn =
    opts.statementBn ||
    `${codeDisplay} (${c.title}) holo ${crSummaryBn} er ${c.category} course, sadharonoto ${semTextBn} e rakha hoy. Prerequisite: ${prereqBn}. ${labNoteBn}${aliasTextBn}`;

  const caveatPartsEn = [];
  const caveatPartsBn = [];

  if (c.pdfWebDiscrepancy) {
    caveatPartsEn.push(`Discrepancy note: ${c.pdfWebDiscrepancy}`);
  }
  if (labC && labC.pdfWebDiscrepancy && labC.pdfWebDiscrepancy !== c.pdfWebDiscrepancy) {
    caveatPartsEn.push(`Lab note: ${labC.pdfWebDiscrepancy}`);
  }
  if (opts.extraCaveatEn) caveatPartsEn.push(opts.extraCaveatEn);
  if (opts.extraCaveatBn) caveatPartsBn.push(opts.extraCaveatBn);

  if (c.pdfWebDiscrepancy || opts.verifyNeeded) {
    caveatPartsEn.push('Verify active details on RDS or with ECE Advising before registering.');
    caveatPartsBn.push(
      opts.caveatBnOverride ||
        'PDF ebong website er tottho te difference thakte pare; register korar age RDS ba ECE Advising e check korun.'
    );
  }

  const baseCode = c.code;
  const compact = compactCode(baseCode);
  const shortTitle = opts.shortTitle || c.title;
  const labMentionEn = labC ? ` and ${labC.code}` : '';
  const labMentionBn = labC ? ` ar ${labC.code}` : '';

  const variants = opts.variants || [
    `What is the prerequisite for ${baseCode}${labMentionEn}?`,
    `How many credits is ${baseCode} (${shortTitle})?`,
    `Which semester is ${baseCode} placed in the BS-EEE course map?`,
    labC ? `Does ${baseCode} have a companion lab ${labC.code}?` : `Does ${baseCode} have a lab requirement?`,
    `${baseCode} course details for NSU BS-EEE`,
    `${baseCode}${labMentionBn} er prerequisite ki?`,
    `${baseCode} (${shortTitle}) koy credit er course?`,
    `BS-EEE course map e ${baseCode} kon semester e thake?`,
    labC ? `${baseCode} er sathe ki ${labC.code} lab nite hoy?` : `${baseCode} te ki lab ache?`,
    `NSU EEE te ${baseCode} course somporke bolo`
  ];

  const keywords = Array.from(
    new Set([
      baseCode.toLowerCase(),
      compact,
      ...(labC ? [labC.code.toLowerCase(), compactCode(labC.code)] : []),
      ...(c.aliases || []).map((a) => a.toLowerCase()),
      ...(opts.keywords || [])
    ])
  );

  const synonyms = Array.from(
    new Set([
      c.title.toLowerCase(),
      `${compact} prereq`,
      `${compact} credits`,
      ...(labC ? [`${compactCode(labC.code)} credits`] : []),
      ...(opts.synonyms || [])
    ])
  );

  const shortSummary =
    opts.shortSummary ||
    `${codeDisplay} (${c.title}): ${crSummaryEn}, ${semTextEn}, prereq ${prereqEn}${c.pdfWebDiscrepancy ? ' (PDF/web discrepancy — verify on RDS).' : '.'}`;

  const payload = {
    type: 'fact',
    statementEn,
    statementBn,
    ...(caveatPartsEn.length > 0 ? { caveatEn: caveatPartsEn.join(' ') } : {}),
    ...(caveatPartsBn.length > 0 ? { caveatBn: caveatPartsBn.join(' ') } : {}),
    source: {
      label: sourceLabel,
      url: sourceUrl,
      lastVerified: LAST_VERIFIED
    }
  };

  return {
    id: opts.id,
    type: 'fact',
    topic: opts.topic || 'courses_curriculum',
    status: 'pending_approval',
    shortSummary,
    variants,
    keywords,
    synonyms,
    blockerWords: opts.blockerWords,
    sourceUrl,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: opts.followUps || [
      'Which lab rooms were used for EEE lab courses in 2025?',
      'What are the scheduled time slots for EEE hardware labs?'
    ],
    ...(opts.oldDocFlag ? { oldDocFlag: opts.oldDocFlag } : {}),
    payload
  };
}

// ---------- PART 1: 50 BS-EEE COURSE & CURRICULUM PRESETS ----------
const courseEntries = [
  // 1-12: University Core / Humanities / Social Science / Bio
  buildCourseFact({
    id: 'course-eng-102',
    code: 'ENG 102',
    shortTitle: 'Intro to Composition',
    extraCaveatEn: 'Students with an admission-test waiver for ENG 102 must ensure the waiver is recorded on RDS.',
    extraCaveatBn: 'Admission test e ENG 102 waiver pele RDS e record ache kina check korun.',
    blockerWords: ['eng 105', 'eng 103', 'eng 111', 'eng 115', '4th term', '5th semester', 'registration hold', 'deadline'],
    followUps: ['What is the prerequisite for ENG 103?', 'Does BS-EEE require ENG 105?']
  }),
  buildCourseFact({
    id: 'course-eng-103',
    code: 'ENG 103',
    blockerWords: ['eng 105', 'eng 111', 'eng 115', '4th term', '5th semester', 'registration hold', 'deadline'],
    followUps: ['What is the prerequisite for ENG 111?', 'What is the prerequisite for BEN 205?']
  }),
  buildCourseFact({
    id: 'course-eng-111',
    code: 'ENG 111',
    extraCaveatEn: 'PDF p. 3 flowchart shows prerequisite ENG 103; PDF p. 2 table shifted/omitted that label.',
    extraCaveatBn: 'PDF p. 3 flowchart e prerequisite ENG 103 dekhano ache; PDF p. 2 table e label shifted chilo.',
    verifyNeeded: true,
    caveatBnOverride: 'Register korar age RDS ba ECE Advising e verify kore nin.',
    blockerWords: ['eng 105', 'eng 115', '4th term', '5th semester', 'registration hold', 'deadline'],
    followUps: ['Does BS-EEE require ENG 105?', 'Which semester triggers a registration hold for unfinished English courses?']
  }),
  buildCourseFact({
    id: 'course-phi-101',
    code: 'PHI 101',
    statementEn:
      'PHI 101 (Introduction to Philosophy, 3 credits, no lab) is actively offered at NSU, but its role and semester in the BS-EEE 130-credit curriculum are UNVERIFIED. The BS-EEE Humanities table (9 credits) requires PHI 104 (Ethics), HIS 102, and HIS 103 — not PHI 101 — although PHI 101 still appears in course-description accordions on bs-eee/.',
    statementBn:
      'PHI 101 (Introduction to Philosophy, 3 credit, lab nei) NSU te offer hoy, kintu BS-EEE 130-credit curriculum e er role o semester UNVERIFIED. Humanities block e (9 credit) PHI 104 (Ethics), HIS 102, ebong HIS 103 lage — PHI 101 na — jodio bs-eee/ page er description list e PHI 101 ekhono ache.',
    shortSummary: 'PHI 101 (3 cr, semester UNVERIFIED): NOT in BS-EEE Humanities table (take PHI 104 for Ethics); verify with ECE Advising before using as Open Elective.',
    verifyNeeded: true,
    extraCaveatEn: 'Take PHI 104 for the required Ethics slot. Confirm with ECE Advising before taking PHI 101 as an Open Elective.',
    caveatBnOverride: 'Required Ethics slot er jonno PHI 104 nin. Open Elective hishebe PHI 101 nite chaile age ECE Advising o RDS e verify korun.',
    variants: [
      'Is PHI 101 required for BS-EEE Humanities?',
      'Should I take PHI 101 or PHI 104 in BS-EEE?',
      'How many credits is PHI 101 at NSU?',
      'Can I count PHI 101 as an Open Elective in BS-EEE?',
      'Why is PHI 101 listed as UNVERIFIED in the BS-EEE course map?',
      'BS-EEE te ki PHI 101 nite hoy?',
      'PHI 101 naki PHI 104 required NSU EEE te?',
      'PHI 101 koy credit er course ar kon semester e?',
      'PHI 101 ki Open Elective hishebe newa jabe?',
      'Course map e PHI 101 UNVERIFIED dekhacche keno?'
    ],
    keywords: ['philosophy', 'ethics'],
    synonyms: ['phi101 vs phi104', 'humanities phi'],
    blockerWords: ['lba 101', 'lba 102', 'his 102', 'his 103', 'eng 105'],
    followUps: ['What are the details for PHI 104 (Introduction to Ethics)?', 'How do EEE Major Electives and the Open Elective work?']
  }),
  buildCourseFact({
    id: 'course-phi-104',
    code: 'PHI 104',
    extraCaveatEn: 'Fulfills the required Ethics slot in the BS-EEE 130-credit Humanities block.',
    extraCaveatBn: 'BS-EEE 130-credit Humanities block er required Ethics slot e PHI 104 nite hoy.',
    blockerWords: ['lba 101', 'lba 102', 'his 102', 'his 103'],
    followUps: ['Is PHI 101 required for BS-EEE Humanities?', 'What are the details for HIS 102?']
  }),
  buildCourseFact({
    id: 'course-lba-101',
    code: 'LBA 101',
    sourceUrl: URL_LBA101,
    sourceLabel: 'ECE LBA 101 Course Page',
    statementEn:
      'LBA 101 (Bangladesh Culture and Heritage, 3 credits, no lab, semester UNVERIFIED) appears on legacy ECE pages and curriculum accordions, but active BS-EEE Humanities requirements specify HIS 103 (Emergence of Bangladesh). No LBA 101 offerings appeared in 2025 offered-courses searches.',
    statementBn:
      'LBA 101 (Bangladesh Culture and Heritage, 3 credit, lab nei, semester UNVERIFIED) purono ECE page o accordion e ache, kintu active BS-EEE Humanities requirement e HIS 103 (Emergence of Bangladesh) deya ache. 2025 er offered-courses search e LBA 101 offer howa dekha jayni.',
    shortSummary: 'LBA 101 (3 cr, legacy/UNVERIFIED): active BS-EEE Humanities uses HIS 103; verify with ECE Advising before registering for any LBA code.',
    verifyNeeded: true,
    caveatBnOverride: 'Kono LBA code register korar age ECE Advising ebong RDS e verify kore nin.',
    variants: [
      'Is LBA 101 still offered for NSU BS-EEE?',
      'What is the difference between LBA 101 and HIS 103?',
      'Why is LBA 101 marked UNVERIFIED in the course map?',
      'How many credits is LBA 101 Bangladesh Culture and Heritage?',
      'Should BS-EEE students register for LBA 101 or HIS 103?',
      'LBA 101 ki ekhon NSU te offer hoy?',
      'LBA 101 ar HIS 103 er moddhe parthokko ki?',
      'BS-EEE te ki LBA 101 nite hobe naki HIS 103?',
      'LBA 101 koy credit er course?',
      'Course map e LBA 101 UNVERIFIED keno?'
    ],
    keywords: ['bangladesh culture', 'legacy code'],
    synonyms: ['lba101 vs his103', 'lba code'],
    blockerWords: ['lba 102', 'his 102', 'phi 101', 'ban 205', 'eng 115'],
    followUps: ['What is LBA 102 in BS-EEE?', 'Should I take HIS 103 and BAN 205 or HIS 101 and ENG 115?']
  }),
  buildCourseFact({
    id: 'course-lba-102',
    code: 'LBA 102',
    sourceUrl: URL_LBA102,
    sourceLabel: 'ECE LBA 102 Course Page',
    statementEn:
      'LBA 102 (Introduction to World Civilization, 3 credits, no lab, semester UNVERIFIED) is a legacy code sharing the exact title of HIS 102. Archived ECE pages remain live, but active BS-EEE Humanities requirements and Fall 2025 offered-courses lists use HIS 102 instead of LBA 102.',
    statementBn:
      'LBA 102 (Introduction to World Civilization, 3 credit, lab nei, semester UNVERIFIED) ekta legacy code jar title HIS 102 er moto. Archived ECE page ekhono live ache, kintu active BS-EEE Humanities table o Fall 2025 offered-courses list e LBA 102 er bodole HIS 102 thake.',
    shortSummary: 'LBA 102 (3 cr, legacy/UNVERIFIED): same title as HIS 102; active tables and Fall 2025 lists use HIS 102 — verify with ECE Advising.',
    verifyNeeded: true,
    caveatBnOverride: 'Kono LBA code register korar age ECE Advising ebong RDS e verify kore nin.',
    variants: [
      'Is LBA 102 still required or offered for BS-EEE?',
      'How does LBA 102 relate to HIS 102?',
      'Why does the course map mark LBA 102 as UNVERIFIED?',
      'How many credits is LBA 102 Introduction to World Civilization?',
      'Should I register for LBA 102 or HIS 102?',
      'LBA 102 ki ekhon offer hoy BS-EEE er jonno?',
      'LBA 102 ar HIS 102 ki eki course?',
      'BS-EEE te LBA 102 naki HIS 102 nite hoy?',
      'LBA 102 koy credit?',
      'Course map e LBA 102 UNVERIFIED dekhacche keno?'
    ],
    keywords: ['world civilization', 'legacy code'],
    synonyms: ['lba102 vs his102', 'lba code'],
    blockerWords: ['lba 101', 'his 103', 'phi 101', 'ban 205', 'eng 115'],
    followUps: ['What are the details for HIS 102?', 'Is LBA 101 still offered for NSU BS-EEE?']
  }),
  buildCourseFact({
    id: 'course-his-102',
    code: 'HIS 102',
    blockerWords: ['his 103', 'his 101', 'lba 101', '163 batch', 'ban 205'],
    extraCaveatBn: 'ECE BS-EEE course listing e aki title er LBA 102 dekhay, kintu PDF o active table e HIS 102 ache; RDS e verify korun.',
    followUps: ['Is LBA 102 still required or offered for BS-EEE?', 'What are the details for PHI 104 (Introduction to Ethics)?']
  }),
  buildCourseFact({
    id: 'course-his-103',
    code: 'HIS 103',
    shortSummary: 'HIS 103 (Emergence of Bangladesh): 3 credits, no lab, Sem 7, choiceGroup HIS_101_OR_HIS_103 (PDF/web discrepancy vs LBA 101 — verify on RDS).',
    statementEn:
      'HIS 103 (Emergence of Bangladesh) is a 3-credit University Core Humanities course with no lab, placed in Semester 7 (part of choice group HIS_101_OR_HIS_103, counted once for 3 credits). Prerequisite is UNVERIFIED in the dataset because ECE BS-EEE course listing lists LBA 101 instead.',
    statementBn:
      'HIS 103 (Emergence of Bangladesh) holo 3 credit er University Core Humanities course, lab nei, Semester 7 e rakha hoy (choice group HIS_101_OR_HIS_103, ekbar 3 credit count hoy). Dataset e prerequisite UNVERIFIED, karon ECE BS-EEE course listing e LBA 101 lekha ache.',
    variants: [
      'How many credits is HIS 103 in BS-EEE?',
      'Which semester is HIS 103 placed in the BS-EEE course map?',
      'What is the title and category of HIS 103 at NSU?',
      'Does HIS 103 have any prerequisite or lab?',
      'Why does HIS 103 have a PDF/web discrepancy with LBA 101?',
      'BS-EEE te HIS 103 koy credit er course?',
      'HIS 103 kon semester e rakha hoy?',
      'HIS 103 er full name ar category ki?',
      'HIS 103 te kono lab ba prerequisite ache?',
      'HIS 103 ar LBA 101 discrepancy keno dekhay?'
    ],
    extraCaveatBn: 'PDF o BS-EEE program requirements table te HIS 103 ache, ar ECE BS-EEE course listing e LBA 101 lekha; register korar age RDS e degree audit check korun.',
    blockerWords: ['163 batch', '162', 'eng 115', 'ban 205', 'lba 102', 'his 102'],
    followUps: ['Should I take HIS 103 and BAN 205 or HIS 101 and ENG 115?', 'Is LBA 101 still offered for NSU BS-EEE?']
  }),
  buildCourseFact({
    id: 'course-ben-205',
    code: 'BEN 205',
    shortTitle: 'Bengali Language / BAN 205',
    shortSummary: 'BEN 205 / BAN 205 (Bengali Language & Literature): 3 credits, no lab, Sem 5, prereq ENG 103 (code discrepancy BEN 205 vs BAN 205).',
    variants: [
      'What is the prerequisite for BEN 205 (BAN 205)?',
      'How many credits is BAN 205 in BS-EEE?',
      'Which semester is BEN 205 placed in the course map?',
      'Is BEN 205 the same course as BAN 205?',
      'Does BAN 205 have a lab requirement?',
      'BEN 205 ba BAN 205 er prerequisite ki?',
      'BS-EEE te BAN 205 koy credit?',
      'BEN 205 kon semester e neya hoy?',
      'BEN 205 ar BAN 205 ki eki course?',
      'BAN 205 te ki lab ache?'
    ],
    keywords: ['ban 205', 'ban205', 'bangla language', 'bengali'],
    synonyms: ['ben205 vs ban205', 'bangla course'],
    extraCaveatBn: 'PDF e code BEN 205 ebong BS-EEE program requirements table te BAN 205 dekhay; register korar age RDS e exact code check korun.',
    blockerWords: ['163 batch', '162', 'eng 115', 'eng 105', 'his 101', 'his 103'],
    followUps: ['Should I take HIS 103 and BAN 205 or HIS 101 and ENG 115?', 'What is the prerequisite for ENG 103?']
  }),
  {
    id: 'course-eco-101-104',
    type: 'fact',
    topic: 'courses_curriculum',
    status: 'pending_approval',
    shortSummary: 'ECO 101 (Microeconomics) OR ECO 104 (Macroeconomics): pick one 3-credit course in Sem 9 (no lab, no prerequisite).',
    variants: [
      'Do I need to take both ECO 101 and ECO 104 in BS-EEE?',
      'How many credits does the ECO 101 / ECO 104 group count?',
      'Which semester is ECO 101 or ECO 104 placed in?',
      'What are the prerequisites for ECO 101 and ECO 104?',
      'ECO 101 Microeconomics vs ECO 104 Macroeconomics choice in BS-EEE',
      'BS-EEE te ki ECO 101 ar ECO 104 duitai nite hoy?',
      'ECO 101 ba ECO 104 kon semester e ar koy credit?',
      'ECO 101 o ECO 104 er kono prerequisite ache?',
      'Microeconomics naki Macroeconomics nibo BS-EEE te?',
      'ECO choice group e koy credit count hoy?'
    ],
    keywords: ['eco 101', 'eco 104', 'eco101', 'eco104', 'microeconomics', 'macroeconomics'],
    synonyms: ['economics choice group', 'eco choice'],
    blockerWords: ['eee 452', 'engineering economics', 'pol 101', 'soc 101'],
    sourceUrl: URL_BSEEE,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['What are the details for EEE 452 (Engineering Economics)?', 'How do EEE Major Electives and the Open Elective work?'],
    payload: {
      type: 'fact',
      statementEn: (() => {
        const e1 = getCourse('ECO 101');
        const e4 = getCourse('ECO 104');
        return `Pick one: ${e1.code} (${e1.title}, ${e1.credits} credits) OR ${e4.code} (${e4.title}, ${e4.credits} credits). Both sit in Semester ${e1.semester} as University Core choice group ${e1.choiceGroup} (counted once for ${e1.choiceGroupCreditsCountedOnce} credits, no lab, prerequisite: None).`;
      })(),
      statementBn: (() => {
        const e1 = getCourse('ECO 101');
        const e4 = getCourse('ECO 104');
        return `Je kono ekta nin: ${e1.code} (${e1.title}, ${e1.credits} credit) ba ${e4.code} (${e4.title}, ${e4.credits} credit). Duitai Semester ${e1.semester} e University Core choice group ${e1.choiceGroup} (ekbar ${e1.choiceGroupCreditsCountedOnce} credit count hoy, lab nei, prerequisite nei).`;
      })(),
      source: {
        label: 'ECE BS-EEE 130-Credit Program Page',
        url: URL_BSEEE,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  buildCourseFact({
    id: 'course-bio-103',
    code: 'BIO 103',
    shortSummary: 'BIO 103 (Biology I): 3 credits lecture ONLY in Sem 9 (prereq None); BIO 103L lab is NOT required for ECE students.',
    statementEn:
      'BIO 103 (Biology I) is a 3-credit University Core lecture course placed in Semester 9 with no prerequisite. The 1-credit BIO 103L lab is NOT required for ECE department students (removed from the BS-EEE curriculum).',
    statementBn:
      'BIO 103 (Biology I) holo 3 credit er University Core lecture course, Semester 9 e rakha hoy, kono prerequisite nei. 1 credit er BIO 103L lab ECE student der jonno lage na (BS-EEE curriculum theke bad deya hoyeche).',
    variants: [
      'Do BS-EEE students have to take BIO 103L lab?',
      'Is BIO 103 3 credits or 4 credits for NSU EEE?',
      'Which semester is BIO 103 placed in the BS-EEE course map?',
      'What is the prerequisite for BIO 103 Biology I?',
      'Was BIO 103L removed from the ECE curriculum?',
      'BS-EEE student der ki BIO 103L lab nite hoy?',
      'BIO 103 ki 3 credit naki 4 credit ECE te?',
      'BIO 103 kon semester e neya hoy?',
      'BIO 103 er kono prerequisite ache?',
      'BIO 103L ki curriculum theke bad deya hoyeche?'
    ],
    keywords: ['bio 103l', 'bio103l', 'biology', 'no lab'],
    synonyms: ['bio lab removed', 'biology lab ece'],
    blockerWords: ['che 101', 'phy 107', 'phy 108'],
    followUps: ['Does CHE 101 require CHE 101L?', 'What are the details for PHY 107 and PHY 107L?']
  }),

  // 13-27: SEPS Core Math, Physics, Chemistry, Programming, Drawing, Economics, Referenced CSE
  {
    id: 'course-mat-116',
    type: 'conflict',
    topic: 'courses_curriculum',
    status: 'pending_approval',
    shortSummary: 'MAT 116 (Pre-Calculus) credit conflict: BS-EEE 130-cr table lists 0 cr, while courses/mat-116/ and Fall 2025 sheet list 3.0 cr; financial aid covers it.',
    variants: [
      'Is MAT 116 a 0-credit or 3-credit course in BS-EEE?',
      'Does MAT 116 count toward the 130 BS-EEE degree credits?',
      'What is the prerequisite for MAT 116 Pre-Calculus?',
      'Does financial aid cover MAT 116 at NSU?',
      'Why do different NSU pages disagree on MAT 116 credits?',
      'MAT 116 ki BS-EEE te 0 credit naki 3 credit?',
      'MAT 116 ki 130 degree credit er moddhe count hoy?',
      'MAT 116 er prerequisite ki?',
      'Financial aid ki MAT 116 cover kore?',
      'MAT 116 credit niye official page e alada tottho keno?'
    ],
    keywords: ['mat 116', 'mat116', 'pre-calculus', 'precalculus', '0 credit', '3 credit'],
    synonyms: ['remedial math', 'mat 116 waiver', 'mat116 aid'],
    blockerWords: ['mat 120', 'mat 125', 'mat 130', 'mat 250', 'mat 350', 'mat 361'],
    sourceUrl: URL_MAT116,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Fall 2025 offered-courses sheet (filename retains "252", semester code 253)',
    followUps: ['What is the prerequisite for MAT 120 (Calculus-I)?', 'What is the prerequisite for MAT 125 (Linear Algebra)?'],
    payload: {
      type: 'conflict',
      topicEn: 'MAT 116 (Pre-Calculus) credit value (degree credit vs offered credit)',
      topicBn: 'MAT 116 (Pre-Calculus) er credit sonkha (degree credit bishoy)',
      versions: [
        {
          sourceLabel: 'ECE BS-EEE 130-credit curriculum PDF & BS-EEE program requirements table',
          sourceUrl: URL_BSEEE,
          valueEn: 'Lists MAT 116 in Semester 1 as 0 credits (non-credit toward the 130 degree credits; prerequisite: None).',
          valueBn: 'Semester 1 e MAT 116 ke 0 credit (130 degree credit e count hoy na; prerequisite: nei) dekhano ache.'
        },
        {
          sourceLabel: 'ECE MAT 116 course page (and ECE BS-EEE course listing)',
          sourceUrl: URL_MAT116,
          valueEn: 'Lists MAT 116 as 3 credits (description mentions High School Mathematics; financial aid covers MAT 116).',
          valueBn: 'MAT 116 ke 3 credit dekhano ache (description e High School Mathematics lekha; financial aid MAT 116 cover kore).'
        },
        {
          sourceLabel: 'NSU Offered Courses sheet (10 Sep 2025; semester code 253 / Fall 2025, filename uses "252")',
          sourceUrl: URL_OFFERED_FALL25_1009,
          valueEn: 'Lists MAT 116 as 3.0 credit hours (active remedial/prerequisite course offered by DMP).',
          valueBn: 'DMP er active offered course hishebe MAT 116 ke 3.0 credit dekhano ache.'
        }
      ],
      confirmWithEn: 'Check tuition billing treatment on RDS or Accounts Office; waived students must make sure the MAT 116 waiver is recorded in RDS before graduation.',
      confirmWithBn: 'RDS ba Accounts Office e tuition billing check korun; waiver thakle graduation er age RDS e record ache kina check korun.'
    }
  },
  buildCourseFact({
    id: 'course-mat-120',
    code: 'MAT 120',
    blockerWords: ['mat 116', 'mat 125', 'mat 130', 'mat 250', 'mat 350', 'mat 361'],
    followUps: ['What is the prerequisite for MAT 130 (Calculus II)?', 'What are the details for PHY 107 and PHY 107L?']
  }),
  buildCourseFact({
    id: 'course-mat-125',
    code: 'MAT 125',
    extraCaveatBn: 'ECE BS-EEE course listing e "MAT 116 or an adequate test score" lekha ache; PDF e shudhu MAT 116. RDS e verify korun.',
    blockerWords: ['mat 116', 'mat 120', 'mat 130', 'mat 250', 'mat 350', 'mat 361'],
    followUps: ['What is the prerequisite for EEE 342 (Control Engineering)?', 'What is the prerequisite for MAT 120 (Calculus-I)?']
  }),
  buildCourseFact({
    id: 'course-mat-130',
    code: 'MAT 130',
    blockerWords: ['mat 116', 'mat 120', 'mat 125', 'mat 250', 'mat 350', 'mat 361'],
    followUps: ['What is the prerequisite for MAT 250 (Calculus III)?', 'What are the details for PHY 108 and PHY 108L?']
  }),
  buildCourseFact({
    id: 'course-mat-250',
    code: 'MAT 250',
    blockerWords: ['mat 116', 'mat 120', 'mat 125', 'mat 130', 'mat 350', 'mat 361'],
    followUps: ['What is the prerequisite for MAT 350 (Engineering Mathematics)?', 'What is the prerequisite for MAT 361 (Probability and Statistics)?']
  }),
  buildCourseFact({
    id: 'course-mat-350',
    code: 'MAT 350',
    blockerWords: ['mat 116', 'mat 120', 'mat 125', 'mat 130', 'mat 250', 'mat 361'],
    followUps: ['What is the prerequisite for EEE 221 (Signals and Systems)?', 'What is the prerequisite for EEE 361 (Electromagnetic Fields & Waves)?']
  }),
  buildCourseFact({
    id: 'course-mat-361',
    code: 'MAT 361',
    blockerWords: ['mat 116', 'mat 120', 'mat 125', 'mat 130', 'mat 250', 'mat 350'],
    followUps: ['What is the prerequisite for EEE 321?', 'What is the prerequisite for MAT 250 (Calculus III)?']
  }),
  buildCourseFact({
    id: 'course-phy-107',
    code: 'PHY 107',
    labCode: 'PHY 107L',
    extraCaveatBn: 'ECE BS-EEE course listing e HSC/A Level Physics mention ache; PDF e shudhu MAT 120. RDS e verify korun.',
    blockerWords: ['phy 108', 'phy 108l', 'sac 509', 'sac 510', 'che 101'],
    followUps: ['Which rooms are used for PHY 107L?', 'What are the details for PHY 108 and PHY 108L?']
  }),
  buildCourseFact({
    id: 'course-phy-108',
    code: 'PHY 108',
    labCode: 'PHY 108L',
    extraCaveatBn: 'ECE BS-EEE course listing e MAT 240 lekha ache, kintu PDF e MAT 130 ebong PHY 107 dekhano; RDS e verify korun.',
    blockerWords: ['phy 107', 'phy 107l', 'che 101', 'eee 361'],
    followUps: ['What is the prerequisite for EEE 361 (Electromagnetic Fields & Waves)?', 'What are the details for CHE 101 and CHE 101L?']
  }),
  buildCourseFact({
    id: 'course-che-101',
    code: 'CHE 101',
    labCode: 'CHE 101L',
    blockerWords: ['phy 107', 'phy 108', 'bio 103'],
    followUps: ['Do BS-EEE students have to take BIO 103L lab?', 'What are the details for PHY 107 and PHY 107L?']
  }),
  buildCourseFact({
    id: 'course-eee-452',
    code: 'EEE 452',
    blockerWords: ['eco 101', 'eco 104', 'eee 499a', 'eee 499b'],
    followUps: ['What are the prerequisites for EEE 499A?', 'Do I need to take both ECO 101 and ECO 104 in BS-EEE?']
  }),
  {
    id: 'course-eee-154',
    type: 'conflict',
    topic: 'courses_curriculum',
    status: 'pending_approval',
    shortSummary: 'EEE 154 vs CEE 110 conflict: curriculum cross-lists CEE 110 (EEE 154) as 1 cr, but 2025 sheets list EEE 154 (1 cr) and CEE 110 CAD (3 cr) separately.',
    variants: [
      'Should BS-EEE students take EEE 154 or CEE 110 for Engineering Drawing?',
      'Is Engineering Drawing 1 credit or 3 credits in BS-EEE?',
      'What is the difference between EEE 154 and CEE 110?',
      'Which semester is EEE 154 placed in and what is its prerequisite?',
      'Does EEE 154 have a lab requirement?',
      'Engineering Drawing er jonno ami ki EEE 154 nibo naki CEE 110?',
      'EEE 154 ar CEE 110 er credit ki ek naki tin?',
      'EEE 154 kon semester e ar er prerequisite ki?',
      'BS-EEE te ki 3 credit CEE 110 nite hoy?',
      'CEE 110 ar EEE 154 niye conflict ki?'
    ],
    keywords: ['eee 154', 'cee 110', 'eee154', 'cee110', 'engineering drawing', 'cad'],
    synonyms: ['drawing course', 'lib 606', '1 credit drawing'],
    blockerWords: ['eee 299', 'eee 499', 'eee 141'],
    sourceUrl: URL_CEE110,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Fall 2025 offered-courses sheet (filename retains "252", semester code 253)',
    followUps: ['Which LIB rooms were used for EEE 154 and design courses in 2025?', 'What are the details for EEE 299 (Junior Design Project I)?'],
    payload: {
      type: 'conflict',
      topicEn: 'EEE 154 vs CEE 110 cross-listing and credits (Engineering Drawing)',
      topicBn: 'EEE 154 ebong CEE 110 er cross-listing ar credit (Engineering Drawing)',
      versions: [
        {
          sourceLabel: 'ECE BS-EEE curriculum & CEE 110 course page',
          sourceUrl: URL_CEE110,
          valueEn: 'Cross-lists "CEE 110 Engineering Drawing (EEE 154)" as 1 credit in Semester 1 (prerequisite: None; lab status UNVERIFIED in courses.json).',
          valueBn: 'Semester 1 e "CEE 110 Engineering Drawing (EEE 154)" ke 1 credit dekhano ache (prerequisite: nei; courses.json e lab status UNVERIFIED).'
        },
        {
          sourceLabel: 'NSU Offered Courses sheet (11 Sep 2025; semester code 253 / Fall 2025, filename uses "252")',
          sourceUrl: URL_OFFERED_FALL25_1109,
          valueEn: 'ECE offers EEE 154 (Engineering Drawing, 1.0 credit), while CEE separately offers CEE 110 (Computer Aided drawing [CAD] for Engineers, 3.0 credits).',
          valueBn: 'ECE alada bhabe EEE 154 (Engineering Drawing, 1.0 credit) offer kore, ar CEE alada bhabe CEE 110 (CAD for Engineers, 3.0 credit) offer kore.'
        }
      ],
      confirmWithEn: 'Check RDS before registering so BS-EEE students enroll in 1-credit EEE 154 rather than 3-credit CEE 110, or confirm with ECE Advising.',
      confirmWithBn: 'Register korar age RDS e check korun jate 3 credit CEE 110 er bodole 1 credit EEE 154 nite paren, ba ECE Advising e jiggesh korun.'
    }
  },
  buildCourseFact({
    id: 'course-cse-115',
    code: 'CSE 115',
    labCode: 'CSE 115L',
    extraCaveatBn: 'ECE BS-EEE course listing e prerequisite nei lekha ebong CSE 115L er standalone entry nei; PDF e MAT 116 dekhano ache. RDS e check korun.',
    blockerWords: ['cse 225', 'cse 332', 'lib 602', 'lib 603', '90-minute'],
    followUps: ['What are the weekly slots for CSE 115L?', 'Which LIB rooms were used for CSE 115L in 2025?']
  }),
  buildCourseFact({
    id: 'course-cse-225',
    code: 'CSE 225',
    sourceUrl: URL_CSE225,
    sourceLabel: 'ECE CSE 225 Course Page',
    statementEn:
      'CSE 225 is marked UNVERIFIED (referenced code only) in the BS-EEE course map JSON because it is NOT a core BS-EEE requirement (BS-EEE requires only CSE 115 + CSE 115L). Per ECE course page cse-225/, it is Data Structures and Algorithms (3 credits, prerequisite CSE 215, mandatory for BS-CSE) and is listed on bs-eee/ as a prerequisite for Robotics trail elective EEE 432 (Artificial Intelligence).',
    statementBn:
      'BS-EEE course map JSON e CSE 225 UNVERIFIED (shudhu referenced code) hishebe ache, karon eta BS-EEE core requirement na (core e shudhu CSE 115 + CSE 115L lage). ECE cse-225/ page onujayi eta Data Structures and Algorithms (3 credit, prerequisite CSE 215, BS-CSE er jonno mandatory), ar bs-eee/ page e EEE 432 (Artificial Intelligence) er prerequisite hishebe lekha ache.',
    shortSummary: 'CSE 225 (Data Structures & Algorithms, 3 cr, prereq CSE 215 per cse-225/): NOT BS-EEE core; referenced prereq for elective EEE 432 (UNVERIFIED in courses.json).',
    verifyNeeded: true,
    caveatBnOverride: 'EEE 432 target korle Open Elective plan ba instructor consent niye ECE Advising o RDS e verify korun.',
    variants: [
      'Is CSE 225 compulsory for NSU BS-EEE students?',
      'Why is CSE 225 marked UNVERIFIED in the BS-EEE course map?',
      'What is CSE 225 and its prerequisite?',
      'Why does EEE 432 list CSE 225 as a prerequisite?',
      'Can BS-EEE students skip CSE 225?',
      'CSE 225 ki BS-EEE te compulsory course?',
      'Course map e CSE 225 UNVERIFIED keno?',
      'CSE 225 ki course ar er prerequisite ki?',
      'EEE 432 nite ki CSE 225 lagbe?',
      'BS-EEE er jonno CSE 225 ki core na elective prereq?'
    ],
    keywords: ['data structures', 'cse 215'],
    synonyms: ['cse225 bseee', 'eee 432 prereq'],
    blockerWords: ['cse 115', 'cse 332', 'eee 336', 'lib 607'],
    followUps: ['Is CSE 332 compulsory for BS-EEE?', 'What are the details for EEE 432 (Artificial Intelligence)?']
  }),
  buildCourseFact({
    id: 'course-cse-332',
    code: 'CSE 332',
    sourceUrl: URL_CSE332,
    sourceLabel: 'ECE CSE 332 Course Page',
    statementEn:
      'CSE 332 is marked UNVERIFIED (referenced code only) in the BS-EEE course map JSON because it is NOT a core requirement in the current 130-credit BS-EEE curriculum. Per ECE course page cse-332/, it is Computer Organization and Architecture (3 credits, prerequisite CSE 231, cross-listed as EEE 336 / ETE 336, mandatory for BS-CSE) and is listed on bs-eee/ alongside CSE 225 as a prerequisite for elective EEE 432 (Artificial Intelligence).',
    statementBn:
      'BS-EEE course map JSON e CSE 332 UNVERIFIED (shudhu referenced code) hishebe ache, karon eta current 130-credit BS-EEE core requirement na. ECE cse-332/ page onujayi eta Computer Organization and Architecture (3 credit, prerequisite CSE 231, EEE 336 / ETE 336 cross-listed, BS-CSE er jonno mandatory), ar bs-eee/ page e CSE 225 er sathe EEE 432 er prerequisite hishebe lekha ache.',
    shortSummary: 'CSE 332 / EEE 336 (Computer Organization & Architecture, 3 cr, prereq CSE 231 per cse-332/): NOT BS-EEE core; referenced prereq for EEE 432 (UNVERIFIED in courses.json).',
    verifyNeeded: true,
    caveatBnOverride: 'EEE 432 target korle prerequisite ba instructor consent niye ECE Advising o RDS e verify korun.',
    variants: [
      'Is CSE 332 (EEE 336) compulsory for BS-EEE?',
      'Why is CSE 332 listed as UNVERIFIED in the BS-EEE course map?',
      'What is the title and prerequisite of CSE 332?',
      'How is CSE 332 connected to EEE 432?',
      'Was EEE 336 part of the legacy 135-credit curriculum?',
      'CSE 332 ba EEE 336 ki BS-EEE te compulsory?',
      'Course map e CSE 332 UNVERIFIED dekhacche keno?',
      'CSE 332 ki course ar prerequisite ki?',
      'EEE 432 er jonno ki CSE 332 lagbe?',
      'BS-EEE te CSE 332 keno mention kora ache?'
    ],
    keywords: ['eee 336', 'ete 336', 'computer organization'],
    synonyms: ['cse332 bseee', 'eee336'],
    blockerWords: ['cse 115', 'cse 225', 'cse 231l'],
    followUps: ['Is CSE 225 compulsory for NSU BS-EEE students?', 'What are the details for EEE 432 (Artificial Intelligence)?']
  }),

  // 28-49: EEE Major Core + Design/Capstone + Key Electives
  buildCourseFact({
    id: 'course-eee-141',
    code: 'EEE 141',
    labCode: 'EEE 141L',
    extraCaveatBn: 'ECE BS-EEE course listing e prerequisite MAT 120 lekha ache, kintu PDF e kono prerequisite nei. RDS e verify korun.',
    blockerWords: ['eee 241', 'eee 111', 'sac 508', '3h10m'],
    followUps: ['What are the details for EEE 241 and EEE 241L?', 'Which SAC rooms were used for EEE 141L in 2025?']
  }),
  buildCourseFact({
    id: 'course-eee-241',
    code: 'EEE 241',
    labCode: 'EEE 241L',
    extraCaveatBn: 'ECE BS-EEE course listing e ETE 141 alias mention ache; PDF e EEE 141 dekhano. RDS e verify korun.',
    blockerWords: ['eee 141', 'eee 111', 'eee 363', 'sac 506'],
    followUps: ['What are the details for EEE 363 and EEE 363L?', 'Which SAC rooms were used for EEE 241L in 2025?']
  }),
  buildCourseFact({
    id: 'course-eee-111',
    code: 'EEE 111',
    labCode: 'EEE 111L',
    extraCaveatBn: 'ECE BS-EEE course listing e ETE 141 alias mention ache; PDF e EEE 141 dekhano. RDS e verify korun.',
    blockerWords: ['eee 311', 'eee 211', 'eee 141', 'sac 504', 'sac 508'],
    followUps: ['What are the details for EEE 311 and EEE 311L?', 'What are the details for EEE 211 and EEE 211L?']
  }),
  buildCourseFact({
    id: 'course-eee-211',
    code: 'EEE 211',
    labCode: 'EEE 211L',
    extraCaveatEn: 'Note: courses.json lists EEE 211L as 0 credits, whereas Fall 2025 offered-courses sheets show 1.0 credit — see the lab credit conflict.',
    extraCaveatBn: 'PDF e EEE 111 o EEE 211L (0 credit) ache, kintu ECE BS-EEE course listing e CSE 173 o CSE 231L ar 2025 sheet e EEE 211L 1.0 credit dekhay. RDS e check korun.',
    blockerWords: ['eee 311', 'eee 111', 'cse 231l', 'sac 801'],
    followUps: ['Is EEE 211L, EEE 312L, or EEE 362L 0 credits or 1 credit?', 'Which SAC room was used for EEE 211L in 2025?']
  }),
  buildCourseFact({
    id: 'course-eee-311',
    code: 'EEE 311',
    labCode: 'EEE 311L',
    extraCaveatBn: 'ECE BS-EEE course listing e ETE 111 alias mention ache; PDF e EEE 111 dekhano. RDS e verify korun.',
    blockerWords: ['eee 111', 'eee 312', 'sac 504'],
    followUps: ['What are the details for EEE 312 and EEE 312L?', 'Which SAC rooms were used for EEE 311L in 2025?']
  }),
  buildCourseFact({
    id: 'course-eee-221',
    code: 'EEE 221',
    extraCaveatBn: 'ECE BS-EEE course listing e shudhu MAT 350 o EEE 221L mention ache; PDF e MAT 350 ebong CSE 115, kono lab nei. RDS e verify korun.',
    blockerWords: ['eee 321', 'eee 342', 'mat 350'],
    followUps: ['What are the details for EEE 342 and EEE 342L?', 'What are the details for EEE 321 and EEE 321L?']
  }),
  buildCourseFact({
    id: 'course-eee-361',
    code: 'EEE 361',
    blockerWords: ['eee 362', 'eee 363', 'phy 108'],
    followUps: ['What are the details for PHY 108 and PHY 108L?', 'What are the details for EEE 362 and EEE 362L?']
  }),
  buildCourseFact({
    id: 'course-eee-342',
    code: 'EEE 342',
    labCode: 'EEE 342L',
    extraCaveatBn: 'ECE BS-EEE course listing e shudhu EEE 221 lekha; PDF e EEE 221 ebong MAT 125. RDS e verify korun.',
    blockerWords: ['eee 221', 'eee 321', 'lib 607'],
    followUps: ['What are the prerequisites for EEE 499A?', 'Which LIB rooms were used for EEE 342L in 2025?']
  }),
  buildCourseFact({
    id: 'course-eee-363',
    code: 'EEE 363',
    labCode: 'EEE 363L',
    extraCaveatBn: 'ECE BS-EEE course listing e shudhu EEE 241 lekha; PDF e EEE 241 ebong EEE 111. RDS e verify korun.',
    blockerWords: ['eee 362', 'eee 361', 'sac 501'],
    followUps: ['What are the details for EEE 362 and EEE 362L?', 'Which SAC rooms were used for EEE 363L in 2025?']
  }),
  buildCourseFact({
    id: 'course-eee-312',
    code: 'EEE 312',
    labCode: 'EEE 312L',
    extraCaveatEn: 'Note: courses.json lists EEE 312L as 0 credits, whereas Fall 2025 offered-courses sheets show 1.0 credit — see the lab credit conflict.',
    extraCaveatBn: 'ECE BS-EEE course listing e EEE 211 o MAT 350 lekha, PDF e EEE 311. Ar 2025 sheet e EEE 312L 1.0 credit dekhay. RDS e check korun.',
    blockerWords: ['eee 311', 'eee 362', 'sac 501'],
    followUps: ['Is EEE 211L, EEE 312L, or EEE 362L 0 credits or 1 credit?', 'What are the prerequisites for EEE 499A?']
  }),
  buildCourseFact({
    id: 'course-eee-362',
    code: 'EEE 362',
    labCode: 'EEE 362L',
    extraCaveatEn: 'Note: courses.json lists EEE 362L as 0 credits, whereas Fall 2025 offered-courses sheets show 1.0 credit — see the lab credit conflict.',
    extraCaveatBn: 'ECE BS-EEE course listing e EEE 241 lekha, PDF e EEE 363. Ar 2025 sheet e EEE 362L 1.0 credit dekhay. RDS e check korun.',
    blockerWords: ['eee 363', 'eee 361', 'sac 501'],
    followUps: ['Is EEE 211L, EEE 312L, or EEE 362L 0 credits or 1 credit?', 'What are the prerequisites for EEE 499A?']
  }),
  buildCourseFact({
    id: 'course-eee-321',
    code: 'EEE 321',
    labCode: 'EEE 321L',
    extraCaveatEn: 'Note: both courses.json and the 2025 offered-courses sheet list EEE 321L as 0 credits.',
    extraCaveatBn: 'courses.json ebong 2025 offered-courses sheet duitatei EEE 321L 0 credit dekhano ache.',
    blockerWords: ['eee 221', 'eee 342', 'eee 422'],
    followUps: ['Is the lab room for EEE 321L publicly listed?', 'What are the prerequisites for EEE 499A?']
  }),
  buildCourseFact({
    id: 'course-eee-299',
    code: 'EEE 299',
    sourceUrl: URL_EEE299,
    sourceLabel: 'ECE EEE 299 Course Page',
    shortSummary: 'EEE 299 (Junior Design Project I): 1 credit, Sem 6, prereq 60 completed credits, lab status UNVERIFIED (verify on RDS).',
    verifyNeeded: true,
    extraCaveatEn: 'Lab status is UNVERIFIED in courses.json, though 2025 schedules list single 90-minute weekly slots (e.g. LIB 608).',
    caveatBnOverride: 'Lab status dataset e UNVERIFIED, ar flowchart e dashed line thakleo PDF footnote e 60 completed credit lekha; RDS e check korun.',
    blockerWords: ['eee 499a', 'eee 499b', 'eee 498', '100 credit', 'lib 608'],
    followUps: ['What are the prerequisites for EEE 499A?', 'What are the weekly slots for EEE 154, EEE 299, and EEE 499A/B?']
  }),
  buildCourseFact({
    id: 'course-eee-499b',
    code: 'EEE 499B',
    shortSummary: 'EEE 499B (Senior Design II): 1.5 credits, lab yes, Sem 12, prereq EEE 499A (aliases CSE 499B, ETE 499B).',
    blockerWords: ['499a prereq', 'senior design 1', 'eee 498', '498r', 'internship', 'report template'],
    followUps: ['What are the prerequisites for EEE 499A?', 'What are the weekly slots for EEE 154, EEE 299, and EEE 499A/B?']
  }),
  buildCourseFact({
    id: 'course-eee-410',
    code: 'EEE 410',
    shortTitle: 'Semiconductor Devices',
    blockerWords: ['eee 411', 'eee 415', 'eee 111'],
    followUps: ['What are the details for EEE 411 (Introduction to VLSI Design)?', 'How do EEE Major Electives and the Open Elective work?']
  }),
  buildCourseFact({
    id: 'course-eee-411',
    code: 'EEE 411',
    shortTitle: 'VLSI Design',
    blockerWords: ['eee 410', 'eee 413', 'eee 414', 'eee 415'],
    followUps: ['What are the details for EEE 410 (Semiconductor Devices)?', 'Which ECE teaching laboratories are listed online?']
  }),
  buildCourseFact({
    id: 'course-eee-422',
    code: 'EEE 422',
    shortTitle: 'Digital Communications',
    blockerWords: ['eee 424', 'eee 426', 'eee 321'],
    followUps: ['What are the details for EEE 424 (Mobile and Wireless Communication System)?', 'What are the details for EEE 426 (Fiber Optic Communication System)?']
  }),
  buildCourseFact({
    id: 'course-eee-424',
    code: 'EEE 424',
    shortTitle: 'Mobile & Wireless Comm',
    sourceUrl: URL_EEE424,
    sourceLabel: 'ECE EEE 424 Course Page',
    shortSummary: 'EEE 424 (Mobile and Wireless Communication System): 3 cr, Communications trail, prereq EEE 422, lab UNVERIFIED, offering frequency UNVERIFIED.',
    verifyNeeded: true,
    extraCaveatEn: 'Lab status is UNVERIFIED in courses.json and semester offering frequency is UNVERIFIED (confirmed in Fall 2021, not confirmed in 2025 offered-courses snippets). Prerequisite table says None while description text says EEE 422.',
    caveatBnOverride: 'Lab status o semester offering frequency UNVERIFIED (Fall 2021 e offer chilo, 2025 snippet e pawa jayni). Description e prerequisite EEE 422 lekha; RDS e check korun.',
    blockerWords: ['eee 422', 'eee 426', 'eee 427', 'eee 428'],
    followUps: ['What are the details for EEE 422 (Principles of Digital Communications)?', 'How do EEE Major Electives and the Open Elective work?']
  }),
  buildCourseFact({
    id: 'course-eee-426',
    code: 'EEE 426',
    shortTitle: 'Fiber Optic Comm',
    blockerWords: ['eee 422', 'eee 424', 'eee 427', 'eee 428'],
    followUps: ['What are the details for EEE 422 (Principles of Digital Communications)?', 'Which ECE teaching laboratories are listed online?']
  }),
  buildCourseFact({
    id: 'course-eee-432',
    code: 'EEE 432',
    shortTitle: 'Artificial Intelligence',
    extraCaveatEn: 'Note: CSE 225 and CSE 332 are NOT BS-EEE core courses; consult ECE Advising regarding prerequisites or instructor consent.',
    extraCaveatBn: 'CSE 225 ebong CSE 332 BS-EEE core course na; prerequisite ba instructor consent er jonno ECE Advising e check korun.',
    blockerWords: ['eee 433', 'eee 436', 'eee 468'],
    followUps: ['Is CSE 225 compulsory for NSU BS-EEE students?', 'Is CSE 332 compulsory for BS-EEE?']
  }),
  buildCourseFact({
    id: 'course-eee-468',
    code: 'EEE 468',
    shortTitle: 'Computer Vision',
    extraCaveatBn: 'BS-EEE program requirements table te Power trail e Sustainable Energy ebong Robotics trail e Computer Vision duitai EEE 468 lekha; ECE BS-EEE course listing e shudhu Computer Vision ache. RDS e verify korun.',
    blockerWords: ['eee 432', 'eee 433', 'eee 436'],
    followUps: ['What are the details for EEE 432 (Artificial Intelligence)?', 'How do EEE Major Electives and the Open Elective work?']
  }),
  buildCourseFact({
    id: 'course-eee-471',
    code: 'EEE 471',
    shortTitle: 'Digital Signal Processing',
    blockerWords: ['eee 421', 'eee 423', 'eee 331'],
    followUps: ['Which ECE teaching laboratories are listed online?', 'How do EEE Major Electives and the Open Elective work?']
  }),

  // 50: Major Elective Trails + Open Elective slot (ELECT1, ELECT2, ELECT3, OPEN ELECT)
  {
    id: 'course-elective-trails',
    type: 'list',
    topic: 'courses_curriculum',
    status: 'pending_approval',
    shortSummary: 'BS-EEE electives: 3 Major Electives (9 cr across 5 trails: min 2 from one trail + 1 from another) plus 1 Open Elective (3 cr, Sem 12).',
    variants: [
      'How many Major Electives and Open Electives are required in BS-EEE?',
      'What are the 5 elective trails in NSU BS-EEE?',
      'Can I take all 3 EEE Major Electives from the same trail?',
      'What counts as the Open Elective (3 credits) in BS-EEE?',
      'Which semesters have ELECT1, ELECT2, ELECT3, and OPEN ELECT?',
      'BS-EEE te koyta Major Elective ar koyta Open Elective lage?',
      'NSU BS-EEE te kon kon elective trail ache?',
      'Tin ta Major Elective ki aki trail theke newa jay?',
      'Open Elective 3 credit e ki onno department er course newa jay?',
      'ELECT1, ELECT2, ELECT3 kon semester e thake?'
    ],
    keywords: ['elect1', 'elect2', 'elect3', 'open elect', 'open elective', 'major elective', 'trails'],
    synonyms: ['elective trails', '5 trails', 'eee electives'],
    blockerWords: ['eee 424', 'eee 468', 'eee 432', 'eee 499'],
    sourceUrl: URL_BSEEE,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['What are the details for EEE 432 (Artificial Intelligence)?', 'What are the details for EEE 411 (Introduction to VLSI Design)?'],
    payload: {
      type: 'list',
      introEn: 'BS-EEE (130-credit curriculum) elective slots and 5 Major Elective trails:',
      introBn: 'BS-EEE (130-credit curriculum) er elective slot ar 5 ta Major Elective trail:',
      itemsEn: [
        'Major Elective slots: ELECT1 (Sem 11, 3 cr), ELECT2 (Sem 11, 3 cr), ELECT3 (Sem 12, 3 cr) — choose minimum 2 courses from one trail and the remaining 1 from any other trail (per BS-EEE program requirements table).',
        'Open Elective slot: OPEN ELECT (Sem 12, 3 cr, no lab) — any 3-credit course from any EEE trail or any other NSU department.',
        'Solid State Electronics Trail (e.g. EEE 410, 411, 413, 414, 415, 491).',
        'Power System Engineering Trail (e.g. EEE 461, 462, 464, 465, 492).',
        'Communications Engineering Trail (e.g. EEE 422, 424, 426, 427, 428, 493).',
        'Robotics and Intelligence System Trail (e.g. EEE 432, 433, 436, 453, 468, 494).',
        'Telecommunication System Trail (e.g. EEE 331, 421, 423, 451, 471, 495).'
      ],
      itemsBn: [
        'Major Elective slot: ELECT1 (Sem 11, 3 cr), ELECT2 (Sem 11, 3 cr), ELECT3 (Sem 12, 3 cr) — ekta trail theke minimum 2 ta ebong onno je kono trail theke 1 ta course nite hoy (BS-EEE program requirements table onujayi).',
        'Open Elective slot: OPEN ELECT (Sem 12, 3 cr, lab nei) — je kono EEE trail ba NSU er onno je kono department er 3 credit course.',
        'Solid State Electronics Trail (udahoron: EEE 410, 411, 413, 414, 415, 491).',
        'Power System Engineering Trail (udahoron: EEE 461, 462, 464, 465, 492).',
        'Communications Engineering Trail (udahoron: EEE 422, 424, 426, 427, 428, 493).',
        'Robotics and Intelligence System Trail (udahoron: EEE 432, 433, 436, 453, 468, 494).',
        'Telecommunication System Trail (udahoron: EEE 331, 421, 423, 451, 471, 495).'
      ],
      caveatEn: 'Verify active elective offerings and trail prerequisites on RDS before advising.',
      caveatBn: 'Advising er age RDS e active elective offering ebong prerequisite check korun.',
      source: {
        label: 'ECE BS-EEE 130-Credit Program Page',
        url: URL_BSEEE,
        lastVerified: LAST_VERIFIED
      }
    }
  }
];

// ---------- PART 2: 13 LAB PRESETS (from 05-labs-extra.txt & 11-labs-site.txt) ----------
// NOTE: Intentionally excludes lab-component-id-rule (banned — originated from a hiring ad).
const labEntries = [
  {
    id: 'lab-ece-teaching-overview',
    type: 'list',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'Named ECE teaching labs: Circuits, Electronics, Machines, Power Electronics, Transmission/Distribution, Control, Signals/Comm, VLSI/Verilog, Fiber Optic, plus 8 Computer Labs & software labs.',
    variants: [
      'Which ECE teaching laboratories does NSU have?',
      'What teaching labs are listed on the ECE laboratories page?',
      'Does NSU ECE have Power Electronics, VLSI, and Control Systems labs?',
      'How many general computer labs does the ECE department list?',
      'Overview of NSU ECE lab facilities',
      'NSU ECE te kon kon teaching lab ache?',
      'ECE laboratories page e ki ki lab er nam deya ache?',
      'NSU te ki VLSI, Control Systems ar Power Electronics lab ache?',
      'ECE department e koyta computer lab ache?',
      'NSU ECE lab facility somporke jante chai'
    ],
    keywords: ['teaching labs', 'laboratories', 'vlsi lab', 'machines lab', 'control lab', '8 computer labs'],
    synonyms: ['ece lab list', 'lab facilities', 'power electronics lab'],
    blockerWords: ['research lab', 'house #225', '6791', 'safety', 'open hours', 'report', 'room number', 'sac 501'],
    sourceUrl: URL_LABS_DIR,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Legacy hardware/software specs (e.g. Win 7, Oracle 11g) on ECE labs page',
    followUps: ['Which research labs does ECE list?', 'What are the AI and Robotics labs at House #225?'],
    payload: {
      type: 'list',
      introEn: 'Teaching laboratories listed on the ECE Laboratories page:',
      introBn: 'ECE Laboratories page e listed teaching lab gulo:',
      itemsEn: [
        'Electrical Circuit Lab (DC & AC circuit theorems, rectifiers, resonance).',
        'Electronics Lab (Electronics-I, Communication Electronics, Digital Electronics).',
        'Electrical Machines Lab (DC/AC machines, synchronous & induction motors, transformers, Lab-Volt rigs).',
        'Power Electronics Lab (DC-DC, AC-AC, DC-AC inverters, controlled/uncontrolled rectifiers).',
        'Electrical Transmission & Distribution Systems Lab (power flow, faults, synchronization).',
        'Control Systems Lab (MATLAB/Simulink, PLC, LV Servo Motor, DC motor, wind turbine).',
        'Signals, Systems & Communication Lab (LTI, AM/FM/QAM/PCM/PSK, DSP filtering).',
        'VLSI & Verilog HDL Lab (Microwind, ModelSim, Xilinx, Quartus II, FPGA boards).',
        'Fiber Optic Communication System Lab (attenuation, WDM, FBG, EDFA, OptiSystem).',
        '8 Computer Labs (C programming) plus Software Engineering, Database & Information System, Internet & Web Programming, and Information Systems & Machine Learning labs.'
      ],
      itemsBn: [
        'Electrical Circuit Lab (DC o AC circuit theorem, rectifier, resonance).',
        'Electronics Lab (Electronics-I, Communication Electronics, Digital Electronics).',
        'Electrical Machines Lab (DC/AC machine, synchronous o induction motor, transformer, Lab-Volt rig).',
        'Power Electronics Lab (DC-DC, AC-AC, DC-AC inverter, controlled/uncontrolled rectifier).',
        'Electrical Transmission & Distribution Systems Lab (power flow, fault, synchronization).',
        'Control Systems Lab (MATLAB/Simulink, PLC, LV Servo Motor, DC motor, wind turbine).',
        'Signals, Systems & Communication Lab (LTI, AM/FM/QAM/PCM/PSK, DSP filtering).',
        'VLSI & Verilog HDL Lab (Microwind, ModelSim, Xilinx, Quartus II, FPGA board).',
        'Fiber Optic Communication System Lab (attenuation, WDM, FBG, EDFA, OptiSystem).',
        '8 ta Computer Lab (C programming), er sathe Software Engineering, Database & Information System, Internet & Web Programming, ebong Information Systems & Machine Learning lab.'
      ],
      caveatEn: 'Warning: the official ECE page still lists legacy hardware/software specs (e.g. Windows 7, 4 GB RAM, Oracle 11g) and omits room numbers, hours, safety rules, and report rules.',
      caveatBn: 'Sotorkota: official ECE page e ekhono purono hardware/software spec (jemon Windows 7, 4 GB RAM, Oracle 11g) lekha ache ebong room number, somoy, safety rule ba report rule nei.',
      source: {
        label: 'ECE Laboratories Page',
        url: URL_LABS_DIR,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-ece-research-labs',
    type: 'list',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'ECE research labs listed online: NSUHCI-DIAL, TnR Lab, NSU Optics Lab, Mahzabeen Lab, plus Information Systems & ML Lab (est. 2005).',
    variants: [
      'Which research labs does the NSU ECE department have?',
      'What are NSU Optics Lab, TnR Lab, and Mahzabeen Lab?',
      'Is there an HCI or biomedical research lab in ECE?',
      'Where can I find the list of ECE research laboratories?',
      'Does ECE have a machine learning research lab?',
      'NSU ECE department e kon kon research lab ache?',
      'Optics Lab, TnR Lab ar Mahzabeen Lab kiser lab?',
      'ECE te ki biomedical ba HCI research lab ache?',
      'ECE research laboratory list kothay dekha jay?',
      'Machine learning er jonno ECE research lab ache ki?'
    ],
    keywords: ['research labs', 'nsuhci-dial', 'tnr lab', 'optics lab', 'mahzabeen lab', 'biosensors'],
    synonyms: ['ece research', 'biomedical lab', 'hci lab'],
    blockerWords: ['house #225', '6791', '6792', 'teaching lab', 'sac 501', 'open hours', 'safety'],
    sourceUrl: URL_RESEARCH_LABS,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['Where are the AI and Robotics labs at House #225?', 'Which ECE teaching laboratories does NSU have?'],
    payload: {
      type: 'list',
      introEn: 'Research laboratories listed for the NSU Department of ECE:',
      introBn: 'NSU ECE Department er listed research lab gulo:',
      itemsEn: [
        'NSUHCI-DIAL (Human-Computer Interaction).',
        'TnR Lab (Biomedical Engineering, est. 2017).',
        'NSU Optics Lab (Electromagnetics, Optics, Applied ML for EEE & CSE, est. 2017).',
        'Mahzabeen Lab (Biosensors, Wearables, IoT, AI/ML, HCI).',
        'Information Systems & Machine Learning Lab (est. 2005; computer vision, NLP, data mining, cloud systems — also listed on the ECE teaching/resources page).'
      ],
      itemsBn: [
        'NSUHCI-DIAL (Human-Computer Interaction).',
        'TnR Lab (Biomedical Engineering, sthapito 2017).',
        'NSU Optics Lab (Electromagnetics, Optics, Applied ML for EEE & CSE, sthapito 2017).',
        'Mahzabeen Lab (Biosensors, Wearables, IoT, AI/ML, HCI).',
        'Information Systems & Machine Learning Lab (sthapito 2005; computer vision, NLP, data mining, cloud systems — ECE resources page eo listed).'
      ],
      caveatEn: 'Contact individual lab pages or the ECE Department Office to check current student openings and office locations.',
      caveatBn: 'Student opportunity ba office location jante specific lab page ba ECE Department Office e jogajog korun.',
      source: {
        label: 'ECE Research Labs Page',
        url: URL_RESEARCH_LABS,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-ai-robotics-house-225',
    type: 'fact',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'AI & Robotics Labs are listed at House #225: NSU Intelligent Robotics Lab (PABX Ext. 6791) and Machine Intelligence Lab (PABX Ext. 6792).',
    variants: [
      'Where are the NSU Intelligent Robotics Lab and Machine Intelligence Lab?',
      'What is located at House #225 for NSU ECE?',
      'What are the PABX extensions for the AI and Robotics labs?',
      'NSU robotics lab extension number and location',
      'Machine Intelligence Lab address and phone extension',
      'NSU Intelligent Robotics Lab ar Machine Intelligence Lab kothay?',
      'House #225 e kon kon lab ache?',
      'AI ar Robotics lab er PABX extension number koto?',
      'Robotics lab er location ar extension ki?',
      'Machine Intelligence Lab er PABX ext koto?'
    ],
    keywords: ['house #225', 'house 225', '6791', '6792', 'intelligent robotics', 'machine intelligence'],
    synonyms: ['ai robotics lab', 'pabx robotics', 'robotics lab'],
    blockerWords: ['sac 501', 'sac 504', 'lib 602', 'teaching lab', 'open hours', 'safety'],
    sourceUrl: URL_PABX_2026,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['Which research labs does the NSU ECE department have?', 'Where are the ECE Lab Instructor offices?'],
    payload: {
      type: 'fact',
      statementEn:
        'Per the NSU PABX Directory (2 December 2026), two AI & Robotics labs are located at House #225: NSU Intelligent Robotics Lab (PABX Ext. 6791) and Machine Intelligence Lab (PABX Ext. 6792).',
      statementBn:
        'NSU PABX Directory (2 December 2026) onujayi duiti AI & Robotics lab House #225 e obosthito: NSU Intelligent Robotics Lab (PABX Ext. 6791) ebong Machine Intelligence Lab (PABX Ext. 6792).',
      source: {
        label: 'NSU PABX Directory (2 December 2026)',
        url: URL_PABX_2026,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-open-access-hours-na',
    type: 'not_available',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'General walk-in / open-access operating hours for ECE laboratories outside scheduled classes are NOT published online.',
    variants: [
      'What are the open-access or walk-in hours for ECE labs?',
      'Can I use an ECE lab outside my scheduled class time?',
      'What time do NSU EEE labs open and close for practice?',
      'Are ECE hardware labs open on weekends for free practice?',
      'Open lab schedule for NSU students',
      'Class chara ECE lab e practice korar somoy kokhon?',
      'ECE lab koto tar somoy khola ar bondho hoy?',
      'Walk-in ba open-access lab hours koto NSU te?',
      'Shukrobar ba shonibar e lab khola thake ki?',
      'Scheduled class er baire lab use korar official time ache ki?'
    ],
    keywords: ['open-access', 'walk-in', 'open hours', 'lab hours', 'operating hours', 'practice time'],
    synonyms: ['free lab time', 'khola thake', 'outside scheduled'],
    blockerWords: ['3h10m', '08:00', 'morning', 'midday', 'afternoon', 'safety', 'report'],
    sourceUrl: URL_LABS_DIR,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['What are the scheduled time slots for EEE hardware labs?', 'Where are the ECE Lab Instructor offices?'],
    payload: {
      type: 'not_available',
      whatEn: 'general walk-in or open-access operating hours for ECE laboratories outside scheduled classes',
      whatBn: 'scheduled class er baire ECE lab er general walk-in ba open-access operating hours',
      officeEn: 'the ECE Department Office (SAC 9th Floor) or your Lab Instructor (SAC 10th Floor)',
      officeBn: 'ECE Department Office (SAC 9th Floor) ba apnar Lab Instructor (SAC 10th Floor)',
      contactEmail: 'ece@northsouth.edu',
      source: {
        label: 'ECE Laboratories Page',
        url: URL_LABS_DIR,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-safety-manual-na',
    type: 'not_available',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'No public ECE lab safety manual, dress code (shoes/lab coat), electrical safety protocol, or food/drink policy is published online.',
    variants: [
      'Is there an official NSU ECE lab safety manual online?',
      'What is the dress code or shoe rule for EEE labs?',
      'Do I need to wear a lab coat in NSU ECE labs?',
      'Where can I read the electrical safety rules for EEE labs?',
      'Are food and drinks allowed inside ECE laboratories?',
      'NSU ECE lab safety manual online e pawa jay ki?',
      'EEE lab e dress code, juta ba lab coat lagbe ki?',
      'High-voltage safety protocol kothay lekha ache?',
      'Lab er bhetore khabar ba pani neya jabe ki?',
      'Official lab safety policy ki prokash kora hoyeche?'
    ],
    keywords: ['safety manual', 'dress code', 'lab coat', 'shoes', 'high-voltage', 'food and drink'],
    synonyms: ['safety rules', 'safety policy', 'juta', 'safety protocol'],
    blockerWords: ['report', 'template', 'open hours', 'room number', 'sac 501'],
    sourceUrl: URL_LABS_DIR,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['Are there uniform weekly lab report submission rules?', 'Where are the ECE Lab Instructor offices?'],
    payload: {
      type: 'not_available',
      whatEn: 'an official public ECE lab safety manual, dress code (shoes or lab coat), high-voltage protocol, or food/drink policy (follow the lab manual distributed by your section Lab Instructor)',
      whatBn: 'official public ECE lab safety manual, dress code (juta ba lab coat), electrical safety protocol, ba khabar/panir policy (apnar section er Lab Instructor er deya lab manual follow korun)',
      officeEn: 'your section Lab Instructor (SAC 10th Floor) or the ECE Department Office',
      officeBn: 'apnar section er Lab Instructor (SAC 10th Floor) ba ECE Department Office',
      contactEmail: 'ece@northsouth.edu',
      source: {
        label: 'ECE Laboratories Page',
        url: URL_LABS_DIR,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-report-rules-na',
    type: 'not_available',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'No department-wide ECE policy specifies weekly lab report templates, cover pages, late penalties, or missed-lab makeup rules.',
    variants: [
      'Is there a uniform weekly lab report format for all EEE labs?',
      'What is the department-wide late penalty for weekly lab reports?',
      'What is the official ECE rule for making up a missed lab?',
      'Where can I download the standard weekly lab report cover page?',
      'Department rules for Canvas lab report deadlines',
      'Shob EEE lab er jonno ki ekta common weekly lab report format ache?',
      'Lab report late submit korle department er rule ki?',
      'Lab miss korle makeup lab er official niyom ki?',
      'Weekly lab report er cover page template kothay pabo?',
      'ECE department er uniform lab submission guideline ache ki?'
    ],
    keywords: ['lab report', 'cover page', 'late penalty', 'missed lab', 'makeup lab', 'submission rules'],
    synonyms: ['weekly report format', 'report template', 'lab makeup'],
    blockerWords: ['499', 'capstone', '498r', 'safety', 'open hours'],
    sourceUrl: URL_LABS_DIR,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    followUps: ['Is there an official NSU ECE lab safety manual online?', 'Where are the ECE Lab Instructor offices?'],
    payload: {
      type: 'not_available',
      whatEn: 'a department-wide ECE policy for weekly lab report templates, cover pages, late-submission penalties, or missed-lab makeup rules (these are decided per section by your Lab Instructor)',
      whatBn: 'weekly lab report template, cover page, late-submission penalty, ba missed-lab makeup niye kono department-wide ECE policy (egulo proti section er Lab Instructor thik koren)',
      officeEn: 'your section Lab Instructor (SAC 10th Floor) via Canvas or your course outline',
      officeBn: 'apnar section er Lab Instructor (SAC 10th Floor) — Canvas ba course outline dekhun',
      contactEmail: 'ece@northsouth.edu',
      source: {
        label: 'ECE Laboratories Page',
        url: URL_LABS_DIR,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-hardware-3h10m-slots',
    type: 'list',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: '2025 offered-courses sheets schedule 3h10m weekly EEE hardware labs in 3 blocks (08:00-11:10, 11:20-02:30, 02:40-05:50) across S, M, T, W, R, A.',
    variants: [
      'How long is an EEE hardware lab session at NSU?',
      'What are the weekly time slots for EEE hardware labs?',
      'Which time blocks run for EEE 141L, 111L, 241L, and 363L?',
      'On which days are 3-hour-10-minute EEE labs scheduled?',
      'Hardware lab timing at NSU ECE',
      'NSU te EEE hardware lab koy ghonta chole?',
      'EEE hardware lab er time slot gulo ki ki?',
      'Morning, midday ar afternoon lab block koto tar theke koto ta?',
      'EEE 141L ba 111L kon din ar koto somoy hoy?',
      '3 ghonta 10 minute lab slot gulo bolo'
    ],
    keywords: ['3h10m', '3-hour-10-minute', 'hardware lab', '08:00', '11:20', '02:40', 'time slots'],
    synonyms: ['lab timing', 'lab blocks', '3 hour lab', 'koy ghonta'],
    blockerWords: ['open-access', 'walk-in', 'cse 115l', '90-minute', 'safety', 'report'],
    sourceUrl: URL_OFFERED_FALL25_1009,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Fall 2025 offered-courses sheet (filename retains "252", semester code 253)',
    followUps: ['What are the weekly slots for CSE 115L and design courses?', 'Which SAC rooms were used for EEE lab courses in 2025?'],
    payload: {
      type: 'list',
      introEn: 'In official 2025 NSU offered-courses sheets, weekly EEE hardware labs (EEE 141L, 111L, 241L, 211L, 311L, 312L, 342L, 362L, 363L) run in 3-hour-10-minute blocks:',
      introBn: 'Official 2025 NSU offered-courses sheet onujayi weekly EEE hardware lab (EEE 141L, 111L, 241L, 211L, 311L, 312L, 342L, 362L, 363L) 3 ghonta 10 minute er ei 3 ta block e chole:',
      itemsEn: [
        'Morning block: 08:00 AM - 11:10 AM.',
        'Midday block: 11:20 AM - 02:30 PM.',
        'Afternoon block: 02:40 PM - 05:50 PM.',
        'Scheduled days across S (Sun), M (Mon), T (Tue), W (Wed), R (Thu), and A (Sat).'
      ],
      itemsBn: [
        'Morning block: 08:00 AM - 11:10 AM.',
        'Midday block: 11:20 AM - 02:30 PM.',
        'Afternoon block: 02:40 PM - 05:50 PM.',
        'Day code: S (Sun), M (Mon), T (Tue), W (Wed), R (Thu), ebong A (Sat).'
      ],
      caveatEn: 'This reflects the 2025 offered-courses schedule (filename uses "252", semester code 253 / Fall 2025). Always verify your exact section timing on RDS.',
      caveatBn: 'Eta 2025 offered-courses schedule (filename e "252", semester code 253 / Fall 2025). Apnar section er exact timing RDS e check korun.',
      source: {
        label: 'NSU Offered Courses Sheet (Fall 2025 / 10 Sep 2025)',
        url: URL_OFFERED_FALL25_1009,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-programming-design-slots',
    type: 'fact',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'In 2025 sheets, CSE 115L ran two 90-min sessions/week (ST or MW); EEE 154, 299, 499A/B ran single 90-min weekly slots.',
    variants: [
      'How long are CSE 115L lab sessions each week?',
      'What are the weekly slots for EEE 154, EEE 299, and EEE 499A/B?',
      'Does CSE 115L meet once or twice a week?',
      'Design and drawing lab time blocks at NSU ECE',
      '90-minute lab session schedule for programming and capstone',
      'CSE 115L shoptah e koybar ar koto minute chole?',
      'EEE 154, EEE 299, 499A ar 499B er weekly slot koto minute?',
      'Programming lab ki 3 ghonta ektana chole?',
      'ST ba MW te kon lab duibar hoy?',
      '90 minute er weekly lab gulo kon kon course?'
    ],
    keywords: ['90-minute', 'cse 115l', 'st or mw', 'design lab', 'eee 154', 'eee 299'],
    synonyms: ['programming lab slot', 'drawing lab time', 'twice a week'],
    blockerWords: ['3h10m', 'open-access', 'walk-in', 'safety', 'report'],
    sourceUrl: URL_OFFERED_FALL25_1009,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Fall 2025 offered-courses sheet (filename retains "252", semester code 253)',
    followUps: ['What are the weekly time slots for EEE hardware labs?', 'Which LIB rooms were used for CSE 115L and design courses in 2025?'],
    payload: {
      type: 'fact',
      statementEn:
        'In 2025 offered-courses schedules, CSE 115L runs in two 90-minute sessions per week (ST or MW, totaling 3 contact hours/week). EEE 154, EEE 299, EEE 499A, and EEE 499B run in single 90-minute weekly slots (such as 08:00-09:30 AM, 09:40-11:10 AM, 11:20 AM-12:50 PM, 01:00-02:30 PM, or 02:40-04:10 PM).',
      statementBn:
        '2025 offered-courses schedule onujayi CSE 115L shoptah e duiti 90-minute session e chole (ST ba MW, mot 3 contact hour). EEE 154, EEE 299, EEE 499A, ebong EEE 499B shoptah e ekta 90-minute slot e chole (jemon 08:00-09:30 AM, 09:40-11:10 AM, 11:20 AM-12:50 PM, 01:00-02:30 PM, ba 02:40-04:10 PM).',
      caveatEn: 'Schedules can change each semester — always confirm your assigned slot on RDS.',
      caveatBn: 'Semester onujayi schedule change hote pare — apnar exact slot RDS e check korun.',
      source: {
        label: 'NSU Offered Courses Sheet (Fall 2025 / 10 Sep 2025)',
        url: URL_OFFERED_FALL25_1009,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-rooms-sac-power-circuits',
    type: 'list',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: '2025 SAC hardware lab rooms (vary by semester — check RDS): SAC 501 (312L/362L/363L), 504 (111L/311L), 506 (241L), 508 (111L/141L), 801 (211L).',
    variants: [
      'Which SAC rooms are used for EEE hardware labs?',
      'Which EEE labs were held in SAC 501, SAC 504, SAC 506, SAC 508, and SAC 801?',
      'Where are EEE 141L, 111L, 241L, 211L, 311L, 312L, 362L, and 363L usually held?',
      'What courses use SAC 501 for lab classes?',
      'Room numbers for circuit, electronics, and machines labs at NSU',
      'SAC 501, 504, 506, 508 ar 801 e kon kon EEE lab class hoy?',
      'EEE 141L, 111L, 241L ar 211L kon room e hoy?',
      'Power Electronics ar Machines lab kon SAC room e hoy?',
      'Hardware lab er room number gulo koto?',
      'SAC 504 ar SAC 508 e kon lab course chole?'
    ],
    keywords: ['sac 501', 'sac 504', 'sac 506', 'sac 508', 'sac 801', 'lab rooms'],
    synonyms: ['hardware lab room', 'eee lab room', 'sac room list'],
    blockerWords: ['sac 509', 'sac 510', 'phy 107l', 'lib 602', 'lib 603', 'lib 606', 'lib 607', 'lib 608', '1052'],
    sourceUrl: URL_OFFERED_FALL25_1009,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Summer/Fall 2025 offered-courses sheets (filename retains "252")',
    followUps: ['Which LIB rooms were used for CSE 115L and design courses in 2025?', 'Which rooms are used for PHY 107L?'],
    payload: {
      type: 'list',
      introEn: 'SAC hardware lab room assignments observed in 2025 NSU offered-courses sheets (Summer 2025 & Fall 2025):',
      introBn: '2025 NSU offered-courses sheet e dekha SAC hardware lab room gulo (Summer 2025 o Fall 2025):',
      itemsEn: [
        'SAC 501: EEE 312L (Power Electronics Lab), EEE 362L (Power Systems Lab), and EEE 363L (Electrical Machines Lab) in Fall 2025.',
        'SAC 504: EEE 111L (Analog Electronics I Lab) and EEE 311L (Analog Electronics II Lab) in 2025.',
        'SAC 506: EEE 241L (Electrical Circuits II Lab) in Fall 2025.',
        'SAC 508: EEE 111L (Analog Electronics I Lab) and EEE 141L (Electrical Circuits I Lab) in Summer 2025.',
        'SAC 801: EEE 211L (Digital Logic Design Lab) in Summer 2025.'
      ],
      itemsBn: [
        'SAC 501: EEE 312L (Power Electronics Lab), EEE 362L (Power Systems Lab), ebong EEE 363L (Electrical Machines Lab) — Fall 2025.',
        'SAC 504: EEE 111L (Analog Electronics I Lab) ebong EEE 311L (Analog Electronics II Lab) — 2025.',
        'SAC 506: EEE 241L (Electrical Circuits II Lab) — Fall 2025.',
        'SAC 508: EEE 111L (Analog Electronics I Lab) ebong EEE 141L (Electrical Circuits I Lab) — Summer 2025.',
        'SAC 801: EEE 211L (Digital Logic Design Lab) — Summer 2025.'
      ],
      caveatEn: `Note: NSU does not publish a static room-to-lab-name directory online. Room assignments vary by section and semester — always verify your assigned room on RDS. (Summer 2025 sheet: ${URL_OFFERED_SUM25})`,
      caveatBn: `NSU kono static room-to-lab directory publish kore na. Room assignment section o semester onujayi change hoy — apnar section er room RDS e check korun. (Summer 2025 sheet: ${URL_OFFERED_SUM25})`,
      source: {
        label: 'NSU Offered Courses Sheet (Fall 2025 / 10 Sep 2025)',
        url: URL_OFFERED_FALL25_1009,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-rooms-lib-computing-design',
    type: 'list',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: '2025 LIB lab rooms (vary by semester — check RDS): LIB 602/603 (CSE 115L), LIB 606 (EEE 154/CEE 110), LIB 607 (EEE 342L), LIB 608 (EEE 154/299/499A/B).',
    variants: [
      'Which LIB rooms are used for CSE 115L, EEE 154, EEE 342L, and EEE 299?',
      'What courses use LIB 602, LIB 603, LIB 606, LIB 607, and LIB 608?',
      'Where were Senior Design 499A and 499B held in 2025?',
      'Which room is used for Control Engineering Lab EEE 342L?',
      'LIB building lab rooms for NSU ECE courses',
      'LIB 602, 603, 606, 607 ar 608 e kon kon lab class hoy?',
      'CSE 115L ar EEE 154 kon LIB room e hoy?',
      'EEE 342L Control Engineering Lab kon room e hoy?',
      'EEE 299 ar 499A/B 2025 e kon room e chilo?',
      'LIB building er ECE lab room gulo ki ki?'
    ],
    keywords: ['lib 602', 'lib 603', 'lib 606', 'lib 607', 'lib 608', 'lib rooms'],
    synonyms: ['library lab rooms', 'cse 115l room', 'eee 342l room', 'eee 154 room'],
    blockerWords: ['sac 501', 'sac 504', 'sac 506', 'sac 508', 'sac 509', 'sac 510', 'sac 801'],
    sourceUrl: URL_OFFERED_SUM25,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Summer/Fall 2025 offered-courses sheets (filename retains "252")',
    followUps: ['Which SAC rooms were used for EEE hardware labs?', 'Should BS-EEE students take EEE 154 or CEE 110 for Engineering Drawing?'],
    payload: {
      type: 'list',
      introEn: 'LIB lab room assignments observed in 2025 NSU offered-courses sheets:',
      introBn: '2025 NSU offered-courses sheet e dekha LIB lab room gulo:',
      itemsEn: [
        'LIB 602 and LIB 603: CSE 115L (Programming Language I Lab) in Summer 2025.',
        'LIB 606: EEE 154 (Engineering Drawing) in Summer and Fall 2025 (also CEE 110 in Fall 2025).',
        'LIB 607: EEE 342L (Control Engineering Lab) in Summer 2025 (also CSE 225L in Spring 2025).',
        'LIB 608: EEE 154 (Engineering Drawing), EEE 299 (Junior Design), EEE 499A (Senior Design I), and EEE 499B (Senior Design II) in 2025.'
      ],
      itemsBn: [
        'LIB 602 ebong LIB 603: CSE 115L (Programming Language I Lab) — Summer 2025.',
        'LIB 606: EEE 154 (Engineering Drawing) — Summer o Fall 2025 (Fall 2025 e CEE 110 o chilo).',
        'LIB 607: EEE 342L (Control Engineering Lab) — Summer 2025 (Spring 2025 e CSE 225L o chilo).',
        'LIB 608: EEE 154 (Engineering Drawing), EEE 299 (Junior Design), EEE 499A (Senior Design I), ebong EEE 499B (Senior Design II) — 2025.'
      ],
      caveatEn: `Note: room assignments vary by section and semester — always verify your assigned room on RDS. (Fall 2025 sheet: ${URL_OFFERED_FALL25_1109})`,
      caveatBn: `Room assignment section o semester onujayi change hoy — apnar section er room RDS e check korun. (Fall 2025 sheet: ${URL_OFFERED_FALL25_1109})`,
      source: {
        label: 'NSU Offered Courses Sheet (Summer 2025)',
        url: URL_OFFERED_SUM25,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-rooms-sac-509-510-dmp',
    type: 'fact',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'SAC 509 and SAC 510 are DMP rooms used for PHY 107L (Physics I Lab, required for BS-EEE) — NOT ECE hardware labs (check RDS each semester).',
    variants: [
      'Are SAC 509 and SAC 510 ECE hardware labs?',
      'Which lab course is held in SAC 509 and SAC 510?',
      'Where is PHY 107L Physics I Lab held at NSU?',
      'Which department runs SAC 509 and SAC 510?',
      'Room numbers for PHY 107L for BS-EEE students',
      'SAC 509 ar SAC 510 ki ECE hardware lab?',
      'SAC 509 ebong SAC 510 e kon lab hoy?',
      'PHY 107L Physics I Lab kon room e hoy?',
      'SAC 509/510 kon department er lab?',
      'BS-EEE student der PHY 107L kon SAC room e hoy?'
    ],
    keywords: ['sac 509', 'sac 510', 'dmp', 'phy 107l', 'physics i lab'],
    synonyms: ['sac509', 'sac510', 'physics lab room'],
    blockerWords: ['sac 501', 'sac 504', 'sac 506', 'sac 508', 'sac 801', 'lib 602'],
    sourceUrl: URL_OFFERED_FALL25_1109,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Fall 2025 offered-courses sheet (filename retains "252", semester code 253)',
    followUps: ['Which SAC rooms were used for EEE hardware labs?', 'What are the details for PHY 107 and PHY 107L?'],
    payload: {
      type: 'fact',
      statementEn:
        'SAC 509 and SAC 510 are used by DMP (Department of Mathematics & Physics) for PHY 107L (Physics I Lab, required for BS-EEE) — they are NOT ECE hardware labs.',
      statementBn:
        'SAC 509 ebong SAC 510 DMP (Department of Mathematics & Physics) PHY 107L (Physics I Lab, BS-EEE er jonno required) er jonno use kore — egulo ECE hardware lab na.',
      caveatEn: 'Room assignments vary by section and semester — always verify your assigned lab room on RDS.',
      caveatBn: 'Room assignment section o semester onujayi change hoy — apnar section er room RDS e check korun.',
      source: {
        label: 'NSU Offered Courses Sheet (Fall 2025 / 11 Sep 2025)',
        url: URL_OFFERED_FALL25_1109,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'lab-rooms-eee-321l-na',
    type: 'not_available',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'EEE 321L room number was truncated in publicly indexed 2025 offered-courses text and is NOT available here — check RDS.',
    variants: [
      'Which room is used for EEE 321L Communications Lab?',
      'What is the room number for Introduction to Communications Systems Lab?',
      'Where was EEE 321L held in 2025?',
      'EEE 321L lab room number NSU',
      'Room location of EEE 321L',
      'EEE 321L lab kon room e hoy?',
      'Communications Systems Lab EEE 321L er room number koto?',
      '2025 e EEE 321L kon room e chilo?',
      'EEE 321L er room kothay pabo?',
      'EEE 321L lab room jana ache ki?'
    ],
    keywords: ['eee 321l room', '321l room', 'communications lab room', 'eee321l'],
    synonyms: ['321l location', 'eee 321l where'],
    blockerWords: ['sac 501', 'sac 504', 'sac 506', 'sac 508', 'lib 606', 'lib 607'],
    sourceUrl: URL_OFFERED_SUM25,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Summer 2025 offered-courses sheet (semester code 252)',
    followUps: ['What are the details for EEE 321 and EEE 321L?', 'Which SAC rooms were used for EEE hardware labs?'],
    payload: {
      type: 'not_available',
      whatEn: 'the room number for EEE 321L (Introduction to Communications Systems Lab) — it was truncated in publicly indexed 2025 offered-courses PDF text, and rooms vary by semester',
      whatBn: 'EEE 321L (Introduction to Communications Systems Lab) er room number — 2025 er publicly indexed PDF text e room number kate giyechilo, ar room semester onujayi change hoy',
      officeEn: 'RDS (your active section schedule) or the ECE Department Office (SAC 9th Floor)',
      officeBn: 'RDS (apnar active section schedule) ba ECE Department Office (SAC 9th Floor)',
      contactEmail: 'ece@northsouth.edu',
      source: {
        label: 'NSU Offered Courses Sheet (Summer 2025)',
        url: URL_OFFERED_SUM25,
        lastVerified: LAST_VERIFIED
      }
    }
  },
  {
    id: 'conflict-lab-credits-211-312-362',
    type: 'conflict',
    topic: 'labs',
    status: 'pending_approval',
    shortSummary: 'Lab credit discrepancy: EEE 211L, 312L, and 362L are 0 credits on bs-eee/ vs 1.0 credit on 2025 offered-courses sheet (EEE 321L is 0 credits on both).',
    variants: [
      'Are EEE 211L, EEE 312L, and EEE 362L 0 credits or 1 credit?',
      'Is EEE 211L a 0-credit lab or a 1-credit lab?',
      'Why does the 2025 sheet list EEE 312L and EEE 362L as 1.0 credit?',
      'Lab credit discrepancy for EEE 211L, 312L, and 362L',
      'What about EEE 321L — is it 0 credits or 1 credit?',
      'EEE 211L, EEE 312L ar EEE 362L ki 0 credit naki 1 credit?',
      'EEE 211L ki 0 credit lab naki 1 credit lab?',
      '2025 sheet e EEE 312L ar 362L ke 1.0 credit dekhacche keno?',
      'EEE 211L, 312L, 362L credit niye conflict ki?',
      'EEE 321L ki 0 credit na 1 credit?'
    ],
    keywords: ['eee 211l', 'eee 312l', 'eee 362l', '0 credit', '1.0 credit', 'lab credit'],
    synonyms: ['lab credit conflict', '211l credit', '312l credit', '362l credit'],
    blockerWords: ['eee 498', '498r', 'mat 116', 'eee 154', 'cee 110'],
    sourceUrl: URL_OFFERED_FALL25_1009,
    lastVerified: LAST_VERIFIED,
    expiry: null,
    oldDocFlag: 'Fall 2025 offered-courses sheet (filename retains "252", semester code 253)',
    followUps: ['Must I register for both theory and 0-credit lab together?', 'Which SAC rooms were used for EEE hardware labs?'],
    payload: {
      type: 'conflict',
      topicEn: 'lab credit values for EEE 211L, EEE 312L, and EEE 362L',
      topicBn: 'EEE 211L, EEE 312L ebong EEE 362L er lab credit sonkha',
      versions: [
        {
          sourceLabel: 'ECE BS-EEE 130-credit program page (and courses.json)',
          sourceUrl: URL_BSEEE,
          valueEn: 'Lists EEE 211L, EEE 312L, and EEE 362L as 0 credits (and EEE 321L as 0 credits).',
          valueBn: 'EEE 211L, EEE 312L ebong EEE 362L ke 0 credit dekhano ache (EEE 321L o 0 credit).'
        },
        {
          sourceLabel: 'NSU Offered Courses sheet (10 Sep 2025; semester code 253 / Fall 2025, filename uses "252")',
          sourceUrl: URL_OFFERED_FALL25_1009,
          valueEn: 'Lists EEE 211L, EEE 312L, and EEE 362L as 1.0 credit each (while EEE 321L remains 0 credits).',
          valueBn: 'EEE 211L, EEE 312L ebong EEE 362L ke protita 1.0 credit dekhano ache (EEE 321L 0 credit e roye geche).'
        }
      ],
      confirmWithEn: 'Check active credit values and billing on RDS or with ECE Advising (ece@northsouth.edu, SAC 9th Floor) before registering.',
      confirmWithBn: 'Register korar age RDS e active credit o billing check korun ba ECE Advising (ece@northsouth.edu, SAC 9th Floor) e jiggesh korun.'
    }
  }
];

const entries = [...courseEntries, ...labEntries];

// ---------- AUTOMATED QA & VALIDATION ----------
const existingIds = new Set();
for (const file of fs.readdirSync(PRESETS_DIR)) {
  if (/^batch-0[12]-.*\.json$/.test(file)) {
    const data = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, file), 'utf8'));
    for (const row of data) existingIds.add(row.id);
  }
}

const HINDI_RE = /\b(aur|karo|hai|bhi|nahi|kuch|matlab|agar|ya|madhyam)\b/i;
const INFORMAL_RE = /\b(tumi|tora|tomar|tomake|koro|paro|nio|niyo|rekho|dekho|nibe)\b/i;
const NON_LATIN_SCRIPT_RE = /[\u0900-\u097F\u0980-\u09FF]/;
const BANGLISH_IN_EN_RE =
  /\b(koto|koy|koyta|naki|lagbe|lage|hobe|hoy|ache|nai|nei|korte|korbo|korun|parbo|nite|nibo|kothay|kivabe|kobe|ebong|jabe|gulo|shudhu|ekhono|kintu|jonno|shomporke|somporke|niye|bolo|deya|dile|dite|hole|hoyeche|parben|doya|kore|porjonto|moddhe|bodole|onujayi|alada|baki|kono|ta|ki)\b/i;

function isBanglishVariant(v) {
  return /\b(ki|koto|koy|koyta|naki|lagbe|lage|hobe|hoy|ache|nai|nei|korte|korbo|parbo|nite|nibo|kon|kothay|kivabe|kobe|er|te|ar|bolo|somporke|moddhe|kono|duita|duitai|chilo|dekhacche|dekha|ekhon|kotha|pawa|thake|niye|keno|alada|tottho)\b/i.test(
    v
  );
}

const seenIds = new Set();
const errors = [];

for (const e of entries) {
  const tag = `[${e.id}]`;

  if (existingIds.has(e.id)) errors.push(`${tag} duplicates existing batch-01/02 ID`);
  if (seenIds.has(e.id)) errors.push(`${tag} duplicate ID within batch-03-a`);
  seenIds.add(e.id);

  if (e.status !== 'pending_approval') errors.push(`${tag} status must be pending_approval`);
  if (e.id.includes('component-id')) errors.push(`${tag} banned component-id entry detected`);
  if (!e.sourceUrl || !e.sourceUrl.startsWith('https://')) errors.push(`${tag} invalid sourceUrl: ${e.sourceUrl}`);
  if (!ALLOWED_URLS.has(e.sourceUrl)) errors.push(`${tag} sourceUrl not in verified allowlist: ${e.sourceUrl}`);
  if (/rds3|nsu-announcements\/?$/i.test(e.sourceUrl)) errors.push(`${tag} forbidden login/listing URL: ${e.sourceUrl}`);

  if (!Array.isArray(e.variants) || e.variants.length < 10) {
    errors.push(`${tag} needs >= 10 variants (got ${e.variants?.length})`);
  } else {
    const norm = e.variants.map((v) => v.trim().toLowerCase());
    if (new Set(norm).size !== norm.length) errors.push(`${tag} has duplicate variants`);
  }

  for (const field of ['keywords', 'synonyms', 'blockerWords', 'followUps']) {
    if (!Array.isArray(e[field]) || e[field].length === 0) {
      errors.push(`${tag} ${field} must be non-empty array`);
    }
  }

  // Check payload type consistency & conflict URLs
  if (e.payload.type !== e.type) errors.push(`${tag} payload.type (${e.payload.type}) !== type (${e.type})`);
  if (e.type === 'conflict') {
    if (!Array.isArray(e.payload.versions) || e.payload.versions.length < 2) {
      errors.push(`${tag} conflict needs >= 2 versions`);
    } else {
      for (const v of e.payload.versions) {
        if (!ALLOWED_URLS.has(v.sourceUrl)) {
          errors.push(`${tag} conflict version URL not in allowlist: ${v.sourceUrl}`);
        }
      }
    }
  }

  // Check self-blocking words against variants
  for (const bw of e.blockerWords) {
    const bwLower = bw.toLowerCase();
    for (const v of e.variants) {
      const vl = v.toLowerCase();
      if (vl.includes(bwLower)) {
        errors.push(`${tag} self-blocking warning: variant "${v}" contains blockerWord "${bw}"`);
      }
    }
  }

  // Language & Banglish checks
  const enStrings = [e.shortSummary, ...e.followUps];
  const bnStrings = [];
  for (const [k, val] of Object.entries(e.payload)) {
    if (k.endsWith('En')) {
      if (Array.isArray(val)) enStrings.push(...val);
      else if (typeof val === 'string') enStrings.push(val);
    } else if (k.endsWith('Bn')) {
      if (Array.isArray(val)) bnStrings.push(...val);
      else if (typeof val === 'string') bnStrings.push(val);
    }
  }
  if (e.payload.versions) {
    for (const ver of e.payload.versions) {
      enStrings.push(ver.valueEn);
      bnStrings.push(ver.valueBn);
    }
  }

  for (const v of e.variants) {
    if (NON_LATIN_SCRIPT_RE.test(v)) errors.push(`${tag} non-Latin script in variant: ${v}`);
    if (isBanglishVariant(v)) bnStrings.push(v);
    else enStrings.push(v);
  }

  for (const s of enStrings) {
    if (NON_LATIN_SCRIPT_RE.test(s)) errors.push(`${tag} non-Latin script in EN: ${s}`);
    if (BANGLISH_IN_EN_RE.test(s)) {
      const m = s.match(BANGLISH_IN_EN_RE);
      errors.push(`${tag} Banglish word "${m[0]}" in EN text: ${s}`);
    }
  }

  let confirmKoreNinCount = e.type === 'conflict' ? 1 : 0; // templates.ts appends 1 automatically for conflict
  for (const s of bnStrings) {
    if (NON_LATIN_SCRIPT_RE.test(s)) errors.push(`${tag} non-Latin script in BN: ${s}`);
    const sNoMatlab = s.replace(/\bMATLAB\b/g, '');
    if (HINDI_RE.test(sNoMatlab)) {
      const m = sNoMatlab.match(HINDI_RE);
      errors.push(`${tag} Hindi word "${m[0]}" in BN text: ${s}`);
    }
    if (INFORMAL_RE.test(s)) {
      const m = s.match(INFORMAL_RE);
      errors.push(`${tag} Informal word "${m[0]}" in BN text: ${s}`);
    }
    const matches = s.match(/confirm kore nin/gi);
    if (matches && !e.variants.includes(s)) {
      confirmKoreNinCount += matches.length;
    }
  }
  if (confirmKoreNinCount > 1) {
    errors.push(`${tag} "confirm kore nin" appears ${confirmKoreNinCount} times in BN output (max 1)`);
  }

  // Ban component-id mention anywhere
  const fullJson = JSON.stringify(e);
  if (/component.{0,20}id card|id card.{0,20}component/i.test(fullJson)) {
    errors.push(`${tag} mentions banned lab component ID-card rule`);
  }
}

if (errors.length > 0) {
  console.error(`VALIDATION FAILED (${errors.length} issue(s)):`);
  for (const err of errors) console.error(' -', err);
  process.exit(1);
}

fs.writeFileSync(OUT_PATH, JSON.stringify(entries, null, 2) + '\n', 'utf8');

const uniqueUrls = Array.from(
  new Set(
    entries.flatMap((e) => [
      e.sourceUrl,
      ...(e.payload.versions ? e.payload.versions.map((v) => v.sourceUrl) : [])
    ])
  )
).sort();

const conflicts = entries.filter((e) => e.type === 'conflict').map((e) => e.id);
const oldDocs = entries.filter((e) => e.oldDocFlag).map((e) => `${e.id}: ${e.oldDocFlag}`);

console.log(`SUCCESS: Wrote ${entries.length} entries (${courseEntries.length} courses + ${labEntries.length} labs) to ${OUT_PATH}`);
console.log(`Unique source URLs (${uniqueUrls.length}):`);
for (const u of uniqueUrls) console.log(' -', u);
console.log(`Conflicts (${conflicts.length}): ${conflicts.join(', ')}`);
console.log(`Old-doc flags (${oldDocs.length}):`);
for (const o of oldDocs) console.log(' -', o);
