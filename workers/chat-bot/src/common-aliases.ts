// Common-question extra phrasings (short-form, typo, Banglish, mixed, and English)
// and top 20 highest-impact pending_approval entries for verification.
// Pure TypeScript data module — does not mutate any preset JSON or approval state.

export const COMMON_EXTRA_VARIANTS: Record<string, string[]> = {
  // === 1. Advising (3) ===
  'adv-spring27-phase2': [
    'sp27 phase 2 advising',
    'spring 27 p2 advisng date',
    'spring 2027 phase 2 schedule kobe',
    'spring 27 er p2 advising kobe shuru',
    'spring 2027 phase-2 tarikh ki',
    'rds spring 27 phase 2 date',
    'spring 2027 phase 2 advizing kobe sesh',
    'phase 2 advising spring 27 confirm ki',
    'spring27 phase2 advising dates'
  ],
  'adv-spring27-phase3': [
    'sp27 phase 3 advising',
    'spring 27 p3 advisng date',
    'spring 2027 phase 3 schedule kobe',
    'spring 27 er p3 advising kobe sesh',
    'spring 2027 dept chair advising tarikh',
    'chair advising date spring 27',
    'spring 2027 phase 3 advizing tarikh kobe',
    'phase 3 chair advising spring 27',
    'spring27 phase3 advising dates'
  ],
  'pol-advising-3-phases': [
    'nsu 3 phase advising system',
    'online advising 3 phases explained',
    'phase 1 pre-advised courses rule',
    'phase 1 vs phase 2 vs phase 3 nsu',
    'advising phase 3 auto slot niyom',
    'faculty evaluation mandatory before advising phase 1',
    'pre-advised chara phase 1 e course dekhabe',
    'nsu advisng 3 phase kivabe chole'
  ],

  // === 2. Fees (7) ===
  'fee-per-credit-261': [
    '261 batch per credit tution',
    'sp26 per credit fee eee',
    'id 261+ ek credit koto tk',
    'bs eee 8000 bdt per credit',
    '261 onwards tution rate per cr',
    'batch 261 er 1 credit tution koto',
    'new batch 261 credit cost nsu',
    'spring 2026 per cr tution eee',
    '261 batch tution fee per credit koto'
  ],
  'fee-fixed-semester': [
    'fixed non tuition fee per sem',
    'nsu semester fixed charges 10500',
    'comp lab science lab fee koto',
    'library fee 2000 activity fee 3000',
    'fixed semster fee breakdown nsu',
    'proti sem e lab library activity fee',
    'tuition bade sem e 10500 tk',
    'science lab fee 2500 computer lab 3000'
  ],
  'fee-total-130-261': [
    'total 130 cr cost batch 261',
    '4 year bs eee cost 261',
    '1,166,000 bdt total bseee cost breakdown',
    '12 sem bseee full cost 261',
    'eee 130 credit total khoroch 261',
    'full bs-eee tution 1,040,000 bdt fixed 126k',
    '261 batch 4 bochor eee total tk',
    '130 credit degree total fee 261'
  ],
  'fee-refund-drop': [
    'drop course refund window nsu',
    '50% drop refund week 2 3',
    '100% refund before classes start',
    '0% refund after week 3 drop',
    'drop korle 50% tk ferot kobe',
    'week 3 er por drop e ferot pabo',
    'are admission fixed fees refundable drop',
    'nsu tution refund percent on drop'
  ],
  'fee-payment-modes': [
    'accepted tution payment methods nsu',
    'pay order bank draft tuition nsu',
    'personal cheque allowed for tuition',
    'debit credit card nsu fee payment',
    'account transfer diye tution deya jabe',
    'nsu fee payment bank mode gulo ki',
    'cash ba card e tution pay kora jay',
    'pay order diye nsu tution joma'
  ],
  'fee-admission-one-time': [
    'one time admision fee nsu',
    '36000 admision fee breakdown',
    '25000 admission 10000 caution 1000 rfid',
    'rfid card fee 1000 admision',
    'o a level cert verification 700',
    'notun vorti one time fee koto tk',
    'admision er somoy caution money koto',
    'nsu addmision fee 25000 non refundable'
  ],
  'fee-retake-full-tuition': [
    'separate retake fee nsu',
    'discounted retake tuition fee eee',
    'retak course cost batch 261',
    'retake full per credit 8000 bdt fee',
    'retake korle kom taka lage ki',
    'course retak e alada kono fee ache',
    '261 batch retake 1 credit fee koto',
    'repeat course full tuition fee nsu'
  ],

  // === 3. Waivers (7) ===
  'waiver-100-merit-renewal': [
    '100% merit waivar 3.25 cgpa',
    'full merit scholarship below 3.25 cgpa',
    '100% waivar drops to 50% rule',
    '100% merit waiver discontinued below 3.00',
    '100% waiver 24 cr yearly 500 renewal',
    '100% merit waivar e lab fee lage',
    '100 percent merit waiver cgpa koto',
    '100% merit waiver rakhte 3.25 lagbe'
  ],
  'waiver-categories-tiers': [
    '7 nsu waiver categories list',
    'private university act 2010 waivers nsu',
    'nsu scholarship tiers 100 75 50 35 30 25 20',
    'all financial aid categories nsu',
    'disbursed waivar percentage tiers',
    'ki ki type er waivar dey nsu',
    'work study ar need based aid category',
    'nsu te scholership tier gulo ki'
  ],
  'waiver-siblings': [
    'nsu siblings facility 25%',
    '25% sibling waivar rule',
    'brother sister studying together waiver',
    'siblings scholership eligibility nsu',
    'dui bhai bon porle 25% waivar',
    'sibling discount duijoner jonnoi ki',
    'bon er sathe nsu te sibling waivar',
    'bhai bon eksathe porar waiver niyom'
  ],
  'waiver-woff-rules': [
    'woff quota 2.75 cgpa ug',
    'woff grad 3.00 cgpa rule',
    'freedom fighter 27 cr 2 sem',
    'ministry verification woff nsu',
    'woff first come first served rule',
    'liberation war quota waivar nsu',
    'woff quota te 2 sem e 27 credit',
    'freedom fighter waivar cgpa koto ug'
  ],
  'waiver-admission-merit': [
    'top 10 admission test 100% waivar',
    'ssc 5.00 hsc 4.80 admission waiver',
    '7 a o level 3 a a level waiver',
    'freshman admission merit scholership nsu',
    'excl 4th subject hsc 4.80 waiver',
    'addmision test top 10 full waiver',
    'o a level koto A te admission waivar',
    'vorti porikkhay top 10 100% waivar'
  ],
  'waiver-alumni-ms': [
    'nsu alumni 50% masters waivar',
    'ms eee waiver for bseee alumni',
    'ug 3.80 cgpa graduate 50% alumni waiver',
    'bseee graduate ms-eee discount',
    'alumni scholership nsu grad program',
    'nsu undergrad 3.80 ms waivar koto',
    'alumni der ms-eee te 50% discount',
    'nsu masters alumni waiver cgpa'
  ],
  'proc-fao-apply': [
    'prime bank bashundhara fao form',
    'continuing student financial aid form 1000',
    'min 9 credits 2.75 cgpa fao apply',
    'fao application steps register first',
    'kotha theke financial aid form kinbo',
    'fao form er dam 1000 tk naki',
    'continuing student aid apply 9 cr',
    'prime bank theke fao form kine submit'
  ],

  // === 4. Retake (2) ===
  'pol-retake-grade-counting': [
    'best grade counts after retake',
    'lower retake grade hurts cgpa',
    'all retake grades appear on transcript',
    'f grade stays until replaced retake',
    'retake er por kon grade count hoy',
    'retak e kharap grade pele problem hobe',
    'ager grade transcript theke muche jay',
    'retake best grade rule transcript nsu'
  ],
  'pol-retake-waiver-excluded': [
    'waiver exclude extra courses beyond degree',
    'waiver scholarship exclude retake courses',
    'scholarship extra courses degree credits',
    'do scholarships cover repeat courses',
    'degree er baire extra course waivar',
    'retake course er taka waivar dey na',
    '100% waiver e retake er taka lagbe',
    'waiver scholarship ki repeat course fee cover'
  ],

  // === 5. Drop (1) ===
  'pol-course-drop-window': [
    'drop before week 3 no transcript',
    'week 3 to week 12 w grade',
    'w grade 0.0 gpa weight nsu',
    'last week to withdraw with w',
    'course withdraw w transcript rule',
    'week 3 er age drop korle transcript e thake',
    'w grade er jonno last week 12 naki',
    'drop korle kokhon w grade pore'
  ],

  // === 6. Transfer (3) ===
  'proc-internal-transfer-ece': [
    'switch cse to bseee form',
    'ete to eee internal tranfer',
    'within ece major change application form',
    'cse to eee anytime form nsu',
    'ece dept er moddhe major change',
    'cse ba ete theke eee tranfer niyom',
    'within ece change of major minimum',
    'ete theke bs-eee te shift form'
  ],
  'proc-internal-transfer-other-dept': [
    'non-ece to bseee major change',
    'bba to eee internal tranfer',
    'economics to eee 27 cr 3.00',
    'arc recommendation registrar major change',
    'other dept to eee head request',
    'onno department theke eee te tranfer',
    'non ece dept major change approvals',
    'bba ba eco theke eee te 3.00 cgpa'
  ],
  'proc-external-transfer-steps': [
    'external tranfer documents to ece',
    'syllabi transcripts transfer week 3',
    'equivalence committee transfer steps',
    'transferred credits count in nsu cgpa',
    'prior gpa 2.00 external admission transfer',
    'external tranfer form kobe joma dite hoy',
    'transfer process documnts syllabi ece office',
    'external transfer deadline end of week 3'
  ],

  // === 7. Credits (1) ===
  'pol-ece-credit-limit': [
    'ece max 14 credits per sem',
    '15 credits 3.50 cgpa ece',
    'ece credit overload written permission',
    'bs-eee max semster credit limit',
    '1 sem e maximum 14 cr eee',
    '3.50 cgpa hole 15 credit newa jay',
    '15 cr er beshi overload rule ece',
    'eee max credit per semister koto'
  ],

  // === 8. Internship (4) ===
  'curr-498r-concurrent-rule': [
    'other course with 498r intership',
    'noc host company and ece 498r',
    'register extra class during 498r',
    'concurrent course permission 498r',
    '498r er sathe class nite noc',
    'intership sem e onno course allow',
    'both company ece noc rule 498r',
    'another course during 498r semester'
  ],
  'curr-498r-hours-ineligible': [
    '498r 320 hours 8-12 weeks',
    '40 consecutive days 498r valid',
    'over 20% remote internship 498r',
    'family business startup 498r allowed',
    'student org non-eng political 498r',
    'intership e 320 ghonta 8 12 shoptaho',
    '20% er beshi remote 498r hobe',
    '40 din lagatar kaj 498r e count hoy na'
  ],
  'curr-498r-assessment': [
    '498r grading percentages breakdown',
    'int.eval.001 30% manager evaluation',
    'loaf.001 final report 30% 498r',
    'ev.001 exit viva 10% 498r',
    'weekly email reports 20% 498r',
    'missing 4-week meeting 498r fail',
    '498r viva report meeting marks koto',
    '498r assessment form gulo ki ki'
  ],
  'curr-498r-directed-research': [
    'dr001 form directed research 498r',
    '1-on-1 faculty supervision 498r',
    'directed research instead of company intership',
    'independent study 498r ece',
    'dr001.pdf study plan deliverables',
    'faculty under e directed research 498r',
    'company bade directed research 498r process',
    'ece directed research 498r form'
  ],

  // === 9. Capstone (3) ===
  'conflict-capstone-499a-prereqs': [
    'eee-499 vs cse-499 prereq list',
    'eee 452 321 312 362 342 before 499a',
    'senior design i 100 cr prereq conflict',
    'eee 499a prerequisite discrepancy ece',
    '499a prerequsite 5 specific eee courses',
    'eee 499 page ar cse 499 page prereq',
    '499a er age 452 321 312 362 342 lagbe',
    'ethics language prereq eee 499a conflict'
  ],
  'curr-499b-eligibility-conflict': [
    'eee 499b 1.5 cr offered list',
    'senior design project ii outdated 2015 page',
    'eee 499b 499a prerequisite missing page',
    '499b credit value offered courses sheet',
    'eee 499b eligibilty and cr conflict',
    'senior design ii 499b credit koto',
    '2015 page e 499b credit nei keno',
    '499a 499b sequence total credit'
  ],
  'curr-499-report-template': [
    'capstone final report template ece',
    'forms_templates 499 report download',
    'cse eee ete 499 shared report template',
    'senior design report format link',
    '499b final report template kothay',
    'eee 499 report template download link',
    'capstone report format ece website',
    '499 final report doc template link'
  ],

  // === 10. Labs (5) ===
  'lab-mandatory-coreg': [
    'theory and lab same semster ece',
    'simultaneous theory lab registration rule',
    '0-credit lab mandatory with theory',
    'take ece theory without lab allowed',
    'theory ar lab eksathe register niyom',
    '0 credit lab theory chara nite parbo',
    'ece lab co-registration policy',
    'lab alada sem e newa jabe ece'
  ],
  'lab-instructor-offices': [
    'sac 1052 lab instructor office',
    'sac 1052e 1052f 1052g 1052h staff',
    'senior lab instructor floor sac 10th',
    'ece lab instructors room location',
    'sac 10th floor lab instructor room',
    'senior lab instructor office kothay',
    'lab instructor der room 1052 naki',
    'full time lab instructor sac floor'
  ],
  'lab-ece-teaching-overview': [
    'list of ece teaching labs nsu',
    '8 general computer labs ece',
    'circuits electronics machines power electronics labs',
    'vlsi verilog fiber optic control labs ece',
    'transmission distribution signals comm lab ece',
    'ece teaching lab facility list',
    'nsu ece te ki ki lab ache',
    'power electronics ar vlsi lab ache nsu te'
  ],
  'lab-rooms-sac-power-circuits': [
    'sac 501 504 506 508 801 eee labs',
    '312l 362l 363l sac 501 lab room',
    '111l 311l sac 504 lab room',
    '241l sac 506 lab room',
    'eee 141l 111l sac 508 room',
    '211l sac 801 lab room',
    'kon sac room e kon eee lab hoy',
    '2025 sheet sac hardware lab rooms'
  ],
  'conflict-lab-credits-211-312-362': [
    'eee 211l 312l 362l 0 or 1 credit',
    '211l 312l 362l bs-eee vs 2025 sheet',
    'eee 321l 0 credit both lists',
    'eee 312l 362l 1.0 credit conflict',
    'eee 211l lab credit discrepancy',
    '211l 312l 362l credit alada keno',
    'eee 321l lab ki 0 credit duita jaygay',
    'bs-eee page vs 2025 sheet lab credit'
  ],

  // === 11. Contacts & Office Hours (7) ===
  'contact-ece-dept': [
    'sac 943 942 ece dept office',
    'ece office ext 1526 1530',
    'ece department sun-thu 9-5',
    'ece secretary office floor sac 9th',
    'nsu ece dept email extension',
    'ece office room 943 kon floor',
    'ece department phone ext koto',
    'ece dept office kokhon bondho khola'
  ],
  'contact-ece-advising': [
    'sac 940 942 938 advising room conflict',
    'ece advising sun-fri vs sun-thu hours',
    'walk-in ece advising room hours',
    'saidur rahman advising room conflict',
    'ece advisng friday khola kina',
    'advising room 940 na 942 kon ta thik',
    'ece undergrad advising time conflict',
    'program officer advising hour sac 9th'
  ],
  'contact-registrar': [
    'admin building level 3 registar',
    'registrar ext 1167 6474 6475',
    'nsu registar sun-thu 9-5 hours',
    'office of the registar email phone',
    'registar office contact nsu',
    'registrar office extension 1167 naki',
    'admin level 3 registar hours',
    'registrar office kobe khola thake'
  ],
  'contact-controller': [
    'c of e office hours 10-4',
    'contoler office lunch break 1-2 pm',
    'controller ext 6830 2210',
    'controller of examinations email nsu',
    'contoler of exam contact nsu',
    'c of e break 1 theke 2 pm',
    'controller office extension 6830',
    'controller office days unconfirmed hours'
  ],
  'contact-it-canvas': [
    'library level 5 6 it office',
    'nsu helpdesk ext 1400',
    'canvas login issue helpdesk contact',
    'rds login error it helpdesk',
    'helpdesk hours 8 am 10 pm',
    'it helpdesk 24/7 hotline info',
    'lib level 5 6 helpdesk email',
    'canvas problem helpdesk ext koto'
  ],
  'contact-proctor': [
    'admin building level 5 proctor',
    'proctor ext 6768 1142 1140',
    'nsu proctor office email',
    'disciplinary office level 5 admin',
    'proctor office exact hours unlisted',
    'proctor extension 6768 naki',
    'disciplinary complaint proctor contact',
    'admin level 5 proctor kothay'
  ],
  'contact-fao': [
    'admin building level 3 fao',
    'fao office hours 10 am 4 pm',
    'fao ext 6018 2182 2183 6785',
    'financial aid office email contact',
    'fao sun-thu 10-4 nsu',
    'fao office extension 6018',
    'admin level 3 financial aid office',
    'fao jogajog email ar ext'
  ],

  // === 12. Calendar (5) ===
  'cal-2027-not-published': [
    'official 2027 trimester calendar nsu',
    '2027 academic calendar released yet',
    'summer 2027 calendar pdf nsu',
    'fall 2027 holidays exams calendar',
    'spring 2027 official calendar pdf',
    '2027 calendar ber hoyeche nsu website e',
    'summer 27 fall 27 academic calendar',
    '2027 er trimester calendar kobe dibe'
  ],
  'cal-spring27-start-tentative': [
    'spring 2027 tentative orientation 17 jan',
    'spring 27 class start 20 jan',
    'sp27 orientation date confirmed',
    'spring 2027 classes begin tentative',
    'spring 27 class shuru 20 january',
    'ug orientation 17 jan spring 2027',
    'admissions portal spring 2027 start date',
    'spring 2027 shuru kobe tentative'
  ],
  'cal-fall26-finals-past': [
    'fall 2026 final exam 22-28 dec',
    'fall 26 finals ended already',
    'fall 2026 st mw ra final slots',
    '3+ same day final conflict fall 26',
    'fall 2026 final shesh hoyeche kobe',
    'fall 26 last final exam 28 dec',
    'ekdine 3+ final conflict rule fall 2026',
    'fall 2026 final schedule past date'
  ],
  'cal-fall26-grades': [
    'fall 26 grade submission 31 dec',
    'fall 2026 grades due 31 december',
    'memo 2039 fall 2026 grade deadline',
    'fall 26 final grades submit tarikh',
    'fall 2026 grade submission last day',
    '31 dec 2026 grade submit fall 26',
    'fall 26 grade kobe submit korbe faculty',
    'fall 2026 result deadline memo 2039'
  ],
  'cal-class-day-codes': [
    'st sun tue mw mon wed ra thu sat',
    'nsu routine codes st mw ra',
    'what days is mw slot nsu',
    'thursday saturday ra class code',
    'sunday tuesday st class code',
    'routine e st mw ra mane ki',
    'mon wed kon code e nsu',
    'ra mane ki thu sat class'
  ],

  // === 13. Grades (3) ===
  'pol-grading-scale-summary': [
    '93+ a 4.00 nsu grading scale',
    'd grade 60-66 1.00 nsu',
    'below 60 f grade nsu scale',
    'nsu gpa point table a- b+ c+',
    'i and w 0.00 excluded gpa',
    'koto mark e a- b+ c d nsu',
    'grading policy chart percentage gpa',
    'nsu letter grade percentage list'
  ],
  'pol-probation-undergrad': [
    'ug academic probassion below 2.00',
    '3 terms to clear probation nsu',
    'dismissal 4th term below 2.00',
    'no readmission fresh start dismissal',
    'probassion dismissal rule undergrad nsu',
    '2.00 er niche 3 sem thakle dismissal',
    '4th term dismissal fresh start nai',
    'undergrad probasion max 3 semester'
  ],
  'pol-incomplete-deadline-na': [
    'general incomplete i grade clearance deadline',
    'regular course i grade remove timeline',
    '498r 1-month rule regular courses',
    'i grade turns to f deadline nsu',
    'regular course e incomplete clear deadline',
    'sadharon course i grade koydin e clear',
    'is 1-month incomplete deadline for all courses',
    'general i grade deadline verified ache'
  ],

  // === 14. Convocation (6) ===
  'proc-convocation-28-fall26': [
    '28th convacation fall 2026 deadline',
    '31 march 2027 degree app rds',
    '7 april 2027 dept sims fall 2026',
    'fall 26 convacation apply last date',
    '28th convocation rds deadline fall 2026',
    'fall 2026 degree application 31 mar',
    '28th convocation sims forward 7 apr',
    'convocation 28 fall 26 tarikh'
  ],
  'proc-id-digit-6': [
    'id 3rd digit from right is 6',
    '*** **** 6 registrar update docs',
    'convocation digit 6 pending documnts',
    'student id 6xx registrar notice',
    'id te 3rd last digit 6 rule',
    '*** **** 6 hole registrar office jabo',
    'digit 6 pending documents convocation',
    '3rd from right 6 nsu id issue'
  ],
  'proc-degree-analysis-110': [
    'degree analysis template bseee 130 cr',
    '110+ credits mandatory advising ece',
    'verify degree analysis ece program officer',
    '110 credit completed degree check ece',
    '110+ cr por degree analysis form',
    'bseee 130 credits template verification',
    'mandatory advising after 110 cr ece',
    '110 credit seshe program officer check'
  ],
  'grad-cert-transcript-fees': [
    'provisional certifcate 2000 bdt',
    'official transcript fee 300 bdt',
    'unofficial transcript fee 100 bdt',
    'coe form-3 transcript certificate fees',
    'moi migration certificate 100 tk',
    'provisional degree 2000 transcript 300',
    'c of e rds certificate fee list',
    'certifcate transcript fee koto tk'
  ],
  'grad-main-cert-collection': [
    'original main degree certifcate docs',
    'coe form-9 third party certificate',
    'attested ssc hsc copy main certificate',
    'c of e 10-4 break 1-2 cert pickup',
    'main certifcate nite nsu id copy',
    'onno keu coe form-9 diye certificate',
    'main degree cert collection documnts',
    'attested copies original certificate pickup'
  ],
  'cal-28th-conv-summer26-dept': [
    'summer 2026 28th convacation sims',
    '7 jan 2027 dept sims deadline',
    'before summer 2026 convocation deadline',
    '7 january 2027 summer 26 convocation',
    'summer 2026 grads sims tarikh 7 jan',
    '28th convacation summer 26 dept date',
    'summer 2026 degree check 7 january',
    'dept sims 7 jan 2027 summer 26'
  ],

  // === 15. Clubs (6) ===
  'club-ieee-sb-overview': [
    'ieee nsu sb est 2007 ece',
    'insb pes ias ras wie subunits',
    'ieee nsu student branch chapters list',
    'what is insb at nsu ece',
    'ieee nsu sb koto sale sthapito',
    'insb te 3 chapter 1 affinity group',
    'ieee nsu ece student branch intro',
    'pes ias ras wie under ieee nsu'
  ],
  'club-ieee-pes-join': [
    'ieee nsu pes sbc us$1 membership',
    'add pes for 1 dollar after ieee',
    'free local nsu pes sbc membership',
    'ieee pes student fee 1 dollar',
    'power and energy society pes join nsu',
    'pes sbc join korte 1 dollar lage',
    'ieee member hoye pes 1 dollar',
    'ieee pes sbc perks magazines nsu'
  ],
  'club-ieee-join-status': [
    'ieeensusb join page recruitment soon',
    'ieee nsu spring 2027 recruitment date',
    'ieee nsu sb recruiting dec 2026',
    'general ieee student fee ieeensusb',
    'ieee nsu recruitment soon updated mar 2026',
    'spring 27 ieee nsu recruitment kobe',
    'ieeensusb join page status ekhon ki',
    'ieee nsu te ekhon recruitment open kina'
  ],
  'club-acm-join': [
    'nsu acm sc 4 step join flow',
    'dash.nsuacmsc.org recruitment portal',
    'acm 1 primary team optional sigs',
    'team corporate promotion provision publication acm',
    'nsu acm join page collect payment',
    'acm sc join portal dash nsuacmsc',
    'acm e 4 step apply kivabe',
    'nsu acm sc operational teams sigs'
  ],
  'club-acm-contact': [
    'nsu acm sc official email address',
    'acm sc hq sac 10th floor room',
    'acm secretariat 24-48 business hours reply',
    'nsu acm contact response time',
    'acm office sac 10th floor kon room',
    'nsu acm mail reply 24 48 hours',
    'nsu acm student chapter contact info',
    'acm secretariat email jogajog nsu'
  ],
  'club-acm-events-2027-na': [
    'nsusc acm activities 2027 events',
    'nsu acm 2027 workshop schedule',
    'any 2027 acm events posted yet',
    'spring 2027 acm sc event calendar',
    'nsu acm activities 2027 event status',
    '2027 e acm sc er event post hoyeche',
    'nsu acm upcoming 2027 event date',
    'nsusc.acm.org 2027 event ache ki'
  ]
};

export const TOP_20_UNAPPROVED_TO_VERIFY: ReadonlyArray<{
  rank: number;
  id: string;
  question: string;
  url: string;
}> = [
  {
    rank: 1,
    id: 'fee-per-credit-261',
    question: 'What is the per-credit tuition fee for BS-EEE (ID #261 and onwards)?',
    url: 'https://admissions.northsouth.edu/tuition'
  },
  {
    rank: 2,
    id: 'fee-fixed-semester',
    question: 'What are the fixed non-tuition semester fees (lab, library, activity) at NSU?',
    url: 'https://www.northsouth.edu/tuition-fees/'
  },
  {
    rank: 3,
    id: 'fee-refund-drop',
    question: 'What are the tuition refund percentages if a student drops a course (before classes, weeks 2–3, after week 3)?',
    url: 'https://www.northsouth.edu/tuition-fees/'
  },
  {
    rank: 4,
    id: 'fee-admission-one-time',
    question: 'What are the one-time admission fees (admission, caution money, RFID card, O/A-Level verification)?',
    url: 'https://www.northsouth.edu/tuition-fees/'
  },
  {
    rank: 5,
    id: 'waiver-100-merit-renewal',
    question: 'What CGPA, annual credit load, and renewal fee apply to a 100% merit tuition waiver?',
    url: 'https://www.northsouth.edu/resources/fao.html'
  },
  {
    rank: 6,
    id: 'proc-fao-apply',
    question: 'How do continuing NSU students apply for financial aid (minimum credits, CGPA, form price and bank)?',
    url: 'https://www.northsouth.edu/resources/fao.html'
  },
  {
    rank: 7,
    id: 'waiver-categories-tiers',
    question: 'Which financial aid/waiver categories and percentage tiers does NSU offer?',
    url: 'https://www.northsouth.edu/resources/fao.html'
  },
  {
    rank: 8,
    id: 'cal-spring27-start-tentative',
    question: 'Are Spring 2027 orientation (17 Jan) and class start (20 Jan 2027) officially confirmed?',
    url: 'https://admissions.northsouth.edu/deadline'
  },
  {
    rank: 9,
    id: 'cal-2027-not-published',
    question: 'Has NSU published the official 2027 Trimester Academic Calendars (Spring, Summer, Fall)?',
    url: 'https://www.northsouth.edu/academic/academic-calendar/'
  },
  {
    rank: 10,
    id: 'cal-fall26-grades',
    question: 'Is the Fall 2026 final grade submission deadline confirmed as 31 December 2026?',
    url: 'https://www.northsouth.edu/nsu-announcements/final-examination-schedule,-fall-2026-(undergraduate-programs).html'
  },
  {
    rank: 11,
    id: 'pol-advising-3-phases',
    question: 'How do the 3 phases of NSU online advising (and faculty evaluation / auto slot) work?',
    url: 'https://www.northsouth.edu/newassets/images/advising-process-fall-2026.pdf'
  },
  {
    rank: 12,
    id: 'pol-course-drop-window',
    question: 'What are the course drop windows for no transcript entry vs. W grade (week 3 / week 12)?',
    url: 'https://www.northsouth.edu/academic/grading-policy.html'
  },
  {
    rank: 13,
    id: 'conflict-retake',
    question: 'Which retake rule governs BS-EEE (central NSU B-or-lower up to 3x vs. ECE any grade once)?',
    url: 'https://www.northsouth.edu/newassets/images/Registrs%20Office/updated-19-07-2026-academic-information-and-policies.pdf'
  },
  {
    rank: 14,
    id: 'pol-retake-grade-counting',
    question: 'Which grade counts in CGPA after a retake and do earlier grades stay on the transcript?',
    url: 'https://www.northsouth.edu/academic/grading-policy.html'
  },
  {
    rank: 15,
    id: 'pol-grading-scale-summary',
    question: 'What is the official NSU letter grading scale, percentage bands, and GPA points (including I and W)?',
    url: 'https://www.northsouth.edu/academic/grading-policy.html'
  },
  {
    rank: 16,
    id: 'pol-probation-undergrad',
    question: 'What CGPA triggers undergraduate probation and how many terms are allowed before dismissal?',
    url: 'https://www.northsouth.edu/newassets/images/Registrs%20Office/updated-19-07-2026-academic-information-and-policies.pdf'
  },
  {
    rank: 17,
    id: 'pol-ece-credit-limit',
    question: 'What is the ECE semester credit limit (14 credits standard, 15 credits at CGPA >= 3.50)?',
    url: 'https://ece.northsouth.edu/undergraduate/academics/policies/'
  },
  {
    rank: 18,
    id: 'lab-mandatory-coreg',
    question: 'Must ECE theory courses and their labs (including 0-credit labs) be registered simultaneously?',
    url: 'https://ece.northsouth.edu/undergraduate/academics/policies/'
  },
  {
    rank: 19,
    id: 'proc-convocation-28-fall26',
    question: 'What is the 28th Convocation RDS degree application deadline for Fall 2026 graduates (and dept SIMS date)?',
    url: 'https://www.northsouth.edu/nsu-announcements/28th-convocation-date-of-degree-application-by-candidates-who-completed-their-degree-in-or-before-fall-2026.html'
  },
  {
    rank: 20,
    id: 'contact-ece-advising',
    question: 'Which ECE Advising room (SAC 940 vs. 942 vs. 938) and hours (Sun-Fri vs. Sun-Thu) are currently active?',
    url: 'https://ece.northsouth.edu/undergraduate/academics/advising/'
  }
];
