// Round 2 Intent Engine: entity + intent resolution replacing exact-pattern tables.
// Zero Gemini calls, strict coverage rule (a missed answer is better than a wrong one).
// Reads:
// - data/tipoli_eee_database.json (answer_en / answer_bn only — NO patterns arrays)
// - ../../../src/data/courses.json (live source of truth for BS-EEE courses)
// - ../../../src/data/grading-policy.json (verified NSU grading scale & policy FAQs)

import eeeDbRaw from '../data/tipoli_eee_database.json' with { type: 'json' };
import coursesRaw from '../../../src/data/courses.json' with { type: 'json' };
import labsRaw from '../../../src/data/labs.json' with { type: 'json' };
import gradingPolicyRaw from '../../../src/data/grading-policy.json' with { type: 'json' };
import presetIndexRaw from './generated/preset-index.json' with { type: 'json' };
import {
  analyzeQuery,
  normalizeTextForMatch,
  type ChatHistoryTurn
} from './normalize.ts';
import { getDhakaTodayIso, renderTemplate, type AnswerPayload } from './templates.ts';
import { matchSituationalQuery, isPersonalMultiConditionDilemma } from './situational.ts';
import { ALL_FACULTY } from './faculty-data.ts';

export type IntentType =
  | 'define'
  | 'formula'
  | 'unit'
  | 'use'
  | 'difference'
  | 'full_form'
  | 'why'
  | 'course_info'
  | 'course_credits'
  | 'course_prereq'
  | 'course_unlocks'
  | 'course_semester'
  | 'course_lab'
  | 'course_compare'
  | 'semester_courses'
  | 'total_degree_credits'
  | 'probation'
  | 'drop'
  | 'waiver'
  | 'capstone_timing'
  | 'office_contact'
  | 'deadline'
  | 'grading_policy'
  | 'grade_lookup'
  | 'retake_policy'
  | 'eee_overview';

export interface IntentMatchResult {
  matched: true;
  id: string;
  intent: IntentType;
  entities: string[];
  lang: 'en' | 'bn';
  reply: string;
  usedHistory: boolean;
  sourceLabel?: string;
  sourceUrl?: string;
}

interface EeeEntry {
  id: string;
  answer_en: string;
  answer_bn: string;
}

interface CourseRecord {
  code: string;
  title: string;
  credits: number;
  lab: string;
  semester: number | null;
  category: string;
  prerequisites: string[][];
  prerequisiteRule: string;
  corequisites: string[];
  creditsRequired: number | null;
  trail: string | null;
  choiceGroup: string | null;
  pdfWebDiscrepancy?: string;
  aliases?: string[];
}

interface GradingPolicyData {
  sourceTitle: string;
  lastUpdated: string;
  defaultDegreeCredits: number;
  probationThreshold: number;
  scale: Array<{ minScore: number; range: string; grade: string; points: number }>;
  policies: Array<{ id: string; question: string; answer: string }>;
  notes: string[];
}

const EEE_ENTRIES = (eeeDbRaw as { entries: EeeEntry[] }).entries;
const EEE_BY_ID = new Map<string, EeeEntry>();
for (const e of EEE_ENTRIES) {
  EEE_BY_ID.set(e.id, e);
}

const COURSES = coursesRaw as CourseRecord[];
const COURSE_BY_CODE = new Map<string, CourseRecord>();
for (const c of COURSES) {
  COURSE_BY_CODE.set(canonicalCode(c.code), c);
}

// Dynamically compute post-requisites ("what does EEE 141 unlock?") and reverse theory-for-lab links from courses.json.
const UNLOCKS_BY_CODE = new Map<string, CourseRecord[]>();
const THEORY_FOR_LAB = new Map<string, CourseRecord[]>();
const COURSES_BY_NUMBER = new Map<string, CourseRecord[]>();
for (const c of COURSES) {
  const numMatch = c.code.toUpperCase().match(/^[A-Z]+\s+(\d{3}[LRABC]?)$/);
  if (numMatch) {
    const key = numMatch[1];
    const arr = COURSES_BY_NUMBER.get(key) || [];
    arr.push(c);
    COURSES_BY_NUMBER.set(key, arr);
  }
  const seenPrereq = new Set<string>();
  for (const group of c.prerequisites || []) {
    for (const reqCode of group) {
      const k = canonicalCode(reqCode);
      if (seenPrereq.has(k)) continue;
      seenPrereq.add(k);
      const arr = UNLOCKS_BY_CODE.get(k) || [];
      arr.push(c);
      UNLOCKS_BY_CODE.set(k, arr);
    }
  }
  for (const co of c.corequisites || []) {
    const coKey = canonicalCode(co);
    const coCourse = COURSE_BY_CODE.get(coKey);
    if (coCourse && coCourse.lab === 'yes' && c.lab !== 'yes') {
      const arr = THEORY_FOR_LAB.get(coKey) || [];
      if (!arr.some((x) => x.code === c.code)) arr.push(c);
      THEORY_FOR_LAB.set(coKey, arr);
    }
  }
}

interface LabRecord {
  id: string;
  name: string;
  category: string;
  summary: string;
  highlights: string[];
  sections?: Array<{ label: string; items: string[] }>;
}
const LABS = labsRaw as LabRecord[];

const GRADING_POLICY = gradingPolicyRaw as GradingPolicyData;

interface MinimalPresetDoc {
  id: string;
  status: string;
  verificationStatus: string;
  expiry: string | null;
  sourceUrl: string;
  payload: AnswerPayload;
}
const PRESET_BY_ID = new Map<string, MinimalPresetDoc>();
for (const doc of (presetIndexRaw as unknown as { docs: MinimalPresetDoc[] }).docs || []) {
  PRESET_BY_ID.set(doc.id, doc);
}

// Task B: Courses where held/pending presets explicitly flag cross-source conflicts.
// Never state a single flat figure without a confirmation warning.
const HELD_CONFLICT_WARNINGS: Readonly<Record<string, { en: string; bn: string }>> = {
  EEE211L: {
    en: 'Note: Official pages conflict on lab credits for EEE 211L (0 cr on bs-eee/ vs other listings). Please confirm on RDS or with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: EEE 211L er lab credit niye official page gulote alada tottho ache (bs-eee/ te 0 cr dekhano). RDS ba ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  EEE312L: {
    en: 'Note: Official pages conflict on lab credits for EEE 312L (0 cr on bs-eee/ vs other listings). Please confirm on RDS or with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: EEE 312L er lab credit niye official page gulote alada tottho ache (bs-eee/ te 0 cr dekhano). RDS ba ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  EEE362L: {
    en: 'Note: Official pages conflict on lab credits for EEE 362L (0 cr on bs-eee/ vs other listings). Please confirm on RDS or with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: EEE 362L er lab credit niye official page gulote alada tottho ache (bs-eee/ te 0 cr dekhano). RDS ba ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  EEE499A: {
    en: 'Note: Official pages show differing prerequisites and sequence credits (3 cr vs 4 cr) for EEE 499A (Senior Design I). Always confirm your eligibility on RDS or with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: EEE 499A (Senior Design I) er prerequisite ar total credit (3 cr vs 4 cr) niye official page gulote alada tottho ache. RDS ba ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  EEE499B: {
    en: 'Note: Official pages show differing sequence credits for EEE 499B (Senior Design II). Please confirm on RDS or with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: EEE 499B (Senior Design II) er sequence credit niye official page gulote alada tottho ache. RDS ba ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  HIS102: {
    en: 'Note: HIS 102 details have a PDF/web discrepancy across NSU documents. Please confirm with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: HIS 102 er tottho official PDF ar website e alada ache. ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  HIS103: {
    en: 'Note: HIS 103 details have a PDF/web discrepancy across NSU documents. Please confirm with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: HIS 103 er tottho official PDF ar website e alada ache. ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  BEN205: {
    en: 'Note: BEN 205 details have a PDF/web discrepancy across NSU documents. Please confirm with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: BEN 205 er tottho official PDF ar website e alada ache. ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  MAT116: {
    en: 'Note: MAT 116 credit value conflicts between the PDF/Tab 3 (0 cr) and web Tab 5 (3 cr). Please confirm with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: MAT 116 er credit PDF/Tab 3 (0 cr) ar web Tab 5 (3 cr) e alada ache. ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  },
  EEE154: {
    en: 'Note: EEE 154 / CEE 110 cross-listing differs between NSU pages. Please confirm with ECE Advising (ece@northsouth.edu).',
    bn: 'Note: EEE 154 / CEE 110 cross-listing niye NSU page gulote alada tottho ache. ECE Advising (ece@northsouth.edu) e confirm kore nin.'
  }
};

function canonicalCode(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (c === '499A' || c === '499B' || c === '498R' || c === '498') return `EEE${c}`;
  return c;
}

function renderApprovedPresetById(presetId: string, lang: 'en' | 'bn', intent: IntentType, fallbackLabel: string): IntentMatchResult {
  const today = getDhakaTodayIso();
  const doc = PRESET_BY_ID.get(presetId);
  const isPastEvent =
    doc?.payload &&
    'dateWindow' in doc.payload &&
    Boolean(doc.payload.dateWindow?.endDate && doc.payload.dateWindow.endDate < today);
  const isAllowed =
    doc &&
    doc.status === 'active' &&
    (!doc.expiry || doc.expiry >= today) &&
    (doc.verificationStatus !== 'held' || doc.payload.type === 'conflict' || isPastEvent);
  if (isAllowed && doc) {
    const rendered = renderTemplate(doc.payload, lang, today);
    return {
      matched: true,
      id: `preset:${doc.id}`,
      intent,
      entities: [presetId],
      lang,
      reply: rendered.text,
      usedHistory: false,
      sourceLabel: rendered.sourceLabel,
      sourceUrl: rendered.sourceUrl || doc.sourceUrl
    };
  }
  return {
    matched: true,
    id: `not_confirmed:${presetId}`,
    intent,
    entities: [presetId],
    lang,
    reply: lang === 'bn'
      ? `${fallbackLabel} niye amader kache ekhono confirmed official tottho nei. Doya kore ECE Advising (ece@northsouth.edu, SAC 9th Floor) e jogajog korun ba RDS check korun.`
      : `We do not have a confirmed official answer for ${fallbackLabel} yet. Please check RDS or contact ECE Advising (ece@northsouth.edu, SAC 9th Floor).`,
    usedHistory: false,
    sourceLabel: 'NSU Official Contact',
    sourceUrl: 'https://ece.northsouth.edu/'
  };
}

// Compute verified total degree credits from courses.json (Semesters 1-12, counting each choiceGroup once).
function computeTotalCredits(): { counted: number; published: number } {
  let total = 0;
  const seenGroups = new Set<string>();
  for (const c of COURSES) {
    if (c.semester === null || c.semester === undefined) continue;
    if (c.choiceGroup) {
      if (seenGroups.has(c.choiceGroup)) continue;
      seenGroups.add(c.choiceGroup);
    }
    total += Number(c.credits) || 0;
  }
  return {
    counted: total,
    published: GRADING_POLICY.defaultDegreeCredits || 130
  };
}

// Damerau-Levenshtein-like edit distance capped at maxDist. Never called on course codes.
function editDistanceWithin(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= n; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function allowedTypos(word: string): number {
  if (/\d/.test(word)) return 0;
  if (word.length >= 9) return 2;
  if (word.length >= 5) return 1;
  return 0;
}

// --- Entity Dictionary (Concepts -> aliases + available answer entry IDs) ---
interface ConceptDef {
  id: string;
  aliases: string[];
  whatId?: string;
  formulaId?: string;
  unitId?: string;
  whyId?: string;
  useId?: string;
}

// Guardrail: faculty initials (case-insensitive) always take priority over acronyms.
const FACULTY_INITIALS_LOWER = new Set<string>(
  ALL_FACULTY.map((f) => f.initials.trim().toLowerCase()).filter(Boolean)
);

// 114 curated evergreen EEE & NSU/BD acronyms (zero overlap with NSU faculty initials as of 2027-01-01).
const EEE_ACRONYMS: Readonly<Record<string, string>> = {
  bjt: 'Bipolar Junction Transistor',
  mosfet: 'Metal-Oxide-Semiconductor Field-Effect Transistor',
  jfet: 'Junction Field-Effect Transistor',
  igbt: 'Insulated-Gate Bipolar Transistor',
  cmos: 'Complementary Metal-Oxide-Semiconductor',
  opamp: 'Operational Amplifier',
  'op-amp': 'Operational Amplifier',
  kvl: "Kirchhoff's Voltage Law",
  kcl: "Kirchhoff's Current Law",
  pwm: 'Pulse Width Modulation',
  adc: 'Analog-to-Digital Converter',
  dac: 'Digital-to-Analog Converter',
  uart: 'Universal Asynchronous Receiver-Transmitter',
  spi: 'Serial Peripheral Interface',
  i2c: 'Inter-Integrated Circuit',
  gpio: 'General-Purpose Input/Output',
  pcb: 'Printed Circuit Board',
  smd: 'Surface-Mount Device',
  ic: 'Integrated Circuit',
  vlsi: 'Very-Large-Scale Integration',
  fpga: 'Field-Programmable Gate Array',
  asic: 'Application-Specific Integrated Circuit',
  dsp: 'Digital Signal Processing (or Processor)',
  pll: 'Phase-Locked Loop',
  cmrr: 'Common-Mode Rejection Ratio',
  snr: 'Signal-to-Noise Ratio',
  thd: 'Total Harmonic Distortion',
  rms: 'Root Mean Square',
  emf: 'Electromotive Force',
  mmf: 'Magnetomotive Force',
  hvdc: 'High-Voltage Direct Current',
  hvac: 'High-Voltage Alternating Current (in Power Systems) / Heating, Ventilation, and Air Conditioning',
  scada: 'Supervisory Control and Data Acquisition',
  plc: 'Programmable Logic Controller',
  ups: 'Uninterruptible Power Supply',
  smps: 'Switched-Mode Power Supply',
  scr: 'Silicon-Controlled Rectifier',
  pid: 'Proportional-Integral-Derivative',
  dso: 'Digital Storage Oscilloscope',
  dmm: 'Digital Multimeter',
  led: 'Light-Emitting Diode',
  alu: 'Arithmetic Logic Unit',
  fsm: 'Finite State Machine',
  lfr: 'Line-Following Robot',
  // Extended EEE technical acronyms (50)
  vswr: 'Voltage Standing Wave Ratio',
  gbwp: 'Gain-Bandwidth Product',
  ldo: 'Low-Dropout (Voltage Regulator)',
  mppt: 'Maximum Power Point Tracking',
  vfd: 'Variable Frequency Drive',
  mcb: 'Miniature Circuit Breaker',
  mccb: 'Molded Case Circuit Breaker',
  rccb: 'Residual Current Circuit Breaker',
  elcb: 'Earth Leakage Circuit Breaker',
  spd: 'Surge Protection Device',
  acsr: 'Aluminum Conductor Steel-Reinforced',
  xlpe: 'Cross-Linked Polyethylene (Cable Insulation)',
  gis: 'Gas-Insulated Switchgear',
  ais: 'Air-Insulated Switchgear',
  avr: 'Automatic Voltage Regulator (Power) / AVR RISC Microcontroller Family',
  svc: 'Static VAR Compensator',
  facts: 'Flexible AC Transmission Systems',
  ask: 'Amplitude Shift Keying',
  fsk: 'Frequency Shift Keying',
  psk: 'Phase Shift Keying',
  qpsk: 'Quadrature Phase Shift Keying',
  qam: 'Quadrature Amplitude Modulation',
  ofdm: 'Orthogonal Frequency-Division Multiplexing',
  mimo: 'Multiple-Input Multiple-Output',
  tdma: 'Time-Division Multiple Access',
  fdma: 'Frequency-Division Multiple Access',
  cdma: 'Code-Division Multiple Access',
  ber: 'Bit Error Rate',
  eirp: 'Effective Isotropic Radiated Power',
  rfid: 'Radio-Frequency Identification',
  nfc: 'Near-Field Communication',
  ble: 'Bluetooth Low Energy',
  can: 'Controller Area Network',
  rs485: 'Recommended Standard 485 (Differential Serial Bus)',
  dma: 'Direct Memory Access',
  isr: 'Interrupt Service Routine',
  rtos: 'Real-Time Operating System',
  hdl: 'Hardware Description Language',
  vhdl: 'VHSIC Hardware Description Language',
  rtl: 'Register-Transfer Level',
  soc: 'System on a Chip',
  sram: 'Static Random-Access Memory',
  dram: 'Dynamic Random-Access Memory',
  eeprom: 'Electrically Erasable Programmable Read-Only Memory',
  esd: 'Electrostatic Discharge',
  emi: 'Electromagnetic Interference',
  emc: 'Electromagnetic Compatibility',
  eda: 'Electronic Design Automation',
  lti: 'Linear Time-Invariant',
  vco: 'Voltage-Controlled Oscillator',
  // Extended NSU / Bangladesh Engineering acronyms (20)
  baete: 'Board of Accreditation for Engineering and Technical Education',
  ieb: 'Institution of Engineers, Bangladesh',
  amieb: 'Associate Member of the Institution of Engineers, Bangladesh',
  mieb: 'Member of the Institution of Engineers, Bangladesh',
  fieb: 'Fellow of the Institution of Engineers, Bangladesh',
  pgcb: 'Power Grid Company of Bangladesh',
  bpdb: 'Bangladesh Power Development Board',
  dpdc: 'Dhaka Power Distribution Company',
  desco: 'Dhaka Electric Supply Company',
  breb: 'Bangladesh Rural Electrification Board',
  nesco: 'Northern Electricity Supply Company',
  wzpdcl: 'West Zone Power Distribution Company Limited',
  rds: 'Registration and Degree System (NSU Student Portal)',
  lms: 'Learning Management System (Canvas at NSU)',
  cgpa: 'Cumulative Grade Point Average',
  sgpa: 'Semester Grade Point Average',
  seps: 'School of Engineering and Physical Sciences (NSU)',
  ece: 'Department of Electrical and Computer Engineering (NSU)',
  coe: 'Office of the Controller of Examinations (NSU)',
  fao: 'Financial Aid Office (NSU)'
};

// Map acronyms that also map to a concept ID under a different key.
const ACRONYM_TO_CONCEPT: Readonly<Record<string, string>> = {
  bjt: 'bjt',
  mosfet: 'mosfet',
  jfet: 'jfet',
  igbt: 'igbt',
  cmos: 'cmos',
  opamp: 'opamp',
  'op-amp': 'opamp',
  kvl: 'kvl',
  kcl: 'kcl',
  pwm: 'pwm',
  adc: 'adc',
  dac: 'dac',
  uart: 'uart',
  spi: 'spi',
  i2c: 'i2c',
  pcb: 'pcb',
  vlsi: 'vlsi',
  fpga: 'fpga',
  asic: 'asic',
  cmrr: 'cmrr',
  rms: 'rms',
  emf: 'voltage',
  smps: 'smps',
  scr: 'scr_triac_igbt',
  pid: 'pid',
  dso: 'oscilloscope',
  dmm: 'multimeter',
  led: 'led',
  fsm: 'mealy_moore_fsm',
  vswr: 'transmission_line_vswr',
  gbwp: 'slew_rate_gbwp',
  ldo: 'linear_regulator',
  mcb: 'mcb',
  mccb: 'mccb',
  rccb: 'rccb',
  elcb: 'rccb',
  ask: 'digital_modulation_schemes',
  fsk: 'digital_modulation_schemes',
  psk: 'digital_modulation_schemes',
  qpsk: 'digital_modulation_schemes',
  qam: 'digital_modulation_schemes',
  ofdm: 'digital_modulation_schemes',
  can: 'interrupts_dma_can',
  dma: 'interrupts_dma_can',
  isr: 'interrupts_dma_can',
  lti: 'lti_convolution',
  lpf: 'lpf',
  hpf: 'hpf',
  bpf: 'passive_filters',
  fir: 'fir',
  iir: 'iir'
};

const CONCEPTS: ConceptDef[] = [
  { id: 'eee', aliases: ['eee', 'triple e', 'bseee', 'bs eee', 'electrical engineering', 'electrical and electronic engineering'], whatId: 'eee_what', formulaId: 'eee_formula', whyId: 'eee_why', useId: 'eee_work' },
  { id: 'ohm', aliases: ['ohm', 'ohms', 'ohm law', 'ohms law', 'om'], whatId: 'ohm_what', formulaId: 'ohm_formula' },
  { id: 'kirchhoff', aliases: ['kirchhoff', 'kirchhoffs', 'kirchhoff law', 'kirchhoffs law', 'kirchoff', 'kcl and kvl', 'kvl and kcl'], whatId: 'diff_kcl_kvl', formulaId: 'formulas_dc' },
  { id: 'voltage', aliases: ['voltage', 'volt', 'volts', 'potential difference', 'emf'], whatId: 'voltage_what', formulaId: 'voltage_formula', unitId: 'unit_voltage' },
  { id: 'current', aliases: ['current', 'amp', 'amps', 'ampere', 'amperes', 'amperage'], whatId: 'current_what', formulaId: 'current_formula', unitId: 'unit_current' },
  { id: 'resistance', aliases: ['resistance', 'resistor', 'resistors'], whatId: 'resistance_what', formulaId: 'resistance_formula', unitId: 'unit_resistance' },
  { id: 'power', aliases: ['power', 'electric power', 'watt', 'watts', 'wattage'], whatId: 'power_what', formulaId: 'power_formula', unitId: 'unit_power' },
  { id: 'kcl', aliases: ['kcl', 'kirchhoff current law', 'kirchhoffs current law', 'current law', 'nodal law'], whatId: 'kcl_what', formulaId: 'kcl_formula', unitId: 'unit_kcl', useId: 'use_kcl', whyId: 'why_kcl' },
  { id: 'kvl', aliases: ['kvl', 'kirchhoff voltage law', 'kirchhoffs voltage law', 'voltage law', 'loop law'], whatId: 'kvl_what', formulaId: 'kvl_formula', unitId: 'unit_kvl', useId: 'use_kvl', whyId: 'why_kvl' },
  { id: 'capacitor', aliases: ['capacitor', 'capacitors', 'capacitance', 'cap'], whatId: 'capacitor_what', formulaId: 'capacitor_formula', unitId: 'unit_capacitance' },
  { id: 'inductor', aliases: ['inductor', 'inductors', 'inductance', 'coil'], whatId: 'inductor_what', formulaId: 'inductor_formula', unitId: 'unit_inductance' },
  { id: 'time_constant', aliases: ['time constant', 'rc time constant', 'rl time constant', 'tau'], whatId: 'time_constant_what', formulaId: 'time_constant_formula', unitId: 'unit_time_constant', useId: 'use_time_constant', whyId: 'why_time_constant' },
  { id: 'ac', aliases: ['ac', 'ac circuit', 'ac circuits', 'alternating current'], whatId: 'ac_dc_what', formulaId: 'formulas_ac', whyId: 'why_ac_transmission' },
  { id: 'dc', aliases: ['dc', 'dc circuit', 'dc circuits', 'direct current'], whatId: 'ac_dc_what', formulaId: 'formulas_dc' },
  { id: 'rms', aliases: ['rms', 'root mean square', 'rms voltage', 'rms current'], whatId: 'rms_what', formulaId: 'rms_formula', unitId: 'unit_rms', useId: 'use_rms', whyId: 'why_rms' },
  { id: 'peak', aliases: ['peak', 'peak voltage', 'peak value'], whatId: 'diff_rms_peak' },
  { id: 'frequency', aliases: ['frequency', 'freq', 'hertz', 'hz'], whatId: 'frequency_what', formulaId: 'frequency_formula', unitId: 'unit_frequency' },
  { id: 'impedance', aliases: ['impedance', 'ac impedance'], whatId: 'impedance_what', formulaId: 'impedance_formula', unitId: 'unit_impedance', useId: 'use_impedance', whyId: 'why_impedance' },
  { id: 'reactance', aliases: ['reactance', 'capacitive reactance', 'inductive reactance'], unitId: 'unit_reactance' },
  { id: 'resonance', aliases: ['resonance', 'resonant', 'resonant frequency', 'rlc resonance', 'series resonance', 'parallel resonance'], whatId: 'resonance_what', formulaId: 'resonance_formula', unitId: 'unit_resonance', useId: 'use_resonance', whyId: 'why_resonance' },
  { id: 'power_factor', aliases: ['power factor', 'pf'], whatId: 'power_factor_what', formulaId: 'power_factor_formula', unitId: 'unit_power_factor', useId: 'use_power_factor', whyId: 'why_power_factor_correction' },
  { id: 'three_phase', aliases: ['three phase', '3 phase', 'line voltage', 'phase voltage'], whatId: 'three_phase_what', formulaId: 'three_phase_formula', unitId: 'unit_three_phase', useId: 'use_three_phase', whyId: 'why_three_phase' },
  { id: 'thevenin', aliases: ['thevenin', 'thevenins', 'thevenin theorem', 'thevenins theorem', 'vth', 'rth'], whatId: 'thevenin_what', formulaId: 'thevenin_formula', unitId: 'unit_thevenin', useId: 'use_thevenin', whyId: 'why_thevenin' },
  { id: 'norton', aliases: ['norton', 'nortons', 'norton theorem', 'nortons theorem', 'inorton', 'rn'], whatId: 'norton_what', formulaId: 'norton_formula', unitId: 'unit_norton', useId: 'use_norton', whyId: 'why_norton' },
  { id: 'superposition', aliases: ['superposition', 'superposition theorem'], whatId: 'superposition_what', unitId: 'unit_superposition', useId: 'use_superposition', whyId: 'why_superposition' },
  { id: 'max_power', aliases: ['maximum power transfer', 'max power transfer', 'mptt', 'load matching'], whatId: 'max_power_what', formulaId: 'max_power_formula', unitId: 'unit_max_power', useId: 'use_max_power', whyId: 'why_max_power' },
  { id: 'series', aliases: ['series', 'series circuit'], whatId: 'series_parallel_what', formulaId: 'series_parallel_formula' },
  { id: 'parallel', aliases: ['parallel', 'parallel circuit'], whatId: 'series_parallel_what', formulaId: 'series_parallel_formula' },
  { id: 'voltage_divider', aliases: ['voltage divider', 'potential divider', 'vdr'], whatId: 'voltage_divider_what', formulaId: 'voltage_divider_formula', unitId: 'unit_voltage_divider', useId: 'use_voltage_divider', whyId: 'why_voltage_divider' },
  { id: 'current_divider', aliases: ['current divider', 'cdr'], whatId: 'current_divider_what', formulaId: 'current_divider_formula', unitId: 'unit_current_divider', useId: 'use_current_divider', whyId: 'why_current_divider' },
  { id: 'diode', aliases: ['diode', 'diodes', 'pn junction', 'normal diode', 'pn diode', 'silicon diode'], whatId: 'diode_what', formulaId: 'diode_formula', unitId: 'unit_diode', useId: 'use_diode', whyId: 'why_diode' },
  { id: 'zener', aliases: ['zener', 'zener diode', 'zener breakdown', 'voltage regulator diode'], whatId: 'zener_what', formulaId: 'zener_formula', unitId: 'unit_zener', useId: 'use_zener', whyId: 'why_zener' },
  { id: 'led', aliases: ['led', 'leds', 'light emitting diode'], whatId: 'led_what', formulaId: 'led_formula' },
  { id: 'rectifier', aliases: ['rectifier', 'rectifiers', 'bridge rectifier', 'rectification'], whatId: 'rectifier_what', formulaId: 'rectifier_formula', unitId: 'unit_rectifier', useId: 'use_rectifier', whyId: 'why_rectifier' },
  { id: 'semiconductor', aliases: ['semiconductor', 'semiconductors'], whatId: 'semiconductor_what' },
  { id: 'silicon', aliases: ['silicon', 'si'], whyId: 'why_silicon_over_germanium' },
  { id: 'germanium', aliases: ['germanium', 'ge'], whyId: 'why_silicon_over_germanium' },
  { id: 'transistor', aliases: ['transistor', 'transistors'], whatId: 'transistor_what' },
  { id: 'bjt', aliases: ['bjt', 'bjts', 'bipolar junction transistor', 'transistor beta'], whatId: 'bjt_what', formulaId: 'bjt_formula', unitId: 'unit_bjt', useId: 'use_bjt', whyId: 'why_bjt' },
  { id: 'mosfet', aliases: ['mosfet', 'mosfets', 'field effect transistor', 'fet'], whatId: 'mosfet_what', formulaId: 'mosfet_formula', unitId: 'unit_mosfet', useId: 'use_mosfet', whyId: 'why_mosfet' },
  { id: 'jfet', aliases: ['jfet', 'jfets'], whatId: 'jfet_what', formulaId: 'jfet_formula' },
  { id: 'nmos', aliases: ['nmos'], whatId: 'diff_nmos_pmos' },
  { id: 'pmos', aliases: ['pmos'], whatId: 'diff_nmos_pmos' },
  { id: 'cmos', aliases: ['cmos'], whatId: 'cmos_what' },
  { id: 'opamp', aliases: ['opamp', 'op amp', 'operational amplifier', 'virtual short'], whatId: 'opamp_what', formulaId: 'opamp_formula', unitId: 'unit_opamp', useId: 'use_opamp', whyId: 'why_opamp' },
  { id: 'cmrr', aliases: ['cmrr', 'common mode rejection ratio'], whatId: 'cmrr_what', formulaId: 'cmrr_formula', unitId: 'unit_cmrr', useId: 'use_cmrr', whyId: 'why_cmrr' },
  { id: 'amplifier', aliases: ['amplifier', 'amplifiers', 'amp'], whatId: 'amplifier_what', formulaId: 'amplifier_formula' },
  { id: 'oscillator', aliases: ['oscillator'], whatId: 'oscillator_what' },
  { id: 'filter', aliases: ['filter', 'filters'], whatId: 'filter_what', formulaId: 'filter_formula' },
  { id: 'transformer', aliases: ['transformer', 'transformers', 'turns ratio'], whatId: 'transformer_what', formulaId: 'transformer_formula', unitId: 'unit_transformer', useId: 'use_transformer', whyId: 'why_transformer_ac_only' },
  { id: 'motor', aliases: ['motor', 'motors'], whatId: 'motor_what', formulaId: 'motor_formula' },
  { id: 'generator', aliases: ['generator', 'generators'], whatId: 'generator_what', formulaId: 'generator_formula' },
  { id: 'faraday', aliases: ['faraday', 'faradays law', 'faraday law'], whatId: 'faraday_what', formulaId: 'faraday_formula' },
  { id: 'logic_gate', aliases: ['logic gate', 'logic gates', 'digital', 'digital logic', 'digital circuit', 'digital circuits', 'universal gate', 'universal gates', 'nand gate', 'nor gate', 'xor gate'], whatId: 'logic_gate_what', formulaId: 'formulas_digital', unitId: 'unit_logic_gate', useId: 'use_logic_gate', whyId: 'why_logic_gate' },
  { id: 'electronics', aliases: ['electronics', 'electronic', 'basic electronics'], formulaId: 'formulas_electronics' },
  { id: 'demorgan', aliases: ['demorgan', 'de morgan', 'demorgans'], whatId: 'demorgan_what', formulaId: 'demorgan_formula' },
  { id: 'microcontroller', aliases: ['microcontroller', 'mcu'], whatId: 'microcontroller_what' },
  { id: 'microprocessor', aliases: ['microprocessor', 'mpu'], whatId: 'diff_microcontroller_microprocessor' },
  { id: 'arduino', aliases: ['arduino'], whatId: 'arduino_what' },
  { id: 'esp32', aliases: ['esp32'], whatId: 'esp32_what' },
  { id: 'stm32', aliases: ['stm32'], whatId: 'stm32_what' },
  { id: 'raspberry_pi', aliases: ['raspberry pi', 'rpi'], whatId: 'raspberry_pi_what' },
  { id: 'pcb', aliases: ['pcb', 'printed circuit board'], whatId: 'pcb_what' },
  { id: 'nyquist', aliases: ['nyquist', 'nyquist theorem', 'nyquist rate', 'sampling theorem', 'aliasing'], whatId: 'nyquist_what', formulaId: 'nyquist_formula', unitId: 'unit_nyquist', useId: 'use_nyquist', whyId: 'why_nyquist_rate' },
  { id: 'laplace', aliases: ['laplace', 'laplace transform', 's domain'], whatId: 'laplace_what', formulaId: 'laplace_formula', unitId: 'unit_laplace', useId: 'use_laplace', whyId: 'why_laplace' },
  { id: 'fourier', aliases: ['fourier', 'fourier transform', 'fft', 'dft', 'frequency domain'], whatId: 'fourier_what', formulaId: 'fourier_formula', unitId: 'unit_fourier', useId: 'use_fourier', whyId: 'why_fourier' },
  { id: 'charge', aliases: ['charge', 'electric charge', 'coulomb'], whatId: 'charge_what', formulaId: 'charge_formula', unitId: 'unit_charge' },
  { id: 'energy', aliases: ['energy', 'electrical energy', 'joule'], whatId: 'energy_what', formulaId: 'energy_formula', unitId: 'unit_energy' },
  { id: 'conductance', aliases: ['conductance'], whatId: 'conductance_what', formulaId: 'conductance_formula', unitId: 'unit_conductance' },
  { id: 'conductor', aliases: ['conductor', 'conductors'], whatId: 'conductor_what' },
  { id: 'insulator', aliases: ['insulator', 'insulators'], whatId: 'insulator_what' },
  { id: 'ground', aliases: ['ground', 'grounding', 'earthing', 'earth'], whatId: 'ground_what', whyId: 'why_grounding' },
  { id: 'open_circuit', aliases: ['open circuit'], whatId: 'open_circuit_what' },
  { id: 'short_circuit', aliases: ['short circuit'], whatId: 'short_circuit_what' },
  { id: 'fuse', aliases: ['fuse'], whatId: 'fuse_what' },
  { id: 'circuit_breaker', aliases: ['circuit breaker', 'breaker'], whatId: 'circuit_breaker_what' },
  { id: 'relay', aliases: ['relay'], whatId: 'relay_what' },
  { id: 'pwm', aliases: ['pwm', 'pulse width modulation'], whatId: 'pwm_what', formulaId: 'pwm_formula', unitId: 'unit_pwm', useId: 'use_pwm', whyId: 'why_pwm' },
  { id: 'duty_cycle', aliases: ['duty cycle'], whatId: 'duty_cycle_what', formulaId: 'duty_cycle_formula' },
  { id: 'pid', aliases: ['pid', 'pid controller', 'proportional integral derivative'], whatId: 'pid_what', formulaId: 'pid_formula', unitId: 'unit_pid', useId: 'use_pid', whyId: 'why_pid' },
  { id: 'uart', aliases: ['uart'], whatId: 'uart_what' },
  { id: 'i2c', aliases: ['i2c'], whatId: 'i2c_what' },
  { id: 'spi', aliases: ['spi'], whatId: 'spi_what' },
  { id: 'adc', aliases: ['adc', 'analog to digital', 'adc resolution'], whatId: 'adc_what', formulaId: 'adc_formula', unitId: 'unit_adc', useId: 'use_adc', whyId: 'why_adc' },
  { id: 'dac', aliases: ['dac', 'digital to analog'], whatId: 'dac_what', unitId: 'unit_adc', useId: 'use_adc', whyId: 'why_adc' },
  { id: 'flip_flop', aliases: ['flip flop', 'flipflop', 'd flip flop', 'jk flip flop', 'sr flip flop', 't flip flop'], whatId: 'flip_flop_what', formulaId: 'flip_flop_formula', unitId: 'unit_flip_flop', useId: 'use_flip_flop', whyId: 'why_flip_flop' },
  { id: 'latch', aliases: ['latch'], whatId: 'diff_3' },
  { id: 'multiplexer', aliases: ['mux', 'multiplexer', 'data selector', 'demux', 'demultiplexer'], whatId: 'multiplexer_what', formulaId: 'multiplexer_formula', unitId: 'unit_multiplexer', useId: 'use_multiplexer', whyId: 'why_multiplexer' },
  { id: 'combinational', aliases: ['combinational', 'combinational logic'] },
  { id: 'sequential', aliases: ['sequential', 'sequential logic'] },
  { id: 'active', aliases: ['active component', 'active components', 'active'] },
  { id: 'passive', aliases: ['passive component', 'passive components', 'passive'] },
  { id: 'ram', aliases: ['ram', 'sram', 'dram'] },
  { id: 'rom', aliases: ['rom'] },
  { id: '555_timer', aliases: ['555', '555 timer', 'ne555', 'astable mode', 'monostable mode', '555 ic'], whatId: '555_timer_what', formulaId: '555_timer_formula', unitId: 'unit_555_timer', useId: 'use_555_timer', whyId: 'why_555_timer' },
  { id: 'pullup', aliases: ['pullup', 'pull up', 'pulldown', 'pull down', 'pull up resistor', 'pull down resistor', 'floating pin'], whatId: 'pullup_what', formulaId: 'pullup_formula', unitId: 'unit_pullup', useId: 'use_pullup', whyId: 'why_pullup_resistor' },
  { id: 'bypass', aliases: ['bypass capacitor', 'decoupling capacitor', 'decoupling'], whyId: 'why_bypass_capacitor' },
  { id: 'high_voltage', aliases: ['high voltage transmission', 'high voltage'], whyId: 'why_high_voltage_transmission' },
  { id: 'analog', aliases: ['analog', 'analogue'] },
  { id: 'digital', aliases: ['digital'] },
  { id: 'npn', aliases: ['npn'] },
  { id: 'pnp', aliases: ['pnp'] },
  { id: 'am', aliases: ['am'] },
  { id: 'fm', aliases: ['fm'] },
  { id: 'p_type', aliases: ['p type', 'ptype'] },
  { id: 'n_type', aliases: ['n type', 'ntype'] },
  { id: 'forward_bias', aliases: ['forward bias'] },
  { id: 'reverse_bias', aliases: ['reverse bias'] },
  { id: 'synchronous_motor', aliases: ['synchronous motor', 'synchronous'] },
  { id: 'induction_motor', aliases: ['induction motor', 'asynchronous motor', 'motor slip', 'synchronous speed', 'induction'], whatId: 'induction_motor_what', formulaId: 'induction_motor_formula', unitId: 'unit_induction_motor', useId: 'use_induction_motor', whyId: 'why_induction_motor' },
  { id: 'open_loop', aliases: ['open loop'] },
  { id: 'closed_loop', aliases: ['closed loop'] },
  { id: 'inverting_opamp', aliases: ['inverting', 'inverting op amp', 'inverting opamp'] },
  { id: 'noninverting_opamp', aliases: ['non inverting', 'noninverting', 'non inverting op amp'] },
  { id: 'active_power', aliases: ['active power', 'real power'] },
  { id: 'reactive_power', aliases: ['reactive power'] },
  { id: 'step_up', aliases: ['step up', 'step up transformer'] },
  { id: 'step_down', aliases: ['step down', 'step down transformer'] },
  { id: 'half_wave', aliases: ['half wave', 'half wave rectifier'] },
  { id: 'full_wave', aliases: ['full wave', 'full wave rectifier'] },
  { id: 'cse', aliases: ['cse', 'computer science'] },
  { id: 'electrical', aliases: ['electrical'] },
  { id: 'electronic', aliases: ['electronic'] },
  { id: 'multimeter', aliases: ['multimeter', 'dmm', 'ammeter', 'voltmeter', 'continuity test'], whatId: 'multimeter_what', formulaId: 'multimeter_formula', unitId: 'unit_multimeter', useId: 'use_multimeter', whyId: 'why_multimeter' },
  { id: 'oscilloscope', aliases: ['oscilloscope', 'scope', 'dso', 'cro'], whatId: 'oscilloscope_what', formulaId: 'oscilloscope_formula', unitId: 'unit_oscilloscope', useId: 'use_oscilloscope', whyId: 'why_oscilloscope' },
  { id: 'breadboard', aliases: ['breadboard', 'protoboard', 'breadboard layout'], whatId: 'breadboard_what', formulaId: 'breadboard_formula', unitId: 'unit_breadboard', useId: 'use_breadboard', whyId: 'why_breadboard' },
  { id: 'smps', aliases: ['smps'], whatId: 'smps_what' },
  { id: 'inverter', aliases: ['inverter', 'dc to ac', 'spwm', 'pure sine wave inverter', 'ips inverter'], whatId: 'inverter_what', formulaId: 'inverter_formula', unitId: 'unit_inverter', useId: 'use_inverter', whyId: 'why_inverter' },
  { id: 'solar_cell', aliases: ['solar cell', 'solar panel'], whatId: 'solar_cell_what' },
  { id: 'vlsi', aliases: ['vlsi'], whatId: 'vlsi_what' },
  { id: 'iot', aliases: ['iot'], whatId: 'iot_what' },
  { id: 'robotics', aliases: ['robotics', 'robot'], whatId: 'robotics_what' },
  { id: 'matlab', aliases: ['matlab'], whatId: 'matlab_what' },
  { id: 'proteus', aliases: ['proteus'], whatId: 'proteus_what' },
  { id: 'multisim', aliases: ['multisim'], whatId: 'multisim_what' },
  { id: 'easyeda', aliases: ['easyeda'], whatId: 'easyeda_what' },
  { id: 'sensor', aliases: ['sensor', 'sensors'], whatId: 'sensor_what' },
  { id: 'actuator', aliases: ['actuator', 'actuators'], whatId: 'actuator_what' },
  { id: 'servo_motor', aliases: ['servo', 'servo motor'], whatId: 'servo_motor_what' },
  { id: 'stepper_motor', aliases: ['stepper', 'stepper motor'], whatId: 'stepper_motor_what' },
  { id: 'dc_motor', aliases: ['dc motor', 'back emf', 'counter emf', 'armature current', 'dc motor speed control'], whatId: 'dc_motor_what', formulaId: 'dc_motor_formula', unitId: 'unit_dc_motor', useId: 'use_dc_motor', whyId: 'why_dc_motor' },
  { id: 'battery', aliases: ['battery'], whatId: 'battery_what', formulaId: 'battery_formula' },
  { id: 'power_grid', aliases: ['power grid', 'grid'], whatId: 'power_grid_what' },
  { id: 'substation', aliases: ['substation'], whatId: 'substation_what' },
  { id: 'magnetic_flux', aliases: ['magnetic flux'], unitId: 'unit_magnetic_flux' },
  { id: 'magnetic_flux_density', aliases: ['magnetic flux density'], unitId: 'unit_magnetic_flux_density' },
  { id: 'electric_field', aliases: ['electric field'], whatId: 'electric_field_what', formulaId: 'electric_field_formula', unitId: 'unit_electric_field' },
  { id: 'magnetic_field', aliases: ['magnetic field'], whatId: 'magnetic_field_what', formulaId: 'magnetic_field_formula' },
  { id: 'apparent_power', aliases: ['apparent power'], unitId: 'unit_apparent_power' },
  { id: 'transfer_function', aliases: ['transfer function'], whatId: 'transfer_function_what', formulaId: 'transfer_function_formula' },
  { id: 'control_system', aliases: ['control system', 'control systems'], whatId: 'control_system_what', formulaId: 'control_system_formula' },
  { id: 'signal', aliases: ['signal', 'signals'], whatId: 'signal_what' },
  { id: 'z_transform', aliases: ['z transform', 'z-transform', 'region of convergence', 'roc', 'unit circle stability'], whatId: 'z_transform_what', formulaId: 'z_transform_formula', unitId: 'unit_z_transform', useId: 'use_z_transform', whyId: 'why_z_transform' },
  { id: 'modulation', aliases: ['modulation', 'amplitude modulation', 'frequency modulation'], whatId: 'modulation_what', formulaId: 'modulation_formula', unitId: 'unit_modulation', useId: 'use_modulation', whyId: 'why_modulation' },
  { id: 'antenna', aliases: ['antenna', 'antennas'], whatId: 'antenna_what', formulaId: 'antenna_formula' },
  { id: 'decibel', aliases: ['decibel', 'db', 'dbm', 'power gain db', 'voltage gain db'], whatId: 'decibel_what', formulaId: 'decibel_formula', unitId: 'unit_decibel', useId: 'use_decibel', whyId: 'why_decibel' },
  { id: 'bandwidth', aliases: ['bandwidth'], whatId: 'bandwidth_what', formulaId: 'bandwidth_formula' },
  { id: 'phasor', aliases: ['phasor'], whatId: 'phasor_what' },
  { id: 'karnaugh_map', aliases: ['kmap', 'k map', 'karnaugh map', 'sop', 'pos', 'dont care', 'gray code'], whatId: 'karnaugh_map_what', formulaId: 'karnaugh_map_formula', unitId: 'unit_karnaugh_map', useId: 'use_karnaugh_map', whyId: 'why_karnaugh_map' },
  { id: 'binary', aliases: ['binary'], whatId: 'binary_what' },
  { id: 'color_code', aliases: ['color code', 'resistor color code', 'bbroygbvgw', 'resistor bands'], whatId: 'color_code_what', formulaId: 'color_code_formula', unitId: 'unit_color_code', useId: 'use_color_code', whyId: 'why_color_code' },
  { id: 'coulombs_law', aliases: ['coulomb law', 'coulombs law'], whatId: 'coulombs_law_what', formulaId: 'coulombs_law_formula' },
  { id: 'gauss_law', aliases: ['gauss law', 'gausss law'], whatId: 'gausss_law_what', formulaId: 'gausss_law_formula' },
  { id: 'ampere_law', aliases: ['ampere law', 'amperes law'], whatId: 'amperes_law_what', formulaId: 'amperes_law_formula' },
  { id: 'lenz_law', aliases: ['lenz law', 'lenzs law'], whatId: 'lenzs_law_what' },
  { id: 'lorentz_force', aliases: ['lorentz force'], whatId: 'lorentz_force_what', formulaId: 'lorentz_force_formula' },
  { id: 'maxwell', aliases: ['maxwell', 'maxwells equations', 'maxwell equations', 'faraday maxwell', 'ampere maxwell law', 'displacement current'], whatId: 'maxwells_equations_what', formulaId: 'maxwells_equations_formula', unitId: 'unit_maxwells_equations', useId: 'use_maxwells_equations', whyId: 'why_maxwells_equations' },
  { id: 'nodal', aliases: ['nodal', 'nodal analysis', 'node voltage method', 'supernode'], whatId: 'nodal_analysis_what', formulaId: 'nodal_analysis_formula', unitId: 'unit_nodal_analysis', useId: 'use_nodal_analysis', whyId: 'why_nodal_analysis' },
  { id: 'mesh', aliases: ['mesh', 'mesh analysis', 'mesh current method', 'loop analysis', 'supermesh'], whatId: 'mesh_analysis_what', formulaId: 'mesh_analysis_formula', unitId: 'unit_mesh_analysis', useId: 'use_mesh_analysis', whyId: 'why_mesh_analysis' },
  { id: 'clipper', aliases: ['clipper'], whatId: 'clipper_what' },
  { id: 'clamper', aliases: ['clamper'], whatId: 'clamper_what' },
  { id: 'biasing', aliases: ['biasing'], whatId: 'biasing_what' },
  { id: 'thyristor', aliases: ['thyristor'], whatId: 'thyristor_what' },
  { id: 'converter', aliases: ['converter', 'dc dc converter'], whatId: 'converter_what', formulaId: 'converter_formula' },
  { id: 'voltage_regulator', aliases: ['voltage regulator', 'regulator'], whatId: 'voltage_regulator_what' },
  { id: 'comparator', aliases: ['comparator'], whatId: 'comparator_what' },
  // --- Evergreen Master v2 Concepts (new + comparison anchors) ---
  { id: 'star_delta_transform', aliases: ['star delta', 'wye delta', 'y delta', 'delta to star', 'star to delta', 'delta wye'], whatId: 'star_delta_transform_what', formulaId: 'star_delta_transform_formula', unitId: 'unit_star_delta_transform', useId: 'use_star_delta_transform', whyId: 'why_star_delta_transform' },
  { id: 'star', aliases: ['star', 'wye', 'star connection'], whatId: 'star_delta_transform_what', formulaId: 'star_delta_transform_formula', unitId: 'unit_star_delta_transform', useId: 'use_star_delta_transform', whyId: 'why_star_delta_transform' },
  { id: 'delta', aliases: ['delta', 'delta connection'], whatId: 'star_delta_transform_what', formulaId: 'star_delta_transform_formula', unitId: 'unit_star_delta_transform', useId: 'use_star_delta_transform', whyId: 'why_star_delta_transform' },
  { id: 'passive_filters', aliases: ['passive filter', 'passive filters', 'band pass filter', 'notch filter', 'cutoff frequency', 'bpf'], whatId: 'passive_filters_what', formulaId: 'passive_filters_formula', unitId: 'unit_passive_filters', useId: 'use_passive_filters', whyId: 'why_passive_filters' },
  { id: 'lpf', aliases: ['lpf', 'low pass filter', 'low pass'], whatId: 'passive_filters_what', formulaId: 'passive_filters_formula', unitId: 'unit_passive_filters', useId: 'use_passive_filters', whyId: 'why_passive_filters' },
  { id: 'hpf', aliases: ['hpf', 'high pass filter', 'high pass'], whatId: 'passive_filters_what', formulaId: 'passive_filters_formula', unitId: 'unit_passive_filters', useId: 'use_passive_filters', whyId: 'why_passive_filters' },
  { id: 'bode_plot', aliases: ['bode plot', 'bode diagram', 'frequency response plot', 'decade slope', 'bode'], whatId: 'bode_plot_what', formulaId: 'bode_plot_formula', unitId: 'unit_bode_plot', useId: 'use_bode_plot', whyId: 'why_bode_plot' },
  { id: 'two_port_networks', aliases: ['two port network', 'two port networks', 'z parameters', 'y parameters', 'h parameters', 'abcd parameters', 'hybrid parameters', 'transmission parameters'], whatId: 'two_port_networks_what', formulaId: 'two_port_networks_formula', unitId: 'unit_two_port_networks', useId: 'use_two_port_networks', whyId: 'why_two_port_networks' },
  { id: 'rlc_damping', aliases: ['rlc damping', 'damping ratio', 'underdamped', 'overdamped', 'critically damped', 'natural frequency'], whatId: 'rlc_damping_what', formulaId: 'rlc_damping_formula', unitId: 'unit_rlc_damping', useId: 'use_rlc_damping', whyId: 'why_rlc_damping' },
  { id: 'quality_factor', aliases: ['quality factor', 'q factor', 'selectivity', 'resonant bandwidth'], whatId: 'quality_factor_what', formulaId: 'quality_factor_formula', unitId: 'unit_quality_factor', useId: 'use_quality_factor', whyId: 'why_quality_factor' },
  { id: 'semiconductor_doping', aliases: ['doping', 'semiconductor doping', 'majority carrier', 'minority carrier', 'depletion region'], whatId: 'semiconductor_doping_what', formulaId: 'semiconductor_doping_formula', unitId: 'unit_semiconductor_doping', useId: 'use_semiconductor_doping', whyId: 'why_semiconductor_doping' },
  { id: 'intrinsic', aliases: ['intrinsic', 'intrinsic semiconductor'], whatId: 'semiconductor_doping_what', formulaId: 'semiconductor_doping_formula', unitId: 'unit_semiconductor_doping', useId: 'use_semiconductor_doping', whyId: 'why_semiconductor_doping' },
  { id: 'extrinsic', aliases: ['extrinsic', 'extrinsic semiconductor'], whatId: 'semiconductor_doping_what', formulaId: 'semiconductor_doping_formula', unitId: 'unit_semiconductor_doping', useId: 'use_semiconductor_doping', whyId: 'why_semiconductor_doping' },
  { id: 'bjt_operating_regions', aliases: ['bjt regions', 'bjt operating regions', 'bjt active region', 'bjt saturation', 'bjt cutoff', 'q point', 'load line'], whatId: 'bjt_operating_regions_what', formulaId: 'bjt_operating_regions_formula', unitId: 'unit_bjt_operating_regions', useId: 'use_bjt_operating_regions', whyId: 'why_bjt_operating_regions' },
  { id: 'bjt_amplifier_configs', aliases: ['ce cb cc', 'bjt amplifier configurations'], whatId: 'bjt_amplifier_configs_what', formulaId: 'bjt_amplifier_configs_formula', unitId: 'unit_bjt_amplifier_configs', useId: 'use_bjt_amplifier_configs', whyId: 'why_bjt_amplifier_configs' },
  { id: 'bjt_ce', aliases: ['common emitter', 'common emitter amplifier', 'ce'], whatId: 'bjt_amplifier_configs_what', formulaId: 'bjt_amplifier_configs_formula', unitId: 'unit_bjt_amplifier_configs', useId: 'use_bjt_amplifier_configs', whyId: 'why_bjt_amplifier_configs' },
  { id: 'bjt_cb', aliases: ['common base', 'common base amplifier', 'cb'], whatId: 'bjt_amplifier_configs_what', formulaId: 'bjt_amplifier_configs_formula', unitId: 'unit_bjt_amplifier_configs', useId: 'use_bjt_amplifier_configs', whyId: 'why_bjt_amplifier_configs' },
  { id: 'bjt_cc', aliases: ['common collector', 'emitter follower', 'cc'], whatId: 'bjt_amplifier_configs_what', formulaId: 'bjt_amplifier_configs_formula', unitId: 'unit_bjt_amplifier_configs', useId: 'use_bjt_amplifier_configs', whyId: 'why_bjt_amplifier_configs' },
  { id: 'mosfet_operating_regions', aliases: ['mosfet regions', 'mosfet operating regions', 'mosfet triode', 'mosfet saturation', 'pinch off', 'channel length modulation'], whatId: 'mosfet_operating_regions_what', formulaId: 'mosfet_operating_regions_formula', unitId: 'unit_mosfet_operating_regions', useId: 'use_mosfet_operating_regions', whyId: 'why_mosfet_operating_regions' },
  { id: 'slew_rate_gbwp', aliases: ['slew rate', 'gbwp', 'gain bandwidth product', 'op amp bandwidth', 'full power bandwidth'], whatId: 'slew_rate_gbwp_what', formulaId: 'slew_rate_gbwp_formula', unitId: 'unit_slew_rate_gbwp', useId: 'use_slew_rate_gbwp', whyId: 'why_slew_rate_gbwp' },
  { id: 'barkhausen_oscillator', aliases: ['barkhausen criterion', 'barkhausen', 'wien bridge oscillator', 'crystal oscillator', 'positive feedback'], whatId: 'barkhausen_oscillator_what', formulaId: 'barkhausen_oscillator_formula', unitId: 'unit_barkhausen_oscillator', useId: 'use_barkhausen_oscillator', whyId: 'why_barkhausen_oscillator' },
  { id: 'schmitt_trigger', aliases: ['schmitt trigger', 'hysteresis', 'comparator hysteresis', 'upper threshold lower threshold'], whatId: 'schmitt_trigger_what', formulaId: 'schmitt_trigger_formula', unitId: 'unit_schmitt_trigger', useId: 'use_schmitt_trigger', whyId: 'why_schmitt_trigger' },
  { id: 'linear_regulator', aliases: ['ldo', 'ldo regulator', '7805', 'linear regulator', 'dropout voltage', 'switching regulator'], whatId: 'linear_vs_smps_regulator_what', formulaId: 'linear_vs_smps_regulator_formula', unitId: 'unit_linear_vs_smps_regulator', useId: 'use_linear_vs_smps_regulator', whyId: 'why_linear_vs_smps_regulator' },
  { id: 'buck_converter', aliases: ['buck converter', 'buck', 'step down converter', 'dc dc step down'], whatId: 'buck_converter_what', formulaId: 'buck_converter_formula', unitId: 'unit_buck_converter', useId: 'use_buck_converter', whyId: 'why_buck_converter' },
  { id: 'boost_converter', aliases: ['boost converter', 'boost', 'step up converter', 'buck boost converter', 'dc dc step up'], whatId: 'boost_converter_what', formulaId: 'boost_converter_formula', unitId: 'unit_boost_converter', useId: 'use_boost_converter', whyId: 'why_boost_converter' },
  { id: 'scr_triac_igbt', aliases: ['scr', 'triac', 'latching current', 'holding current'], whatId: 'scr_triac_igbt_what', formulaId: 'scr_triac_igbt_formula', unitId: 'unit_scr_triac_igbt', useId: 'use_scr_triac_igbt', whyId: 'why_scr_triac_igbt' },
  { id: 'igbt', aliases: ['igbt'], whatId: 'scr_triac_igbt_what', formulaId: 'scr_triac_igbt_formula', unitId: 'unit_scr_triac_igbt', useId: 'use_scr_triac_igbt', whyId: 'why_scr_triac_igbt' },
  { id: 'twos_complement', aliases: ['twos complement', '2s complement', 'binary hexadecimal', 'signed binary', 'bcd'], whatId: 'twos_complement_what', formulaId: 'twos_complement_formula', unitId: 'unit_twos_complement', useId: 'use_twos_complement', whyId: 'why_twos_complement' },
  { id: 'adders_half_full', aliases: ['half adder', 'full adder', 'ripple carry adder', 'carry lookahead'], whatId: 'adders_half_full_what', formulaId: 'adders_half_full_formula', unitId: 'unit_adders_half_full', useId: 'use_adders_half_full', whyId: 'why_adders_half_full' },
  { id: 'decoder_encoder', aliases: ['decoder', 'encoder', 'priority encoder', '3 to 8 decoder', '7 segment decoder'], whatId: 'decoder_encoder_what', formulaId: 'decoder_encoder_formula', unitId: 'unit_decoder_encoder', useId: 'use_decoder_encoder', whyId: 'why_decoder_encoder' },
  { id: 'counter_shift_register', aliases: ['counter', 'shift register', 'siso sipo piso pipo', '74hc595', 'mod counter'], whatId: 'counter_shift_register_what', formulaId: 'counter_shift_register_formula', unitId: 'unit_counter_shift_register', useId: 'use_counter_shift_register', whyId: 'why_counter_shift_register' },
  { id: 'sync_counter', aliases: ['synchronous counter', 'sync counter'], whatId: 'counter_shift_register_what', formulaId: 'counter_shift_register_formula', unitId: 'unit_counter_shift_register', useId: 'use_counter_shift_register', whyId: 'why_counter_shift_register' },
  { id: 'async_counter', aliases: ['asynchronous counter', 'async counter', 'ripple counter'], whatId: 'counter_shift_register_what', formulaId: 'counter_shift_register_formula', unitId: 'unit_counter_shift_register', useId: 'use_counter_shift_register', whyId: 'why_counter_shift_register' },
  { id: 'mealy_moore_fsm', aliases: ['fsm', 'finite state machine', 'state diagram'], whatId: 'mealy_moore_fsm_what', formulaId: 'mealy_moore_fsm_formula', unitId: 'unit_mealy_moore_fsm', useId: 'use_mealy_moore_fsm', whyId: 'why_mealy_moore_fsm' },
  { id: 'mealy', aliases: ['mealy', 'mealy machine'], whatId: 'mealy_moore_fsm_what', formulaId: 'mealy_moore_fsm_formula', unitId: 'unit_mealy_moore_fsm', useId: 'use_mealy_moore_fsm', whyId: 'why_mealy_moore_fsm' },
  { id: 'moore', aliases: ['moore', 'moore machine'], whatId: 'mealy_moore_fsm_what', formulaId: 'mealy_moore_fsm_formula', unitId: 'unit_mealy_moore_fsm', useId: 'use_mealy_moore_fsm', whyId: 'why_mealy_moore_fsm' },
  { id: 'setup_hold_time', aliases: ['setup time', 'hold time', 'metastability', 'clock skew', 'max clock frequency', 'static timing analysis'], whatId: 'setup_hold_time_what', formulaId: 'setup_hold_time_formula', unitId: 'unit_setup_hold_time', useId: 'use_setup_hold_time', whyId: 'why_setup_hold_time' },
  { id: 'lti_convolution', aliases: ['lti', 'lti system', 'convolution', 'impulse response', 'bibo stability', 'causality'], whatId: 'lti_convolution_what', formulaId: 'lti_convolution_formula', unitId: 'unit_lti_convolution', useId: 'use_lti_convolution', whyId: 'why_lti_convolution' },
  { id: 'fir', aliases: ['fir', 'fir filter', 'finite impulse response'], whatId: 'fir_iir_filters_what', formulaId: 'fir_iir_filters_formula', unitId: 'unit_fir_iir_filters', useId: 'use_fir_iir_filters', whyId: 'why_fir_iir_filters' },
  { id: 'iir', aliases: ['iir', 'iir filter', 'infinite impulse response'], whatId: 'fir_iir_filters_what', formulaId: 'fir_iir_filters_formula', unitId: 'unit_fir_iir_filters', useId: 'use_fir_iir_filters', whyId: 'why_fir_iir_filters' },
  { id: 'routh_hurwitz', aliases: ['routh hurwitz', 'routh array', 'routh stability', 'rhp poles', 'routh hurwitz criterion'], whatId: 'routh_hurwitz_what', formulaId: 'routh_hurwitz_formula', unitId: 'unit_routh_hurwitz', useId: 'use_routh_hurwitz', whyId: 'why_routh_hurwitz' },
  { id: 'root_locus', aliases: ['root locus', 'closed loop poles', 'evans root locus'], whatId: 'root_locus_what', formulaId: 'root_locus_formula', unitId: 'unit_root_locus', useId: 'use_root_locus', whyId: 'why_root_locus' },
  { id: 'gain_phase_margin', aliases: ['gain margin', 'phase margin', 'relative stability', 'gain crossover', 'phase crossover'], whatId: 'gain_phase_margin_what', formulaId: 'gain_phase_margin_formula', unitId: 'unit_gain_phase_margin', useId: 'use_gain_phase_margin', whyId: 'why_gain_phase_margin' },
  { id: 'transmission_line_vswr', aliases: ['transmission line', 'characteristic impedance', 'vswr', 'reflection coefficient', 'impedance matching', 'smith chart'], whatId: 'transmission_line_vswr_what', formulaId: 'transmission_line_vswr_formula', unitId: 'unit_transmission_line_vswr', useId: 'use_transmission_line_vswr', whyId: 'why_transmission_line_vswr' },
  { id: 'shannon_hartley', aliases: ['shannon capacity', 'shannon hartley', 'shannon hartley theorem', 'channel capacity', 'shannon limit'], whatId: 'shannon_hartley_what', formulaId: 'shannon_hartley_formula', unitId: 'unit_shannon_hartley', useId: 'use_shannon_hartley', whyId: 'why_shannon_hartley' },
  { id: 'digital_modulation_schemes', aliases: ['ask fsk psk', 'qpsk', 'qam', 'ofdm', 'constellation diagram'], whatId: 'digital_modulation_schemes_what', formulaId: 'digital_modulation_schemes_formula', unitId: 'unit_digital_modulation_schemes', useId: 'use_digital_modulation_schemes', whyId: 'why_digital_modulation_schemes' },
  { id: 'digital_mod', aliases: ['digital modulation'], whatId: 'digital_modulation_schemes_what', formulaId: 'digital_modulation_schemes_formula', unitId: 'unit_digital_modulation_schemes', useId: 'use_digital_modulation_schemes', whyId: 'why_digital_modulation_schemes' },
  { id: 'analog_mod', aliases: ['analog modulation'], whatId: 'modulation_what', formulaId: 'modulation_formula', unitId: 'unit_modulation', useId: 'use_modulation', whyId: 'why_modulation' },
  { id: 'transformer_losses_tests', aliases: ['transformer loss', 'transformer losses', 'hysteresis loss', 'eddy current loss', 'oc sc test'], whatId: 'transformer_losses_tests_what', formulaId: 'transformer_losses_tests_formula', unitId: 'unit_transformer_losses_tests', useId: 'use_transformer_losses_tests', whyId: 'why_transformer_losses_tests' },
  { id: 'core_loss', aliases: ['core loss', 'iron loss'], whatId: 'transformer_losses_tests_what', formulaId: 'transformer_losses_tests_formula', unitId: 'unit_transformer_losses_tests', useId: 'use_transformer_losses_tests', whyId: 'why_transformer_losses_tests' },
  { id: 'copper_loss', aliases: ['copper loss'], whatId: 'transformer_losses_tests_what', formulaId: 'transformer_losses_tests_formula', unitId: 'unit_transformer_losses_tests', useId: 'use_transformer_losses_tests', whyId: 'why_transformer_losses_tests' },
  { id: 'oc_test', aliases: ['open circuit test', 'oc test'], whatId: 'transformer_losses_tests_what', formulaId: 'transformer_losses_tests_formula', unitId: 'unit_transformer_losses_tests', useId: 'use_transformer_losses_tests', whyId: 'why_transformer_losses_tests' },
  { id: 'sc_test', aliases: ['short circuit test', 'sc test'], whatId: 'transformer_losses_tests_what', formulaId: 'transformer_losses_tests_formula', unitId: 'unit_transformer_losses_tests', useId: 'use_transformer_losses_tests', whyId: 'why_transformer_losses_tests' },
  { id: 'per_unit_system', aliases: ['per unit', 'per unit system', 'pu system', 'base impedance'], whatId: 'per_unit_system_what', formulaId: 'per_unit_system_formula', unitId: 'unit_per_unit_system', useId: 'use_per_unit_system', whyId: 'why_per_unit_system' },
  { id: 'mcb', aliases: ['mcb'], whatId: 'power_protection_earthing_what', formulaId: 'power_protection_earthing_formula', unitId: 'unit_power_protection_earthing', useId: 'use_power_protection_earthing', whyId: 'why_power_protection_earthing' },
  { id: 'mccb', aliases: ['mccb'], whatId: 'power_protection_earthing_what', formulaId: 'power_protection_earthing_formula', unitId: 'unit_power_protection_earthing', useId: 'use_power_protection_earthing', whyId: 'why_power_protection_earthing' },
  { id: 'rccb', aliases: ['rccb', 'elcb'], whatId: 'power_protection_earthing_what', formulaId: 'power_protection_earthing_formula', unitId: 'unit_power_protection_earthing', useId: 'use_power_protection_earthing', whyId: 'why_power_protection_earthing' },
  { id: 'neutral', aliases: ['neutral', 'neutral wire'], whatId: 'diff_earthing_neutral' },
  { id: 'interrupts_dma_can', aliases: ['interrupt', 'interrupts', 'isr', 'dma', 'direct memory access', 'can bus', 'polling vs interrupt', 'watchdog timer'], whatId: 'interrupts_dma_can_what', formulaId: 'interrupts_dma_can_formula', unitId: 'unit_interrupts_dma_can', useId: 'use_interrupts_dma_can', whyId: 'why_interrupts_dma_can' },
  { id: 'h_bridge_flyback_decoupling', aliases: ['h bridge', 'l298n', 'tb6612', 'flyback diode', 'freewheeling diode'], whatId: 'h_bridge_flyback_decoupling_what', formulaId: 'h_bridge_flyback_decoupling_formula', unitId: 'unit_h_bridge_flyback_decoupling', useId: 'use_h_bridge_flyback_decoupling', whyId: 'why_h_bridge_flyback_decoupling' },
  { id: 'physical_constants_si_prefixes', aliases: ['physical constants', 'electron charge', 'permittivity', 'permeability', 'boltzmann constant', 'thermal voltage', 'si prefixes', 'pico nano micro milli kilo mega giga'], whatId: 'physical_constants_si_prefixes_what', formulaId: 'physical_constants_si_prefixes_formula', unitId: 'unit_physical_constants_si_prefixes', useId: 'use_physical_constants_si_prefixes', whyId: 'why_physical_constants_si_prefixes' },
  { id: 'bldc_motor', aliases: ['bldc', 'bldc motor', 'brushless dc'] },
  { id: 'fpga', aliases: ['fpga'] },
  { id: 'asic', aliases: ['asic'] },
  { id: 'single_phase', aliases: ['single phase', '1 phase'] }
];

const CONCEPT_BY_ID = new Map<string, ConceptDef>();
const SINGLE_ALIAS_INDEX = new Map<string, string>(); // alias -> conceptId
const MULTI_ALIAS_LIST: Array<{ tokens: string[]; conceptId: string }> = [];

for (const c of CONCEPTS) {
  CONCEPT_BY_ID.set(c.id, c);
  for (const a of c.aliases) {
    const toks = a.toLowerCase().split(/\s+/).filter(Boolean);
    if (toks.length === 1) {
      if (!SINGLE_ALIAS_INDEX.has(toks[0])) SINGLE_ALIAS_INDEX.set(toks[0], c.id);
    } else if (toks.length > 1) {
      MULTI_ALIAS_LIST.push({ tokens: toks, conceptId: c.id });
    }
  }
}
MULTI_ALIAS_LIST.sort((a, b) => b.tokens.length - a.tokens.length);

// Pairs -> comparison entry ID in tipoli_eee_database.json (order-independent)
const PAIR_DIFF_MAP = new Map<string, string>();
function registerPair(a: string, b: string, entryId: string): void {
  const key = [a, b].sort().join('|');
  PAIR_DIFF_MAP.set(key, entryId);
}
registerPair('bjt', 'mosfet', 'diff_0');
registerPair('analog', 'digital', 'diff_1');
registerPair('analog', 'logic_gate', 'diff_1');
registerPair('microcontroller', 'microprocessor', 'diff_2');
registerPair('flip_flop', 'latch', 'diff_3');
registerPair('am', 'fm', 'diff_4');
registerPair('npn', 'pnp', 'diff_5');
registerPair('thevenin', 'norton', 'diff_8');
registerPair('generator', 'motor', 'diff_9');
registerPair('conductor', 'insulator', 'diff_10');
registerPair('diode', 'zener', 'diff_11');
registerPair('step_down', 'step_up', 'diff_12');
registerPair('full_wave', 'half_wave', 'diff_13');
registerPair('cse', 'eee', 'eee_vs_cse');
registerPair('electrical', 'electronic', 'electrical_vs_electronic');
registerPair('kcl', 'kvl', 'diff_kcl_kvl');
registerPair('capacitor', 'inductor', 'diff_capacitor_inductor');
registerPair('germanium', 'silicon', 'diff_silicon_germanium');
registerPair('ac', 'dc', 'diff_ac_dc');
registerPair('parallel', 'series', 'diff_series_parallel');
registerPair('current', 'voltage', 'diff_voltage_current');
registerPair('impedance', 'resistance', 'diff_resistor_impedance');
registerPair('active_power', 'reactive_power', 'diff_active_reactive_power');
registerPair('n_type', 'p_type', 'diff_p_n_type');
registerPair('forward_bias', 'reverse_bias', 'diff_forward_reverse_bias');
registerPair('bjt', 'jfet', 'diff_bjt_jfet');
registerPair('nmos', 'pmos', 'diff_nmos_pmos');
registerPair('open_circuit', 'short_circuit', 'diff_open_short_circuit');
registerPair('peak', 'rms', 'diff_rms_peak');
registerPair('induction_motor', 'synchronous_motor', 'diff_synchronous_induction_motor');
registerPair('circuit_breaker', 'fuse', 'diff_fuse_circuit_breaker');
registerPair('adc', 'dac', 'diff_adc_dac');
registerPair('closed_loop', 'open_loop', 'diff_open_closed_loop');
registerPair('inverting_opamp', 'noninverting_opamp', 'diff_inverting_noninverting_opamp');
registerPair('i2c', 'spi', 'diff_uart_spi_i2c');
registerPair('uart', 'spi', 'diff_uart_spi_i2c');
registerPair('uart', 'i2c', 'diff_uart_spi_i2c');
registerPair('combinational', 'sequential', 'diff_7');
registerPair('active', 'passive', 'diff_6');
registerPair('ram', 'rom', 'diff_ram_rom');
// --- Evergreen Master v2 Comparisons (20 new pairs + 3/4-way groups) ---
registerPair('mesh', 'nodal', 'diff_mesh_nodal');
registerPair('star', 'delta', 'diff_star_delta');
registerPair('lpf', 'hpf', 'diff_lpf_hpf');
registerPair('fir', 'iir', 'diff_fir_iir');
registerPair('mealy', 'moore', 'diff_mealy_moore');
registerPair('linear_regulator', 'smps', 'diff_linear_smps');
registerPair('linear_regulator', 'buck_converter', 'diff_linear_smps');
registerPair('bjt_ce', 'bjt_cb', 'diff_bjt_ce_cb_cc');
registerPair('bjt_ce', 'bjt_cc', 'diff_bjt_ce_cb_cc');
registerPair('bjt_cb', 'bjt_cc', 'diff_bjt_ce_cb_cc');
registerPair('stepper_motor', 'servo_motor', 'diff_stepper_servo_bldc');
registerPair('servo_motor', 'bldc_motor', 'diff_stepper_servo_bldc');
registerPair('stepper_motor', 'bldc_motor', 'diff_stepper_servo_bldc');
registerPair('dc_motor', 'bldc_motor', 'diff_stepper_servo_bldc');
registerPair('arduino', 'esp32', 'diff_arduino_esp32_stm32_rpi');
registerPair('esp32', 'stm32', 'diff_arduino_esp32_stm32_rpi');
registerPair('arduino', 'stm32', 'diff_arduino_esp32_stm32_rpi');
registerPair('arduino', 'raspberry_pi', 'diff_arduino_esp32_stm32_rpi');
registerPair('esp32', 'raspberry_pi', 'diff_arduino_esp32_stm32_rpi');
registerPair('stm32', 'raspberry_pi', 'diff_arduino_esp32_stm32_rpi');
registerPair('mcb', 'mccb', 'diff_mcb_mccb_rccb');
registerPair('mcb', 'rccb', 'diff_mcb_mccb_rccb');
registerPair('mccb', 'rccb', 'diff_mcb_mccb_rccb');
registerPair('ground', 'neutral', 'diff_earthing_neutral');
registerPair('oc_test', 'sc_test', 'diff_oc_sc_transformer_test');
registerPair('igbt', 'mosfet', 'diff_igbt_mosfet');
registerPair('fpga', 'asic', 'diff_fpga_asic_mcu');
registerPair('fpga', 'microcontroller', 'diff_fpga_asic_mcu');
registerPair('asic', 'microcontroller', 'diff_fpga_asic_mcu');
registerPair('intrinsic', 'extrinsic', 'diff_intrinsic_extrinsic');
registerPair('sync_counter', 'async_counter', 'diff_sync_async_counter');
registerPair('fourier', 'laplace', 'diff_fourier_laplace_z');
registerPair('laplace', 'z_transform', 'diff_fourier_laplace_z');
registerPair('fourier', 'z_transform', 'diff_fourier_laplace_z');
registerPair('core_loss', 'copper_loss', 'diff_core_copper_loss');
registerPair('single_phase', 'three_phase', 'diff_single_three_phase');
registerPair('analog_mod', 'digital_mod', 'diff_analog_digital_mod');

const MULTI_DIFF_MAP: Readonly<Record<string, string>> = {
  'i2c|spi|uart': 'diff_uart_spi_i2c',
  'bjt_cb|bjt_cc|bjt_ce': 'diff_bjt_ce_cb_cc',
  'bldc_motor|servo_motor|stepper_motor': 'diff_stepper_servo_bldc',
  'arduino|esp32|stm32': 'diff_arduino_esp32_stm32_rpi',
  'arduino|esp32|raspberry_pi': 'diff_arduino_esp32_stm32_rpi',
  'arduino|raspberry_pi|stm32': 'diff_arduino_esp32_stm32_rpi',
  'esp32|raspberry_pi|stm32': 'diff_arduino_esp32_stm32_rpi',
  'arduino|esp32|raspberry_pi|stm32': 'diff_arduino_esp32_stm32_rpi',
  'mcb|mccb|rccb': 'diff_mcb_mccb_rccb',
  'asic|fpga|microcontroller': 'diff_fpga_asic_mcu',
  'fourier|laplace|z_transform': 'diff_fourier_laplace_z'
};

// --- Coverage Rule: Forbidden / Leftover words that MUST force pass-through ---
const BLOCK_WORDS: ReadonlySet<string> = new Set([
  'calculate', 'calc', 'compute', 'solve', 'find', 'derive', 'prove', 'sketch', 'draw', 'design',
  'write', 'likhe', 'likho', 'report', 'assignment', 'homework', 'essay', 'code', 'program',
  'explode', 'exploded', 'burn', 'burned', 'burnt', 'fried', 'broken', 'smoke', 'smoked', 'nosto',
  'harder', 'easier', 'better', 'worse', 'tougher', 'recommend', 'suggest', 'should', 'best',
  'compare',
  'my', 'amar', 'mine', 'our', 'amader',
  'parallel', // only allowed when paired with series or as its own concept
  'across', 'through', 'resistors', 'ohm', // carefully handled below
  'today', 'tomorrow', 'yesterday', 'ajke', 'kalke', 'email', 'password'
]);

const HARD_PASS_RE =
  /\b(calculate|calc|compute|solve|derive|prove|write\s+(?:a|my|the)|likhe\s+dao|report\s+ta|lab\s+report|assignment|explode|exploded|burnt?|smok(?:e|ed|ing)|fried|harder|easier|tougher|my\s+circuit|amar\s+circuit|my\s+capacitor|amar\s+capacitor)\b/i;

// Function/filler words ignored when checking coverage
const STOP_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'do', 'does', 'did', 'can', 'could', 'will', 'would', 'shall', 'should',
  'may', 'might', 'must', 'have', 'has', 'had', 'to', 'of', 'in', 'on',
  'at', 'by', 'for', 'from', 'with', 'about', 'into', 'over', 'after', 'before', 'than',
  'it', 'its', 'this', 'that', 'these', 'those', 'i', 'me', 'we', 'you', 'your',
  'and', 'or', 'but', 'if', 'as', 'so', 'all', 'some', 'any', 'very', 'much', 'many',
  'more', 'most', 'used', 'stand', 'stands', 'mean', 'means', 'meaning', 'define',
  'definition', 'explain', 'tell', 'give', 'show', 'know', 'need', 'want', 'please',
  'easy', 'simple', 'simply', 'job', 'rc', 'rl', 'r', 'vs', 'versus',
  'what', 'when', 'where', 'which', 'who', 'why', 'how',
  'ki', 'koy', 'alada', 'er', 'e', 'te', 'ke', 'ar', 'ebong', 'ba', 'ta', 'ti', 'to', 'na', 'ni',
  'asole', 'bolte', 'ektu', 'bolo', 'bolen', 'dao', 'den', 'bujhao', 'bujhay', 'koto', 'kobe',
  'kokhon', 'kothay', 'kivabe', 'keno', 'ache', 'nai', 'nei', 'hoy', 'hobe', 'kora',
  'korte', 'kore', 'niye', 'lagbe', 'tage', 'dite', 'nite', 'pawa', 'pawar', 'theke',
  'bachte', 'moddhe', 'jonno', 'shomporke', 'somporke', 'dutai', 'duita', 'duiti',
  'duto', 'ei', 'oi', 'eta', 'oita', 'tar', 'er', 'amake', 'tumi', 'apni', 'bhai',
  'vai', 'bro', 'apu', 'sir', 'important', 'basic', 'all', 'list', 'full', 'form',
  'short', 'brief', 'formula', 'formulas', 'equation', 'equations', 'sutro', 'unit',
  'units', 'ekok', 'difference', 'different', 'tofat', 'parthokko', 'use', 'uses',
  'used', 'work', 'works', 'kaj', 'course', 'courses', 'class', 'credit', 'credits',
  'cr', 'prereq', 'prerequisite', 'prerequisites', 'lab', 'labs', 'semester', 'sem',
  'take', 'before', 'total', 'nsu', 'at', 'in', 'department', 'dept', 'office',
  'policy', 'rule', 'rules', 'niyom', 'grading', 'grade', 'grades', 'cgpa', 'gpa',
  'probation', 'drop', 'waiver', 'scholarship', 'capstone', 'tuition', 'fee', 'fees',
  'payment', 'pay', 'dewar', 'last', 'date', 'deadline', 'timing', 'start', 'when',
  '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th',
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth',
  'tenth', 'eleventh', 'twelfth', 'ditio', 'tritio', 'protom', 'prothom', 'circuit', 'circuits',
  'unlock', 'unlocks', 'after', 'next', 'comes', 'come', 'follow', 'follows', 'then', 'por', 'porer',
  'which', 'kon', 'have', 'has', 'naki', 'details', 'detail', 'more', 'info', 'aro', 'bistarito', 'theory', 'paired', 'linked', 'for', 'required', 'require',
  'sathe', 'component', 'components', 'motors', 'amplifier', 'rectifier',
  'filter', 'filters', 'mode', 'theorem', 'condition', 'system', 'systems',
  'value', 'room', 'temperature', 'connection', 'test', 'between', 'conversion',
  'relation', 'criterion'
]);

function extractOrdinalSemester(norm: string): number | null {
  const m = norm.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+sem(?:ester)?\b/);
  if (m) {
    const n = Number(m[1]);
    return n >= 1 && n <= 12 ? n : null;
  }
  const m2 = norm.match(/\bsem(?:ester)?\s+(\d{1,2})\b/);
  if (m2) {
    const n = Number(m2[1]);
    return n >= 1 && n <= 12 ? n : null;
  }
  const words: Record<string, number> = {
    first: 1, prothom: 1, second: 2, third: 3, fourth: 4, fifth: 5,
    sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12
  };
  for (const [w, n] of Object.entries(words)) {
    if (new RegExp(`\\b${w}\\s+sem(?:ester)?\\b`).test(norm)) return n;
  }
  return null;
}

function matchConceptsInTokens(tokens: string[]): { conceptIds: string[]; consumed: Set<number> } {
  const consumed = new Set<number>();
  const conceptIds: string[] = [];
  const pushUnique = (id: string) => {
    if (!conceptIds.includes(id)) conceptIds.push(id);
  };

  // 1. Multi-word aliases longest-first
  for (const item of MULTI_ALIAS_LIST) {
    const len = item.tokens.length;
    for (let i = 0; i <= tokens.length - len; i++) {
      let skip = false;
      for (let k = 0; k < len; k++) {
        if (consumed.has(i + k)) { skip = true; break; }
      }
      if (skip) continue;
      let ok = true;
      for (let k = 0; k < len; k++) {
        if (tokens[i + k] !== item.tokens[k]) { ok = false; break; }
      }
      if (ok) {
        pushUnique(item.conceptId);
        for (let k = 0; k < len; k++) consumed.add(i + k);
      }
    }
  }

  // 2. Single-word exact aliases
  for (let i = 0; i < tokens.length; i++) {
    if (consumed.has(i)) continue;
    const tok = tokens[i];
    const hit = SINGLE_ALIAS_INDEX.get(tok);
    if (hit) {
      pushUnique(hit);
      consumed.add(i);
    }
  }

  // 3. Typo-tolerant single-word aliases (1 typo for 5+ chars, 2 for 9+ chars, never digits/codes)
  for (let i = 0; i < tokens.length; i++) {
    if (consumed.has(i)) continue;
    const tok = tokens[i];
    const maxD = allowedTypos(tok);
    if (maxD === 0 || STOP_WORDS.has(tok) || BLOCK_WORDS.has(tok)) continue;

    let bestId: string | null = null;
    let bestDist = maxD + 1;
    let ambiguous = false;
    for (const [alias, cId] of SINGLE_ALIAS_INDEX.entries()) {
      if (alias.length < 4 || /\d/.test(alias)) continue;
      const d = editDistanceWithin(tok, alias, maxD);
      if (d <= maxD) {
        if (d < bestDist) {
          bestDist = d;
          bestId = cId;
          ambiguous = false;
        } else if (d === bestDist && bestId !== cId) {
          ambiguous = true;
        }
      }
    }
    if (bestId && !ambiguous) {
      pushUnique(bestId);
      consumed.add(i);
    }
  }

  return { conceptIds, consumed };
}

function detectIntentFromText(norm: string, tokens: string[]): IntentType | null {
  const has = (re: RegExp) => re.test(norm);

  // Course / NSU intents first
  if (has(/\b(probation)\b/)) return 'probation';
  if (has(/\b(grading\s+policy|grading\s+scale|grade\s+scale|gpa\s+scale)\b/) || (has(/\bgrading\b/) && has(/\b(policy|rule|scale|ki)\b/))) return 'grading_policy';
  if (has(/\b(waiver|scholarship)\b/)) return 'waiver';
  if (has(/\b(capstone|499a|499b|fyp)\b/) && has(/\b(when|kokhon|kobe|time|timing|take|nite|start|shuru|credit|eligible)\b/)) return 'capstone_timing';
  if (has(/\b(drop)\b/) && has(/\b(course|class|how|kivabe|deadline|date|when|kobe|w|policy|rule)\b/)) return 'drop';
  if (has(/\b(office|location|room|contact|address)\b/) && has(/\b(eee|ece|department|dept|kothay|where)\b/)) return 'office_contact';
  if (has(/\b(tuition|payment|pay)\b/) && has(/\b(last\s+date|deadline|due|kobe|when|dewar)\b/)) return 'deadline';
  if (has(/\b(credits?|cr)\b/) && has(/\b(bs\s*eee|bseee|total|degree|graduation|graduate)\b/) && has(/\b(nsu|how\s+many|koto|total|degree)\b/)) return 'total_degree_credits';
  if (extractOrdinalSemester(norm) !== null && has(/\b(course|courses|take|should|nite|subject|subjects|which|kon|ki)\b/)) return 'semester_courses';

  // EEE concept intents
  if (has(/\b(difference|different|tofat|parthokko|distinguish|vs|versus)\b/)) return 'difference';
  if (has(/\b(formula|formulas|equation|equations|sutro)\b/)) return 'formula';
  if (/\b(unit|units|ekok|si\s+unit)\b/.test(norm.replace(/\bper\s+unit\b/g, ' '))) return 'unit';
  if (has(/\b(use|uses|used\s+for|application|applications|purpose|job|diye\s+ki)\b/)) return 'use';
  if (has(/\b(why|keno)\b/)) return 'why';
  if (has(/\b(lab|labs)\b/)) return 'course_lab';
  if (has(/\b(prereq|prerequisite|prerequisites)\b/)) return 'course_prereq';
  if (has(/\b(credit|credits|cr)\b/)) return 'course_credits';
  if (has(/\b(what\s+is|what\s+are|what\s+does|stands?\s+for|full\s+form|meaning|mean|define|definition|explain|bujhao|bujhay|tell\s+me\s+about)\b/) || tokens.includes('ki')) return 'define';

  return null;
}

function formatDiscrepancyNote(course: CourseRecord, fields: Array<'credits' | 'prereq' | 'lab' | 'all'>, lang: 'en' | 'bn'): string {
  const cKey = canonicalCode(course.code);
  const heldWarn = HELD_CONFLICT_WARNINGS[cKey];
  if (heldWarn) {
    return `\n${lang === 'bn' ? heldWarn.bn : heldWarn.en}`;
  }
  const disc = course.pdfWebDiscrepancy;
  if (!disc) return '';
  const discLower = disc.toLowerCase();
  const matchesField =
    fields.includes('all') ||
    (fields.includes('credits') && /\bcredit|cr\b/.test(discLower)) ||
    (fields.includes('prereq') && /\bprereq|prerequisite/.test(discLower)) ||
    (fields.includes('lab') && /\blab\b/.test(discLower));
  if (!matchesField) return '';
  return lang === 'bn'
    ? `\nNote: Official PDF ar website e ${course.code} er tottho ektu alada ache — doya kore department (ECE) er sathe confirm kore nin.`
    : `\nNote: Official PDF and website differ slightly for ${course.code} — please confirm with the department (ECE).`;
}

function formatPrereqList(course: CourseRecord): string {
  if (course.prerequisites && course.prerequisites.length > 0) {
    return course.prerequisites
      .map((group) => group.length > 1 ? `(${group.join(' or ')})` : group[0])
      .join(' and ');
  }
  return course.prerequisiteRule && course.prerequisiteRule !== 'None' ? course.prerequisiteRule : 'none listed';
}

function renderCourseAnswer(course: CourseRecord, intent: IntentType, lang: 'en' | 'bn'): string {
  const title = course.title;
  const sem = course.semester ? `Semester ${course.semester}` : 'Elective / Unscheduled';
  const prereqStr = formatPrereqList(course);
  const coreqStr = course.corequisites.length > 0 ? course.corequisites.join(', ') : '';

  if (intent === 'course_credits') {
    const base = lang === 'bn'
      ? `${course.code} (${title}) ${course.credits} credit er course.`
      : `${course.code} (${title}) is ${course.credits} credit(s).`;
    return base + formatDiscrepancyNote(course, ['credits'], lang);
  }

  if (intent === 'course_prereq') {
    let base: string;
    if (prereqStr === 'none listed') {
      base = lang === 'bn'
        ? `${course.code} (${title}) er kono prerequisite deya nei.`
        : `${course.code} (${title}) has no listed prerequisite.`;
    } else {
      base = lang === 'bn'
        ? `${course.code} (${title}) neyar age lagbe: ${prereqStr}.`
        : `Before taking ${course.code} (${title}), you need: ${prereqStr}.`;
    }
    return base + formatDiscrepancyNote(course, ['prereq'], lang);
  }

  if (intent === 'course_lab') {
    let base: string;
    if (course.lab === 'yes') {
      const theory = THEORY_FOR_LAB.get(canonicalCode(course.code)) || [];
      if (theory.length > 0) {
        const tStr = theory.map((t) => `${t.code} (${t.title})`).join(', ');
        base = lang === 'bn'
          ? `Hya, ${course.code} (${title}) ekta lab course — linked theory course: ${tStr}.`
          : `Yes, ${course.code} (${title}) is a lab course paired with theory course: ${tStr}.`;
      } else {
        base = lang === 'bn'
          ? `Hya, ${course.code} (${title}) ekta lab course.`
          : `Yes, ${course.code} (${title}) is a lab course.`;
      }
    } else if (coreqStr) {
      base = lang === 'bn'
        ? `${course.code} (${title}) theory course, tobe sathe alada lab corequisite ache: ${coreqStr}.`
        : `${course.code} (${title}) is a theory course, and it has a paired lab corequisite: ${coreqStr}.`;
    } else {
      base = lang === 'bn'
        ? `Na, ${course.code} (${title}) er sathe kono alada lab course nei.`
        : `No, ${course.code} (${title}) does not have a listed lab course.`;
    }
    return base + formatDiscrepancyNote(course, ['lab'], lang);
  }

  if (intent === 'course_unlocks') {
    const unlocks = UNLOCKS_BY_CODE.get(canonicalCode(course.code)) || [];
    if (unlocks.length === 0) {
      return lang === 'bn'
        ? `${course.code} (${title}) amader NSUEEE Course Map e onno kono course er direct prerequisite hishebe list kora nei.`
        : `${course.code} (${title}) is not listed as a direct prerequisite for another course in the NSUEEE Course Map.`;
    }
    const list = unlocks.slice(0, 12).map((u) => `- ${u.code}: ${u.title}`).join('\n');
    const extra = unlocks.length > 12 ? `\n(+${unlocks.length - 12} more on /courses/)` : '';
    return (lang === 'bn'
      ? `${course.code} (${title}) complete korle ei course gulo unlock hoy (${unlocks.length} ti):\n${list}${extra}`
      : `${course.code} (${title}) is a prerequisite for ${unlocks.length} course(s):\n${list}${extra}`) + formatDiscrepancyNote(course, ['all'], lang);
  }

  if (intent === 'course_semester') {
    return (lang === 'bn'
      ? `${course.code} (${title}) সাধারণত ${sem} e deya hoy (${course.credits} credit, ${course.category}).`
      : `${course.code} (${title}) is listed in ${sem} (${course.credits} credit(s), ${course.category}).`)
      .replace('সাধারণত', 'normally') + formatDiscrepancyNote(course, ['all'], lang);
  }

  // Default course_info
  const lines = [
    `${course.code}: ${title}`,
    `${course.credits} credit(s) | ${course.category} | ${sem}`,
    `Prerequisite: ${prereqStr}`
  ];
  if (coreqStr) {
    lines.push(lang === 'bn' ? `Corequisite (lab/sathe): ${coreqStr}` : `Corequisite: ${coreqStr}`);
  }
  return lines.join('\n') + formatDiscrepancyNote(course, ['all'], lang);
}

const LAB_KEYWORD_MAP: Array<[RegExp, string]> = [
  [/\belectrical\s+circuits?\b/i, 'electrical-circuits'],
  [/\belectronics?\b/i, 'electronics'],
  [/\belectrical\s+machines?\b|\bmachines?\b/i, 'electrical-machines'],
  [/\bpower\s+electronics?\b/i, 'power-electronics'],
  [/\btransmission\b|\bdistribution\b/i, 'transmission-distribution'],
  [/\bcontrol(?:\s+systems?)?\b/i, 'control-systems'],
  [/\bsignals?\b|\bcomms?\b|\bcommunication\b/i, 'signals-comms'],
  [/\bfiber\b|\boptic\b/i, 'fiber-optic'],
  [/\bvlsi\b|\bverilog\b/i, 'vlsi-verilog'],
  [/\b(?:is|ml|intelligent\s+systems?|machine\s+learning)\b/i, 'is-ml-lab'],
  [/\bdatabase\b/i, 'database-lab'],
  [/\bsoftware(?:\s+eng(?:ineering)?)?\b/i, 'software-eng-lab'],
  [/\bweb\b/i, 'web-lab'],
  [/\bcomputer\b/i, 'computer-lab']
];

function findLabByText(norm: string): LabRecord | null {
  if (!/\b(lab|labs|laboratory)\b/i.test(norm)) return null;
  for (const [re, labId] of LAB_KEYWORD_MAP) {
    if (re.test(norm)) {
      return LABS.find((l) => l.id === labId) ?? null;
    }
  }
  return null;
}

function renderLabAnswer(lab: LabRecord, detailMode: boolean = false): string {
  const itemLines = (lab.sections || []).flatMap((s) => s.items || []).slice(0, detailMode ? 12 : 6).map((i) => `- ${i}`);
  const hi = lab.highlights?.length ? `Highlights: ${lab.highlights.join(', ')}` : '';
  return [`${lab.name}: ${lab.summary}`, hi, ...itemLines].filter(Boolean).join('\n');
}

function getLastEntityFromHistory(
  history: ChatHistoryTurn[]
): { kind: 'course'; code: string } | { kind: 'concept'; id: string } | { kind: 'lab'; id: string } | null {
  // Check most recent user turn first for concepts/acronyms so model reply words (like "DC")
  // never shadow the specific concept the user asked about (like "buck converter" or "FIR filter").
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (!turn || !turn.text || turn.role !== 'user') continue;
    const hq = analyzeQuery(turn.text);
    if (hq.courseCodes.length > 0) {
      const code = canonicalCode(hq.courseCodes[0]);
      if (COURSE_BY_CODE.has(code)) return { kind: 'course', code };
    }
    const lab = findLabByText(hq.normalized);
    if (lab) return { kind: 'lab', id: lab.id };
    const { conceptIds } = matchConceptsInTokens(hq.tokens);
    if (conceptIds.length > 0) {
      return { kind: 'concept', id: conceptIds[0] };
    }
    for (const tok of hq.tokens) {
      const mapped = ACRONYM_TO_CONCEPT[tok];
      if (mapped && CONCEPT_BY_ID.has(mapped)) {
        return { kind: 'concept', id: mapped };
      }
    }
  }
  // Fallback: scan model turns in reverse (covers context seeded only with model text).
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (!turn || !turn.text || turn.role !== 'model') continue;
    const hq = analyzeQuery(turn.text);
    if (hq.courseCodes.length > 0) {
      const code = canonicalCode(hq.courseCodes[0]);
      if (COURSE_BY_CODE.has(code)) return { kind: 'course', code };
    }
    const lab = findLabByText(hq.normalized);
    if (lab) return { kind: 'lab', id: lab.id };
    const { conceptIds } = matchConceptsInTokens(hq.tokens);
    if (conceptIds.length > 0) {
      return { kind: 'concept', id: conceptIds[0] };
    }
    for (const tok of hq.tokens) {
      const mapped = ACRONYM_TO_CONCEPT[tok];
      if (mapped && CONCEPT_BY_ID.has(mapped)) {
        return { kind: 'concept', id: mapped };
      }
    }
  }
  return null;
}

// --- Scenario follow-up routing for evergreen NSU/BD presets (always usedHistory: true -> cacheable: false) ---
interface EvergreenFollowUpRule {
  historyRe: RegExp;
  triggersRe: RegExp;
  targetPresetId: string;
  label: string;
}

const EVERGREEN_FOLLOWUP_RULES: ReadonlyArray<EvergreenFollowUpRule> = [
  // Curriculum -> trails / capstone
  {
    historyRe: /\b(?:130\s*credit|135\s*credit|credit\s*breakdown|bs[\s-]*eee.*credit|total.*credit|university\s+core)\b/i,
    triggersRe: /\b(?:trails?|elective\s+trails?|kon\s+kon\s+trail|specialized\s+electives?)\b/i,
    targetPresetId: 'eg-nsu-bseee-elective-trails',
    label: 'NSU BS-EEE specialized elective trails'
  },
  {
    historyRe: /\b(?:130\s*credit|135\s*credit|credit\s*breakdown|bs[\s-]*eee.*credit|total.*credit|university\s+core)\b/i,
    triggersRe: /\b(?:capstone|499|299|capstone\s+credits?)\b/i,
    targetPresetId: 'eg-nsu-bseee-capstone-499-sequence',
    label: 'NSU BS-EEE capstone sequence'
  },
  // Trails -> credits
  {
    historyRe: /\b(?:specialized\s+elective|5\s+(?:official\s+)?trails?|solid\s+state\s+electronics|robotics\s+and\s+intelligence)\b/i,
    triggersRe: /\b(?:total\s+credits?|credit\s+breakdown|open\s+elective)\b/i,
    targetPresetId: 'eg-nsu-bseee-credits-structure',
    label: 'NSU BS-EEE credit breakdown'
  },
  // BAETE -> IEB
  {
    historyRe: /\b(?:baete|washington\s+accord|accredited|accreditation)\b/i,
    triggersRe: /\b(?:ieb|ieb\s+membership|engr\s+title|amieb|mieb|fieb)\b/i,
    targetPresetId: 'eg-bd-ieb-membership-engr-title',
    label: 'IEB membership & Engr. title'
  },
  // IEB -> BAETE
  {
    historyRe: /\b(?:amieb|mieb|fieb|institution\s+of\s+engineers|ieb\s+membership)\b/i,
    triggersRe: /\b(?:baete|washington\s+accord|nsu\s+accredited|accredited)\b/i,
    targetPresetId: 'eg-nsu-baete-washington-accord',
    label: 'NSU EEE BAETE Washington Accord accreditation'
  },
  // Campus buildings -> library / history
  {
    historyRe: /\b(?:south\s+academic\s+building|north\s+academic\s+building|sac\s*\(|nac\s*\(|building\s+codes?|bashundhara)\b/i,
    triggersRe: /\b(?:library\s+hours?|library\s+timing|library\s+kobe\s+khola|library\s+kokhon)\b/i,
    targetPresetId: 'eg-nsu-library-hours-services',
    label: 'NSU Library hours & services'
  },
  {
    historyRe: /\b(?:south\s+academic\s+building|north\s+academic\s+building|sac\s*\(|nac\s*\(|building\s+codes?)\b/i,
    triggersRe: /\b(?:established|history|when\s+moved|how\s+big|founded)\b/i,
    targetPresetId: 'eg-nsu-history-evergreen-facts',
    label: 'NSU history & evergreen facts'
  },
  // Digital portals -> library
  {
    historyRe: /\b(?:rds3\.northsouth\.edu|canvas\s+lms|rfid\s+card|digital\s+systems)\b/i,
    triggersRe: /\b(?:library|openathens|grammarly|turnitin)\b/i,
    targetPresetId: 'eg-nsu-library-hours-services',
    label: 'NSU Library services'
  },
  // Library hours -> Turnitin
  {
    historyRe: /\b(?:library\s+hours?|opac\.northsouth\.edu|openathens|grammarly|library\s+somoy|library\s+kokhon)\b/i,
    triggersRe: /\b(?:turnitin|plagiarism|similarity\s+check)\b/i,
    targetPresetId: 'eg-nsu-library-turnitin-plagiarism',
    label: 'NSU Library Turnitin & plagiarism check'
  },
  // Honors <-> CGPA formula
  {
    historyRe: /\b(?:summa\s+cum\s+laude|magna\s+cum\s+laude|cum\s+laude|gold\s+medal|valedictorian)\b/i,
    triggersRe: /\b(?:first\s+class|second\s+class|cgpa\s+formula|calculate\s+cgpa)\b/i,
    targetPresetId: 'eg-nsu-gpa-cgpa-formula-class',
    label: 'NSU GPA/CGPA formula & class equivalence'
  },
  {
    historyRe: /\b(?:first\s+class|second\s+class|third\s+class|total\s+grade\s+points\s+earned)\b/i,
    triggersRe: /\b(?:cum\s+laude|summa|magna|gold\s+medal|honors)\b/i,
    targetPresetId: 'eg-nsu-latin-honors-gold-medal',
    label: 'NSU graduation honors & gold medal'
  },
  // Power grid -> AE job prep
  {
    historyRe: /\b(?:pgcb|400\s*kv|230\s*kv|132\s*kv|national\s+power\s+grid)\b/i,
    triggersRe: /\b(?:job|assistant\s+engineer|ae\s+exam|bpdb\s+exam|pgcb\s+exam|preparation)\b/i,
    targetPresetId: 'eg-bd-eee-govt-ae-job-prep',
    label: 'Bangladesh power sector AE exam prep'
  },
  // AE job prep -> IEB / grid
  {
    historyRe: /\b(?:assistant\s+engineer|bpdb|dpdc|desco|power\s+sector\s+organization)\b/i,
    triggersRe: /\b(?:ieb|amieb|engr)\b/i,
    targetPresetId: 'eg-bd-ieb-membership-engr-title',
    label: 'IEB membership & Engr. title'
  },
  {
    historyRe: /\b(?:assistant\s+engineer|bpdb|dpdc|desco|power\s+sector\s+organization)\b/i,
    triggersRe: /\b(?:grid|voltage\s+levels?|pgcb\s+voltage)\b/i,
    targetPresetId: 'eg-bd-power-grid-voltage-levels',
    label: 'Bangladesh power grid voltage levels'
  },
  // Career tracks -> trails / BAETE
  {
    historyRe: /\b(?:career\s+tracks?|vlsi\s*&\s*semiconductor|embedded\s+systems.*iot)\b/i,
    triggersRe: /\b(?:trails?|nsu\s+trails?|electives?)\b/i,
    targetPresetId: 'eg-nsu-bseee-elective-trails',
    label: 'NSU BS-EEE elective trails'
  },
  {
    historyRe: /\b(?:career\s+tracks?|vlsi\s*&\s*semiconductor|embedded\s+systems.*iot)\b/i,
    triggersRe: /\b(?:baete|washington\s+accord)\b/i,
    targetPresetId: 'eg-nsu-baete-washington-accord',
    label: 'NSU EEE BAETE Washington Accord accreditation'
  }
];

function matchEvergreenFollowUp(
  norm: string,
  history: ChatHistoryTurn[],
  lang: 'en' | 'bn'
): IntentMatchResult | null {
  if (history.length === 0) return null;
  const recentText = history.slice(-2).map((t) => t.text).join(' ');
  for (const rule of EVERGREEN_FOLLOWUP_RULES) {
    if (!rule.historyRe.test(recentText)) continue;
    if (!rule.triggersRe.test(norm)) continue;
    const hit = renderApprovedPresetById(rule.targetPresetId, lang, 'grading_policy', rule.label);
    if (hit.id.startsWith('preset:')) {
      return {
        ...hit,
        id: `followup:${hit.id}`,
        usedHistory: true
      };
    }
  }
  return null;
}

function pickConceptEntryId(concept: ConceptDef, intent: IntentType): string | null {
  if (intent === 'formula') return concept.formulaId ?? null;
  if (intent === 'unit') return concept.unitId ?? null;
  if (intent === 'why') return concept.whyId ?? null;
  if (intent === 'use') return concept.useId ?? concept.whatId ?? null;
  return concept.whatId ?? concept.whyId ?? concept.formulaId ?? null;
}

function getEntryReply(id: string, lang: 'en' | 'bn'): string | null {
  const e = EEE_BY_ID.get(id);
  if (!e) return null;
  return lang === 'bn' ? e.answer_bn : e.answer_en;
}

function hasUncoveredMeaningfulWords(tokens: string[], consumed: Set<number>): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (consumed.has(i)) continue;
    const tok = tokens[i];
    if (tok.length <= 1) continue;
    if (STOP_WORDS.has(tok)) continue;
    if (BLOCK_WORDS.has(tok)) return true;
    // Allow numbers only for semester ordinals (handled earlier)
    if (/\d/.test(tok)) return true;
    // Any remaining unknown meaningful word means we don't fully explain the question
    return true;
  }
  return false;
}

// Match English/Banglish acronym full-form queries ("full form of CMRR", "PWM er full form ki", "PLL mane ki", etc.)
// Guardrail: never matches course codes, faculty initials, or bare "full form" with no target.
function matchFullFormQuery(raw: string, norm: string, lang: 'en' | 'bn'): IntentMatchResult | null {
  const cleaned = raw.trim().replace(/[?!.,;:]+$/g, '').trim();
  const patterns: RegExp[] = [
    /^(?:what\s+(?:is|are)\s+(?:the\s+)?)?full\s*form\s+of\s+([a-z0-9-]{2,12})$/i,
    /^what\s+does\s+([a-z0-9-]{2,12})\s+stand(?:s)?\s+for$/i,
    /^([a-z0-9-]{2,12})\s+stand(?:s)?\s+for(?:\s+what)?$/i,
    /^(?:what\s+(?:is|are)\s+(?:the\s+)?)?abbreviation\s+of\s+([a-z0-9-]{2,12})$/i,
    /^expand\s+([a-z0-9-]{2,12})$/i,
    /^([a-z0-9-]{2,12})\s+(?:er\s+)?full\s*form(?:\s+ki)?$/i,
    /^([a-z0-9-]{2,12})\s+(?:er\s+)?mane(?:\s+ki)?$/i
  ];

  let candidate: string | null = null;
  for (const re of patterns) {
    const m = cleaned.match(re) || norm.match(re);
    if (m && m[1]) {
      candidate = m[1].toLowerCase().trim();
      break;
    }
  }
  if (!candidate) return null;

  // Never hijack faculty initials
  if (FACULTY_INITIALS_LOWER.has(candidate)) return null;

  const fullForm = EEE_ACRONYMS[candidate];
  if (!fullForm) return null;

  const upper = candidate.toUpperCase();
  const conceptId = ACRONYM_TO_CONCEPT[candidate];
  const entities = conceptId ? [conceptId] : [candidate];
  const hasConcept = Boolean(conceptId && CONCEPT_BY_ID.has(conceptId));

  const reply = lang === 'bn'
    ? `${upper} er full form holo: ${fullForm}.${hasConcept ? ' Formula, unit, ba use jante chaile jiggesh korte paren.' : ''}`
    : `${upper} stands for ${fullForm}.${hasConcept ? ' You can ask for its formula, unit, or use.' : ''}`;

  return {
    matched: true,
    id: `eee:acronym:${candidate}`,
    intent: 'full_form',
    entities,
    lang,
    reply,
    usedHistory: false
  };
}

// --- Dynamic 2-course comparison helpers (100% grounded in src/data/courses.json) ---
const COURSE_COMPARE_BLOCK_RE =
  /\b(harder|easier|tougher|better|best|worse|easier\s+to\s+get|kothin|sohoj|shohoj|bhalo|valo|teacher|faculty|recommend|suggest|should\s+i|my\s+cgpa|amar\s+cgpa|gpa)\b/i;

const COURSE_COMPARE_TRIGGER_RE =
  /\b(vs\.?|versus|compare|difference|diff|parthokko|tofat|which\s+comes\s+first|age\s+nibo|kon\s+ta\s+age|naki|or)\b/i;

const COURSE_COMPARE_STRONG_TRIGGER_RE =
  /\b(vs\.?|versus|compare|difference|diff|parthokko|tofat|which\s+comes\s+first|age\s+nibo|kon\s+ta\s+age)\b/i;

const COURSE_COMPARE_FOLLOWUP_TRIGGER_RE =
  /^(?:vs\.?|versus|compare\s+with|difference\s+with|diff\s+with)\s+|er\s+sathe\s+(?:parthokko|difference|diff|tofat|compare)\b/i;

function getDeptPrefix(code: string): string | null {
  const m = code.toUpperCase().match(/^([A-Z]+)\s+\d{3}[LRABC]?$/);
  return m ? m[1] : null;
}

function resolveBareCourseNumber(rawNum: string, preferredDept?: string | null): CourseRecord | null {
  const num = rawNum.toUpperCase().trim();
  if (!/^\d{3}[LRABC]?$/.test(num)) return null;
  if (preferredDept) {
    const inherited = COURSE_BY_CODE.get(canonicalCode(`${preferredDept}${num}`));
    if (inherited) return inherited;
  }
  const matches = COURSES_BY_NUMBER.get(num) || [];
  if (matches.length === 0) return null;
  const eeeMatch = matches.find((c) => c.code.toUpperCase().startsWith('EEE '));
  if (eeeMatch) return eeeMatch;
  return matches.length === 1 ? matches[0] : null;
}

// Check if ancestorCode is a direct or transitive prerequisite of targetCode using BFS over courses.json.
function getPrereqRelation(codeA: string, codeB: string): 'direct' | 'indirect' | 'none' {
  const keyA = canonicalCode(codeA);
  const keyB = canonicalCode(codeB);
  const target = COURSE_BY_CODE.get(keyB);
  if (!target) return 'none';

  const directKeys = new Set<string>();
  for (const group of target.prerequisites || []) {
    for (const req of group) {
      directKeys.add(canonicalCode(req));
    }
  }
  if (directKeys.has(keyA)) return 'direct';

  const visited = new Set<string>([keyB]);
  const queue = [...directKeys];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    if (cur === keyA) return 'indirect';
    const curCourse = COURSE_BY_CODE.get(cur);
    if (!curCourse) continue;
    for (const group of curCourse.prerequisites || []) {
      for (const req of group) {
        const rk = canonicalCode(req);
        if (!visited.has(rk)) queue.push(rk);
      }
    }
  }
  return 'none';
}

function formatCourseCompareBlock(course: CourseRecord, lang: 'en' | 'bn'): string {
  const sem = course.semester ? (lang === 'bn' ? `Semester ${course.semester}` : `Sem ${course.semester}`) : (lang === 'bn' ? 'Unscheduled / Elective' : 'Elective / Unscheduled');
  const cat = course.trail ? `${course.category} (${course.trail})` : course.category;
  const prereq = formatPrereqList(course);
  const coreq = course.corequisites && course.corequisites.length > 0 ? course.corequisites.join(', ') : '';
  const unlocks = (UNLOCKS_BY_CODE.get(canonicalCode(course.code)) || []).map((u) => u.code);
  const unlockText = unlocks.length === 0
    ? (lang === 'bn' ? 'None' : 'None')
    : unlocks.length <= 4
      ? unlocks.join(', ')
      : `${unlocks.slice(0, 3).join(', ')} (+${unlocks.length - 3} more)`;

  const lines = [
    `${course.code}: ${course.title}`,
    `- Credits: ${course.credits} cr | ${cat} | ${sem}`,
    `- Prerequisite: ${prereq}${coreq ? ` | Linked/Coreq: ${coreq}` : ''}`,
    `- Unlocks: ${unlockText}`
  ];
  return lines.join('\n');
}

function renderCourseCompare(c1: CourseRecord, c2: CourseRecord, lang: 'en' | 'bn', usedHistory: boolean): IntentMatchResult {
  const rel12 = getPrereqRelation(c1.code, c2.code);
  const rel21 = getPrereqRelation(c2.code, c1.code);

  let orderLine = '';
  if (rel12 === 'direct') {
    orderLine = lang === 'bn'
      ? `Order: ${c1.code} holo ${c2.code} er direct prerequisite — tai ${c1.code} age nite hobe.`
      : `Order: ${c1.code} is a direct prerequisite of ${c2.code}, so take ${c1.code} before ${c2.code}.`;
  } else if (rel21 === 'direct') {
    orderLine = lang === 'bn'
      ? `Order: ${c2.code} holo ${c1.code} er direct prerequisite — tai ${c2.code} age nite hobe.`
      : `Order: ${c2.code} is a direct prerequisite of ${c1.code}, so take ${c2.code} before ${c1.code}.`;
  } else if (rel12 === 'indirect') {
    orderLine = lang === 'bn'
      ? `Order: ${c1.code} holo ${c2.code} er prerequisite chain er ager course — tai ${c1.code} age complete korte hobe.`
      : `Order: ${c1.code} is an earlier prerequisite in the chain before ${c2.code}.`;
  } else if (rel21 === 'indirect') {
    orderLine = lang === 'bn'
      ? `Order: ${c2.code} holo ${c1.code} er prerequisite chain er ager course — tai ${c2.code} age complete korte hobe.`
      : `Order: ${c2.code} is an earlier prerequisite in the chain before ${c1.code}.`;
  } else if (c1.semester && c2.semester) {
    orderLine = lang === 'bn'
      ? `Order: Duti course er moddhe direct/indirect prerequisite somporko nei (recommended: ${c1.code} Sem ${c1.semester}, ${c2.code} Sem ${c2.semester}).`
      : `Order: Neither course is a prerequisite of the other (recommended: ${c1.code} in Semester ${c1.semester}, ${c2.code} in Semester ${c2.semester}).`;
  }

  const discNotes: string[] = [];
  const d1 = formatDiscrepancyNote(c1, ['all'], lang).trim();
  const d2 = formatDiscrepancyNote(c2, ['all'], lang).trim();
  if (d1) discNotes.push(d1);
  if (d2) discNotes.push(d2);

  const header = lang === 'bn'
    ? `${c1.code} vs ${c2.code} (courses.json onujayi):`
    : `${c1.code} vs ${c2.code}:`;

  const reply = [
    header,
    formatCourseCompareBlock(c1, lang),
    formatCourseCompareBlock(c2, lang),
    orderLine,
    ...discNotes
  ].filter(Boolean).join('\n\n');

  const k1 = canonicalCode(c1.code);
  const k2 = canonicalCode(c2.code);
  return {
    matched: true,
    id: `course:compare:${k1}:${k2}`,
    intent: 'course_compare',
    entities: [c1.code, c2.code],
    lang,
    reply,
    usedHistory,
    sourceLabel: 'NSUEEE Course Map (courses.json)',
    sourceUrl: 'https://nsueee.com/courses/'
  };
}

function tryCourseCompare(
  raw: string,
  norm: string,
  q: ReturnType<typeof analyzeQuery>,
  history: ChatHistoryTurn[],
  lang: 'en' | 'bn'
): IntentMatchResult | null {
  // Never hijack subjective/advisory/opinion/faculty/personal queries
  if (COURSE_COMPARE_BLOCK_RE.test(raw) || COURSE_COMPARE_BLOCK_RE.test(norm)) return null;

  // Reject if query mentions EEE concepts (e.g., "EEE 141 vs BJT")
  const rawWithoutCodes = raw.replace(
    /\b(?:EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT|PAD|INB|CEG)\s*[-_]?\s*\d{3}[LRABC]?\b/gi,
    ' '
  );
  const conceptCheck = matchConceptsInTokens(normalizeTextForMatch(rawWithoutCodes).split(/\s+/).filter(Boolean));
  if (conceptCheck.conceptIds.length > 0) return null;

  const extractBareNums = (text: string): string[] => {
    const out: string[] = [];
    for (const m of text.matchAll(/(?<![A-Za-z0-9])(\d{3}[LRABC]?)(?![A-Za-z0-9])/gi)) {
      const val = m[1].toUpperCase();
      // Ignore years / known unrelated 3-digit numbers if attached to non-course context
      if (/\b(?:batch|credits?|cr|tk|taka|bdt|room|sac|nac)\s*$/i.test(text.slice(Math.max(0, (m.index ?? 0) - 10), m.index ?? 0))) {
        continue;
      }
      out.push(val);
    }
    return out;
  };

  // Case A: Two explicit course codes ("EEE 141 vs EEE 241", "EEE 141 vs CSE 115", "EEE 141 vs EEE 141L")
  if (q.courseCodes.length === 2) {
    if (!COURSE_COMPARE_TRIGGER_RE.test(raw) && !COURSE_COMPARE_TRIGGER_RE.test(norm)) return null;
    const c1 = COURSE_BY_CODE.get(canonicalCode(q.courseCodes[0]));
    const c2 = COURSE_BY_CODE.get(canonicalCode(q.courseCodes[1]));
    if (!c1 || !c2) return null;
    if (canonicalCode(c1.code) === canonicalCode(c2.code)) return null;
    return renderCourseCompare(c1, c2, lang, false);
  }

  // Case B (1 explicit + 1 bare number) OR Case D-explicit (follow-up: history course + 1 explicit code)
  if (q.courseCodes.length === 1) {
    const c1 = COURSE_BY_CODE.get(canonicalCode(q.courseCodes[0]));
    if (!c1) return null;
    const bareNums = extractBareNums(rawWithoutCodes);

    if (bareNums.length === 1 && (COURSE_COMPARE_STRONG_TRIGGER_RE.test(raw) || COURSE_COMPARE_STRONG_TRIGGER_RE.test(norm))) {
      const c2 = resolveBareCourseNumber(bareNums[0], getDeptPrefix(c1.code));
      if (!c2 || canonicalCode(c1.code) === canonicalCode(c2.code)) return null;
      return renderCourseCompare(c1, c2, lang, false);
    }

    // Multi-turn follow-up: Turn 1 had a course, Turn 2 says "vs EEE 241" / "compare with EEE 241" / "EEE 241 er sathe parthokko"
    if (bareNums.length === 0 && COURSE_COMPARE_FOLLOWUP_TRIGGER_RE.test(raw.trim())) {
      if (history.length === 0) return null;
      const last = getLastEntityFromHistory(history);
      if (!last || last.kind !== 'course') return null;
      const prevCourse = COURSE_BY_CODE.get(last.code);
      if (!prevCourse || canonicalCode(prevCourse.code) === canonicalCode(c1.code)) return null;
      return renderCourseCompare(prevCourse, c1, lang, true);
    }

    return null;
  }

  // Case C (0 explicit + 2 bare numbers) OR Case D-bare (follow-up: history course + 1 bare number)
  if (q.courseCodes.length === 0) {
    const bareNums = extractBareNums(raw);
    if (bareNums.length === 2 && (COURSE_COMPARE_STRONG_TRIGGER_RE.test(raw) || COURSE_COMPARE_STRONG_TRIGGER_RE.test(norm))) {
      const c1 = resolveBareCourseNumber(bareNums[0]);
      const c2 = resolveBareCourseNumber(bareNums[1], c1 ? getDeptPrefix(c1.code) : null);
      if (!c1 || !c2 || canonicalCode(c1.code) === canonicalCode(c2.code)) return null;
      return renderCourseCompare(c1, c2, lang, false);
    }

    if (bareNums.length === 1 && COURSE_COMPARE_FOLLOWUP_TRIGGER_RE.test(raw.trim())) {
      if (history.length === 0) return null;
      const last = getLastEntityFromHistory(history);
      if (!last || last.kind !== 'course') return null;
      const prevCourse = COURSE_BY_CODE.get(last.code);
      if (!prevCourse) return null;
      const c2 = resolveBareCourseNumber(bareNums[0], getDeptPrefix(prevCourse.code));
      if (!c2 || canonicalCode(prevCourse.code) === canonicalCode(c2.code)) return null;
      return renderCourseCompare(prevCourse, c2, lang, true);
    }
  }

  return null;
}

function isBanglishQuery(raw: string, norm: string): boolean {
  const q = analyzeQuery(raw);
  if (q.isBanglish) return true;
  // Also catch Banglish words whose normalized form became English (sutro, tofat, bujhay, etc.)
  return /\b(asole|bujhay|bujhao|sutro|tofat|parthokko|ekok|kokhon|kobe|koto|kothay|kivabe|keno|ki|er|ar|dutai|duita|diye|lagbe|dewar|pawar|bachte|niyom|somporke|bhalo|ektu|bolo|bolen|dao|den)\b/i.test(raw) || /\b(koto|kobe|kothay|kivabe|ki)\b/i.test(norm);
}

export function matchIntentEngine(rawQuery: string, history: ChatHistoryTurn[] = []): IntentMatchResult | null {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) return null;

  // Hard guard: never answer calculation/troubleshooting/report/comparison-opinion prompts locally
  if (HARD_PASS_RE.test(trimmed)) return null;

  const q = analyzeQuery(trimmed, history);
  const norm = q.normalized;
  if (!norm) return null;

  // Never intercept prompt injection, privacy messages, or personal multi-condition dilemmas
  if (q.isPromptInjection || q.hasPrivacySignal || isPersonalMultiConditionDilemma(trimmed, q)) return null;

  // Never intercept multi-clause questions with '?' > 1
  const qMarks = (trimmed.match(/\?/g) || []).length;
  if (qMarks > 1) return null;

  const lang: 'en' | 'bn' = isBanglishQuery(trimmed, norm) ? 'bn' : 'en';

  // --- 0. Situational English/Banglish & multi-turn follow-up matcher ---
  const situationalHit = matchSituationalQuery(trimmed, history, q);
  if (situationalHit) {
    return {
      matched: true,
      id: situationalHit.id,
      intent: situationalHit.topic === 'probation' ? 'probation'
        : situationalHit.topic === 'course_drop' || situationalHit.topic === 'semester_drop' ? 'drop'
        : situationalHit.topic === 'waiver' ? 'waiver'
        : situationalHit.topic === 'i_grade' ? 'grade_lookup'
        : 'grading_policy',
      entities: [situationalHit.topic],
      lang: situationalHit.lang,
      reply: situationalHit.reply,
      usedHistory: situationalHit.usedHistory,
      sourceLabel: situationalHit.sourceLabel,
      sourceUrl: situationalHit.sourceUrl
    };
  }

  // --- 0a. Evergreen scenario follow-up routing (always usedHistory: true -> cacheable: false) ---
  if (!q.isMultiQuestion && !q.hasExtraConditions) {
    const egFollow = matchEvergreenFollowUp(norm, history, lang);
    if (egFollow) return egFollow;
  }

  // --- 0b. Dynamic 2-course comparison (standalone & multi-turn follow-up, before single-course & concept handlers) ---
  const compareHit = tryCourseCompare(trimmed, norm, q, history, lang);
  if (compareHit) return compareHit;

  // --- 1. Course-code questions (NEVER fuzz course codes!) ---
  if (q.courseCodes.length === 1) {
    // Guardrail: unresolved comparison prompts ("vs EEE 241", "EEE 141 vs EEE 141", "EEE 141 vs BJT")
    // must NOT silently fall back to single-course info.
    if (COURSE_COMPARE_FOLLOWUP_TRIGGER_RE.test(trimmed) || /\b(?:vs\.?|versus|compare|parthokko|tofat)\b/i.test(norm)) return null;
    const rawCode = q.courseCodes[0];
    const cKey = canonicalCode(rawCode);
    const course = COURSE_BY_CODE.get(cKey);
    const isUnknownCode = !course;

    // Never handle EEE 498 / 498R here (must always go through mandatory 3-figure conflict in index.ts!)
    if (/^EEE498R?$|^498R$/i.test(cKey)) return null;

    // Step 1 (Round 4): Always show the full two-source prerequisite conflict for EEE 499A!
    if (cKey === 'EEE499A' && /\b(prereq|prerequisite|prerequisites|before|age|lage|lagbe|need|require|required|info|about|ki)\b/i.test(norm) && !/\b(credit|credits|cr|lab|labs)\b/i.test(norm)) {
      return renderApprovedPresetById('conflict-capstone-499a-prereqs', lang, 'course_prereq', 'EEE 499A prerequisites');
    }

    if (isUnknownCode) {
      // Only claim "course not found" when it looks like a real course query (credits/prereq/lab/info)
      const isCourseAsk = /\b(credit|credits|cr|prereq|prerequisite|lab|course|info|what|ki|koto|ache)\b/i.test(norm);
      if (isCourseAsk) {
        return {
          matched: true,
          id: `course_not_found:${cKey}`,
          intent: 'course_info',
          entities: [rawCode],
          lang,
          reply: lang === 'bn'
            ? `${rawCode} course ta amader NSU BS-EEE course list e nei. Doya kore course code ta abar check korun ba Course Map (/courses/) dekhun.`
            : `${rawCode} was not found in our NSU BS-EEE course list. Please double-check the course code or browse the Course Map (/courses/).`,
          usedHistory: false,
          sourceLabel: 'NSUEEE Course Map (courses.json)',
          sourceUrl: 'https://nsueee.com/courses/'
        };
      }
      return null;
    }

    // Check if the query asks for a course prerequisite/credit/lab/unlocks/semester
    let cIntent: IntentType = 'course_info';
    if (/\b(unlock|unlocks|next\s+course|comes?\s+after|after\s+this|follow|follows)\b/i.test(norm) && !/\b(prereq|prerequisite)\b/i.test(norm)) {
      cIntent = 'course_unlocks';
    } else if (/\b(credit|credits|cr)\b/i.test(norm)) {
      cIntent = 'course_credits';
    } else if (/\b(prereq|prerequisite|prerequisites|before|age|lage|lagbe)\b/i.test(norm)) {
      cIntent = 'course_prereq';
    } else if (/\b(lab|labs|theory|paired)\b/i.test(norm)) {
      cIntent = 'course_lab';
    } else if (/\b(semester|sem)\b/i.test(norm)) {
      cIntent = 'course_semester';
    }

    // Strict coverage: ensure no tricky extra question (e.g. "harder", "faculty", "schedule", "room")
    const codeTokens = new Set(rawCode.toLowerCase().split(/\s+/));
    const consumed = new Set<number>();
    q.tokens.forEach((tok, idx) => {
      if (codeTokens.has(tok) || canonicalCode(tok) === cKey) consumed.add(idx);
    });
    if (hasUncoveredMeaningfulWords(q.tokens, consumed)) return null;

    return {
      matched: true,
      id: `course:${cKey}:${cIntent}`,
      intent: cIntent,
      entities: [course.code],
      lang,
      reply: renderCourseAnswer(course, cIntent, lang),
      usedHistory: false,
      sourceLabel: 'NSUEEE Course Map (courses.json)',
      sourceUrl: 'https://nsueee.com/courses/'
    };
  }

  // If 2+ course codes (e.g., "is EEE 141 harder than EEE 111"), pass on!
  if (q.courseCodes.length >= 2) return null;

  // --- 1b. Round 4 Step 3: Electives, Trails, Labs, Advising, Past Exams, Tuition per credit ---
  // Electives count (from courses.json)
  if (/\b(electives?|open\s+elect)\b/i.test(norm) && /\b(how\s+many|koyta|koto|count|need|lagbe|total|slots?|require|required)\b/i.test(norm)) {
    const slots = COURSES.filter((c) => c.category === 'EEE Major Elective Slot' || c.category === 'Open Elective');
    const totalCr = slots.reduce((s, c) => s + (Number(c.credits) || 0), 0);
    const listText = slots.map((c) => `- ${c.code}: ${c.title} (${c.credits} cr, Sem ${c.semester})`).join('\n');
    return {
      matched: true,
      id: 'nsu:electives_count',
      intent: 'semester_courses',
      entities: ['electives'],
      lang,
      reply: lang === 'bn'
        ? `NSU BS-EEE te ${slots.length} ti elective slot ache (mot ${totalCr} credit — 3 ti EEE Major Elective + 1 ti Open Elective):\n${listText}\nMajor elective gulo 5 ti trail theke newa jay.`
        : `NSU BS-EEE requires ${slots.length} elective slots (${totalCr} credits total — 3 EEE Major Electives + 1 Open Elective):\n${listText}\nMajor electives are chosen from the 5 EEE trails.`,
      usedHistory: false,
      sourceLabel: 'NSUEEE Course Map (courses.json)',
      sourceUrl: 'https://nsueee.com/electives/'
    };
  }

  // Trails / tracks (from courses.json) — skip when user is asking about a lab (e.g. "vlsi lab")
  if (/\b(trail|trails|track|tracks|vlsi|solid\s+state|power\s+system|robotics\s+and\s+intelligence|telecommunication\s+system)\b/i.test(norm) && !/\b(499|498|lab|labs|laboratory)\b/i.test(norm)) {
    const trailMatchers: Array<[RegExp, string]> = [
      [/\b(vlsi|solid\s+state)\b/i, 'Solid State Electronics Trail'],
      [/\b(power\s+system)\b/i, 'Power System Engineering Trail'],
      [/\b(telecommunication|telecom)\b/i, 'Telecommunication System Trail'],
      [/\b(communications?)\b/i, 'Communications Engineering Trail'],
      [/\b(robotics|intelligence|ai\s+trail)\b/i, 'Robotics and Intelligence System Trail']
    ];
    let targetTrail: string | null = null;
    for (const [re, name] of trailMatchers) {
      if (re.test(norm)) { targetTrail = name; break; }
    }
    if (targetTrail) {
      const list = COURSES.filter((c) => c.trail === targetTrail);
      if (list.length > 0) {
        const lines = list.map((c) => `- ${c.code}: ${c.title} (${c.credits} cr)`);
        return {
          matched: true,
          id: `nsu:trail:${targetTrail.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          intent: 'semester_courses',
          entities: [targetTrail],
          lang,
          reply: lang === 'bn'
            ? `${targetTrail} er course list (${list.length} ti):\n${lines.join('\n')}`
            : `${targetTrail} courses (${list.length}):\n${lines.join('\n')}`,
          usedHistory: false,
          sourceLabel: 'NSUEEE Course Map (courses.json)',
          sourceUrl: 'https://nsueee.com/electives/'
        };
      }
    }
  }

  // Lab equipment / details / direct lookup (from labs.json)
  const matchedLab = findLabByText(norm);
  if (matchedLab && !/\b(room|location|floor|slot|slots|schedule|time|hours?|open|safety|damage|id\s+card|component)\b/i.test(norm)) {
    return {
      matched: true,
      id: `nsu:lab:${matchedLab.id}`,
      intent: 'course_lab',
      entities: [matchedLab.id],
      lang,
      reply: renderLabAnswer(matchedLab),
      usedHistory: false,
      sourceLabel: 'NSUEEE Labs (labs.json)',
      sourceUrl: 'https://nsueee.com/infos/'
    };
  }

  // Advising dates: list ALL unexpired Spring 2027 advising phases together (never ask "did you mean")
  if (/\b(advising)\b/i.test(norm) && /\b(spring|2027|date|dates|when|kobe|schedule|phase)\b/i.test(norm) && !/\b(phase\s*[23]|p[23])\b/i.test(norm)) {
    const today = getDhakaTodayIso();
    const phases = ['adv-spring27-phase2', 'adv-spring27-phase3']
      .map((id) => PRESET_BY_ID.get(id))
      .filter((d) => d && d.status === 'active' && (!d.expiry || d.expiry >= today));
    if (phases.length > 0) {
      const rendered = phases.map((d) => renderTemplate(d!.payload, lang, today).text);
      return {
        matched: true,
        id: 'nsu:advising_spring27_all',
        intent: 'deadline',
        entities: ['advising-spring-2027'],
        lang,
        reply: rendered.join('\n\n'),
        usedHistory: false,
        sourceLabel: 'NSU Official Advising Notices',
        sourceUrl: 'https://nsueee.com/notices/'
      };
    }
  }

  // Past Fall 2026 Final Exam: explicitly say it has ended (never present as upcoming)
  if (/\b(fall\s*2026|fall\s*26)\b/i.test(norm) && /\b(final|exam|exams)\b/i.test(norm)) {
    return renderApprovedPresetById('cal-fall26-finals-past', lang, 'deadline', 'Fall 2026 Final Exam schedule');
  }

  // Tuition per credit: show both verified batch rates (<=253 vs 261+)
  if (/\b(tuition|per\s+credit)\b/i.test(norm) && /\b(per\s+credit|credit|koto|how\s+much|rate|cost|fee)\b/i.test(norm) && !/\b(last\s+date|deadline|due|kobe|when|dewar|bank|cheque|refund|waiver)\b/i.test(norm)) {
    const today = getDhakaTodayIso();
    const p261 = PRESET_BY_ID.get('fee-per-credit-261');
    const pPre = PRESET_BY_ID.get('fee-pre261-unverified');
    if (p261 && p261.status === 'active' && pPre && pPre.status === 'active') {
      const tPre = renderTemplate(pPre.payload, lang, today).text;
      const t261 = renderTemplate(p261.payload, lang, today).text;
      return {
        matched: true,
        id: 'nsu:tuition_per_credit_both',
        intent: 'deadline',
        entities: ['tuition_per_credit'],
        lang,
        reply: `${tPre}\n\n${t261}`,
        usedHistory: false,
        sourceLabel: 'NSU Tuition & Fees (maintainer-verified batch cutoff)',
        sourceUrl: 'https://www.northsouth.edu/tuition-fees/'
      };
    }
    return renderApprovedPresetById('fee-per-credit-261', lang, 'deadline', 'per-credit tuition rate');
  }

  // --- 2. NSU policy / curriculum intents (verified active data only) ---
  const intent = detectIntentFromText(norm, q.tokens);

  if (intent === 'total_degree_credits') {
    const { published } = computeTotalCredits();
    return {
      matched: true,
      id: 'nsu:total_degree_credits',
      intent,
      entities: ['bs-eee'],
      lang,
      reply: lang === 'bn'
        ? `NSU BS-EEE degree te published curriculum onujayi ${published} credit lagbe. Apnar baki credit ar exact requirement RDS ba ECE Advising e confirm korun.`
        : `The published NSU BS-EEE curriculum requires ${published} credits. Please confirm your exact remaining credits and elective requirements on RDS or with ECE Advising.`,
      usedHistory: false,
      sourceLabel: 'NSUEEE Grading Policy & Course Map',
      sourceUrl: 'https://nsueee.com/courses/'
    };
  }

  if (intent === 'grading_policy') {
    const scaleLines = GRADING_POLICY.scale
      .map((s) => `${s.grade}: ${s.range} (${s.points.toFixed(1)})`)
      .join('\n');
    const header = lang === 'bn' ? 'NSU Grading Scale:' : 'NSU Grading Scale:';
    const footer = lang === 'bn'
      ? '\nNote: I (Incomplete) ebong W (Withdrawal) 0.0 point, GPA/CGPA te jog hoy na.'
      : '\nNote: I (Incomplete) and W (Withdrawal) carry 0.0 points and are excluded from GPA/CGPA.';
    return {
      matched: true,
      id: 'nsu:grading_policy',
      intent,
      entities: ['grading'],
      lang,
      reply: `${header}\n${scaleLines}${footer}`,
      usedHistory: false,
      sourceLabel: GRADING_POLICY.sourceTitle,
      sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
    };
  }

  // Direct grade / score / passing grade / I / W lookup (backed by src/data/grading-policy.json)
  if (!q.isMultiQuestion && !q.hasExtraConditions && q.tokens.length <= 7) {
    // 1. Passing grade ("passing grade", "minimum pass grade")
    if (/\bpass\s+grade\b/i.test(norm) || /\bminimum\s+grade\b/i.test(norm)) {
      return {
        matched: true,
        id: 'nsu:grade:pass',
        intent: 'grade_lookup',
        entities: ['D'],
        lang,
        reply: lang === 'bn'
          ? 'NSU grading scale onujayi D (60 to 66, 1.0 point) holo lowest passing grade. 60 er niche hole F (0.0).'
          : 'On the NSU grading scale, D (60 to 66, 1.0 point) is the lowest passing grade. Below 60 is F (0.0).',
        usedHistory: false,
        sourceLabel: GRADING_POLICY.sourceTitle,
        sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
      };
    }

    // 2. Non-credit I / W grade meaning
    if (/\b([iw])\s+grade\b|\bgrade\s+([iw])\b/i.test(norm) && /\b(mean|means|meaning|ki|gpa|cgpa|point|points|what)\b/i.test(norm)) {
      const letter = (norm.match(/\b([iw])\s+grade\b|\bgrade\s+([iw])\b/i)?.[1] || norm.match(/\b([iw])\s+grade\b|\bgrade\s+([iw])\b/i)?.[2] || '').toUpperCase();
      if (letter === 'W') {
        return {
          matched: true,
          id: 'nsu:grade:W',
          intent: 'grade_lookup',
          entities: ['W'],
          lang,
          reply: lang === 'bn'
            ? 'W (Withdrawal) 0.0 point carry kore ebong GPA/CGPA te count hoy na. Week 3 sesh theke week 6 sesh (semester system e week 12) er moddhe drop korle W ashe.'
            : 'W (Withdrawal) carries 0.0 points and is excluded from GPA/CGPA. Dropping from the end of week 3 to the end of week 6 (week 12 in the semester system) shows a W.',
          usedHistory: false,
          sourceLabel: GRADING_POLICY.sourceTitle,
          sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
        };
      }
      if (letter === 'I') {
        return {
          matched: true,
          id: 'nsu:grade:I',
          intent: 'grade_lookup',
          entities: ['I'],
          lang,
          reply: lang === 'bn'
            ? 'I (Incomplete) 0.0 point carry kore ebong GPA/CGPA te count hoy na. Exact clearance deadline amader verified notes e nei — Registrar / Controller of Examinations e confirm korun.'
            : 'I (Incomplete) carries 0.0 points and is excluded from GPA/CGPA. The general clearance deadline is not in our verified notes — confirm with the Registrar or Controller of Examinations.',
          usedHistory: false,
          sourceLabel: GRADING_POLICY.sourceTitle,
          sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
        };
      }
    }

    // 3. Score percentage -> grade ("85% kon grade", "what grade is 90")
    const scoreMatch = trimmed.match(/\b(100|[1-9]?\d)\s*%?\b/);
    if (scoreMatch && /\b(grade|kon\s+grade|which\s+grade|what\s+grade)\b/i.test(norm) && !/\b(cgpa|gpa|waiver|scholarship|retake)\b/i.test(norm)) {
      const score = Number(scoreMatch[1]);
      if (score >= 0 && score <= 100) {
        const entry = GRADING_POLICY.scale.find((s) => score >= s.minScore);
        if (entry) {
          return {
            matched: true,
            id: `nsu:grade_score:${entry.grade}`,
            intent: 'grade_lookup',
            entities: [entry.grade],
            lang,
            reply: lang === 'bn'
              ? `${score}% score holo ${entry.grade} grade (${entry.range}, ${entry.points.toFixed(1)} point).`
              : `A score of ${score}% is ${entry.grade} (${entry.range}, ${entry.points.toFixed(1)} points).`,
            usedHistory: false,
            sourceLabel: GRADING_POLICY.sourceTitle,
            sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
          };
        }
      }
    }

    // 4. Letter grade -> points/range ("what is B+ grade point", "A- koto point", "what score is A")
    if (q.grades.length === 1 && /\b(point|points|gpa|score|range|percent|percentage|marks?|koto|what\s+is)\b/i.test(norm) && !/\b(retake|repeat|drop|waiver|probation)\b/i.test(norm)) {
      const g = q.grades[0];
      const entry = GRADING_POLICY.scale.find((s) => s.grade === g);
      if (entry) {
        return {
          matched: true,
          id: `nsu:grade:${entry.grade}`,
          intent: 'grade_lookup',
          entities: [entry.grade],
          lang,
          reply: lang === 'bn'
            ? `NSU grading scale e ${entry.grade}: ${entry.points.toFixed(1)} point (score range: ${entry.range}).`
            : `On the NSU grading scale, ${entry.grade} is ${entry.points.toFixed(1)} points (score range: ${entry.range}).`,
          usedHistory: false,
          sourceLabel: GRADING_POLICY.sourceTitle,
          sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
        };
      }
    }
  }

  if (intent === 'probation') {
    const p = GRADING_POLICY.policies.find((x) => x.id === 'probation');
    if (p) {
      return {
        matched: true,
        id: 'nsu:probation',
        intent,
        entities: ['probation'],
        lang,
        reply: lang === 'bn'
          ? `CGPA ${GRADING_POLICY.probationThreshold.toFixed(2)} er niche namle probation hoy. 2.00 e firte 3 term somoy paben; na parle 4th term e dismissal hote pare. (Graduate program: 2.75 er niche, EMBA 2.70.)`
          : p.answer,
        usedHistory: false,
        sourceLabel: GRADING_POLICY.sourceTitle,
        sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
      };
    }
  }

  if (intent === 'drop') {
    const pDrop = GRADING_POLICY.policies.find((x) => x.id === 'drop');
    const pW = GRADING_POLICY.policies.find((x) => x.id === 'w');
    if (pDrop && pW) {
      return {
        matched: true,
        id: 'nsu:drop',
        intent,
        entities: ['drop'],
        lang,
        reply: lang === 'bn'
          ? `Course drop er niyom (verified policy):\n- W chara drop: week 3 sesh porjonto (transcript e kichu thakbe na).\n- W soho drop: week 3 sesh theke week 6 sesh porjonto (semester system e week 12). Tarpor drop kora jay na.\nRDS theke advising/drop window check korun.`
          : `Course drop rules (verified policy):\n- Without W: ${pDrop.answer}\n- With W: ${pW.answer}\nCheck your exact term deadline on RDS.`,
        usedHistory: false,
        sourceLabel: GRADING_POLICY.sourceTitle,
        sourceUrl: 'https://www.northsouth.edu/academic/grading-policy.html'
      };
    }
  }

  if (intent === 'semester_courses') {
    const semNum = extractOrdinalSemester(norm);
    if (semNum !== null) {
      const list = COURSES.filter((c) => c.semester === semNum);
      if (list.length > 0) {
        const lines = list.map((c) => `- ${c.code}: ${c.title} (${c.credits} cr)`);
        const credits = list.reduce((sum, c) => sum + (c.choiceGroup ? 0 : c.credits), 0);
        const discCourses = list.filter((c) => c.pdfWebDiscrepancy).map((c) => c.code);
        const discNote = discCourses.length > 0
          ? (lang === 'bn'
            ? `\nNote: ${discCourses.join(', ')} er tottho PDF ar website e alada ache — department e confirm kore nin.`
            : `\nNote: Official PDF and website differ slightly for ${discCourses.join(', ')} — please confirm with the department.`)
          : '';
        return {
          matched: true,
          id: `nsu:semester:${semNum}`,
          intent,
          entities: [`semester-${semNum}`],
          lang,
          reply: lang === 'bn'
            ? `NSU BS-EEE Semester ${semNum} er course list:\n${lines.join('\n')}${discNote}`
            : `NSU BS-EEE Semester ${semNum} courses (excluding choice-group duplicates):\n${lines.join('\n')}${credits ? '' : ''}${discNote}`,
          usedHistory: false,
          sourceLabel: 'NSUEEE Course Map (courses.json)',
          sourceUrl: 'https://nsueee.com/courses/'
        };
      }
    }
  }

  if (intent === 'deadline') {
    // Missing exact semester tuition payment deadline -> answer honestly with official contact!
    return {
      matched: true,
      id: 'nsu:payment_deadline_missing',
      intent,
      entities: ['tuition_deadline'],
      lang,
      reply: lang === 'bn'
        ? 'Ei semester er exact tuition payment last date amader verified data te nei. Doya kore RDS er Accounts/Billing section check korun ba Accounts Office / Registrar Office (registrar@northsouth.edu) e jogajog korun.'
        : 'The exact tuition payment deadline for this semester is not in our verified data yet. Please check your RDS Billing/Accounts section or contact the Accounts / Registrar Office (registrar@northsouth.edu).',
      usedHistory: false,
      sourceLabel: 'NSU Official Notice Check',
      sourceUrl: 'https://www.northsouth.edu/'
    };
  }

  // Note: waiver, capstone_timing, office_contact are intentionally left for preset-matcher when it has richer approved presets,
  // unless we want a clean fallback? Let's let matcher handle them first ONLY if they exist? Actually in index.ts order:
  // Step 8 = Intent engine, Step 9 = Preset matcher! So if we return null here for waiver/capstone/office, Step 9 runs.

  // Task C: Route waiver, capstone timing, and office intents directly to approved active preset by ID.
  if (intent === 'waiver') {
    return renderApprovedPresetById('waiver-categories-tiers', lang, intent, 'NSU tuition waivers');
  }
  if (intent === 'capstone_timing') {
    return renderApprovedPresetById('conflict-capstone-499a-prereqs', lang, intent, 'EEE 499A/499B capstone prerequisites & timing');
  }
  if (intent === 'office_contact') {
    return renderApprovedPresetById('contact-ece-advising', lang, intent, 'ECE department office location & hours');
  }

  // Never let other NSU intents fall through to generic EEE concept definitions!
  if (
    intent === 'probation' ||
    intent === 'drop' ||
    intent === 'semester_courses'
  ) {
    return null;
  }

  // --- 3. Full-form acronym lookup (strictly after course codes, faculty, and NSU policy intents) ---
  const fullFormHit = matchFullFormQuery(trimmed, norm, lang);
  if (fullFormHit) return fullFormHit;

  // --- 3b. EEE Concept entities ---
  const { conceptIds, consumed } = matchConceptsInTokens(q.tokens);

  // Follow-up resolution:
  // (a) Pronoun or pronoun-less short follow-up with NO new entity -> look at last entity in history (course / lab / concept).
  // (b) "vs [other concept]" / "difference with [other concept]" / "compare with [other concept]" / "X er sathe parthokko" -> pair last concept in history with the new concept!
  if (history.length > 0 && !q.isMultiQuestion && !q.hasExtraConditions) {
    const last = getLastEntityFromHistory(history);
    const hasPronounCue = /(?:^(?:or|ar|and|taile|tahole|then)\b|\b(?:er|tar|oitar|etar|its|it|that|this|what about|how about)\b)/i.test(rawQuery.trim());
    const isShortPronounLess = q.tokens.length <= 5 && /\b(prereq|prerequisite|prerequisites|credits?|cr|lab|labs|unlock|unlocks|next|after|semester|sem|formula|formulas|equation|sutro|unit|units|ekok|use|uses|application|applications|why|keno|details?|detail|more|info|aro|bistarito|course)\b/i.test(norm);

    // (b) Concept "vs X" / "difference with X" / "compare with X" / "X er sathe parthokko" follow-up
    const isDiffFollowUpCue = /\b(vs|versus|difference|tofat|parthokko|compare)\b/i.test(norm) || /\bparthokko\b/i.test(trimmed);
    if (conceptIds.length === 1 && last && last.kind === 'concept' && last.id !== conceptIds[0] && isDiffFollowUpCue && q.tokens.length <= 7) {
      const key = [last.id, conceptIds[0]].sort().join('|');
      const diffId = PAIR_DIFF_MAP.get(key);
      const reply = diffId ? getEntryReply(diffId, lang) : null;
      if (diffId && reply) {
        return {
          matched: true,
          id: `followup:eee:${diffId}`,
          intent: 'difference',
          entities: [last.id, conceptIds[0]],
          lang,
          reply,
          usedHistory: true
        };
      }
    }

    // (a) Zero new entities -> resolve against last course / lab / concept in history
    if (conceptIds.length === 0 && last && (hasPronounCue || isShortPronounLess)) {
      if (last.kind === 'course') {
        const course = COURSE_BY_CODE.get(last.code)!;
        let cIntent: IntentType | null = null;
        if (/\b(unlock|unlocks|next|after)\b/i.test(norm)) cIntent = 'course_unlocks';
        else if (/\b(lab|labs|theory)\b/i.test(norm)) cIntent = 'course_lab';
        else if (/\b(credit|credits|cr)\b/i.test(norm)) cIntent = 'course_credits';
        else if (/\b(prereq|prerequisite|prerequisites|before|age)\b/i.test(norm)) cIntent = 'course_prereq';
        else if (/\b(semester|sem)\b/i.test(norm)) cIntent = 'course_semester';
        else if (/\b(details?|detail|more|info|aro|bistarito)\b/i.test(norm) || intent === 'define') cIntent = 'course_info';
        if (cIntent) {
          return {
            matched: true,
            id: `followup:course:${course.code}:${cIntent}`,
            intent: cIntent,
            entities: [course.code],
            lang,
            reply: renderCourseAnswer(course, cIntent, lang),
            usedHistory: true,
            sourceLabel: 'NSUEEE Course Map (courses.json)',
            sourceUrl: 'https://nsueee.com/courses/'
          };
        }
      } else if (last.kind === 'lab') {
        const lab = LABS.find((l) => l.id === last.id);
        if (lab) {
          if (/\b(details?|detail|more|info|aro|bistarito)\b/i.test(norm)) {
            return {
              matched: true,
              id: `followup:lab:${lab.id}:details`,
              intent: 'course_lab',
              entities: [lab.id],
              lang,
              reply: renderLabAnswer(lab, true),
              usedHistory: true,
              sourceLabel: 'NSUEEE Labs (labs.json)',
              sourceUrl: 'https://nsueee.com/infos/'
            };
          }
          if (/\b(credit|credits|cr|course|prereq|prerequisite|prerequisites)\b/i.test(norm)) {
            return {
              matched: true,
              id: `followup:lab:${lab.id}:course_info`,
              intent: 'course_lab',
              entities: [lab.id],
              lang,
              reply: lang === 'bn'
                ? `${lab.name} er specific course code, credit ba prerequisite labs.json e save kora nei. Course Map (/courses/) e lab course code likhe (jemon: EEE 141L) exact credit ar prereq dekhun.`
                : `Specific course credits and prerequisites for ${lab.name} are not stored in the lab equipment summary. Ask with the lab course code (e.g., EEE 141L) or check the Course Map (/courses/).`,
              usedHistory: true,
              sourceLabel: 'NSUEEE Labs & Course Map',
              sourceUrl: 'https://nsueee.com/courses/'
            };
          }
        }
      } else if (last.kind === 'concept') {
        const concept = CONCEPT_BY_ID.get(last.id);
        if (concept) {
          const followIntent: IntentType | null =
            intent === 'formula' || intent === 'unit' || intent === 'use' || intent === 'why' || intent === 'define'
              ? intent
              : /\b(details?|detail|more|info|aro|bistarito)\b/i.test(norm)
                ? 'define'
                : null;
          if (followIntent) {
            const entryId = pickConceptEntryId(concept, followIntent);
            const reply = entryId ? getEntryReply(entryId, lang) : null;
            if (entryId && reply) {
              return {
                matched: true,
                id: `followup:eee:${entryId}`,
                intent: followIntent,
                entities: [concept.id],
                lang,
                reply,
                usedHistory: true
              };
            }
          }
        }
      }
    }
  }

  if (conceptIds.length === 0) return null;

  // Coverage rule: check for uncovered meaningful words
  if (hasUncoveredMeaningfulWords(q.tokens, consumed)) return null;

  // --- 3a. Two concepts + difference intent ---
  if (conceptIds.length === 2 && intent === 'difference') {
    const key = [conceptIds[0], conceptIds[1]].sort().join('|');
    const diffId = PAIR_DIFF_MAP.get(key);
    if (!diffId) return null; // Pass on if no verified comparison entry exists
    const reply = getEntryReply(diffId, lang);
    if (!reply) return null;
    return {
      matched: true,
      id: `eee:${diffId}`,
      intent: 'difference',
      entities: conceptIds,
      lang,
      reply,
      usedHistory: false
    };
  }

  // --- 3a-bis. Multi-way (3 or 4 concept) comparisons ---
  if ((conceptIds.length === 3 || conceptIds.length === 4) && intent === 'difference') {
    const sortedKey = [...conceptIds].sort().join('|');
    const diffId = MULTI_DIFF_MAP[sortedKey];
    if (diffId) {
      const reply = getEntryReply(diffId, lang);
      if (reply) {
        return {
          matched: true,
          id: `eee:${diffId}`,
          intent: 'difference',
          entities: conceptIds,
          lang,
          reply,
          usedHistory: false
        };
      }
    }
    return null;
  }

  // --- 3b. Two concepts sharing the exact same target entry (e.g. silicon/germanium why, or lpf + cutoff frequency formula) ---
  if (conceptIds.length === 2 && intent && intent !== 'difference') {
    const c1 = CONCEPT_BY_ID.get(conceptIds[0]);
    const c2 = CONCEPT_BY_ID.get(conceptIds[1]);
    const sharedId1 = c1 ? pickConceptEntryId(c1, intent) : null;
    const sharedId2 = c2 ? pickConceptEntryId(c2, intent) : null;
    if (sharedId1 && sharedId1 === sharedId2) {
      const reply = getEntryReply(sharedId1, lang);
      if (reply) {
        return {
          matched: true,
          id: `eee:${sharedId1}`,
          intent,
          entities: conceptIds,
          lang,
          reply,
          usedHistory: false
        };
      }
    }
    if (!/\b(and|ar|ebong|dutai|duita|duiti|both)\b/i.test(rawQuery)) return null;
  }

  // --- 3c. Two concepts joined by "and / ar / dutai" -> return both answers ---
  if (conceptIds.length === 2 && /\b(and|ar|ebong|dutai|duita|duiti|both)\b/i.test(rawQuery)) {
    const c1 = CONCEPT_BY_ID.get(conceptIds[0]);
    const c2 = CONCEPT_BY_ID.get(conceptIds[1]);
    if (!c1 || !c2) return null;
    const useIntent: IntentType = intent === 'formula' ? 'formula' : intent === 'unit' ? 'unit' : 'define';
    const id1 = pickConceptEntryId(c1, useIntent);
    const id2 = pickConceptEntryId(c2, useIntent);
    const r1 = id1 ? getEntryReply(id1, lang) : null;
    const r2 = id2 ? getEntryReply(id2, lang) : null;
    if (!r1 || !r2) return null;
    return {
      matched: true,
      id: `eee:both:${id1}+${id2}`,
      intent: useIntent,
      entities: conceptIds,
      lang,
      reply: `${r1}\n\n${r2}`,
      usedHistory: false
    };
  }

  // --- 3c. Single concept ---
  if (conceptIds.length === 1) {
    const concept = CONCEPT_BY_ID.get(conceptIds[0]);
    if (!concept) return null;
    const resolvedIntent: IntentType = intent ?? 'define';

    // Special case: "difference" with only 1 concept -> pass on
    if (resolvedIntent === 'difference') return null;

    const entryId = pickConceptEntryId(concept, resolvedIntent);
    if (!entryId) return null;
    const reply = getEntryReply(entryId, lang);
    if (!reply) return null;
    return {
      matched: true,
      id: `eee:${entryId}`,
      intent: resolvedIntent,
      entities: [concept.id],
      lang,
      reply,
      usedHistory: false
    };
  }

  return null;
}
