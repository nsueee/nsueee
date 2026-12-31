#!/usr/bin/env node
// Generates workers/chat-bot/data/nsu_generated_entries.json from existing NSU data files:
//   - src/data/courses.json
//   - src/data/grading-policy.json
//   - src/data/labs.json
//   - src/content/notices/*.md
// Also validates that EVERY normalized pattern across BOTH tipoli_eee_database.json and
// nsu_generated_entries.json belongs to EXACTLY ONE entry (fails with exit code 1 on duplicates).
//
// Run: node scripts/build-eee-db.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const BASE_DB_PATH = path.join(ROOT, 'workers/chat-bot/data/tipoli_eee_database.json');
const OUT_PATH = path.join(ROOT, 'workers/chat-bot/data/nsu_generated_entries.json');
const COURSES_PATH = path.join(ROOT, 'src/data/courses.json');
const POLICY_PATH = path.join(ROOT, 'src/data/grading-policy.json');
const LABS_PATH = path.join(ROOT, 'src/data/labs.json');
const NOTICES_DIR = path.join(ROOT, 'src/content/notices');

const NON_ALLOWED_CHARS_RE = /[^a-z0-9'\-\s]/g;
const MULTI_SPACE_RE = /\s+/g;

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createNormalizer(norm) {
  const safeNorm = norm || { phrases: {}, words: {}, leading_fillers: [], trailing_fillers: [] };
  const phraseEntries = Object.entries(safeNorm.phrases || {}).sort((a, b) => b[0].length - a[0].length);
  const phraseRules = phraseEntries.map(([rawPhrase, replacement]) => {
    const phrase = rawPhrase.toLowerCase().replace(/’/g, "'");
    const regex = new RegExp(`(?<![a-z0-9])${escapeRegExp(phrase)}(?![a-z0-9])`, 'g');
    return { regex, replacement: replacement.toLowerCase() };
  });

  const words = Object.create(null);
  for (const [k, v] of Object.entries(safeNorm.words || {})) {
    words[k.toLowerCase().replace(/’/g, "'")] = v.toLowerCase();
  }

  const leadingFillers = (safeNorm.leading_fillers || [])
    .map((f) =>
      f
        .toLowerCase()
        .replace(/’/g, "'")
        .replace(NON_ALLOWED_CHARS_RE, ' ')
        .split(MULTI_SPACE_RE)
        .filter(Boolean)
    )
    .filter((toks) => toks.length > 0)
    .sort((a, b) => b.length - a.length || b.join(' ').length - a.join(' ').length);

  const trailingFillers = new Set(
    (safeNorm.trailing_fillers || []).map((w) => w.toLowerCase().trim()).filter(Boolean)
  );

  return function normalize(raw) {
    let text = String(raw || '').toLowerCase().replace(/’/g, "'");
    for (const rule of phraseRules) {
      text = text.replace(rule.regex, rule.replacement);
    }
    text = text.replace(NON_ALLOWED_CHARS_RE, ' ');
    const tokens = [];
    for (const part of text.split(MULTI_SPACE_RE)) {
      if (!part) continue;
      const mapped = Object.prototype.hasOwnProperty.call(words, part) ? words[part] : part;
      if (!mapped) continue;
      for (const sub of mapped.split(MULTI_SPACE_RE)) {
        if (sub) tokens.push(sub);
      }
    }
    while (tokens.length > 0 && trailingFillers.has(tokens[tokens.length - 1])) {
      tokens.pop();
    }
    let removed = true;
    while (removed && tokens.length > 1) {
      removed = false;
      for (const filler of leadingFillers) {
        if (tokens.length <= filler.length) continue;
        let matches = true;
        for (let i = 0; i < filler.length; i++) {
          if (tokens[i] !== filler[i]) {
            matches = false;
            break;
          }
        }
        if (matches) {
          tokens.splice(0, filler.length);
          removed = true;
          break;
        }
      }
    }
    return tokens.join(' ');
  };
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Return all code spelling forms: "eee 141", "eee141", "eee-141"
function codeForms(code) {
  const clean = String(code || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const forms = new Set([clean]);
  const m = clean.match(/^([a-z]+)\s+(\d+[a-z]*)$/);
  if (m) {
    forms.add(`${m[1]}${m[2]}`);
    forms.add(`${m[1]}-${m[2]}`);
  }
  return [...forms];
}

// Return normalized title forms if unambiguous (skip generic placeholder titles).
function titleForms(title, category) {
  if (!title || typeof title !== 'string') return [];
  const t = title.trim().toLowerCase().replace(/[^a-z0-9'\-\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length < 4) return [];
  // Skip generic titles like "elective i", "open elective" that collide or are too vague
  if (/^(open\s+)?elective(\s+\d+)?$/.test(t)) return [];
  // Skip titles that match an existing general EEE topic word
  if (['physics', 'chemistry', 'calculus', 'electronics', 'control systems', 'microprocessor', 'signal processing'].includes(t)) {
    return [];
  }
  return [t];
}

function dedupeRaw(arr) {
  return [...new Set(arr.map((s) => String(s || '').trim()).filter(Boolean))];
}

function makeCourseInfoPatterns(keys) {
  const out = [];
  for (const k of keys) {
    out.push(
      k,
      `what is ${k}`,
      `what is the course ${k}`,
      `what is ${k} course`,
      `about ${k}`,
      `tell me about ${k}`,
      `explain ${k}`,
      `info about ${k}`,
      `details of ${k}`,
      `course details of ${k}`,
      `${k} course`,
      `${k} course name`,
      `${k} name`,
      `${k} title`,
      `${k} course title`,
      `name of ${k}`,
      `title of ${k}`,
      `what is ${k} name`,
      `what is the name of ${k}`,
      `full name of ${k}`,
      `${k} full name`,
      `${k} info`,
      `${k} details`,
      `${k} overview`,
      `${k} ki`,
      `${k} ta ki`,
      `${k} course ki`,
      `${k} course ta ki`,
      `${k} mane ki`,
      `${k} er naam ki`,
      `${k} er nam ki`,
      `${k} er course name ki`,
      `${k} er title ki`,
      `${k} er full name ki`,
      `${k} niye bolo`,
      `${k} somporke bolo`,
      `${k} er details dao`,
      `${k} er info dao`,
      `${k} bujhao`,
      `${k} ki course`,
      `${k} kon course`,
      `${k} er bishoy ki`
    );
  }
  return dedupeRaw(out);
}

function makeCourseCreditPatterns(keys) {
  const out = [];
  for (const k of keys) {
    out.push(
      `${k} credit`,
      `${k} credits`,
      `credit of ${k}`,
      `credits of ${k}`,
      `credit for ${k}`,
      `how many credits is ${k}`,
      `how many credit is ${k}`,
      `how many credits for ${k}`,
      `how many credits does ${k} have`,
      `what is the credit of ${k}`,
      `what are the credits of ${k}`,
      `${k} credit hour`,
      `${k} credit hours`,
      `credit hours of ${k}`,
      `${k} er credit`,
      `${k} er credit koto`,
      `${k} credit koto`,
      `${k} koto credit`,
      `${k} koto credit er`,
      `${k} koto credit er course`,
      `${k} er credits koto`,
      `${k} er credit bolo`,
      `${k} er credit dao`,
      `${k} credit count`,
      `total credit of ${k}`,
      `total credits of ${k}`,
      `${k} course credit`,
      `${k} course er credit koto`,
      `${k} er cr koto`,
      `${k} cr koto`,
      `${k} cr`,
      `${k} koto cr`,
      `credit ${k}`,
      `credits ${k}`,
      `koto credit ${k}`,
      `${k} credit koto ta`,
      `${k} te koto credit`,
      `${k} er credit value`,
      `${k} credit value`,
      `number of credits in ${k}`,
      `${k} how many credits`
    );
  }
  return dedupeRaw(out);
}

function makeCoursePrereqPatterns(keys) {
  const out = [];
  for (const k of keys) {
    out.push(
      `prerequisite of ${k}`,
      `prerequisites of ${k}`,
      `prerequisite for ${k}`,
      `prerequisites for ${k}`,
      `prereq of ${k}`,
      `prereqs of ${k}`,
      `prereq for ${k}`,
      `what is the prerequisite of ${k}`,
      `what are the prerequisites of ${k}`,
      `what is prerequisite of ${k}`,
      `what is the prereq of ${k}`,
      `what is prereq of ${k}`,
      `what is required for ${k}`,
      `what do i need for ${k}`,
      `what do i need to take ${k}`,
      `what course before ${k}`,
      `before taking ${k}`,
      `requirements for ${k}`,
      `requirement of ${k}`,
      `${k} prerequisite`,
      `${k} prerequisites`,
      `${k} prereq`,
      `${k} prereqs`,
      `${k} pre req`,
      `${k} pre-req`,
      `${k} pre requisite`,
      `${k} pre-requisite`,
      `${k} requirement`,
      `${k} requirements`,
      `${k} er prerequisite ki`,
      `${k} er prerequisite`,
      `${k} er prereq ki`,
      `${k} er prereq`,
      `${k} er pre req ki`,
      `${k} prereq ki`,
      `${k} prerequisite ki`,
      `${k} nite ki lagbe`,
      `${k} nite ki lage`,
      `${k} er jonno ki lagbe`,
      `${k} er age ki nite hobe`,
      `${k} er age kon course`,
      `${k} nite kon course lagbe`,
      `${k} er prereq bolo`,
      `${k} er prereq dao`,
      `${k} prereq kichu ache`,
      `${k} er ki prereq ache`,
      `does ${k} have a prerequisite`,
      `does ${k} have prerequisite`,
      `does ${k} have any prerequisite`,
      `is there a prerequisite for ${k}`,
      `any prereq for ${k}`,
      `any prerequisite for ${k}`
    );
  }
  return dedupeRaw(out);
}

function makeCourseLabPatterns(codeKeys, titleKeys) {
  const out = [];
  // Code keys (e.g. eee141, eee 141, eee-141) get both short ("eee141 lab") and question forms.
  for (const k of codeKeys) {
    out.push(
      `does ${k} have a lab`,
      `does ${k} have lab`,
      `does ${k} have any lab`,
      `is ${k} a lab`,
      `is ${k} a lab course`,
      `is there a lab for ${k}`,
      `is there a lab with ${k}`,
      `is lab required for ${k}`,
      `${k} lab`,
      `${k} has lab`,
      `${k} lab ache`,
      `${k} er lab ache`,
      `${k} er ki lab ache`,
      `${k} er lab ache ki`,
      `${k} er lab ache naki`,
      `${k} te ki lab ache`,
      `${k} te lab ache`,
      `${k} sathe lab ache`,
      `${k} er sathe ki lab ache`,
      `${k} er sathe lab`,
      `${k} lab lagbe`,
      `${k} er lab lagbe`,
      `${k} er jonno lab lagbe`,
      `${k} er lab ki`,
      `${k} lab course`,
      `${k} lab course ki`,
      `${k} ki lab course`,
      `${k} with lab`,
      `${k} lab info`,
      `${k} er lab info`,
      `${k} lab requirement`,
      `${k} lab required`,
      `${k} lab details`,
      `has ${k} got a lab`,
      `lab for ${k}`,
      `lab with ${k}`,
      `lab of ${k}`,
      `do i need lab for ${k}`,
      `do i take lab with ${k}`,
      `${k} er kono lab ache`
    );
  }
  // Title keys ONLY get question-phrased lab forms so "physics i lab" stays bound to PHY 107L.
  for (const k of titleKeys) {
    out.push(
      `does ${k} have a lab`,
      `does ${k} have lab`,
      `does ${k} have any lab`,
      `is ${k} a lab course`,
      `is there a lab for ${k}`,
      `is there a lab with ${k}`,
      `is lab required for ${k}`,
      `${k} er lab ache`,
      `${k} er ki lab ache`,
      `${k} er lab ache ki`,
      `${k} er lab ache naki`,
      `${k} te ki lab ache`,
      `${k} sathe lab ache`,
      `${k} er sathe ki lab ache`,
      `${k} lab lagbe`,
      `${k} er lab lagbe`,
      `${k} er jonno lab lagbe`,
      `${k} has lab`,
      `has ${k} got a lab`,
      `do i need lab for ${k}`,
      `do i take lab with ${k}`,
      `${k} er kono lab ache`
    );
  }
  return dedupeRaw(out);
}

function formatPrereqText(course) {
  if (course.prerequisiteRule && course.prerequisiteRule !== 'None') {
    return course.prerequisiteRule;
  }
  if (Array.isArray(course.prerequisites) && course.prerequisites.length > 0) {
    return course.prerequisites.map((group) => group.join(' or ')).join(' and ');
  }
  return 'None';
}

function buildCourseEntries(courses, reservedLabTerms = new Set()) {
  const entries = [];
  // Count duplicate normalized titles and aliases so ambiguous keys are skipped cleanly.
  const titleCounts = new Map();
  const aliasCounts = new Map();
  for (const c of courses) {
    if (!c || !c.code || !c.title || !/[0-9]/.test(c.code)) continue;
    for (const tf of titleForms(c.title, c.category)) {
      titleCounts.set(tf, (titleCounts.get(tf) || 0) + 1);
    }
    for (const a of c.aliases || []) {
      const af = String(a).trim().toLowerCase();
      aliasCounts.set(af, (aliasCounts.get(af) || 0) + 1);
    }
  }

  for (const c of courses) {
    if (!c || !c.code || !c.title) continue;
    // Skip placeholder open/elective slots with no real course code digits
    const isRealCode = /[0-9]/.test(c.code);
    if (!isRealCode) continue;

    const slug = slugify(c.code);
    const codeVariants = codeForms(c.code);
    const aliasVariants = Array.isArray(c.aliases)
      ? c.aliases
          .filter((a) => aliasCounts.get(String(a).trim().toLowerCase()) === 1)
          .flatMap((a) => codeForms(a))
      : [];
    const titleVariants = titleForms(c.title, c.category).filter(
      (t) => titleCounts.get(t) === 1 && !reservedLabTerms.has(t)
    );
    const codeAndAliasKeys = dedupeRaw([...codeVariants, ...aliasVariants]);
    const keys = dedupeRaw([...codeAndAliasKeys, ...titleVariants]);

    // 1. Info / Name entry
    const semText =
      c.semester === 'UNVERIFIED' || c.semester === null || c.semester === undefined
        ? 'Semester: UNVERIFIED (check RDS / advising)'
        : `Semester: ${c.semester}`;
    const creditPart = c.credits !== null && c.credits !== undefined ? `${c.credits} credits` : null;
    const infoLinesEn = [`${c.code}: ${c.title}`];
    const metaEn = [creditPart, c.category || null, semText].filter(Boolean);
    if (metaEn.length > 0) infoLinesEn.push(metaEn.join(' | '));
    const prereqText = formatPrereqText(c);
    if (prereqText && prereqText !== 'None') infoLinesEn.push(`Prerequisite: ${prereqText}`);
    if (c.corequisites && c.corequisites.length > 0) {
      infoLinesEn.push(`Corequisite: ${c.corequisites.join(', ')}`);
    }
    if (c.aliases && c.aliases.length > 0) {
      infoLinesEn.push(`Also known as: ${c.aliases.join(', ')}`);
    }
    if (c.notes) infoLinesEn.push(`Note: ${c.notes}`);
    if (c.pdfWebDiscrepancy) infoLinesEn.push(`Discrepancy note: ${c.pdfWebDiscrepancy}`);

    const infoLinesBn = [`${c.code}: ${c.title}`];
    if (metaEn.length > 0) infoLinesBn.push(metaEn.join(' | '));
    if (prereqText && prereqText !== 'None') infoLinesBn.push(`Prerequisite: ${prereqText}`);
    if (c.corequisites && c.corequisites.length > 0) {
      infoLinesBn.push(`Corequisite (lab/sathe): ${c.corequisites.join(', ')}`);
    }
    if (c.aliases && c.aliases.length > 0) {
      infoLinesBn.push(`Ager naam / alias: ${c.aliases.join(', ')}`);
    }
    if (c.notes) infoLinesBn.push(`Note: ${c.notes}`);
    if (c.pdfWebDiscrepancy) infoLinesBn.push(`Discrepancy note: ${c.pdfWebDiscrepancy}`);

    entries.push({
      id: `course_${slug}_info`,
      patterns: makeCourseInfoPatterns(keys),
      answer_en: infoLinesEn.join('\n'),
      answer_bn: infoLinesBn.join('\n')
    });

    // 2. Credit entry (only if credits present)
    if (c.credits !== null && c.credits !== undefined) {
      const creditEn = [`${c.code} (${c.title}) is ${c.credits} credit${c.credits === 1 ? '' : 's'}.`];
      const creditBn = [`${c.code} (${c.title}) holo ${c.credits} credit er course.`];
      if (c.corequisites && c.corequisites.length > 0) {
        creditEn.push(`Note: corequisite ${c.corequisites.join(', ')} is listed separately.`);
        creditBn.push(`Note: corequisite ${c.corequisites.join(', ')} alada bhabe count hoy.`);
      }
      entries.push({
        id: `course_${slug}_credit`,
        patterns: makeCourseCreditPatterns(keys),
        answer_en: creditEn.join('\n'),
        answer_bn: creditBn.join('\n')
      });
    }

    // 3. Prerequisite entry (only if prerequisiteRule or prerequisites field exists)
    if (c.prerequisiteRule !== undefined || Array.isArray(c.prerequisites)) {
      const preEn =
        prereqText === 'None'
          ? [`${c.code} (${c.title}) has no listed prerequisite.`]
          : [`Prerequisite for ${c.code} (${c.title}): ${prereqText}`];
      const preBn =
        prereqText === 'None'
          ? [`${c.code} (${c.title}) er kono prerequisite deya nei.`]
          : [`${c.code} (${c.title}) er prerequisite: ${prereqText}`];
      if (c.creditsRequired) {
        preEn.push(`Minimum credits required: ${c.creditsRequired}`);
        preBn.push(`Minimum credit lagbe: ${c.creditsRequired}`);
      }
      if (c.pdfWebDiscrepancy) {
        preEn.push(`Note: ${c.pdfWebDiscrepancy}`);
        preBn.push(`Note: ${c.pdfWebDiscrepancy}`);
      }
      entries.push({
        id: `course_${slug}_prereq`,
        patterns: makeCoursePrereqPatterns(keys),
        answer_en: preEn.join('\n'),
        answer_bn: preBn.join('\n')
      });
    }

    // 4. Lab entry (only if lab field is present)
    if (c.lab === 'yes' || c.lab === 'no') {
      const labCoreqs = (c.corequisites || []).filter((x) => /L$/i.test(x.trim()));
      let labEn;
      let labBn;
      if (c.lab === 'yes') {
        labEn = `Yes, ${c.code} (${c.title}) is a lab course (${c.credits} credit${c.credits === 1 ? '' : 's'}).`;
        labBn = `Hae, ${c.code} (${c.title}) ekta lab course (${c.credits} credit).`;
      } else if (labCoreqs.length > 0) {
        labEn = `${c.code} (${c.title}) is a theory course with separate lab corequisite: ${labCoreqs.join(', ')}.`;
        labBn = `${c.code} (${c.title}) theory course, kintu sathe alada lab corequisite ache: ${labCoreqs.join(', ')}.`;
      } else {
        labEn = `No, ${c.code} (${c.title}) does not have a required lab listed.`;
        labBn = `Na, ${c.code} (${c.title}) er sathe kono lab listed nei.`;
      }
      entries.push({
        id: `course_${slug}_lab`,
        patterns: makeCourseLabPatterns(codeAndAliasKeys, titleVariants),
        answer_en: labEn,
        answer_bn: labBn
      });
    }
  }
  return entries;
}

function buildPolicyEntries(policyData) {
  const entries = [];

  // Grading scale
  if (Array.isArray(policyData.scale) && policyData.scale.length > 0) {
    const scaleLines = policyData.scale.map((s) => `${s.grade}: ${s.range} (${s.points.toFixed(1)})`);
    const notesText = Array.isArray(policyData.notes) ? policyData.notes.join('\n') : '';
    const answerEn = ['NSU Grading Scale:', ...scaleLines, ...(notesText ? [notesText] : [])].join('\n');
    entries.push({
      id: 'policy_grading_scale',
      patterns: dedupeRaw([
        'nsu grading scale', 'grading scale', 'grade scale', 'nsu grade scale',
        'grading system', 'nsu grading system', 'nsu grading policy', 'grading policy',
        'grade points', 'nsu grade points', 'gpa scale', 'nsu gpa scale', 'cgpa scale',
        'what is the grading scale', 'what is nsu grading scale', 'marks to grade',
        'grade chart', 'nsu grade chart', 'grade table', 'nsu grade table',
        'letter grade points', 'what grade for 90', 'what grade for 93', 'what grade for 80',
        'what is a in nsu', 'what is a minus in nsu', 'passing grade at nsu',
        'nsu er grading scale', 'nsu er grading scale ki', 'grading scale ki',
        'nsu grading ki', 'grade point koto', 'koto mark e ki grade',
        'koto marks e a', 'koto te a', 'koto te pass', 'nsu te grading kemne hoy',
        'grading policy ki', 'grade table dao', 'grading chart dao', 'cgpa calculation scale'
      ]),
      answer_en: answerEn,
      answer_bn: answerEn
    });
  }

  const extraPolicyPatterns = {
    retake: [
      'can i retake a b+', 'can i retake b+', 'retake b+', 'retake policy', 'nsu retake policy',
      'can i retake a course', 'which grade can i retake', 'retake eligibility', 'retake rule',
      'b+ retake kora jay', 'b+ ki retake kora jay', 'b plus retake', 'retake er rule ki',
      'koto grade e retake', 'retake koto grade porjonto', 'can i retake a b plus',
      'can i retake an a-', 'can i retake a-', 'can i retake an a', 'retake limit grade',
      'retake kora jabe ki', 'retake rule nsu', 'nsu retake rule', 'course retake rule',
      'course retake policy', 'course retake ki', 'retake nite parbo', 'b+ er por retake',
      'b er niche retake', 'retake maximum grade', 'max grade for retake', 'allowed retake grade',
      'eligible grade for retake', 'can i repeat a b+', 'repeat b+', 'repeat course policy',
      'nsu repeat policy', 'retake policy ki', 'retake somporke bolo', 'retake niye bolo'
    ],
    best: [
      'which grade counts after retake', 'which grade counts after a retake',
      'retake best grade', 'retake grade calculation', 'does retake hurt cgpa',
      'what if i get lower grade in retake', 'retake e kom pele ki hobe',
      'retake er kon grade count hoy', 'best grade counts', 'highest grade counts',
      'latest grade or best grade', 'retake e bhalo grade count hoy', 'retake grade policy',
      'nsu retake grade rule', 'after retake which grade counts', 'repeat best grade',
      'lower grade in retake', 'retake worse grade', 'if i score lower on retake',
      'retake e kharap korle ki hobe', 'retake e kono loss ache', 'retake average or best',
      'does nsu average retake grades', 'retake grade replace', 'grade replacement policy',
      'retake grade replacement', 'nsu grade replacement', 'best grade or last grade',
      'retake e ager grade thake', 'retake e highest count hoy', 'kon grade count hobe retake e',
      'retake cgpa rule', 'retake er pore cgpa', 'retake score lower', 'retake result rule',
      'best grade rule nsu', 'retake counting rule', 'how retake grade counts',
      'which attempt counts', 'retake attempt grade'
    ],
    times: [
      'how many times can i retake', 'how many times can i retake a course',
      'retake max attempts', 'max retake attempts', 'maximum retake limit',
      'retake limit', 'nsu retake limit', 'course retake limit', 'retake koto bar',
      'ekta course koto bar retake', 'koto bar retake deya jay', 'koto bar retake kora jay',
      '3 times retake', '4th time retake', 'fourth retake approval', 'vc approval retake',
      'can i retake 4 times', 'can i retake a course 4 times', 'retake fourth time',
      'max repeat times', 'how many times repeat course', 'repeat limit nsu',
      'retake attempts', 'retake attempt limit', 'maximum times to retake',
      'ek course koto bar nite parbo', 'retake count limit', '4th retake rule',
      'four times retake', 'three times retake', 'max times retake nsu',
      'course repeat limit', 'koto bar repeat kora jay', 'retake bar limit',
      'retake koto bar possible', 'retake limit koto', 'nsu course retake attempts',
      'how many retakes allowed', 'retakes allowed at nsu', 'retake permission 4th time'
    ],
    probation: [
      'what cgpa puts you on probation', 'probation cgpa', 'nsu probation cgpa',
      'probation policy', 'nsu probation policy', 'probation rule', 'nsu probation rule',
      'academic probation', 'academic probation nsu', 'probation dismissal',
      'dismissal cgpa', 'when am i dismissed', 'probation below 2', 'cgpa below 2',
      'probation e gele ki hoy', 'koto cgpa te probation', 'probation cgpa koto',
      'cgpa 2 er niche', 'probation koto semester', 'probation time limit',
      '3 terms probation', 'dismissal rule nsu', 'graduate probation cgpa',
      'emba probation cgpa', 'what is probation', 'probation warning nsu',
      'how to get out of probation', 'probation terms', 'probation rules nsu',
      'minimum cgpa nsu', 'min cgpa to avoid probation', 'cgpa threshold probation',
      'probation threshold', 'probation threshold nsu', 'koto cg te probation',
      'cg 2 er niche hole', 'probation e porle ki hoy', 'probation policy ki',
      'academic dismissal rule', 'dismissal after probation'
    ],
    drop: [
      'course drop deadline without w', 'drop deadline without w', 'drop without w',
      'nsu drop deadline', 'drop deadline nsu', 'when can i drop without w',
      'no w drop deadline', 'drop course no w', 'free drop deadline',
      'week 3 drop', 'week 3 drop deadline', 'without w drop',
      'w chara drop', 'w chara drop kobe porjonto', 'w chara course drop',
      'drop korle w ashbe na', 'kobe porjonto drop korle w ashe na', 'drop deadline ki',
      'drop deadline kobe', 'course drop deadline', 'course drop policy',
      'drop policy nsu', 'before w drop', 'drop without grade',
      'drop no record', 'nothing on transcript drop', 'transcript chara drop',
      'course drop rule', 'nsu course drop rule', 'last day drop without w',
      'last date to drop without w', 'drop without w deadline', 'drop date without w',
      'drop without withdrawal', 'drop no withdrawal grade', 'w na ashte drop',
      'course drop time limit', 'week three drop deadline', 'drop course timeline',
      'when is drop deadline'
    ],
    w: [
      'when does a drop show w', 'drop with w', 'drop with w deadline',
      'w grade deadline', 'w grade policy', 'nsu w grade', 'what is w grade',
      'withdrawal deadline', 'nsu withdrawal deadline', 'course withdrawal deadline',
      'week 6 drop', 'week 12 drop', 'drop after week 3', 'last date to drop with w',
      'w niye drop', 'w shoho drop', 'kobe porjonto w drop', 'drop korle w kobe ashe',
      'w grade kobe ashe', 'w grade mane ki', 'withdrawal grade nsu',
      'drop deadline with w', 'cannot drop after week 6', 'last day for w grade',
      'last day to withdraw', 'semester drop deadline', 'trimester drop deadline',
      'drop window with w', 'drop period w', 'when is w shown',
      'w on transcript', 'w transcript rule', 'course drop w',
      'drop w rule nsu', 'w deadline nsu', 'w drop kobe',
      'kobe drop korle w ashe', 'withdrawal policy nsu', 'when can i withdraw',
      'semester withdrawal deadline'
    ],
    add: [
      'until when can i add a course', 'add course deadline', 'course add deadline',
      'nsu add deadline', 'add drop week', 'when can i add a course',
      'add course week 1', 'add course week 2', 'late add course',
      'course add policy', 'nsu course add policy', 'add course rule',
      'advisor ok add course', 'instructor ok add course', 'course add kobe porjonto',
      'kobe porjonto course add', 'course add er rule ki', 'late course add',
      'add course deadline nsu', 'can i add course in week 2', 'can i add course in week 1',
      'add course after week 2', 'adding a course at nsu', 'adding course deadline',
      'how to add a course late', 'add course approval', 'course add permission',
      'week 1 add course', 'week 2 add course', 'add deadline nsu',
      'last day to add course', 'last date to add course', 'add course time',
      'notun course add kobe porjonto', 'course add korte ki lagbe', 'course add process',
      'nsu add course rule', 'late registration add course', 'add course window',
      'add period nsu'
    ],
    absent: [
      'can i be dropped for missing classes', 'missing classes drop', 'absence drop policy',
      'nsu absence policy', 'attendance drop rule', 'dropped for absence',
      '3 classes in a row', 'miss 3 classes', 'first 2 weeks absent',
      'absent policy nsu', 'attendance policy nsu', 'attendance rule nsu',
      'class miss korle ki drop', 'koyta class miss korle drop', 'tinta class miss',
      '3 class miss korle ki hoy', 'prothom 2 week absent', 'absence rule',
      'class attendance rule', 'mandatory attendance nsu', 'dropped for not attending',
      'missing 3 consecutive classes', 'consecutive absence drop', 'absent first two weeks',
      'no show drop policy', 'absent drop rule', 'dropped due to absence',
      'class absent limit', 'maximum absences nsu', 'max absence before drop',
      'attendance er rule ki', 'class na korle ki drop', 'attendance kom hole drop',
      'absent drop kora hoy', 'miss class rule nsu', 'absence penalty nsu',
      'drop for non attendance', 'non attendance drop', 'class miss policy',
      'nsu class miss rule'
    ],
    quit: [
      'what if i just stop going to classes', 'stop going to classes',
      'stop attending classes', 'quit semester without withdrawal',
      'semester withdrawal procedure', 'leave a term properly',
      'withdraw from semester', 'how to withdraw semester', 'registrar withdrawal',
      'stop going to class', 'class kora bondho korle ki hoy', 'class bad dile ki hoy',
      'semester bad dile ki hoy', 'na bole class chere dile', 'withdraw na korle ki hoy',
      'f in every course', 'stop attending nsu', 'quit classes nsu',
      'unofficial withdrawal', 'uninformed withdrawal', 'proper withdrawal nsu',
      'how to leave a term', 'term withdrawal nsu', 'term withdrawal deadline',
      'withdraw through registrar', 'leave semester rule', 'semester drop procedure',
      'skipping all classes', 'if i stop going to class', 'get f in all courses',
      'all f grade rule', 'class na kore thakle', 'semester chere dile ki hoy',
      'dropout policy nsu', 'temporary leave nsu', 'withdraw rule nsu',
      'registrar office withdrawal', 'semester off procedure', 'withdraw by week 6',
      'withdraw by week 12'
    ],
    locked: [
      'why cant i register for higher courses', 'higher courses locked',
      'courses locked', 'locked courses nsu', 'registration locked',
      '100 level course hold', 'eng 105 hold', 'eng105 hold',
      'english hold deadline', 'english hold', '100 level hold',
      'course lock policy', 'why are my courses locked', 'registration hold nsu',
      'fail 100 level twice', 'failing 100 level course', 'course registration lock',
      'keno register korte parchi na', 'higher course lock keno', 'course lock keno',
      'eng 105 deadline', 'eng105 deadline', '100 level deadline',
      'english hold rule', 'nsu english hold', 'nsu course lock rule',
      'register lock rule', '3rd term 100 level', '4th term eng105',
      'cant register higher courses', 'higher course registration blocked',
      'blocked courses nsu', 'advising lock nsu', 'advising hold',
      'english hold ki', '100 level pass deadline', '100 level fail twice',
      'why is advising locked', 'course unlock rule', 'eng 105 pass deadline'
    ],
    fulltime: [
      'how many credits is full time', 'full time credits', 'full time credit load',
      'nsu full time credits', 'full time student credits', 'minimum full time credits',
      'trimester full time credits', 'semester full time credits', '12 credits trimester',
      '15 credits semester', 'full time koto credit', 'koto credit nile full time',
      'full time student rule', 'full time credit nsu', 'full time load nsu',
      'credit load full time', 'part time vs full time credits', 'fulltime credits',
      'fulltime student credits', 'full-time credits', 'full-time student nsu',
      'full time credit koto', 'koto credit full time', 'trimester e full time',
      'semester e full time', 'minimum credits for full time', 'min credits full time',
      'full time credit requirement', 'full time requirement nsu', 'full time status credits',
      'how many credit full time', 'full time mane koto credit', 'nsu te full time koto credit',
      'full time course load', 'full time student load', 'standard full time credits',
      'credit requirement full time', 'fulltime load nsu', 'full time cr koto', 'ft credits nsu'
    ]
  };

  for (const p of policyData.policies || []) {
    if (!p || !p.id || !p.answer) continue;
    const basePatterns = extraPolicyPatterns[p.id] || [];
    const qNorm = p.question ? [p.question.toLowerCase()] : [];
    const ans =
      p.id === 'locked' && Array.isArray(policyData.notes) && policyData.notes[1]
        ? `${p.answer}\n${policyData.notes[1]}`
        : p.answer;
    entries.push({
      id: `policy_${slugify(p.id)}`,
      patterns: dedupeRaw([...qNorm, ...basePatterns]),
      answer_en: ans,
      answer_bn: ans
    });
  }

  return entries;
}

function getLabTerms(lab) {
  const nameLower = lab.name.toLowerCase().trim();
  const shortName = nameLower.replace(/\s+laboratory$/, ' lab').trim();
  const core = nameLower.replace(/\s+laboratory$/, '').trim();
  const idAsLab = lab.id.replace(/-/g, ' ');
  const terms = [nameLower, shortName, `${core} lab`, `${core} laboratory`];
  if (idAsLab.endsWith('lab')) terms.push(idAsLab);
  else terms.push(`${idAsLab} lab`);
  return dedupeRaw(terms);
}

function buildLabEntries(labs) {
  const entries = [];
  for (const lab of labs) {
    if (!lab || !lab.id || !lab.name) continue;
    const terms = getLabTerms(lab);

    const lines = [`${lab.name} (${lab.category || 'NSU ECE Lab'})`];
    if (lab.summary) lines.push(lab.summary);
    if (Array.isArray(lab.highlights) && lab.highlights.length > 0) {
      lines.push(`Highlights: ${lab.highlights.join(', ')}`);
    }
    if (Array.isArray(lab.sections)) {
      for (const sec of lab.sections) {
        if (!sec || !sec.label || !Array.isArray(sec.items)) continue;
        lines.push(`${sec.label}: ${sec.items.join('; ')}`);
      }
    }
    const answerText = lines.join('\n');

    const patterns = [];
    for (const t of terms) {
      patterns.push(
        t,
        `what is ${t}`,
        `about ${t}`,
        `tell me about ${t}`,
        `nsu ${t}`,
        `${t} nsu`,
        `${t} details`,
        `${t} info`,
        `${t} equipment`,
        `equipment in ${t}`,
        `what is in ${t}`,
        `${t} ki`,
        `${t} niye bolo`,
        `${t} somporke bolo`,
        `${t} er details`,
        `${t} e ki ki ache`,
        `${t} e ki ache`,
        `${t} er equipment ki`,
        `${t} kemon`,
        `${t} overview`
      );
    }

    entries.push({
      id: `lab_${slugify(lab.id)}`,
      patterns: dedupeRaw(patterns),
      answer_en: answerText,
      answer_bn: answerText
    });
  }
  return entries;
}

function parseMarkdownFrontmatter(content) {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function buildNoticeEntries(noticesDir) {
  if (!fs.existsSync(noticesDir)) return [];
  const files = fs.readdirSync(noticesDir).filter((f) => f.endsWith('.md')).sort();
  const entries = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(noticesDir, file), 'utf8');
    const fm = parseMarkdownFrontmatter(raw);
    if (!fm.title || !fm.summary) continue;

    const slug = slugify(file.replace(/\.md$/, ''));
    const lines = [`${fm.title}`];
    if (fm.category) lines.push(`Category: ${fm.category}`);
    if (fm.startDate || fm.endDate) {
      lines.push(`Dates: ${fm.startDate || 'TBA'} to ${fm.endDate || 'TBA'}`);
    }
    lines.push(fm.summary);
    if (fm.officialUrl) lines.push(`Official link: ${fm.officialUrl}`);
    const answerText = lines.join('\n');

    const titleClean = fm.title.toLowerCase().replace(/[^a-z0-9'\-\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const shortTerms = [titleClean];
    // Add helpful short notice phrase when clear & unambiguous
    if (/phase[- ]?2 advising/i.test(fm.title)) {
      shortTerms.push('spring 2027 phase 2 advising', 'phase 2 advising spring 2027', 'phase-2 advising 2027');
    } else if (/phase[- ]?3 advising/i.test(fm.title)) {
      shortTerms.push('spring 2027 phase 3 advising', 'phase 3 advising spring 2027', 'phase-3 advising 2027');
    } else if (/grade submission/i.test(fm.title)) {
      shortTerms.push('fall 2026 grade submission', 'grade submission deadline fall 2026', 'grade submission fall 2026');
    } else if (/final exam/i.test(fm.title)) {
      shortTerms.push('fall 2026 final exam schedule', 'final exam schedule fall 2026', 'fall 2026 finals');
    }

    const patterns = [];
    for (const t of dedupeRaw(shortTerms)) {
      patterns.push(
        t,
        `notice ${t}`,
        `${t} notice`,
        `when is ${t}`,
        `what is ${t}`,
        `tell me about ${t}`,
        `about ${t}`,
        `details of ${t}`,
        `${t} date`,
        `${t} dates`,
        `${t} schedule`,
        `${t} kobe`,
        `${t} er notice`,
        `${t} ki`,
        `${t} niye bolo`,
        `${t} details`,
        `${t} info`,
        `${t} update`,
        `${t} latest`,
        `${t} er date kobe`
      );
    }

    entries.push({
      id: `notice_${slug}`,
      patterns: dedupeRaw(patterns),
      answer_en: answerText,
      answer_bn: answerText
    });
  }
  return entries;
}

function main() {
  const baseDb = JSON.parse(fs.readFileSync(BASE_DB_PATH, 'utf8'));
  const courses = JSON.parse(fs.readFileSync(COURSES_PATH, 'utf8'));
  const policyData = JSON.parse(fs.readFileSync(POLICY_PATH, 'utf8'));
  const labs = JSON.parse(fs.readFileSync(LABS_PATH, 'utf8'));

  const reservedLabTerms = new Set(labs.flatMap((l) => getLabTerms(l)));

  const generatedEntries = [
    ...buildCourseEntries(courses, reservedLabTerms),
    ...buildPolicyEntries(policyData),
    ...buildLabEntries(labs),
    ...buildNoticeEntries(NOTICES_DIR)
  ];

  // Validate duplicate patterns across BOTH baseDb and generatedEntries using the EXACT normalizer.
  const normalize = createNormalizer(baseDb.normalization);
  const seen = new Map();
  const collisions = [];

  // Register baseDb patterns first (baseDb is authoritative for general EEE concepts).
  for (const entry of baseDb.entries || []) {
    for (const rawPattern of entry.patterns || []) {
      const key = normalize(rawPattern);
      if (!key) continue;
      if (!seen.has(key)) {
        seen.set(key, { id: entry.id, source: 'base', rawPattern });
      } else {
        const prev = seen.get(key);
        if (prev.id !== entry.id) {
          collisions.push({ key, first: prev, second: { id: entry.id, source: 'base', rawPattern } });
        }
      }
    }
  }

  // Validate generated entries against baseDb and each other.
  for (const entry of generatedEntries) {
    for (const rawPattern of entry.patterns || []) {
      const key = normalize(rawPattern);
      if (!key) continue;
      if (!seen.has(key)) {
        seen.set(key, { id: entry.id, source: 'generated', rawPattern });
      } else {
        const prev = seen.get(key);
        if (prev.id !== entry.id) {
          collisions.push({ key, first: prev, second: { id: entry.id, source: 'generated', rawPattern } });
        }
      }
    }
  }

  if (collisions.length > 0) {
    console.error(`ERROR: Found ${collisions.length} duplicate normalized patterns belonging to multiple entries!`);
    for (const c of collisions.slice(0, 30)) {
      console.error(`  - "${c.key}": [${c.first.source}:${c.first.id}] "${c.first.rawPattern}" vs [${c.second.source}:${c.second.id}] "${c.second.rawPattern}"`);
    }
    if (collisions.length > 30) {
      console.error(`  ... and ${collisions.length - 30} more.`);
    }
    process.exit(1);
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    sourceFiles: [
      'src/data/courses.json',
      'src/data/grading-policy.json',
      'src/data/labs.json',
      'src/content/notices/*.md'
    ],
    entries: generatedEntries
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  const allEntries = [...baseDb.entries, ...generatedEntries];
  const under40 = allEntries.filter((e) => e.patterns.length < 40);
  console.log(`Built ${path.relative(ROOT, OUT_PATH)}:`);
  console.log(`  Base entries:      ${baseDb.entries.length}`);
  console.log(`  Generated entries: ${generatedEntries.length}`);
  console.log(`  Total entries:     ${allEntries.length}`);
  console.log(`  Unique patterns:   ${seen.size}`);
  console.log(`  Duplicates:        0 (PASSED)`);
  console.log(`  Entries < 40 raw patterns: ${under40.length}`);
  if (under40.length > 0) {
    console.log(`    ${under40.slice(0, 10).map((e) => `${e.id}:${e.patterns.length}`).join(', ')}`);
  }
}

main();
