import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const RAW_RESEARCH = path.join(ROOT, 'knowledge-raw', 'gemini-research.txt');
const OUT_DIR = path.join(ROOT, 'workers', 'chat-bot', 'knowledge');
const TEST_DIR = path.join(ROOT, 'workers', 'chat-bot', 'tests');

function normalizeNewlines(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function cleanUrl(raw) {
  let u = raw.trim().replace(/[.,;:]+$/, '');
  while (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length) {
    u = u.slice(0, -1);
  }
  return u;
}

function pickBestOfficialLink(sourceLines, existingOfficialLine) {
  if (existingOfficialLine) {
    const m = existingOfficialLine.match(/https:\/\/[^\s)]+/i);
    if (m) return cleanUrl(m[0]);
  }
  const urls = [];
  for (const line of sourceLines) {
    const m = line.match(/https?:\/\/[^\s)]+/i);
    if (!m) continue;
    urls.push(cleanUrl(m[0]));
  }
  if (urls.length === 0) return '';

  // Prefer HTTPS non-PDF official pages over older HTTP or PDF archives
  const scored = urls.map((url, idx) => {
    let score = 0;
    if (url.startsWith('https://')) score += 100;
    if (!/\.pdf$/i.test(url)) score += 30;
    if (!/(2015|2018|2019|2021|2023|2024|summer-2023|summer-2025|fall-2025|orientation-package)/i.test(url)) {
      score += 20;
    }
    if (/^https:\/\/(www\.northsouth\.edu|ece\.northsouth\.edu|admissions\.northsouth\.edu|ieeensusb\.org|nsusc\.acm\.org)\//i.test(url)) {
      score += 10;
    }
    if (/grading-policy\.html/i.test(url)) {
      score += 15;
    }
    // Slight tie-breaker favoring shorter canonical pages
    score -= Math.min(url.length, 150) / 100;
    return { url, score, idx };
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored[0].url;
}

/**
 * Splits a research TXT block into sections, preserves EVERY fact line byte-for-byte,
 * and replaces repeated SOURCE_URL lines with a single OFFICIAL_LINK per section.
 */
function compactResearchSectionBlock(blockLines) {
  // Remove leading prose line before TITLE:
  const titleIdx = blockLines.findIndex((l) => l.startsWith('TITLE:'));
  if (titleIdx === -1) {
    throw new Error('Could not find TITLE: in research section');
  }
  const relevantLines = blockLines.slice(titleIdx);

  const output = [];
  let inSection = false;
  let sectionLines = [];

  const flushSection = () => {
    if (sectionLines.length === 0) return;
    const header = sectionLines[0];
    const body = sectionLines.slice(1);
    const sourceLines = [];
    const factLines = [];
    let existingOfficialLine = '';

    for (const line of body) {
      if (line.startsWith('SOURCE_URL:')) {
        sourceLines.push(line);
      } else {
        if (line.startsWith('OFFICIAL_URL:')) {
          existingOfficialLine = line;
        }
        if (line.trim() !== '') {
          factLines.push(line);
        }
      }
    }

    output.push(header);
    output.push(...factLines);

    // If the section doesn't already print OFFICIAL_URL, emit one clean OFFICIAL_LINK.
    if (!existingOfficialLine) {
      const best = pickBestOfficialLink(sourceLines, '');
      if (best) {
        output.push(`OFFICIAL_LINK: ${best}`);
      }
    }
    output.push('');
    sectionLines = [];
  };

  for (const line of relevantLines) {
    if (line.startsWith('=== ') && line.endsWith(' ===')) {
      if (inSection) flushSection();
      inSection = true;
      sectionLines = [line];
    } else if (inSection) {
      sectionLines.push(line);
    } else if (line.trim() !== '') {
      output.push(line);
    }
  }
  if (inSection) flushSection();
  return output.join('\n').trimEnd() + '\n';
}

function parseResearchBundle(rawText) {
  const lines = normalizeNewlines(rawText).split('\n');
  const markers = [
    { key: '03-academic-extra.txt', header: '1. 03-academic-extra.txt' },
    { key: '05-labs-extra.txt', header: '2. 05-labs-extra.txt' },
    { key: '06-calendar-2027.txt', header: '3. 06-calendar-2027.txt' },
    { key: '07-chapters-extra.txt', header: '4. 07-chapters-extra.txt' },
    { key: '09-contacts.txt', header: '5. 09-contacts.txt' },
    { key: 'TEST_08', header: '6. 08-banglish-faq.txt' }
  ];

  const indices = markers.map((m) => {
    const idx = lines.findIndex((l) => l.trim() === m.header);
    if (idx === -1) throw new Error(`Missing marker in gemini-research.txt: ${m.header}`);
    return { ...m, idx };
  });

  const sections = {};
  for (let i = 0; i < indices.length; i++) {
    const start = indices[i].idx + 1;
    const end = i + 1 < indices.length ? indices[i + 1].idx : lines.length;
    sections[indices[i].key] = lines.slice(start, end);
  }
  return sections;
}

function extractQuestions60(testLines) {
  const questions = [];
  let currentSection = '';
  for (const rawLine of testLines) {
    const line = rawLine.trim();
    if (line.startsWith('=== ') && line.endsWith(' ===')) {
      currentSection = line.slice(4, -4).trim();
      continue;
    }
    const m = line.match(/^Q:\s*\[(\d+)\]\s*\[TOPIC:\s*([^\]]+)\]\s*\[LANG:\s*([^\]]+)\]\s*(.+)$/);
    if (m) {
      questions.push({
        id: Number(m[1]),
        section: currentSection,
        topic: m[2].trim(),
        lang: m[3].trim(),
        question: m[4].trim()
      });
    }
  }
  if (questions.length !== 60) {
    throw new Error(`Expected 60 questions in test set, found ${questions.length}`);
  }
  return questions;
}

function parseFrontmatter(mdText) {
  const text = normalizeNewlines(mdText);
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: text.trim() };
  const data = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    data[kv[1]] = val;
  }
  return { data, body: m[2].trim() };
}

function stripMarkdownNoise(body) {
  return body
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function build01SiteGuide(siteConfig, courses, labs, conduct) {
  const totalRules = conduct.categories.reduce((acc, g) => acc + g.rules.length, 0);
  const semesterCourses = courses.filter((c) => typeof c.semester === 'number');
  const seen = new Set();
  let sumCredits = 0;
  for (const c of semesterCourses) {
    if (c.choiceGroup) {
      if (seen.has(c.choiceGroup)) continue;
      seen.add(c.choiceGroup);
    }
    sumCredits += c.credits;
  }

  const lines = [
    'TITLE: NSUEEE Website Guide, Tools, and Portal Links',
    'LAST_UPDATED: 2026-12-30',
    'SOURCE: nsueee.com site-config.json and live page routes',
    '',
    '=== ABOUT NSUEEE ===',
    `SITE_NAME: ${siteConfig.siteName} (${siteConfig.siteTitle})`,
    'PURPOSE: Unofficial, free, ad-free student resource portal for North South University (NSU) BS-EEE students. Not an official NSU website.',
    `TIMEZONE: ${siteConfig.timezone} (UTC${siteConfig.utcOffset})`,
    'PRIVACY_AND_STORAGE: No user accounts, no ads, no tracking cookies. The CGPA calculator runs purely in memory and never saves grades. Course Map progress is stored only in the student browser (localStorage).',
    'CHATBOT_PRIVACY_NOTE: Do not share your student ID, password, phone number, email, or personal information in this chat.',
    `OFFICIAL_LINK: https://${siteConfig.domain}/`,
    '',
    '=== WEBSITE PAGES AND FREE TOOLS ===',
    'HOME (/): Quick course search, 12-semester roadmap preview, quick academic FAQ chips, latest notices, recent chapter events, and NSU links.',
    `COURSE_MAP (/courses): Interactive 12-semester BS-EEE prerequisite flowchart covering ${courses.length} entries (${sumCredits} credits counted in Semesters 1-12 with choice groups counted once), completion tracker, drop-impact checker, trail browser, PDF print, and PNG export.`,
    'CGPA_CALCULATOR (/calculator): In-memory CGPA, semester GPA, retake, and target CGPA calculator. Nothing is saved.',
    'EVENTS (/events): IEEE and ACM chapter events sorted Upcoming / Ongoing / Past using Asia/Dhaka time, with poster viewer and .ics calendar download.',
    'NOTICES (/notices): Official NSU exam, grade submission, and advising notices linked to official northsouth.edu sources.',
    `INFOS (/infos): Tabbed student reference covering ${labs.length} ECE labs, NSU grading scale and academic policies, and ${totalRules} searchable Code of Conduct rules.`,
    'CREDITS_BREAKDOWN (/credits): 130-credit graduation breakdown by category and semester.',
    'CORE_COURSES (/core-courses): Filterable list of core, GED, lab, and capstone courses.',
    'ELECTIVES (/electives): 29 BS-EEE major electives grouped across 5 specialization trails.',
    `CODE_OF_CONDUCT_PAGE (/conduct): Dedicated searchable page of all ${totalRules} Code of Conduct rules.`,
    'LAB_COVER_PAGE (/tools/lab-cover-page): NSU ECE Lab Report Cover Page Generator with PDF and PNG export.',
    'ASSIGNMENT_COVER_MAKER (/tools/assignment-maker): NSU Assignment Cover Page Maker for any department with PDF, DOCX, and PNG export.',
    'OFFICIAL_LINK: https://nsueee.com/tools',
    '',
    '=== FEEDBACK AND SUBMISSION FORMS ===',
    `REPORT_OUTDATED_FORM: ${siteConfig.forms.reportOutdatedUrl || 'STATUS: NOT FOUND (blank in site-config.json)'}`,
    `SUBMIT_RESOURCE_FORM: ${siteConfig.forms.submitResourceUrl || 'STATUS: NOT FOUND (not yet configured)'}`,
    `SUBMIT_EVENT_FORM: ${siteConfig.forms.submitEventUrl || 'STATUS: NOT FOUND (not yet configured)'}`,
    'OFFICIAL_LINK: https://nsueee.com/',
    '',
    '=== OFFICIAL EVERGREEN NSU LINKS ==='
  ];

  for (const item of siteConfig.evergreenLinks || []) {
    lines.push(`${item.label}: ${item.url} — ${item.note}`);
  }
  lines.push('OFFICIAL_LINK: https://www.northsouth.edu/nsu-announcements/');
  lines.push('');

  return lines.join('\n');
}

function build02CoursesCurriculum(courses) {
  const semesterCourses = courses.filter((c) => typeof c.semester === 'number');
  const seen = new Set();
  let totalCredits = 0;
  for (const c of semesterCourses) {
    if (c.choiceGroup) {
      if (seen.has(c.choiceGroup)) continue;
      seen.add(c.choiceGroup);
    }
    totalCredits += c.credits;
  }

  const trails = [...new Set(courses.map((c) => c.trail).filter(Boolean))].sort();
  const choiceGroups = [...new Set(courses.map((c) => c.choiceGroup).filter(Boolean))].sort();

  const lines = [
    'TITLE: NSU BS-EEE 130-Credit Course Map and Prerequisites (Site Dataset)',
    'LAST_UPDATED: 2026-12-30',
    'SOURCE: nsueee.com src/data/courses.json (verified 130-credit curriculum dataset; check course-level UNVERIFIED and pdfWebDiscrepancy notes)',
    '',
    '=== CURRICULUM SUMMARY ===',
    `TOTAL_ENTRIES: ${courses.length}`,
    `SEMESTER_1_TO_12_CREDIT_SUM: ${totalCredits} credits (counting each choice group once)`,
    'TARGET_DEGREE_CREDITS: 130 credits (4 years / 12 semesters)',
    `CHOICE_GROUPS: ${choiceGroups.join(', ')}`,
    `ELECTIVE_TRAILS: ${trails.join(' | ')}`,
    'NOTE: Individual courses may carry UNVERIFIED or DISCREPANCY notes between the official PDF curriculum and the ECE webpage; students should confirm on RDS or with ECE Advising.',
    'OFFICIAL_LINK: https://nsueee.com/courses',
    ''
  ];

  for (const c of courses) {
    lines.push(`=== COURSE: ${c.code} — ${c.title} ===`);
    const parts = [
      `CODE: ${c.code}`,
      `TITLE: ${c.title}`,
      `CREDITS: ${c.credits}`,
      `LAB: ${c.lab}`,
      `SEMESTER: ${c.semester === null || c.semester === undefined ? 'Elective / Flexible' : c.semester}`,
      `CATEGORY: ${c.category}`
    ];
    if (c.trail) parts.push(`TRAIL: ${c.trail}`);
    if (c.choiceGroup) parts.push(`CHOICE_GROUP: ${c.choiceGroup}`);
    if (c.aliases && c.aliases.length > 0) parts.push(`ALIASES: ${c.aliases.join(', ')}`);
    parts.push(`PREREQUISITE: ${c.prerequisiteRule || 'None'}`);
    if (c.corequisites && c.corequisites.length > 0) parts.push(`COREQUISITES: ${c.corequisites.join(', ')}`);
    if (c.creditsRequired !== null && c.creditsRequired !== undefined) parts.push(`CREDITS_REQUIRED: ${c.creditsRequired}`);
    if (c.pdfWebDiscrepancy) parts.push(`STATUS: UNVERIFIED (PDF_WEB_DISCREPANCY) — ${c.pdfWebDiscrepancy}`);
    if (c.notes) parts.push(`NOTE: ${c.notes}`);
    lines.push(...parts);
    lines.push('OFFICIAL_LINK: https://nsueee.com/courses');
    lines.push('');
  }

  return lines.join('\n');
}

function build04CodeOfConduct(conduct) {
  const totalRules = conduct.categories.reduce((acc, g) => acc + g.rules.length, 0);
  const lines = [
    'TITLE: NSU Student Code of Conduct Rules and Penalties (Site Dataset)',
    `LAST_UPDATED: ${conduct.lastUpdated || '2026-11-27'}`,
    `SOURCE: ${conduct.sourceTitle || 'NSU Code of Conduct for Students'}`,
    '',
    '=== CONDUCT OVERVIEW ===',
    `TOTAL_RULES: ${totalRules} across ${conduct.categories.length} categories`,
    `DISCLAIMER: ${conduct.disclaimer}`,
    'OFFICIAL_LINK: https://nsueee.com/conduct',
    ''
  ];

  for (const grp of conduct.categories) {
    lines.push(`=== CONDUCT: ${grp.category} ===`);
    for (const r of grp.rules) {
      const pen = r.penalties.map((p) => `${p.occurrence}: ${p.penalty}`).join(' | ');
      lines.push(`OFFENSE: ${r.offense} -> ${pen}`);
    }
    lines.push('OFFICIAL_LINK: https://nsueee.com/conduct');
    lines.push('');
  }

  lines.push('=== CONDUCT: PENALTY DEFINITIONS AND COMPLAINT STEPS ===');
  for (const d of conduct.definitions || []) {
    lines.push(`${d.term}: ${d.meaning}`);
  }
  (conduct.complaintProcedure || []).forEach((step, idx) => {
    lines.push(`COMPLAINT_STEP_${idx + 1}: ${step}`);
  });
  lines.push('OFFICIAL_LINK: https://www.northsouth.edu/proctoroffice/');
  lines.push('');

  return lines.join('\n');
}

function build10GradingPolicy(grading) {
  const lines = [
    'TITLE: NSU Grading Scale and Core Academic Policy FAQs (Site Dataset)',
    `LAST_UPDATED: ${grading.lastUpdated || '2026-11-27'}`,
    `SOURCE: ${grading.sourceTitle || 'NSU Academic Information and Policies 2026'}`,
    '',
    '=== GRADING SCALE ===',
    `NON_CREDIT_GRADES: ${(grading.nonCreditGrades || []).join(', ')} (0.0 points, excluded from GPA/CGPA computation)`,
    `DEFAULT_DEGREE_CREDITS: ${grading.defaultDegreeCredits || 130}`,
    `PROBATION_THRESHOLD: CGPA below ${grading.probationThreshold.toFixed(2)}`,
    `RETAKE_RULE_SUMMARY: Retake allowed for grade ${grading.retakeEligibilityMaxGrade} or lower, up to ${grading.retakeMaxAttempts} times (4th needs Vice-Chancellor approval).`,
    ...grading.scale.map((r) => `${r.grade} (${r.range}): ${r.points.toFixed(1)} points`),
    ...(grading.notes || []).map((n) => `NOTE: ${n}`),
    'OFFICIAL_LINK: https://nsueee.com/infos#grading',
    '',
    '=== SITE ACADEMIC POLICY FAQS ==='
  ];

  for (const p of grading.policies || []) {
    lines.push(`Q: ${p.question}`);
    lines.push(`A: ${p.answer}`);
  }
  lines.push('OFFICIAL_LINK: https://www.northsouth.edu/academic/grading-policy.html');
  lines.push('');
  return lines.join('\n');
}

function build11LabsSite(labs) {
  const lines = [
    'TITLE: NSU ECE Laboratories Overview, Equipment, and Software (Site Dataset)',
    'LAST_UPDATED: 2026-12-30',
    'SOURCE: nsueee.com src/data/labs.json',
    ''
  ];

  for (const lab of labs) {
    lines.push(`=== LAB: ${lab.name} (${lab.category}) ===`);
    lines.push(`SUMMARY: ${lab.summary}`);
    for (const sec of lab.sections || []) {
      lines.push(`${sec.label.toUpperCase()}: ${(sec.items || []).join('; ')}`);
    }
    lines.push('OFFICIAL_LINK: https://nsueee.com/infos');
    lines.push('');
  }
  return lines.join('\n');
}

async function build12NoticesEvents(siteConfig) {
  const noticesDir = path.join(ROOT, 'src', 'content', 'notices');
  const noticeFiles = (await fs.readdir(noticesDir)).filter((f) => f.endsWith('.md')).sort();

  const lines = [
    'TITLE: NSUEEE Live Notices, Past/Archived Events, and Chapter Facebook Directory (Site Dataset)',
    'LAST_UPDATED: 2026-12-30',
    'SOURCE: nsueee.com src/content/notices, src/content/events, and src/data/site-config.json',
    '',
    '=== SITE NOTICES ==='
  ];

  for (const file of noticeFiles) {
    const raw = await fs.readFile(path.join(noticesDir, file), 'utf8');
    const { data, body } = parseFrontmatter(raw);
    lines.push(`NOTICE_TITLE: ${data.title || file}`);
    if (data.category) lines.push(`CATEGORY: ${data.category}`);
    if (data.publishedAt) lines.push(`PUBLISHED_AT: ${data.publishedAt}`);
    if (data.startDate) lines.push(`START_DATE: ${data.startDate}`);
    if (data.endDate) lines.push(`END_DATE: ${data.endDate}`);
    if (data.summary) lines.push(`SUMMARY: ${data.summary}`);
    const cleanedBody = stripMarkdownNoise(body);
    if (cleanedBody) {
      lines.push(`DETAILS: ${cleanedBody.replace(/\n+/g, ' | ')}`);
    }
    if (data.officialUrl) lines.push(`OFFICIAL_LINK: ${data.officialUrl}`);
    lines.push('');
  }

  lines.push('=== CHAPTER FACEBOOK LINKS (SITE CONFIG) ===');
  for (const ch of siteConfig.chapters || []) {
    lines.push(`${ch.name} (${ch.short}): ${ch.socialUrl || 'STATUS: NOT FOUND'}`);
  }
  lines.push('OFFICIAL_LINK: https://nsueee.com/events');
  lines.push('');

  lines.push('=== ARCHIVED EVENTS ON SITE ===');
  const eventsRoot = path.join(ROOT, 'src', 'content', 'events');
  const slugs = (await fs.readdir(eventsRoot, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  for (const slug of slugs) {
    const dir = path.join(eventsRoot, slug);
    const mdFiles = (await fs.readdir(dir)).filter((f) => f.endsWith('.md')).sort();
    for (const file of mdFiles) {
      const raw = await fs.readFile(path.join(dir, file), 'utf8');
      const { data, body } = parseFrontmatter(raw);
      lines.push(`EVENT: ${data.title || file} | CHAPTER: ${data.chapter || slug} | START: ${data.startAt || ''} | END: ${data.endAt || ''} | VENUE: ${data.venue || ''} | FEE: ${data.fee || 'Not listed'} | AUDIENCE: ${data.audience || ''} | SEMESTER: ${data.semesterTag || ''}`);
      if (data.summary) lines.push(`SUMMARY: ${data.summary}`);
      const details = stripMarkdownNoise(body).replace(/\n+/g, ' ');
      if (details) lines.push(`DETAILS: ${details.slice(0, 400)}`);
    }
  }
  lines.push('OFFICIAL_LINK: https://nsueee.com/events');
  lines.push('');
  return lines.join('\n');
}

function buildConflictsReport(courses, grading, noticeTexts) {
  const cByCode = new Map(courses.map((c) => [c.code, c]));
  const eee498 = cByCode.get('EEE 498');
  const eee499a = cByCode.get('EEE 499A');
  const mat116 = cByCode.get('MAT 116');
  const eee211l = cByCode.get('EEE 211L');
  const eee312l = cByCode.get('EEE 312L');
  const eee362l = cByCode.get('EEE 362L');

  return `# Knowledge Conflicts Report (Site Data vs Research File)

Generated: 2026-12-30  
**Nothing was silently overwritten.** Both versions are preserved in the chatbot knowledge base, and the chatbot is instructed to show both sides and tell students which official office to confirm with. Please tell me which version you want kept for each item below.

## A. Conflicts Between Site Notices/Data and \`gemini-research.txt\`

1. **Spring 2027 Phase-2 & Phase-3 Advising Dates**
   - **Site notices** (\`src/content/notices/2026-12-29-spring-2027-phase-2-advising.md\`, \`2027-01-20-spring-2027-phase-3-advising.md\`, published 2026-12-29):
     - Phase-2 Advising runs online **5–7 January 2027**.
     - Phase-3 Advising runs **20–26 January 2027** through Department Chair.
   - **Research (\`06-calendar-2027.txt\`, 2026-12-30):** States \`SPRING_2027_ADVISING_AND_REGISTRATION_DATES: STATUS: NOT FOUND\` (no Spring 2027 Online Course Registration notice found on \`nsu-announcements/\` as of 30 Dec 2026).
   - **Action needed:** Confirm whether those two site notices came from an official NSU email/announcement/RDS notice (and if Phase-2/Phase-3 dates are confirmed!).

2. **Course Drop / Withdraw ("W") Window (Week 6 vs Week 12)**
   - **Site (\`src/data/grading-policy.json\`):** From end of **week 3** to end of **week 6** *(week 12 in the semester system)*. After that you cannot drop.
   - **Research (\`06-calendar-2027.txt\`):** Says end of **week 3** to **week 12** assigns a \`W\` grade (omits the week 6 trimester cutoff!).
   - **Action needed:** Confirm which cutoff applies to BS-EEE's trimester calendar (week 6 vs week 12).

3. **\`EEE 498\` / \`EEE 498R\` Internship Credits & Prerequisite**
   - **Site (\`src/data/courses.json\`):** \`EEE 498\` = **${eee498?.credits} credit**, prereq: **"${eee498?.prerequisiteRule}"**.
   - **Research (\`03-academic-extra.txt\`):**
     - Prerequisite threshold: **110 credits** (ECE Internship Guideline) vs **100 credits** (Central NSU 19 Jul 2026 PDF). *(Neither matches site's 80 credits!)*
     - Credit value: **0 credits / non-credit** (BS-EEE curriculum page) vs **1.0 credit** (Fall 2025 offered-courses sheet).
   - **Action needed:** Confirm active \`EEE 498R\` prerequisite credit threshold (80 / 100 / 110) and credit value (0 / 1).

4. **\`EEE 499A\` Senior Design I Prerequisites**
   - **Site (\`src/data/courses.json\`):** \`${eee499a?.prerequisiteRule}\` (plus Tab 5 note mentioning major core, math/science, ethics/language/communication; no specific course codes listed in \`prerequisites\`).
   - **Research (\`03-academic-extra.txt\`):** \`courses/eee-499/\` lists specific courses **EEE 452, EEE 321, EEE 312/ETE 312, EEE 362, EEE 342**, AND **100 credits completed**.
   - **Action needed:** Confirm whether the 5 specific course prerequisites should be added to \`courses.json\`.

5. **\`HIS 101\` / \`HIS 103\` and \`ENG 115\` / \`BAN 205 (BEN 205)\` Choice Groups**
   - **Site (\`src/data/courses.json\`):** Lists \`HIS 101 OR HIS 103\` and \`BEN 205 OR ENG 115\` as active choice groups, and \`PHI 101\`, \`LBA 101\`, \`LBA 102\` as \`UNVERIFIED\`.
   - **Research (\`03-academic-extra.txt\`):** Explicitly says from **163 batch onwards**, \`HIS 101\` was replaced by \`HIS 103\`, \`ENG 115\` was replaced by \`BAN 205\`, \`PHI 101\` is NOT required (\`PHI 104\` is required), and \`LBA 101\`/\`LBA 102\` are legacy codes replaced by \`HIS 103\`/\`HIS 102\`.
   - **Action needed:** Confirm if you want the site course map updated to reflect batch 163+ rules.

6. **Lab Credits (\`EEE 211L\`, \`EEE 312L\`, \`EEE 362L\`) & \`MAT 116\` Credits**
   - **Site (\`src/data/courses.json\`):** \`EEE 211L\`=${eee211l?.credits} cr, \`EEE 312L\`=${eee312l?.credits} cr, \`EEE 362L\`=${eee362l?.credits} cr, \`MAT 116\`=${mat116?.credits} cr (with \`pdfWebDiscrepancy\` noting web Tab 5 says 3 cr).
   - **Research (\`03-academic-extra.txt\`, \`05-labs-extra.txt\`):** 2025 offered-courses sheets show \`EEE 211L\`, \`EEE 312L\`, \`EEE 362L\` as **1.0 credit** and \`MAT 116\` as **3.0 credits** (while BS-EEE curriculum page lists them as 0 cr).
   - **Action needed:** Verify active RDS credit values.

7. **Chapter Facebook URLs (\`site-config.json\` vs Research)**
   - **Site (\`src/data/site-config.json\`):** Has Facebook URLs for all 5 chapters (\`ieeensusb\`, \`ieeensupes\`, \`ieeewiensu\`, \`ieeensuiassbc\`, \`nsuacmsc\`).
   - **Research (\`07-chapters-extra.txt\`):** Found only \`ieeewiensu\` and \`ieeensuiassbc\` printed as text on official pages; marked the other 3 \`STATUS: NOT FOUND\`.
   - **Action needed:** Confirm the other 3 Facebook URLs in \`site-config.json\` are current official pages (kept in \`12-notices-events.txt\` marked as site config).

8. **English Lock Term (\`ENG 105\` vs \`ENG 102/103/111\`)**
   - **Site (\`src/data/grading-policy.json\`):** General policy text says pass \`ENG 105\` by **4th term** (with note flagging BS-EEE uses \`ENG 102 -> ENG 103 -> ENG 111\`).
   - **Research (\`03-academic-extra.txt\`):** Confirms \`ENG 105\` is **not** required for BS-EEE 130-credit curriculum, and flags a conflict: Central NSU PDF says **4th term** (\`ENG 105\`) vs ECE Policies page says **5th semester** (English requirement).

9. **Site Notice Coverage & Stale Doc Metadata**
   - Site has 2 Fall 2026 notices not duplicated in research: **Fall 2026 Final Exam Schedule (22–28 Dec 2026 — now past)** and **Fall 2026 Grade Submission Deadline (31 Dec 2026 — upcoming tomorrow)**. Kept in \`12-notices-events.txt\`.
   - \`AGENTS.md\` (129.0 cr) and \`README.md\` (94 entries / 127.0 cr) disagree with actual \`src/data/courses.json\` (**${courses.length} entries, 130.0 credits**).

## B. Official Internal Conflicts Already Flagged Inside \`gemini-research.txt\`
(Preserved verbatim in \`03\`, \`05\`, \`06\`, \`07\`, \`09\` — bot must show both versions and cite which office to confirm with.)
- **Retake eligibility & attempts:** Central NSU (19 Jul 2026) = **B or lower, up to 3 times** (4th needs VC approval) vs ECE webpage = **any grade, maximum 1 time**.
- **External credit transfer max credits:** Central NSU (19 Jul 2026) = **50% of prior earned credits** vs ECE webpage = **60 credits**.
- **External credit transfer min grade:** Central NSU = **C or above** vs ECE webpage = **tiered (B / A- / B / C)**.
- **Pre-261 batch per-credit tuition (RESOLVED by maintainer, 30 Dec 2026):** Up to batch 253 = \`6,500 BDT/cr\` (253 is the last batch paying 6,500 BDT); after batch 253 (ID #261+) = \`8,000 BDT/cr\`.
- **Late payment fee:** Current 2027 amount not published (2025–2026 schedules used 2,000 BDT, then 2,000 + 100 BDT/day).
- **Graduation application fee & clearance slips:** 2018 notice cited 5,000 BDT + physical slips; 24 Dec 2026 28th Convocation notice omits fee/slips.
- **\`EEE 154\` vs \`CEE 110\`:** Curriculum cross-lists \`CEE 110 (EEE 154)\` as 1 cr, but 2025 offered lists have \`EEE 154\` (1 cr) and \`CEE 110\` (3 cr) separately.
- **ECE office & advising rooms/hours:** Rooms cited as \`SAC 938 / 940 / 942 / 943\`; hours cited as \`Sun–Fri 9:30 AM–12:00 PM & 2:00–4:00 PM\` vs \`Sun–Thu 9:00 AM–5:00 PM\`.
- **Chapter faculty advisors:** Minor disagreements between \`ece.northsouth.edu\` and \`ieeensusb.org/panels/\` for PES, WIE, and IAS.
- **Virtual Canvas Help Desk (2–3 PM daily):** Listed on \`northsouth.edu/canvas/\`, Knowledge Base references Fall 2021.
- **Installment drop restriction:** Summer 2026 Bi-Semester calendar bans drops on installment; unverified for 2027 Trimester.
- **Controller of Examinations operating days:** Hours 10:00 AM–4:00 PM (1–2 PM break) published; days of week assumed Sun–Thu (\`UNVERIFIED\`).
- **\`ece.labs@northsouth.edu\`:** Appeared in Dec 2023 notice; 2025 notices directed to SAC 943.
`;
}

function applySitePriorityOverrides(fileName, content, siteConfig) {
  const chaptersBySlug = new Map((siteConfig.chapters || []).map((c) => [c.slug, c.socialUrl || '']));
  let out = content;

  if (fileName === '03-academic-extra.txt') {
    out = out.replace(
      /^APPROXIMATE_4_YEAR_PROGRAM_COST_BDT:.*$/m,
      'APPROXIMATE_4_YEAR_PROGRAM_COST_BDT: 1,166,000 BDT (1,040,000 BDT tuition + 126,000 BDT fixed semester fees ALREADY INCLUDED — do NOT add 10,500 BDT/semester on top of 1,166,000; excludes admission-time fees, course retakes, and extra/non-credit courses; NSU reserves the right to revise fees)'
    );
    out = out.replace(
      /^PRE_261_BATCH_PER_CREDIT_RATE:.*$/m,
      'PRE_261_BATCH_PER_CREDIT_RATE: VERIFIED BY MAINTAINER (30 December 2026) — Up to batch 253, per-credit tuition is 6,500 BDT (batch 253 is the last batch paying 6,500 BDT per credit). After batch 253 (Student ID # 261 and onwards, effective Spring 2026), tuition is 8,000 BDT per credit. Fixed semester fees for pre-261 batches are not separately confirmed here; check RDS or the Accounts Office for your final bill.'
    );
    out = out.replace(
      /^RETAKE_FEES:.*$/m,
      'RETAKE_FEES: There is no separate or discounted retake fee. Students retaking a course must register again and pay full standard per-credit tuition (6,500 BDT/credit up to batch 253, where 253 is the last batch at 6,500 BDT; 8,000 BDT/credit after batch 253 / Student ID # 261+ effective Spring 2026) plus applicable semester fees.'
    );
    out = out.replace(
      /^RETAKE_ELIGIBILITY_AND_ATTEMPT_LIMIT:.*$/m,
      'RETAKE_ELIGIBILITY_AND_ATTEMPT_LIMIT: PRIMARY RULE (NSUEEE site data + Central NSU Academic Information and Policies, 19 July 2026) — Students may retake a course ONLY if the earned grade is B (plain) or lower, up to 3 times (4th attempt requires Vice-Chancellor approval). Legacy note: an undated ECE Undergraduate Policies webpage still mentions "irrespective of earned grade" and "max 1 time"; follow the newer central/site rule and confirm on RDS or with ECE Advising if unsure.'
    );
    out = out.replace(
      /^INTERNSHIP_MINIMUM_CREDITS:.*$/m,
      'INTERNSHIP_MINIMUM_CREDITS: UNVERIFIED (CONFLICTING — DO NOT treat any single number as settled). The ECE Internship (498R) Guideline requires 110 completed credits, central NSU Academic Information and Policies (19 Jul 2026) says 100 credits, and some course pages (ECE web Tab 5) say 80 credits. Students MUST confirm active eligibility with ECE Advising (ece@northsouth.edu, SAC 9th Floor) or on RDS before applying.'
    );
    out = out.replace(
      /^INTERNSHIP_CREDIT_VALUE:.*$/m,
      'INTERNSHIP_CREDIT_VALUE: UNVERIFIED — Listed as 1 credit in NSUEEE site data (matching Fall 2025 offered-courses sheet showing EEE 498R as 1.0 credit), whereas the BS-EEE curriculum page lists it as non-credit (0 credits). Verify active RDS credit and tuition billing status with ECE Advising before registering.'
    );
    out = out.replace(
      /^ENGLISH_COMPLETION_DEADLINE_CONFLICT:.*$/m,
      'ENGLISH_COMPLETION_DEADLINE_CONFLICT: SITE DATA (grading-policy.json) — NSU general policy mentions passing ENG 105 by the 4th term (BS-EEE uses ENG 102 -> ENG 103 -> ENG 111, NOT ENG 105). Note: ECE Undergraduate Policies mentions fulfilling the English requirement by the 5th semester before a registration hold; confirm the active hold semester with ECE Advising.'
    );
    out = out.replace(
      /^EEE_499A_COURSE_PREREQUISITES_EEE_PAGE:.*$/m,
      'EEE_499A_COURSE_PREREQUISITES_EEE_PAGE: Site data (courses.json) requires 100 credits completed (plus all core, math/science, ethics, language, and communication courses per Tab 5). The ECE courses/eee-499/ page additionally lists EEE 452, EEE 321, EEE 312/ETE 312, EEE 362, and EEE 342 — confirm exact prerequisites on RDS.'
    );
    out = out.replace(
      /^EXTERNAL_TRANSFER_MAX_CREDITS:.*$/m,
      'EXTERNAL_TRANSFER_MAX_CREDITS: PRIMARY RULE (Central NSU Academic Information and Policies, 19 July 2026) — Maximum 50% of credits earned at previously attended institutions. Note: the undated ECE External Transfer page states a flat maximum of 60 semester credit hours; confirm the active cap with the ECE Program Office.'
    );
    out = out.replace(
      /^EXTERNAL_TRANSFER_MIN_GRADE:.*$/m,
      'EXTERNAL_TRANSFER_MIN_GRADE: PRIMARY RULE (Central NSU, 19 July 2026) — General minimum grade C or above. Note: the ECE External Transfer page sets stricter institution-tiered minimums for ECE (National Public = B; Top-10/BAETE Private = A-; Accredited International = B; ABET = C); confirm active ECE Equivalence Committee criteria before applying.'
    );
    out = out.replace(
      /^COURSE_MAT_116:.*$/m,
      'COURSE_MAT_116: Pre-Calculus. SITE DATA (courses.json, authoritative) — Listed as 0 credits (non-credit toward 130 degree credits) in Semester 1. Actively offered remedial/prerequisite course (financial aid explicitly covers MAT 116; waived students must ensure the waiver appears in RDS before graduation). Note: web Tab 5 and 2025 offered-courses sheets display 3.0 credit hours; confirm tuition billing on RDS or with Accounts.'
    );
    out = out.replace(
      /^COURSE_HIS_101:.*$/m,
      'COURSE_HIS_101: Bangladesh History and Culture (3 cr). NSUEEE Course Map keeps HIS 101 and HIS 103 in choice group HIS_101_OR_HIS_103. ECE FAQ clarifies that from batch 163 onwards HIS 101 was replaced by HIS 103 (HIS 101 remains for legacy batches up to 162 / retakes). Mention both and suggest confirming on RDS if unsure.'
    );
    out = out.replace(
      /^COURSE_ENG_115:.*$/m,
      'COURSE_ENG_115: Introduction to Literature / Literature (3 cr). NSUEEE Course Map keeps BEN 205 (BAN 205) and ENG 115 in choice group BEN_205_OR_ENG_115. ECE FAQ clarifies that from batch 163 onwards ENG 115 was replaced by BAN 205 (ENG 115 remains for legacy batches up to 162 / retakes). Mention both and suggest confirming on RDS if unsure.'
    );
    out = out.replace(
      /^COURSE_PHI_101:.*$/m,
      'COURSE_PHI_101: Introduction to Philosophy (3 cr). SITE DATA (courses.json) — Marked UNVERIFIED for BS-EEE core role. Research confirms PHI 104 (Introduction to Ethics, 3 cr) is the required BS-EEE Ethics slot, not PHI 101; confirm with ECE Advising before taking PHI 101 as an Open Elective.'
    );
  }

  if (fileName === '05-labs-extra.txt') {
    out = out.replace(
      /^LAB_CREDIT_DISCREPANCY_NOTE:.*$/m,
      'LAB_CREDIT_DISCREPANCY_NOTE: SITE DATA (courses.json, authoritative) — EEE 211L, EEE 312L, EEE 362L, and EEE 321L are listed as 0 credits. Note: 2025 offered-courses sheets list EEE 211L, EEE 312L, and EEE 362L as 1.0 credit (EEE 321L as 0 credits); confirm active credit values on RDS.'
    );
  }

  if (fileName === '06-calendar-2027.txt') {
    out = out.replace(
      /^LAST_UPDATED:.*$/m,
      'LAST_UPDATED: 2027-01-01'
    );
    out = out.replace(
      /^OFFICIAL_2027_CALENDARS_POSTED_AS_OF_2026_12_30:.*$/m,
      'OFFICIAL_2027_CALENDARS_POSTED: Official Spring 2027 Academic Calendar IS PUBLISHED (18 January – 10 May 2027). Summer 2027 and Fall 2027 calendars are not yet published.'
    );
    out = out.replace(
      /^SPRING_2027_FULL_ACADEMIC_CALENDAR:.*$/m,
      'SPRING_2027_FULL_ACADEMIC_CALENDAR: PUBLISHED (Official NSU Spring 2027 Academic Calendar; * Subject to sighting of the moon. ST = Sunday Tuesday, MW = Monday Wednesday, RA = Thursday Saturday. The NSU authority reserves the right to revise the academic calendar as necessary.)'
    );
    out = out.replace(
      /^SPRING_2027_ORIENTATION_UNDERGRAD:.*$/m,
      'SPRING_2027_ORIENTATION_UNDERGRAD: 18 January 2027 (Monday) — CONFIRMED (Orientation program and on-campus course registration for newly admitted undergraduate students of Spring 2027).'
    );
    out = out.replace(
      /^SPRING_2027_CLASS_START_UNDERGRAD:.*$/m,
      'SPRING_2027_CLASS_START_UNDERGRAD: 20 January 2027 (Wednesday) — CONFIRMED (Classes begin Spring 2027; Payment of tuition fee BEGINS the same day).'
    );
    out = out.replace(
      /^SPRING_2027_LAST_DAY_OF_CLASSES:.*$/m,
      'SPRING_2027_LAST_DAY_OF_CLASSES: RA = 22 April 2027 (Thursday); Regular ST classes = 24 April 2027 (Saturday); MW = 26 April 2027 (Monday); ST = 27 April 2027 (Tuesday, Online Teaching Evaluation ENDS); No Classes = 28 April 2027 (Wednesday).'
    );
    out = out.replace(
      /^SPRING_2027_HOLIDAYS:.*$/m,
      'SPRING_2027_HOLIDAYS: 24 Jan 2027 (Sun) Shab-E-Barat*; 21 Feb 2027 (Sun) Martyrs’ Day & International Mother Language Day; 05 Mar 2027 (Fri) Jumatul Bidah*; 06 Mar 2027 (Sat) No Classes; 07 Mar 2027 (Sun) Shab-E-Qadr*; 08–12 Mar 2027 (Mon–Fri) Eid-ul-Fitr*; 26 Mar 2027 (Fri) Independence Day; 14 Apr 2027 (Wed) Bangla New Year; 01 May 2027 (Sat) May Day. (*Subject to sighting of the moon.)'
    );
    out = out.replace(
      /^SPRING_2027_MIDTERM_EXAMS:.*$/m,
      'SPRING_2027_MIDTERM_EXAMS: Not listed on the official Spring 2027 Academic Calendar (check individual course syllabus / instructor).'
    );
    out = out.replace(
      /^SPRING_2027_FINAL_EXAMS:.*$/m,
      'SPRING_2027_FINAL_EXAMS: 29 April 2027 (Thursday) BEGINS – 06 May 2027 (Thursday) ENDS (Holiday – May Day: 01 May 2027, Saturday).'
    );
    out = out.replace(
      /^SPRING_2027_ADVISING_AND_REGISTRATION_DATES:.*$/m,
      'SPRING_2027_ADVISING_AND_REGISTRATION_DATES: Phase-2 Advising (VERIFIED on RDS, 30 December 2026 — applies to these dates only) runs 5 to 7 January 2027. Check RDS for your personal advising slot and eligibility. Phase-3 Advising (VERIFIED by maintainer, 30 December 2026 — covers Phase-3 only, not class start or orientation) runs 20 to 26 January 2027 through your Department Chair. Phase-1 dates are not posted; check RDS / NSU Announcements for updates. Newly admitted student on-campus registration: 18 January 2027 (Monday).'
    );
    out = out.replace(
      /^SPRING_2027_ADD_DROP_WITHDRAW_DEADLINES:.*$/m,
      'SPRING_2027_ADD_DROP_WITHDRAW_DEADLINES: 31 January 2027 (Sunday) — Last day of online drop with 100% refund; 09 February 2027 (Tuesday) — Last day of online drop with 50% refund; 02 March 2027 (Tuesday) — Last day of online drop with 0% refund with "W" grade.'
    );
    out = out.replace(
      /^SPRING_2027_TUITION_PAYMENT_DEADLINES:.*$/m,
      'SPRING_2027_TUITION_PAYMENT_DEADLINES: 20 January 2027 (Wednesday) — Payment of tuition fee BEGINS; 23 February 2027 (Tuesday) — Last day without late fee; 24 February 2027 (Wednesday) – 14 March 2027 (Sunday) — Late fee of Tk. 2,000/-; 15 March 2027 (Monday) — Late fee of Tk. 2,000/- + Tk. 100/- per day BEGINS; 29 March 2027 (Monday) — Last day for financial aid recipients without late fee.'
    );
    out = out.replace(
      /^SPRING_2027_GRADE_SUBMISSION_DEADLINE:.*$/m,
      'SPRING_2027_GRADE_SUBMISSION_DEADLINE: 10 May 2027 (Monday) — Last day of grade submission (Spring 2027). Online Teaching Evaluation: BEGINS 16 March 2027 (Tuesday), ENDS 27 April 2027 (Tuesday).'
    );
    out = out.replace(
      /^ONLINE_ADVISING_PHASE_STRUCTURE:.*$/m,
      'ONLINE_ADVISING_PHASE_STRUCTURE: NSU online advising runs in 3 phases: Phase 1 (pre-advised courses only; requires Pre-Advising and prior-semester Faculty Evaluation), Phase 2 (all offered courses; same eligibility — Spring 2027 is 5–7 January 2027, verified on RDS 30 December 2026), and Phase 3 (through Department Chair — Spring 2027 is 20–26 January 2027, verified by maintainer 30 December 2026; covers Phase-3 only, not class start or orientation).'
    );
    out = out.replace(
      /^DROP_AND_WITHDRAW_POLICY_WINDOWS:.*$/m,
      'DROP_AND_WITHDRAW_POLICY_WINDOWS: SITE DATA (grading-policy.json, authoritative) + Official Spring 2027 Academic Calendar — Dropping until the end of week 3 leaves no entry on the academic record (Spring 2027: 100% refund until 31 January 2027, 50% refund until 09 February 2027). Dropping with a "W" grade (0% refund, 0.0 GPA weight): Spring 2027 cutoff is 02 March 2027 (Tuesday).'
    );
  }

  if (fileName === '07-chapters-extra.txt') {
    const sbFb = chaptersBySlug.get('ieee-sb');
    const pesFb = chaptersBySlug.get('ieee-pes');
    const acmFb = chaptersBySlug.get('acm');
    if (sbFb) {
      out = out.replace(
        /(=== IEEE NSU STUDENT BRANCH \(INSB\) ===[\s\S]*?)^OFFICIAL_FACEBOOK_URL:.*$/m,
        `$1OFFICIAL_FACEBOOK_URL: ${sbFb} (from NSUEEE site-config.json)`
      );
    }
    if (pesFb) {
      out = out.replace(
        /(=== IEEE NSU PES SBC[\s\S]*?)^OFFICIAL_FACEBOOK_URL:.*$/m,
        `$1OFFICIAL_FACEBOOK_URL: ${pesFb} (from NSUEEE site-config.json)`
      );
    }
    if (acmFb) {
      out = out.replace(
        /(=== NSU ACM STUDENT CHAPTER[\s\S]*?)^OFFICIAL_SOCIAL_URLS:.*$/m,
        `$1OFFICIAL_FACEBOOK_URL: ${acmFb} (from NSUEEE site-config.json) — LinkedIn, Instagram, YouTube, and GitHub exact URLs: STATUS: NOT FOUND`
      );
    }
  }

  if (fileName === '09-contacts.txt') {
    out = out.replace(
      /^=== ECE DEPARTMENT OFFICE ===$/m,
      '=== ECE DEPARTMENT OFFICE ===\nDEPARTMENT_CHAIR: Dr. Sifat Momen [SfM1] (SFM1) — current ECE Department Chair (previously MTN; updated by maintainer, 30 December 2026).'
    );
  }

  return out;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(TEST_DIR, { recursive: true });

  const rawResearch = await fs.readFile(RAW_RESEARCH, 'utf8');
  const researchSections = parseResearchBundle(rawResearch);

  const siteConfig = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'data', 'site-config.json'), 'utf8'));
  const courses = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'data', 'courses.json'), 'utf8'));
  const conduct = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'data', 'code-of-conduct.json'), 'utf8'));
  const grading = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'data', 'grading-policy.json'), 'utf8'));
  const labs = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'data', 'labs.json'), 'utf8'));

  // Write research-split files 03, 05, 06, 07, 09 (site data takes priority on conflicts; repeated SOURCE_URL lines stripped to one OFFICIAL_LINK per section)
  const researchFiles = [
    '03-academic-extra.txt',
    '05-labs-extra.txt',
    '06-calendar-2027.txt',
    '07-chapters-extra.txt',
    '09-contacts.txt'
  ];

  const stats = [];
  for (const name of researchFiles) {
    const compacted = compactResearchSectionBlock(researchSections[name]);
    const content = applySitePriorityOverrides(name, compacted, siteConfig);
    await fs.writeFile(path.join(OUT_DIR, name), content, 'utf8');
    stats.push({ name, bytes: Buffer.byteLength(content, 'utf8'), origin: 'research (split, site-priority applied)' });
  }

  // Extract 60-question test set (NOT placed in knowledge/)
  const questions60 = extractQuestions60(researchSections['TEST_08']);
  const qJson = JSON.stringify(questions60, null, 2) + '\n';
  await fs.writeFile(path.join(TEST_DIR, 'questions-60.json'), qJson, 'utf8');

  const generated = [
    ['01-site-guide.txt', build01SiteGuide(siteConfig, courses, labs, conduct)],
    ['02-courses-curriculum.txt', build02CoursesCurriculum(courses)],
    ['04-code-of-conduct.txt', build04CodeOfConduct(conduct)],
    ['10-grading-policy.txt', build10GradingPolicy(grading)],
    ['11-labs-site.txt', build11LabsSite(labs)],
    ['12-notices-events.txt', await build12NoticesEvents(siteConfig)]
  ];

  for (const [name, content] of generated) {
    await fs.writeFile(path.join(OUT_DIR, name), content, 'utf8');
    stats.push({ name, bytes: Buffer.byteLength(content, 'utf8'), origin: 'site data (generated)' });
  }

  // Conflicts report saved in knowledge-raw/ (gitignored)
  const conflicts = buildConflictsReport(courses, grading);
  await fs.writeFile(path.join(ROOT, 'knowledge-raw', 'CONFLICTS.md'), conflicts, 'utf8');

  // Check if 08-banglish-glossary.txt exists
  try {
    const gStat = await fs.stat(path.join(OUT_DIR, '08-banglish-glossary.txt'));
    stats.push({ name: '08-banglish-glossary.txt', bytes: gStat.size, origin: 'glossary (manual)' });
  } catch {
    console.warn('NOTE: workers/chat-bot/knowledge/08-banglish-glossary.txt not created yet.');
  }

  stats.sort((a, b) => a.name.localeCompare(b.name));
  let total = 0;
  console.log('\nBuilt chat knowledge files:');
  for (const s of stats) {
    total += s.bytes;
    console.log(`  ${s.name.padEnd(28)} ${(s.bytes / 1024).toFixed(1).padStart(6)} KB  [${s.origin}]`);
  }
  console.log(`  ${'TOTAL KNOWLEDGE'.padEnd(28)} ${(total / 1024).toFixed(1).padStart(6)} KB`);
  console.log(`  Test set extracted: ${questions60.length} questions -> workers/chat-bot/tests/questions-60.json`);
  console.log('  Conflicts report:   knowledge-raw/CONFLICTS.md');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
