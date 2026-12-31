import { normalizeVoiceTranscript } from '../src/utils/bn-to-banglish.ts';

/**
 * Comprehensive benchmark of realistic NSU BS-EEE spoken Bangla, Banglish,
 * and English ASR outputs -> expected TIPOLI-ready Banglish/English text.
 */
const CASES = [
  // --- Course codes, labs, capstone ---
  ['bn', 'ইইই ১৪১ এর প্রিরিকুইজিট কি?', 'EEE 141 er prerequisite ki?'],
  ['bn', 'ইইই ১৪১ এল কবে?', 'EEE 141L kobe?'],
  ['bn', 'ইইই ৪৯৮ আর ক্রেডিট কত?', 'EEE 498R credit koto?'],
  ['bn', 'ইইই ৪৯৯ এ এর নিয়ম কি?', 'EEE 499A er rule ki?'],
  ['bn', 'ইইই ৪৯৯ বি কখন নিতে পারবো?', 'EEE 499B kokhon nite parbo?'],
  ['bn', 'ট্রিপল ই ১৪১ এর ক্রেডিট কত?', 'EEE 141 er credit koto?'],
  ['bn', 'সিএসই ১১৫ এর ল্যাব আছে?', 'CSE 115 er lab ache?'],
  ['bn', 'ইটিই ১৪১ এর প্রিরিকুইজিট কি?', 'ETE 141 er prerequisite ki?'],
  ['bn', 'ইএনজি ১০২ এর ক্রেডিট কত?', 'ENG 102 er credit koto?'],
  ['bn', 'এমএটি ১২০ ক্রেডিট কত?', 'MAT 120 credit koto?'],
  ['bn', 'পিএইচওয়াই ১০৭ ল্যাব আছে?', 'PHY 107 lab ache?'],
  ['bn', 'সিএইচই ১০১ এর ক্রেডিট কত?', 'CHE 101 er credit koto?'],
  ['bn', 'বিআইও ১০৩ এর ল্যাব লাগবে?', 'BIO 103 er lab lagbe?'],
  ['bn', 'পিএইচআই ১০১ কোন সেমিস্টার?', 'PHI 101 kon semester?'],
  ['bn', 'এলবিএ ১০১ এর ক্রেডিট কত?', 'LBA 101 er credit koto?'],
  ['bn', 'এইচআইএস ১০১ ক্রেডিট কত?', 'HIS 101 credit koto?'],
  ['bn', 'ইইই ১৪১ এর ল্যাব রুম কোথায়?', 'EEE 141 er lab room kothay?'],
  ['bn', 'সিইই ২১০ এর প্রিরিকুইজিট কি?', 'CEE 210 er prerequisite ki?'],
  ['bn', 'ইসিও ১০১ ক্রেডিট কত?', 'ECO 101 credit koto?'],
  ['bn', 'EEE 141 এর ক্রেডিট কত এবং ল্যাব আছে?', 'EEE 141 er credit koto ebong lab ache?'],

  // --- Tuition, batches, fees, waivers ---
  ['bn', '২৬১ ব্যাচের টিউশন ফি কত?', '261 batch er tuition fee koto?'],
  ['bn', '২৫১ ব্যাচের পার ক্রেডিট কত টাকা?', '251 batch er per credit koto taka?'],
  ['bn', '২৪২ ব্যাচে টিউশন ফি কত?', '242 batch e tuition fee koto?'],
  ['bn', 'টিউশন ফির লাস্ট ডেট কবে?', 'tuition fee er last date kobe?'],
  ['bn', 'ওয়েভারের নিয়ম কি?', 'waiver er rule ki?'],
  ['bn', 'স্কলারশিপের জন্য সিজিপিএ কত লাগবে?', 'scholarship er jonno cgpa koto lagbe?'],
  ['bn', 'রিফান্ড পলিসি কি?', 'refund policy ki?'],
  ['bn', 'ব্যাচের বেতন কত?', 'batch er tuition koto?'],
  ['bn', 'ওয়েভার রাখতে কত সিজিপিএ লাগবে?', 'waiver rakhte koto cgpa lagbe?'],
  ['bn', 'বৃত্তি কিভাবে পাবো?', 'scholarship kivabe pabo?'],

  // --- Grades, retake, probation ---
  ['bn', 'বি প্লাস রিটেক করা যাবে?', 'B+ retake kora jabe?'],
  ['bn', 'এ মাইনাস রিটেক করা যাবে না?', 'A- retake kora jabe na?'],
  ['bn', 'সি প্লাস এর গ্রেড পয়েন্ট কত?', 'C+ er grade point koto?'],
  ['bn', 'ডি প্লাস পেলে কি রিটেক করতে হবে?', 'D+ pele ki retake korte hobe?'],
  ['bn', 'সিজিপিএ কত লাগবে প্রোবেশন থেকে?', 'cgpa koto lagbe probation theke?'],
  ['bn', 'প্রোবেশনে পড়লে কি হবে?', 'probation e porle ki hobe?'],
  ['bn', 'প্রোবেশনের নিয়ম কি?', 'probation er rule ki?'],
  ['bn', 'সি জি পি এ কিভাবে ক্যালকুলেট করব?', 'cgpa kivabe calculator korbo?'],
  ['bn', 'গ্রেডের লিস্ট দাও।', 'grade er list dao.'],
  ['bn', 'রিটেকের নিয়ম কি?', 'retake er rule ki?'],
  ['bn', 'বি মাইনাস কি পাস?', 'B- ki pass?'],
  ['bn', 'সি মাইনাস রিটেক করতে পারব?', 'C- retake korte parbo?'],
  ['bn', 'ফেইল করলে কি করতে হবে?', 'fail korle ki korte hobe?'],
  ['bn', 'গ্রেডিং পলিসি কি?', 'grading policy ki?'],

  // --- Advising, semesters, phases, exams ---
  ['bn', 'স্প্রিং ২০২৭ এডভাইজিং ফেজ ২ কবে?', 'spring 2027 advising phase 2 kobe?'],
  ['bn', 'সামার ২০২৬ রেজিস্ট্রেশন কবে শুরু?', 'summer 2026 registration kobe start?'],
  ['bn', 'ফল ২০২৬ ফাইনাল এক্সাম কবে?', 'fall 2026 final exam kobe?'],
  ['bn', 'মিডটার্ম এক্সাম কবে থেকে?', 'midterm exam kobe theke?'],
  ['bn', 'ফেজ ১ কবে শুরু হবে?', 'phase 1 kobe start hobe?'],
  ['bn', 'ফেজ ৩ এডভাইজিং কবে?', 'phase 3 advising kobe?'],
  ['bn', 'অ্যাডভাইজিংয়ের ডেডলাইন কবে?', 'advising er deadline kobe?'],
  ['bn', 'কোর্স ড্রপ করার লাস্ট ডেট কবে?', 'course drop korar last date kobe?'],
  ['bn', 'সেমিস্টারের শেষ দিন কবে?', 'semester er end din kobe?'],
  ['bn', 'ফাইনালের শিডিউল কোথায়?', 'final er schedule kothay?'],
  ['bn', 'মিডটার্মের ডেডলাইন কবে।', 'midterm er deadline kobe.'],
  ['bn', 'একাডেমিক ক্যালেন্ডার কোথায় পাবো?', 'academic calendar kothay pabo?'],
  ['bn', 'সেমিস্টার ড্রপ কিভাবে করব?', 'semester drop kivabe korbo?'],
  ['bn', 'ফেজ দুই কবে?', 'phase 2 kobe?'],
  ['bn', 'ফেজ তিন কবে?', 'phase 3 kobe?'],
  ['bn', 'উইথড্র ডেডলাইন কবে?', 'withdraw deadline kobe?'],

  // --- Inflections (compositional suffixes) ---
  ['bn', 'কোর্সের ডিটেলস দাও।', 'course er details dao.'],
  ['bn', 'ল্যাবের রুম কোথায়?', 'lab er room kothay?'],
  ['bn', 'ল্যাবে কি করতে হবে?', 'lab e ki korte hobe?'],
  ['bn', 'এক্সামের সময় কত?', 'exam er time koto?'],
  ['bn', 'অফিসে কখন যাব?', 'office e kokhon jabo?'],
  ['bn', 'লাইব্রেরিতে কখন খোলা?', 'library te kokhon khola?'],
  ['bn', 'ডিপার্টমেন্টের ইমেইল কি?', 'department er email ki?'],
  ['bn', 'ক্লাবের মেম্বার কিভাবে হব?', 'club er member kivabe hobo?'],
  ['bn', 'নোটিশের লিংক দাও।', 'notice er link dao.'],
  ['bn', 'ক্রেডিটের দাম কত?', 'credit er dam koto?'],
  ['bn', 'ক্যাপস্টোনের নিয়ম কি?', 'capstone er rule ki?'],
  ['bn', 'ইন্টার্নশিপের জন্য কত ক্রেডিট লাগবে?', 'internship er jonno koto credit lagbe?'],
  ['bn', 'সিলেবাসের পিডিএফ দাও।', 'syllabus er pdf dao.'],
  ['bn', 'সার্টিফিকেটের জন্য কি কি লাগবে?', 'certificate er jonno ki ki lagbe?'],
  ['bn', 'ট্রান্সক্রিপ্টের ফি কত?', 'transcript er fee koto?'],

  // --- Campus, clubs, offices, conduct ---
  ['bn', 'এনএসইউ লাইব্রেরি কখন খোলা?', 'NSU library kokhon khola?'],
  ['bn', 'আইইইই স্টুডেন্ট চ্যাপ্টার কিভাবে জয়েন করব?', 'IEEE student chapter kivabe join korbo?'],
  ['bn', 'এসিএম ক্লাব সম্পর্কে বলো।', 'ACM club shomporke bolo.'],
  ['bn', 'ডিএমপি ফ্যাকাল্টি লিস্ট দাও।', 'DMP faculty list dao.'],
  ['bn', 'ইসিই চেয়ারম্যানের অফিস কোথায়?', 'ECE chair er office kothay?'],
  ['bn', 'ক্যাম্পাসে ধূমপান করা যাবে?', 'campus e smoking kora jabe?'],
  ['bn', 'হাজিরা কত শতাংশ লাগবে?', 'attendance koto percent lagbe?'],
  ['bn', 'নকল করলে কি হবে?', 'cheating korle ki hobe?'],
  ['bn', 'কোড অফ কন্ডাক্ট কোথায়?', 'code of conduct kothay?'],
  ['bn', 'যোগাযোগের ফোন নাম্বার কি?', 'contact er phone number ki?'],
  ['bn', 'আরডিএস হেল্পডেস্ক ইমেইল কি?', 'RDS helpdesk email ki?'],
  ['bn', 'আইইবি সার্টিফিকেট কিভাবে পাব?', 'IEB certificate kivabe pabo?'],

  // --- English mode post-corrections ---
  ['en', 'triple e 141 prerequisites?', 'EEE 141 prerequisites?'],
  ['en', 'tripoli 141 el lab room?', 'EEE 141L lab room?'],
  ['en', 'can i retake a b plus?', 'can i retake a B+?'],
  ['en', 'what is my c g p a after a minus?', 'what is my cgpa after A-?'],
  ['en', 'when is n s u phase two advising?', 'when is NSU phase 2 advising?'],
  ['en', 'i e e e student branch contact?', 'IEEE student branch contact?'],
  ['en', 'eee498r credit?', 'EEE 498R credit?'],
  ['en', 'eee499a eligibility?', 'EEE 499A eligibility?'],
  ['en', 'cse 115 el credits?', 'CSE 115L credits?'],
  ['en', 'r d s login help?', 'RDS login help?'],
  ['en', 'i e b accreditation?', 'IEB accreditation?'],
  ['en', 'a c m club join?', 'ACM club join?'],
  ['en', 'when is phase three advising?', 'when is phase 3 advising?'],

  // --- Messy real-world ASR edge cases ---
  ['bn', 'ইইই-এর ক্রেডিট কত?', 'EEE er credit koto?'],
  ['bn', 'NSU-তে ভর্তি কবে?', 'NSU te admission kobe?'],
  ['bn', 'CGPA-এর হিসাব কিভাবে করব?', 'CGPA er hishab kivabe korbo?'],
  ['bn', 'ল্যাবগুলো কোথায়?', 'lab gulo kothay?'],
  ['bn', 'কোর্সগুলো কি কি?', 'course gulo ki ki?'],
  ['bn', 'ফ্যাকাল্টিদের ইমেইল কোথায়?', 'faculty der email kothay?'],
  ['bn', 'সিএসই ১১৫ এল এর প্রিরিকুইজিট কি?', 'CSE 115L er prerequisite ki?'],
  ['bn', 'ইইই ৪৯৮ আর এর ক্রেডিট কত?', 'EEE 498R er credit koto?'],
  ['bn', 'ইইই ৪৯৯ এ এবং ৪৯৯ বি কখন?', 'EEE 499A ebong 499B kokhon?'],
  ['bn', '২৬১-এ টিউশন ফি কত?', '261 e tuition fee koto?'],
  ['bn', 'ডিপ্লোমা না, বিএসই ইইই ক্রেডিট কত?', 'diploma na, bse EEE credit koto?'],
  ['bn', 'এক্সাম-এর সিলেবাস দাও।', 'exam er syllabus dao.'],
  ['en', 'eee141l prereq?', 'EEE 141L prereq?'],
  ['en', 'mat 120 and phy 107 el?', 'MAT 120 and PHY 107L?'],
  ['en', 'can i take see g p a waiver?', 'can i take cgpa waiver?'],

  // --- Deep-research EEE technical terms & Dhaka colloquial Banglish ---
  ['bn', 'ইইই ২৪১ এল এর জন্য কোন স্যার ভালো', 'EEE 241L er jonno kon sir bhalo'],
  ['bn', 'সিট খালি আছে নাকি', 'seat khali ache naki'],
  ['bn', 'কোর্স ড্রপ খাইলে কি হবে', 'course drop khaile ki hobe'],
  ['bn', 'রিটেক মারলে cgpa কত পামু', 'retake marle cgpa koto pabo'],
  ['bn', 'ইইই ৪৯৯ এ আর ইইই ৪৯৯ বি ক্যামনে নিমু', 'EEE 499A ar EEE 499B kivabe nibo'],
  ['bn', 'ওয়েভার রিনিউ করতে cgpa কত লাগবে', 'waiver renew korte cgpa koto lagbe'],
  ['bn', 'প্রবেশন থেকে বের হবো ক্যামনে', 'probation theke ber hobo kivabe'],
  ['bn', 'এক্সটার্নাল ক্রেডিট ট্রান্সফার ক্যামনে করুম', 'external credit transfer kivabe korbo'],
  ['bn', 'প্রভিশনাল সার্টিফিকেট কবে পাবো', 'provisional certificate kobe pabo'],
  ['bn', 'থেভেনিন থিওরেম আর নর্টন থিওরেম বুঝাও', 'thevenin theorem ar norton theorem bujhao'],
  ['bn', 'ওপ অ্যাম্প আর মসফেট ল্যাব রিপোর্ট জমা', 'op-amp ar MOSFET lab report joma'],
  ['bn', 'ফুরিয়ার ট্রান্সফর্ম আর ল্যাপ্লাস ট্রান্সফর্ম কঠিন', 'fourier transform ar laplace transform kothin'],
  ['bn', 'অসিলোস্কোপ মাল্টিমিটার আর ব্রেডবোর্ড কোথায় আছে', 'oscilloscope multimeter ar breadboard kothay ache'],
  ['bn', 'ম্যাটল্যাব সিমুলিঙ্ক আর ভেরিলগ এইচডিএল', 'matlab simulink ar verilog HDL'],
  ['bn', 'আইইবি অ্যাক্রেডিটেশন আছে নাকি', 'IEB accreditation ache naki'],
  ['bn', 'সেকশন চেঞ্জ করতে কি করুম', 'section change korte ki korbo'],
  ['bn', 'লাইব্রেরি খোলা কখন আর পার্কিং পাওয়া যায়', 'library khola kokhon ar parking paowa jay'],
  ['bn', 'ট্রিপল ই ওয়ান ফোর ওয়ান কোর্সের প্রিরিকুইজিট কি', 'EEE 141 course er prerequisite ki'],
  ['bn', 'অ্যাড ড্রপের লাস্ট ডেট কবে', 'add drop er last date kobe'],
  ['bn', 'পাওয়ার সিস্টেম কোর্সটা কেমন', 'power system course ta kemon'],
  ['bn', 'ফোর নাইন নাইন এ ক্যামনে নিমু', '499A kivabe nibo'],
  ['bn', 'ফোর নাইনটি এইট আর ইন্টার্নশিপ কখন করব', '498R internship kokhon korbo'],
  ['bn', 'মসফেট বায়াসিং ক্যামনে করে', 'MOSFET biasing kivabe kore'],
  ['bn', 'ফেজ টু প্রবেশন ক্লিয়ার করব কিভাবে', 'phase 2 probation clear korbo kivabe'],
  ['bn', 'ক্রেডিট ট্রান্সফার ক্যামনে করুম', 'credit transfer kivabe korbo'],
  ['bn', 'ট্রান্সক্রিপ্ট কই পামু', 'transcript kothay pabo'],
  ['bn', 'অফিস আওয়ার কয়টা থেকে', 'office hour koyta theke'],
  ['en', 'what is the pre requisite for triple e 141', 'what is the prerequisite for EEE 141'],
  ['en', 'eye triple e student branch at n s u', 'IEEE student branch at NSU'],
  ['en', 'see g p a needed for waver renewal', 'cgpa needed for waiver renewal'],
  ['en', 'how to log in to are d s in phase to advising', 'how to log in to RDS in phase 2 advising'],
  ['en', 'i got b minus in moss fet lab', 'i got B- in MOSFET lab'],
  ['en', 'for year transform versus la place transform', 'fourier transform versus laplace transform'],
  ['en', 'can i take four nine nine a and four nine eight r', 'can i take 499A and 498R'],
  ['en', 'very log and simu link on are due no', 'verilog and simulink on arduino'],
  ['en', 'pro visional certificate and trans script after con vocation', 'provisional certificate and transcript after convocation'],
  ['en', 'is c plus plus needed for triple e', 'is C++ needed for EEE'],
  ['en', 'what is phase to phase voltage', 'what is phase to phase voltage'],
  ['en', 'tuition wafer for silicon wafer course', 'tuition waiver for silicon wafer course'],
  ['en', 'a d v i s i n g slip in are d s', 'advising slip in RDS'],

  // --- Live screenshot regressions & filler cleanup ---
  ['bn', 'ইইই এর একটা কোর্স সাজেস্ট করো.. hum', 'EEE er ekta course suggest koro'],
  ['bn', 'আমি 2nd সেমিস্টারে আছি.. jak.', 'ami 2nd semester e achi'],
  ['bn', 'তুমি কেমন আছো. oh.', 'tumi kemon acho'],
  ['bn', 'সবকিছু ঠিকঠাক', 'sobkichu thikthak'],

  // --- Fuzzy NSU/EEE spelling auto-fix tests ---
  ['en', 'what is the tution fee for semister 2?', 'what is the tuition fee for semester 2?'],
  ['en', 'prereqisit for EEE 141?', 'prerequisite for EEE 141?'],
  ['en', 'scholership and probasion rules', 'scholarship and probation rules'],
  ['en', 'need transcirpt and certificte', 'need transcript and certificate']
];

let pass = 0;
const failures = [];
for (const [lang, input, expected] of CASES) {
  const actual = normalizeVoiceTranscript(input, lang);
  if (actual === expected) {
    pass++;
  } else {
    failures.push({ lang, input, expected, actual });
  }
}

const pct = ((pass / CASES.length) * 100).toFixed(1);
console.log(`SCORE: ${pass}/${CASES.length} (${pct}%) exact matches`);
if (failures.length) {
  console.log('\nMISMATCHES:');
  for (const f of failures) {
    console.log(`  [${f.lang}] ${f.input}`);
    console.log(`    expected: ${f.expected}`);
    console.log(`    actual:   ${f.actual}`);
  }
}
