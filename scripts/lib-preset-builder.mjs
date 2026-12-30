import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTextForMatch } from '../workers/chat-bot/src/normalize.ts';
import { renderTemplate, resolveMandatoryConflict } from '../workers/chat-bot/src/templates.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const PRESETS_DIR = path.join(ROOT, 'workers', 'chat-bot', 'presets');
export const TODAY = '2026-12-31';

// Exact verified URLs from workers/chat-bot/knowledge/*.txt
export const URLS = {
  NSUEEE: 'https://nsueee.com/',
  CONDUCT: 'https://nsueee.com/conduct',
  COURSES: 'https://nsueee.com/courses',
  EVENTS: 'https://nsueee.com/events',
  INFOS: 'https://nsueee.com/infos',
  GRADING_INFO: 'https://nsueee.com/infos#grading',
  TOOLS: 'https://nsueee.com/tools',
  REPORT_FORM: 'https://docs.google.com/forms/d/e/1FAIpQLSf2MTBWMVSUcrF0tZ_oFFoclHvl6EN6K--AlNStIN0NQ9S88A/viewform',
  RDS: 'https://rds3.northsouth.edu/',
  CANVAS: 'https://www.northsouth.edu/canvas/',
  CANVAS_LOGIN: 'https://northsouth.instructure.com/login/google',
  CALENDAR: 'https://www.northsouth.edu/academic/academic-calendar/',
  LIBRARY: 'https://library.northsouth.edu/',
  ANNOUNCEMENTS: 'https://www.northsouth.edu/nsu-announcements/',
  ADMISSIONS: 'https://admissions.northsouth.edu/',
  ADMISSIONS_DEADLINE: 'https://admissions.northsouth.edu/deadline',
  UG_REQ: 'https://admissions.northsouth.edu/undergraduate_requirement',
  TUITION: 'https://www.northsouth.edu/tuition-fees/',
  GRADING_POLICY: 'https://www.northsouth.edu/academic/grading-policy.html',
  FAO: 'https://www.northsouth.edu/resources/fao.html',
  REGISTRAR: 'https://www.northsouth.edu/registrars-office/',
  CONTROLLER: 'https://www.northsouth.edu/controller-office/',
  PROCTOR: 'https://www.northsouth.edu/proctoroffice/',
  FALL26_FINALS: 'https://www.northsouth.edu/nsu-announcements/final-examination-schedule,-fall-2026-(undergraduate-programs).html',
  OFFERED_252: 'https://www.northsouth.edu/newassets/images/IT/252-offered-courses-list.pdf',
  ECE: 'https://ece.northsouth.edu/',
  ECE_CONTACT: 'https://ece.northsouth.edu/about-us/contact-us/',
  ECE_ADVISING: 'https://ece.northsouth.edu/undergraduate/academics/advising/',
  ECE_POLICIES: 'https://ece.northsouth.edu/undergraduate/academics/policies/',
  ECE_FORMS: 'https://ece.northsouth.edu/resources/forms_templates/',
  ECE_FAQ: 'https://ece.northsouth.edu/faq/',
  ECE_INTERNSHIP: 'https://ece.northsouth.edu/internship/',
  ECE_EEE499: 'https://ece.northsouth.edu/courses/eee-499/',
  ECE_EEE141L: 'https://ece.northsouth.edu/courses/eee-141l/',
  ECE_RESEARCH_LABS: 'https://ece.northsouth.edu/research-labs/',
  ECE_LUTFE: 'https://ece.northsouth.edu/author/lutfe-elahi/page/6/',
  ECE_IEEE: 'https://ece.northsouth.edu/nsu-activities-and-services/ieee-student-branch/',
  ECE_ACM: 'https://ece.northsouth.edu/nsu-activities-and-services/acm-student-chapter/',
  IEEE: 'https://ieeensusb.org/',
  IEEE_ABOUT: 'https://ieeensusb.org/ieee-nsu-student-branch',
  IEEE_JOIN: 'https://ieeensusb.org/join/',
  IEEE_PORTAL: 'https://portal.ieeensusb.org/',
  IEEE_EVENTS: 'https://ieeensusb.org/events/',
  IEEE_PANELS: 'https://ieeensusb.org/panels/',
  IEEE_PES: 'https://ieeensusb.org/ieee-nsu-pes-sbc/',
  IEEE_PES_PPIS: 'https://pes-ppis.ieeensusb.org/',
  IEEE_WIE: 'https://ieeensusb.org/ieee-nsu-wie-ag/',
  IEEE_WIE_EMPOWER: 'https://wie-empower.ieeensusb.org/',
  IEEE_IAS: 'https://ieeensusb.org/ieee-nsu-ias-sbc/',
  ACM: 'https://nsusc.acm.org/',
  ACM_JOIN: 'https://nsusc.acm.org/join/',
  ACM_DASH: 'https://dash.nsuacmsc.org',
  ACM_ACTIVITIES: 'https://nsusc.acm.org/activities/',
  ACM_EVENTS: 'https://nsusc.acm.org/activities/events/',
  ACM_CALENDAR: 'https://nsusc.acm.org/activities/calender/',
  ACM_CERTIFICATES: 'https://nsusc.acm.org/certificates/',
  ACM_CONTACT: 'https://nsusc.acm.org/contact/',
  FB_IEEE_SB: 'https://www.facebook.com/ieeensusb',
  FB_IEEE_PES: 'https://www.facebook.com/ieeensupes',
  FB_IEEE_WIE: 'https://www.facebook.com/ieeewiensu',
  FB_IEEE_IAS: 'https://www.facebook.com/ieeensuiassbc',
  FB_ACM: 'https://www.facebook.com/nsuacmsc'
};

export function loadExistingBaseline(excludeFiles = new Set()) {
  const existingIds = new Set();
  const existingRawVariants = new Set();
  const existingNormVariants = new Set();
  const files = fs
    .readdirSync(PRESETS_DIR)
    .filter((f) => /^batch-\d+-.*\.json$/.test(f) && !excludeFiles.has(f))
    .sort();
  for (const f of files) {
    const arr = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, f), 'utf8'));
    for (const e of arr) {
      existingIds.add(e.id);
      for (const v of e.variants || []) {
        existingRawVariants.add(v.trim().toLowerCase());
        const nv = normalizeTextForMatch(v);
        if (nv) existingNormVariants.add(nv);
      }
    }
  }
  return { existingIds, existingRawVariants, existingNormVariants };
}

export function cleanStr(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

export function makeUniqueVariants(variants, ctx) {
  const out = [];
  const seenRaw = new Set();
  const seenNorm = new Set();
  for (const raw of variants) {
    const v = cleanStr(raw);
    if (!v) continue;
    const rl = v.toLowerCase();
    const nv = normalizeTextForMatch(v);
    if (seenRaw.has(rl) || (nv && seenNorm.has(nv))) continue;
    seenRaw.add(rl);
    if (nv) seenNorm.add(nv);
    out.push(v);
  }
  if (out.length < 10) {
    throw new Error(`${ctx}: only ${out.length} unique variants (need >= 10): ${JSON.stringify(out)}`);
  }
  return out;
}

export function makeFactEntry({
  id,
  topic,
  shortSummary,
  variants,
  keywords,
  synonyms,
  blockerWords,
  sourceUrl,
  sourceLabel,
  statementEn,
  statementBn,
  caveatEn,
  caveatBn,
  expiry = null,
  oldDocFlag,
  followUps,
  verificationNote
}) {
  const payload = {
    type: 'fact',
    statementEn: cleanStr(statementEn),
    statementBn: cleanStr(statementBn),
    ...(caveatEn ? { caveatEn: cleanStr(caveatEn) } : {}),
    ...(caveatBn ? { caveatBn: cleanStr(caveatBn) } : {}),
    source: {
      label: sourceLabel,
      url: sourceUrl,
      lastVerified: TODAY
    }
  };
  return buildEntryBase({
    id,
    type: 'fact',
    topic,
    shortSummary,
    variants,
    keywords,
    synonyms,
    blockerWords,
    sourceUrl,
    expiry,
    oldDocFlag,
    followUps,
    verificationNote,
    payload
  });
}

export function makeListEntry({
  id,
  topic,
  shortSummary,
  variants,
  keywords,
  synonyms,
  blockerWords,
  sourceUrl,
  sourceLabel,
  introEn,
  introBn,
  itemsEn,
  itemsBn,
  caveatEn,
  caveatBn,
  expiry = null,
  oldDocFlag,
  followUps,
  verificationNote
}) {
  const payload = {
    type: 'list',
    introEn: cleanStr(introEn),
    introBn: cleanStr(introBn),
    itemsEn: itemsEn.map(cleanStr),
    itemsBn: itemsBn.map(cleanStr),
    ...(caveatEn ? { caveatEn: cleanStr(caveatEn) } : {}),
    ...(caveatBn ? { caveatBn: cleanStr(caveatBn) } : {}),
    source: {
      label: sourceLabel,
      url: sourceUrl,
      lastVerified: TODAY
    }
  };
  return buildEntryBase({
    id,
    type: 'list',
    topic,
    shortSummary,
    variants,
    keywords,
    synonyms,
    blockerWords,
    sourceUrl,
    expiry,
    oldDocFlag,
    followUps,
    verificationNote,
    payload
  });
}

export function makeProcedureEntry({
  id,
  topic,
  shortSummary,
  variants,
  keywords,
  synonyms,
  blockerWords,
  sourceUrl,
  sourceLabel,
  introEn,
  introBn,
  stepsEn,
  stepsBn,
  caveatEn,
  caveatBn,
  expiry = null,
  oldDocFlag,
  followUps,
  verificationNote
}) {
  const payload = {
    type: 'procedure',
    introEn: cleanStr(introEn),
    introBn: cleanStr(introBn),
    stepsEn: stepsEn.map(cleanStr),
    stepsBn: stepsBn.map(cleanStr),
    ...(caveatEn ? { caveatEn: cleanStr(caveatEn) } : {}),
    ...(caveatBn ? { caveatBn: cleanStr(caveatBn) } : {}),
    source: {
      label: sourceLabel,
      url: sourceUrl,
      lastVerified: TODAY
    }
  };
  return buildEntryBase({
    id,
    type: 'procedure',
    topic,
    shortSummary,
    variants,
    keywords,
    synonyms,
    blockerWords,
    sourceUrl,
    expiry,
    oldDocFlag,
    followUps,
    verificationNote,
    payload
  });
}

export function makeNotAvailableEntry({
  id,
  topic,
  shortSummary,
  variants,
  keywords,
  synonyms,
  blockerWords,
  sourceUrl,
  sourceLabel,
  whatEn,
  whatBn,
  officeEn,
  officeBn,
  contactEmail,
  expiry = null,
  oldDocFlag,
  followUps,
  verificationNote
}) {
  const payload = {
    type: 'not_available',
    whatEn: cleanStr(whatEn),
    whatBn: cleanStr(whatBn),
    officeEn: cleanStr(officeEn),
    officeBn: cleanStr(officeBn),
    ...(contactEmail ? { contactEmail } : {}),
    source: {
      label: sourceLabel,
      url: sourceUrl,
      lastVerified: TODAY
    }
  };
  return buildEntryBase({
    id,
    type: 'not_available',
    topic,
    shortSummary,
    variants,
    keywords,
    synonyms,
    blockerWords,
    sourceUrl,
    expiry,
    oldDocFlag,
    followUps,
    verificationNote,
    payload
  });
}

export function makeContactEntry({
  id,
  topic,
  shortSummary,
  variants,
  keywords,
  synonyms,
  blockerWords,
  sourceUrl,
  sourceLabel,
  officeEn,
  officeBn,
  locationEn,
  locationBn,
  hoursEn,
  hoursBn,
  hoursNoteEn,
  hoursNoteBn,
  email,
  extensions,
  expiry = null,
  oldDocFlag,
  followUps,
  verificationNote
}) {
  const payload = {
    type: 'contact',
    officeEn: cleanStr(officeEn),
    officeBn: cleanStr(officeBn),
    locationEn: cleanStr(locationEn),
    locationBn: cleanStr(locationBn),
    hoursEn: cleanStr(hoursEn),
    hoursBn: cleanStr(hoursBn),
    ...(hoursNoteEn ? { hoursNoteEn: cleanStr(hoursNoteEn) } : {}),
    ...(hoursNoteBn ? { hoursNoteBn: cleanStr(hoursNoteBn) } : {}),
    ...(email ? { email } : {}),
    ...(extensions ? { extensions } : {}),
    source: {
      label: sourceLabel,
      url: sourceUrl,
      lastVerified: TODAY
    }
  };
  return buildEntryBase({
    id,
    type: 'contact',
    topic,
    shortSummary,
    variants,
    keywords,
    synonyms,
    blockerWords,
    sourceUrl,
    expiry,
    oldDocFlag,
    followUps,
    verificationNote,
    payload
  });
}

function buildEntryBase({
  id,
  type,
  topic,
  shortSummary,
  variants,
  keywords,
  synonyms,
  blockerWords,
  sourceUrl,
  expiry,
  oldDocFlag,
  followUps,
  verificationNote,
  payload
}) {
  if (/caution[-_ ]?money/i.test(id)) {
    throw new Error(`Forbidden ID containing caution money: ${id}`);
  }
  const uniqueVars = makeUniqueVariants(variants, id);
  const kw = Array.from(new Set(keywords.map((k) => cleanStr(k).toLowerCase()).filter(Boolean)));
  const syn = Array.from(new Set(synonyms.map((s) => cleanStr(s).toLowerCase()).filter(Boolean)));
  const blk = Array.from(new Set(blockerWords.map((b) => cleanStr(b).toLowerCase()).filter(Boolean)));
  const fu = Array.from(new Set(followUps.map(cleanStr).filter(Boolean)));
  if (kw.includes('unverified')) {
    throw new Error(`${id}: "unverified" keyword is forbidden`);
  }
  if (kw.length === 0 || syn.length === 0 || blk.length === 0 || fu.length === 0) {
    throw new Error(`${id}: keywords, synonyms, blockerWords, and followUps must all be non-empty`);
  }
  return {
    id,
    type,
    topic,
    status: 'active',
    shortSummary: cleanStr(shortSummary),
    variants: uniqueVars,
    keywords: kw,
    synonyms: syn,
    blockerWords: blk,
    sourceUrl,
    lastVerified: TODAY,
    expiry,
    followUps: fu,
    ...(oldDocFlag ? { oldDocFlag } : {}),
    verification: {
      status: 'user_verified_exception',
      checkedAt: TODAY,
      note:
        verificationNote ||
        'Activated per maintainer instruction (31 Dec 2026) from verified local repository data; not live-fetched externally.'
    },
    payload
  };
}

const EN_BANGLISH_LEAK_RE = /\b(apni|apnar|korun|jogajog|tottho|ekhono|hoyni|shudhu|lagbe|koto|kobe|kothay|kivabe|ache|nei|hobe|hoy|niche|upor|porjonto|bhede|proti|alochona)\b/i;
const BN_HINDI_RE = /\b(aur|karo|hai|bhi|nahi|kuch|matlab|agar|ya|madhyam)\b/i;
const BN_INFORMAL_RE = /\b(tumi|tora|tomar|tomake|koro|paro|nio|niyo|rekho|dekho|nibe)\b/i;
const NON_LATIN_RE = /[\u0900-\u097F\u0980-\u09FF]/;

export function validateAndWriteBatch(fileName, entries, baseline) {
  const localIds = new Set();
  const localRawVars = new Set();
  const localNormVars = new Set();
  const errors = [];

  for (const e of entries) {
    if (baseline.existingIds.has(e.id) || localIds.has(e.id)) {
      errors.push(`${fileName}:${e.id} -> duplicate id`);
    }
    localIds.add(e.id);

    // Filter out any accidental raw/norm variant collision by reporting clearly
    for (const v of e.variants) {
      const rl = v.trim().toLowerCase();
      const nv = normalizeTextForMatch(v);
      if (baseline.existingRawVariants.has(rl) || localRawVars.has(rl)) {
        errors.push(`${fileName}:${e.id} -> duplicate raw variant "${v}"`);
      }
      if (nv && (baseline.existingNormVariants.has(nv) || localNormVars.has(nv))) {
        errors.push(`${fileName}:${e.id} -> duplicate normalized variant "${v}" (norm="${nv}")`);
      }
      localRawVars.add(rl);
      if (nv) localNormVars.add(nv);

      const conf = resolveMandatoryConflict(v);
      if (conf !== null) {
        errors.push(`${fileName}:${e.id} -> variant triggers mandatory conflict router: "${v}"`);
      }
    }

    for (const lang of ['en', 'bn']) {
      const txt = renderTemplate(e.payload, lang, TODAY).text;
      if (NON_LATIN_RE.test(txt)) errors.push(`${fileName}:${e.id} (${lang}) -> non-Latin script`);
      if (/Tab\s*5/i.test(txt)) errors.push(`${fileName}:${e.id} (${lang}) -> contains "Tab 5"`);
      if (/\bSTATUS\s*:/i.test(txt)) errors.push(`${fileName}:${e.id} (${lang}) -> contains "STATUS:"`);
      if (/All enrolled NSU students/i.test(txt)) errors.push(`${fileName}:${e.id} (${lang}) -> banned phrase`);
      if (/cannot read, check, or store/i.test(txt)) errors.push(`${fileName}:${e.id} (${lang}) -> old privacy wording`);
      if (lang === 'en') {
        const m = txt.match(EN_BANGLISH_LEAK_RE);
        if (m) errors.push(`${fileName}:${e.id} (en) -> Banglish leak word "${m[0]}"`);
      } else {
        const noMatlab = txt.replace(/\bMATLAB\b/g, 'SOFTWARE');
        const hm = noMatlab.match(BN_HINDI_RE);
        if (hm) errors.push(`${fileName}:${e.id} (bn) -> Hindi word "${hm[0]}"`);
        const im = txt.match(BN_INFORMAL_RE);
        if (im) errors.push(`${fileName}:${e.id} (bn) -> informal pronoun "${im[0]}"`);
        const cm = txt.match(/confirm kore nin/gi) || [];
        if (cm.length > 1) errors.push(`${fileName}:${e.id} (bn) -> duplicate "confirm kore nin"`);
      }
    }
  }

  if (errors.length > 0) {
    console.error(`VALIDATION FAILED for ${fileName} (${errors.length} errors):`);
    for (const err of errors.slice(0, 60)) console.error('  -', err);
    if (errors.length > 60) console.error(`  ... and ${errors.length - 60} more`);
    throw new Error(`${fileName} failed validation`);
  }

  // Register accepted entries into baseline so subsequent batches in the same run cannot collide
  for (const e of entries) {
    baseline.existingIds.add(e.id);
    for (const v of e.variants) {
      baseline.existingRawVariants.add(v.trim().toLowerCase());
      const nv = normalizeTextForMatch(v);
      if (nv) baseline.existingNormVariants.add(nv);
    }
  }

  const outPath = path.join(PRESETS_DIR, fileName);
  fs.writeFileSync(outPath, JSON.stringify(entries, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${fileName}: ${entries.length} entries`);
}
