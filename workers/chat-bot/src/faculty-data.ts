// Verified NSU faculty lists for:
// 1. Department of Electrical and Computer Engineering (ECE) — 98 entries
//    Collected 2026-12-31 from http://ece.northsouth.edu/people/type/faculty/?page=1..10
//    (linked from https://www.northsouth.edu/faculty-members/seps/ece/).
// 2. Department of Mathematics & Physics (DMP) — 28 entries
//    Collected 2026-12-31 from https://www.northsouth.edu/faculty-members/seps/mathematics-physics/?page=1..2
// Total: 126 entries (115 with initials, 11 without initials).
// Public directory fields only — no personal phone numbers or personal emails.

export type FacultyDepartment = 'ECE' | 'DMP';
export type FacultyCategory = 'Faculty' | 'Faculty (Adjunct)' | 'Faculty (On Leave)';

export interface FacultyMember {
  /** Department code. */
  department: FacultyDepartment;
  /** Exact initials shown on the NSU directory, or "" if not listed. */
  initials: string;
  /** Exact full name as shown on the NSU directory. */
  name: string;
  /** Exact designation/rank as shown on the NSU directory, or "" if not listed. */
  designation: string;
  /** Directory status category. */
  category: FacultyCategory;
  /** Official profile URL (verbatim href from the directory). */
  url: string;
  /** Optional maintainer-verified note (English). */
  noteEn?: string;
  /** Optional maintainer-verified note (polite "apni" Banglish, ASCII only). */
  noteBn?: string;
}

export const ECE_FACULTY_SOURCE_URL = 'https://www.northsouth.edu/faculty-members/seps/ece/';
export const ECE_FACULTY_SOURCE_LABEL = 'NSU ECE Faculty Directory';
export const DMP_FACULTY_SOURCE_URL = 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/';
export const DMP_FACULTY_SOURCE_LABEL = 'NSU Math & Physics Faculty Directory';
export const FACULTY_LAST_VERIFIED = '2026-12-31';
// Backward-compatible alias for existing callers/tests.
export const ECE_FACULTY_LAST_VERIFIED = FACULTY_LAST_VERIFIED;

export const ECE_FACULTY: readonly FacultyMember[] = [
  // --- ECE Regular Faculty (68) ---
  {
    department: 'ECE',
    initials: 'mtn',
    name: 'Dr. Mohammad Abdul Matin',
    designation: 'Professor & Chair',
    category: 'Faculty',
    url: 'https://ece.northsouth.edu/people/dr-mohammad-abdul-matin/',
    noteEn: 'Note: The ECE directory page still lists Dr. Matin as Chair, but per maintainer update (30 December 2026), the current ECE Department Chair is Dr. Sifat Momen [SfM1] (previously MTN).',
    noteBn: 'Note: ECE directory page e ekhono Dr. Matin ke Chair dekhano ache, kintu maintainer update (30 December 2026) onujayi bortoman ECE Department Chair holen Dr. Sifat Momen [SfM1] (age chilen MTN).'
  },
  { department: 'ECE', initials: 'RkZ', name: 'Dr. M. Rokonuzzaman', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/m-rokonuzzaman/' },
  { department: 'ECE', initials: 'KAS', name: 'Dr. K. M. A. Salam', designation: 'Professor & Controller of Examinations', category: 'Faculty', url: 'https://ece.northsouth.edu/people/kazi-salam/' },
  { department: 'ECE', initials: 'RRn', name: 'Dr. Mohammad Rashedur Rahman', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/rashedur-rahman/' },
  { department: 'ECE', initials: 'HzR', name: 'Dr. Hafiz Abdur Rahman', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/hafiz-rahman/' },
  { department: 'ECE', initials: 'Szz', name: 'Dr. Shazzad Hosain', designation: 'Professor & Dean', category: 'Faculty', url: 'https://ece.northsouth.edu/people/shazzad-hosain/' },
  { department: 'ECE', initials: 'NvA', name: 'Dr. Nova Ahmed', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/nova-ahmed/' },
  { department: 'ECE', initials: 'RjP', name: 'Dr. Rajesh Palit', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/rajesh-palit/' },
  { department: 'ECE', initials: 'SLE', name: 'Dr. Salekul Islam', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-salekul-islam/' },
  { department: 'ECE', initials: 'ALHQ', name: 'Dr. Abul Lais M S Haque', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-abullais-m-shaque/' },
  { department: 'ECE', initials: 'MFT', name: 'Dr. Miftahur Rahman', designation: '', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-miftahur-rahman/' },
  { department: 'ECE', initials: 'Aqu', name: 'Dr. Atiqur Rahman', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/atiqur-rahman/' },
  { department: 'ECE', initials: 'Lih', name: 'Dr. Lamia Iftekhar', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/lamia-iftekhar/' },
  { department: 'ECE', initials: 'KMM', name: 'Dr. Mohammad Monirujjaman Khan', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/monirujjaman-khan/' },
  { department: 'ECE', initials: 'Mdy', name: 'Dr. Mahdy Rahman Chowdhury', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mahdy-rahman-chowdhury/' },
  {
    department: 'ECE',
    initials: 'SfM1',
    name: 'Dr. Sifat Momen',
    designation: 'Professor',
    category: 'Faculty',
    url: 'https://ece.northsouth.edu/people/dr-sifat-momen/',
    noteEn: 'Current ECE Department Chair (per maintainer update, 30 December 2026; previously MTN). The directory page has not updated this title yet.',
    noteBn: 'Bortoman ECE Department Chair (maintainer update, 30 December 2026 onujayi; age chilen MTN). Directory page e title ti ekhono update hoyni.'
  },
  { department: 'ECE', initials: 'AUQ', name: 'Dr. Atiqur Rahman', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-atiqur-rahman-2/' },
  { department: 'ECE', initials: 'NbM', name: 'Dr. Nabeel Mohammed', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-nabeel-mohammed/' },
  { department: 'ECE', initials: 'NCK', name: 'Dr. Nemai Chandra Karmakar', designation: 'Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-nemai-chandra-karmakar/' },
  { department: 'ECE', initials: '', name: 'Dr. Tanzilur Rahman', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-tanzilur-rahman-2/' },
  { department: 'ECE', initials: 'ARa2', name: 'Dr. Ahsanur Rahman', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-ahsanur-rahman/' },
  { department: 'ECE', initials: 'SnS1', name: 'Dr. Shahnewaz Siddique', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-shahnewaz-siddique/' },
  { department: 'ECE', initials: 'AzK', name: 'Dr. Mohammad Ashrafuzzaman Khan', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-mohammad-ashrafuzzaman-khan/' },
  { department: 'ECE', initials: 'MSK1', name: 'Dr. Md Shahriar Karim', designation: 'Associate Professor & Graduate Coordinator', category: 'Faculty', url: 'https://ece.northsouth.edu/people/md-shahriar-karim/' },
  { department: 'ECE', initials: 'RtK', name: 'Dr. Riasat Khan', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/riasat-khan/' },
  { department: 'ECE', initials: 'NaNr', name: 'Dr. Nafisa Noor', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-nafisa-noor/' },
  { department: 'ECE', initials: 'SfR1', name: 'Dr. Shafin Rahman', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-shafin-rahman/' },
  { department: 'ECE', initials: 'FMA', name: 'Dr. Fariah Mahzabeen', designation: 'Associate Professor & Undergraduate Coordinator(EEE/ETE)', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-fariah-mahzabeen/' },
  { department: 'ECE', initials: 'MSLK', name: 'Dr. Md Mansur ul Mulk', designation: 'Associate Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-mansur-mulk/' },
  { department: 'ECE', initials: 'AJH', name: 'Dr. ASM Jahid Hasan', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-asm-jahid-hasan/' },
  { department: 'ECE', initials: 'MAQm', name: 'Dr. Mohammad Abdul Qayum', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-mohammad-abdul-qayum/' },
  { department: 'ECE', initials: 'MSRb', name: 'Dr. Mohammad Shifat-E-Rabbi', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-mohammad-shifat-e-rabbi/' },
  { department: 'ECE', initials: 'MOJ', name: 'Dr. Mohsin Sajjad', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-mohsin-sajjad/' },
  { department: 'ECE', initials: 'MKL', name: 'Dr. M Maksud Alam', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/maksud-alam/' },
  { department: 'ECE', initials: 'NJL', name: 'Dr. Nusrat Jahan Lisa', designation: 'Assistant Professor & Undergraduate Coordinator(CSE)', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-nusrat-jahan-lisa/' },
  { department: 'ECE', initials: 'SSi', name: 'Dr. Safat Siddiqui', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-safatsiddiqui/' },
  { department: 'ECE', initials: 'NLH', name: 'Dr. Nabil Bin Hannan', designation: 'Assistant Professor & Lab Coordinator', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-nabil-bin-hannan/' },
  { department: 'ECE', initials: 'JSA', name: 'Dr. Jilan Samiuddin', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-jilan-samiuddin/' },
  { department: 'ECE', initials: 'AFE', name: 'Dr. Md Adnan Arefeen', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-md-adnan-arefeen/' },
  { department: 'ECE', initials: 'STI', name: 'Dr. Sumaiya Tabassum Nimi', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-sumaiya-tabassum-nimi/' },
  { department: 'ECE', initials: 'FQC', name: 'Dr. Mohammad Faqrul Alam Chowdhury', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-mohammad-faqrul-alam-chowdhury/' },
  { department: 'ECE', initials: 'SFRN', name: 'Dr. Md. Shaifur Rahman', designation: 'Assistant Professor', category: 'Faculty', url: 'https://ece.northsouth.edu/people/dr-md-shaifur-rahman/' },
  { department: 'ECE', initials: 'IqR', name: 'Mr. Iqbalur Rahman Rokon', designation: 'Senior Lecturer & Director, Office of Student Affairs', category: 'Faculty', url: 'https://ece.northsouth.edu/people/iqbalur-rokon/' },
  { department: 'ECE', initials: 'MLE', name: 'Mirza Mohammad Lutfe Elahi', designation: 'Senior Lecturer & Web Coordinator', category: 'Faculty', url: 'https://ece.northsouth.edu/people/lutfe-elahi/' },
  { department: 'ECE', initials: 'SvA', name: 'Ms. Silvia Ahmed', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/silvia-ahmed/' },
  { department: 'ECE', initials: 'NqH', name: 'Md. Naqib Imtiaz Hussain', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/md-naqib-imtiaz-hussain/' },
  { department: 'ECE', initials: 'TnF', name: 'Ms. Tanjila Farah', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/tanjila-farah/' },
  { department: 'ECE', initials: 'HSM', name: 'Md. Shahriar Hussain', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/md-shahriar-hussain/' },
  { department: 'ECE', initials: 'SSH1', name: 'Ms. Syeda Sarita Hassan', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/syeda-sarita-hassan/' },
  { department: 'ECE', initials: 'ITN', name: 'Mr. Intisar Tahmid Naheen', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-intisar-tahmid-naheen/' },
  { department: 'ECE', initials: 'TnS1', name: 'Ms. Tanzilah Noor Shabnam', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/ms-tanzilah-noor-shabnam/' },
  { department: 'ECE', initials: 'AbO', name: 'Mr. Abu Obaidah', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/abu-obaidah/' },
  { department: 'ECE', initials: 'FKr', name: 'Mr. Syed Fateh Al Kastur', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/syed-kastur/' },
  { department: 'ECE', initials: 'RIH', name: 'Mr. Rifat Ahmed Hassan', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-rifat-ahmed-hassan/' },
  { department: 'ECE', initials: 'MUO', name: 'Mr. Muhammad Shafayat Oshman', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-muhammad-shafayat-oshman/' },
  { department: 'ECE', initials: 'IqN', name: 'Mr. AKM Iqtidar Newaz', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/akm-iqtidar-newaz/' },
  { department: 'ECE', initials: 'OISD', name: 'Mr. Omar-Ibne Shahid', designation: '', category: 'Faculty', url: 'https://ece.northsouth.edu/people/omar-ibne-shahid/' },
  { department: 'ECE', initials: 'SVD', name: 'Mr. Shaurov Das', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-shaurov-das/' },
  { department: 'ECE', initials: 'RQN', name: 'Mr. Md Raqibur Rahman', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-md-raqibur-rahman/' },
  { department: 'ECE', initials: 'Mfy', name: 'Mr. Mohammad Shafayet Hossain', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mohammad-shafayethossain/' },
  { department: 'ECE', initials: 'KSE', name: 'Mr. Kazi Safkat Taa Seen', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-kazi-safkat-taa-seen/' },
  { department: 'ECE', initials: 'FTH', name: 'Mr. Farhan Tanvir Khan', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-farhan-tanvir-khan/' },
  { department: 'ECE', initials: 'SMSL', name: 'Mr. Md Salman Shamil', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-md-salman-shamil/' },
  { department: 'ECE', initials: 'RSY', name: 'Ms. Reeshoon Sayera', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/ms-reeshoon-sayera/' },
  { department: 'ECE', initials: 'ACQ', name: 'Mr. Acramul Haque Kabir', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-acramul-haque-kabir/' },
  { department: 'ECE', initials: 'AVC', name: 'Mr. Arvid Chowdhury', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-arvid-chowdhury/' },
  { department: 'ECE', initials: 'SUS', name: 'Ms. Suri Dipannita Sayeed', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/ms-suri-dipannita-sayeed/' },
  { department: 'ECE', initials: 'MHIS', name: 'Mr. Md Mohaiminul Islam', designation: 'Lecturer', category: 'Faculty', url: 'https://ece.northsouth.edu/people/mr-md-mohaiminul-islam/' },

  // --- ECE Adjunct Faculty (21) ---
  { department: 'ECE', initials: 'AYL', name: 'Dr. Md. Aynal Haque', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-md-aynal-haque/' },
  { department: 'ECE', initials: 'SFM', name: 'Dr. Mohammad Shafiul Alam', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-mohammad-shafiul-alam/' },
  { department: 'ECE', initials: '', name: 'Dr. Chowdhury Farhan Ahmed', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-chowdhury-farhan-ahmed/' },
  { department: 'ECE', initials: '', name: 'Dr. Md Musfique Anwar', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-md-musfique-anwar/' },
  { department: 'ECE', initials: 'MJRD', name: 'Dr. Mohammad Junaebur Rashid', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-mohammad-junaebur-rashid/' },
  { department: 'ECE', initials: 'SAM3', name: 'Dr. Shamim Al Mamun', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-shamim-al-mamun/' },
  { department: 'ECE', initials: 'hai', name: 'Dr. Hafiz Imtiaz', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-hafiz-imtiaz/' },
  { department: 'ECE', initials: '', name: 'Dr. Abul Kalam Azad', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-abulkalam-azad/' },
  { department: 'ECE', initials: 'MdSH', name: 'Dr. Md. Sazzad Hossain', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-md-sazzad-hossain/' },
  { department: 'ECE', initials: 'SkH1', name: 'Dr. Sakhawat Hussain', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-sakhawat-hussain/' },
  { department: 'ECE', initials: 'KMN1', name: 'Dr. Kamruddin Nur', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-kamruddinnur/' },
  { department: 'ECE', initials: 'RIS', name: 'Dr. Rafiqul Islam', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-rafiqul-islam/' },
  { department: 'ECE', initials: 'MUA3', name: 'Dr. Mosabber Uddin Ahmed', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-mosabber-uddin-ahmed/' },
  { department: 'ECE', initials: 'MDRN', name: 'Dr. Md Mahmudur Rahman', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-md-mahmudur-rahman/' },
  { department: 'ECE', initials: 'MDAR', name: 'Dr. Mohammad Abdur Rouf', designation: 'Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-mohammad-abdur-rouf/' },
  { department: 'ECE', initials: 'ALK1', name: 'Dr. Ahmedul Kabir', designation: 'Associate Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-ahmedul-kabir/' },
  { department: 'ECE', initials: 'AHBB', name: 'Dr. Ahsan Habib', designation: 'Associate Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-ahsan-habib/' },
  { department: 'ECE', initials: 'MHo1', name: 'Dr. Mainul Hossain', designation: 'Associate Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-mainul-hossain/' },
  { department: 'ECE', initials: 'MSDL', name: 'Dr. Md Shohidul Islam', designation: 'Associate Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-md-shohidul-islam/' },
  { department: 'ECE', initials: 'Mun', name: 'Dr. Mujtaba Ahsan', designation: 'Associate Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-mujtaba-ahsan/' },
  { department: 'ECE', initials: 'RMz1', name: 'Dr. RASHED MAZUMDER', designation: 'Associate Professor (Adjunct)', category: 'Faculty (Adjunct)', url: 'https://ece.northsouth.edu/people/dr-rashed-mazumder/' },

  // --- ECE Faculty On Leave (9) ---
  { department: 'ECE', initials: '', name: 'Ms. Rummana Rahman', designation: 'Senior Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/rummana-rahman/' },
  { department: 'ECE', initials: '', name: 'Ishtiaque Hossain', designation: 'Senior Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/ishtiaque-hossain/' },
  { department: 'ECE', initials: '', name: 'Mr. Rishad Arfin', designation: 'Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/rishad-arfin/' },
  { department: 'ECE', initials: '', name: 'Mr. Zunayeed Bin Zahir', designation: 'Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/zunayeed-bin-zahir/' },
  { department: 'ECE', initials: '', name: 'Shaikh Shawon Arefin Shimon', designation: 'Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/shaikh-shawon-arefin-shimon/' },
  { department: 'ECE', initials: 'MEZ', name: 'Ms. Meem Tasfia Zaman', designation: 'Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/ms-meem-tasfia-zaman/' },
  { department: 'ECE', initials: '', name: 'Ms. Ashfia Binte Habib', designation: 'Senior Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/ms-ashfia-binte-habib/' },
  { department: 'ECE', initials: 'IAH', name: 'Mr. Md. Ishan Arefin Hossain', designation: 'Lecturer ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/mr-md-ishan-arefin-hossain/' },
  { department: 'ECE', initials: 'MLD', name: 'Dr. Mohammad Mahmudul Alam', designation: 'Assistant Professor ( On Leave )', category: 'Faculty (On Leave)', url: 'https://ece.northsouth.edu/people/dr-mohammad-mahmudul-alam/' }
];

export const DMP_FACULTY: readonly FacultyMember[] = [
  // --- DMP Active Full-Time Faculty (24) ---
  { department: 'DMP', initials: 'Mla', name: 'Dr. Md. Mamun Molla', designation: 'Professor & Chair', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/mla.html' },
  { department: 'DMP', initials: 'MtH', name: 'Dr. Md. Sahadet Hossain', designation: 'Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-md.-sahadet-hossain-mth.html' },
  { department: 'DMP', initials: 'Umm', name: 'Dr. Mohammad Monir Uddin', designation: 'Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-mohammad-monir-uddin.html' },
  { department: 'DMP', initials: 'SCG', name: 'Dr. Subir Chandra Ghosh', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-subir-chandra-ghosh.html' },
  { department: 'DMP', initials: 'AUZ', name: 'Muhammad Asad Uz Zaman', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/muhammad-asad-uz-zaman.html' },
  { department: 'DMP', initials: '', name: 'Dr. Hasina Akter', designation: 'Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/hasina.akter.html' },
  { department: 'DMP', initials: 'PNg', name: 'Dr. Preetom Nag', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-preetom-nag.html' },
  { department: 'DMP', initials: 'ZBM', name: 'Dr. Zaid Bin Mahbub', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-zaid-bin-mahbub-zbm.html' },
  { department: 'DMP', initials: 'AKAd', name: 'Dr. Abul Kalam al Azad', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-abul-kalam-al-azad-akad.html' },
  { department: 'DMP', initials: 'HrR', name: 'Dr. Md Harunur Rashid', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-md-harunur-rashid.html' },
  { department: 'DMP', initials: 'AtA', name: 'Dr. Atia Afroz', designation: 'Associate Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-atia-afroz.html' },
  { department: 'DMP', initials: 'RUH', name: 'Dr. Rubaiyet Iftekharul Haque', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/rubaiyet-iftekharul-haque.html' },
  { department: 'DMP', initials: 'MSHs', name: 'Dr. Md. Sumon Hossain', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/md.-sumon-hossain.html' },
  { department: 'DMP', initials: 'SLU', name: 'Dr. Salah Uddin', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/dr.-salah-uddin.html' },
  { department: 'DMP', initials: 'MALN', name: 'Dr. Md. Alamin', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/md.-alamin.html' },
  { department: 'DMP', initials: 'NISD', name: 'Mohammad Niaz Murshed', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/mohammad-niaz-murshed.html' },
  { department: 'DMP', initials: 'ALQ', name: 'Dr. Md Ahsanul Haque', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/md-ahsanul-haque.html' },
  { department: 'DMP', initials: 'HHS', name: 'Hasibul Hasan', designation: 'Assistant Professor', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/hasibul-hasan.html' },
  { department: 'DMP', initials: 'MS1', name: 'Mahboob Shaheen', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/mahaboob-shaheen-ms1.html' },
  { department: 'DMP', initials: 'ZHn', name: 'Md. Zahangir Hossain', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/md.-zahangir-hossain-zhn.html' },
  { department: 'DMP', initials: 'ZUM', name: 'Mr. Zasim U. Mazumder', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/mr.-zasim-u.-mazumder-zum.html' },
  { department: 'DMP', initials: 'MtM', name: 'Mr. Muhammed Mustak Mia', designation: 'Senior Lecturer', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/mtm.html' },
  { department: 'DMP', initials: 'RRI', name: 'Rahnuma Shahrin Rista', designation: 'Lecturer', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/rahnuma-shahrin-rista.html' },
  { department: 'DMP', initials: 'ACK', name: 'Arnab Chakraborty', designation: 'Lecturer', category: 'Faculty', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/arnab-chakraborty.html' },

  // --- DMP Faculty On Study Leave (4) ---
  { department: 'DMP', initials: 'Azm1', name: 'Md Arifuzzaman', designation: 'Senior Lecturer (On Study Leave)', category: 'Faculty (On Leave)', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/md-arifuzzaman-azm1.html' },
  { department: 'DMP', initials: 'SKA2', name: 'Md Salik Ahmed', designation: 'Senior Lecturer (On Study Leave)', category: 'Faculty (On Leave)', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/md-salik-ahmed-ska2.html' },
  { department: 'DMP', initials: 'APv', name: 'Afroja Parvin', designation: 'Lecturer (On Study Leave)', category: 'Faculty (On Leave)', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/afroja-parvin.html' },
  { department: 'DMP', initials: 'MSRa', name: 'Muhammad Sohel Rana', designation: 'Lecturer (On Study Leave)', category: 'Faculty (On Leave)', url: 'https://www.northsouth.edu/faculty-members/seps/mathematics-physics/muhammad-sohel-rana.html' }
];

export const ALL_FACULTY: readonly FacultyMember[] = [...ECE_FACULTY, ...DMP_FACULTY];
