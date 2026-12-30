// Editable word lists, distress triggers, and predetermined roasts for TIPOLI.
// Zero bad words are allowed inside ROAST_LISTS or DISTRESS_REPLY (verified by test-moderation.mjs).
// Edit arrays freely to add/remove words or roasts without changing matching logic in moderation.ts.

export const DISTRESS_REPLY =
  "I'm really sorry you're feeling this way. Please talk to someone you trust right now. If you're in danger, call 999.";

export const DISTRESS_TRIGGERS: readonly string[] = [
  'suicide',
  'kill myself',
  'want to die',
  'end my life',
  'self harm',
  'morte chai',
  'more jete chai',
  'bachte chai na',
  'bachte chaina'
];

// Core English bad words specified by the maintainer.
export const ENGLISH_BAD_WORDS: readonly string[] = [
  'fuck',
  'fucking',
  'fucker',
  'motherfucker',
  'wtf',
  'stfu',
  'shit',
  'bullshit',
  'bitch',
  'bastard',
  'asshole',
  'ass',
  'dick',
  'dickhead',
  'pussy',
  'cunt',
  'slut',
  'whore',
  'prick',
  'douche',
  'jackass',
  'wanker',
  'twat'
];

// Reviewed subset imported from open-source LDNOOBW English list:
// https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words (CC-BY-4.0)
// Reviewed line by line (403 raw entries). Intentionally REMOVED:
// - Academic / engineering / Code of Conduct / medical / legal / history terms:
//   anal, anus, genitals, intercourse, penis, rectum, semen, vagina, vulva, clitoris,
//   nipple, nipples, sex, sexual, sexually, sexuality, rape, raping, rapist, date rape,
//   daterape, pedophile, paedophile, incest, grope, domination, hardcore, hard core,
//   erotic, erotism, nude, nudity, escort, snatch, vibrator, spastic, eunuch, lolita,
//   swastika, neonazi, white power, negro, bondage, sadism, sodomize, sodomy, swinger,
//   strip club, cialis, viagra, pubes, panty, panties, wet dream, undressing, upskirt
// - Distress / violence phrases (never roast): suicide girls, how to kill, how to murder
// - Ambiguous / mild / placeholder terms:
//   xx, xxx (course placeholders), butt, suck, sucks, tied up, big black, tight white,
//   huge fat, girl on, taste my, tongue in a, make me come, tainted love, hot chick,
//   playboy, dirty pillows, jelly donut, wrapping men, yellow showers, brown showers
// - Racial / ethnic / homophobic slurs (harassment/hate; not targets for comedy roasts)
export const LDNOOBW_ENGLISH_REVIEWED: readonly string[] = [
  'anilingus',
  'apeshit',
  'arsehole',
  'assmunch',
  'autoerotic',
  'ball gag',
  'ball licking',
  'ball sack',
  'ball sucking',
  'bareback',
  'bastardo',
  'bdsm',
  'bestiality',
  'beastiality',
  'bimbos',
  'bitches',
  'blowjob',
  'blow job',
  'blow your load',
  'bollocks',
  'boner',
  'boob',
  'boobs',
  'booty call',
  'bukkake',
  'bung hole',
  'bunghole',
  'busty',
  'buttcheeks',
  'butthole',
  'camgirl',
  'camslut',
  'camwhore',
  'carpet muncher',
  'carpetmuncher',
  'circlejerk',
  'clit',
  'clusterfuck',
  'cock',
  'cocks',
  'cornhole',
  'creampie',
  'cum',
  'cumming',
  'cumshot',
  'cumshots',
  'cunnilingus',
  'deep throat',
  'deepthroat',
  'dildo',
  'doggy style',
  'doggystyle',
  'doggie style',
  'doggiestyle',
  'double dong',
  'double penetration',
  'dry hump',
  'ejaculation',
  'fap',
  'felch',
  'feltch',
  'fellatio',
  'femdom',
  'fingerbang',
  'footjob',
  'fuckin',
  'fucktards',
  'fudge packer',
  'fudgepacker',
  'gangbang',
  'gang bang',
  'gokkun',
  'golden shower',
  'hand job',
  'handjob',
  'hentai',
  'hooker',
  'horny',
  'humping',
  'jack off',
  'jerk off',
  'jizz',
  'juggs',
  'kinky',
  'knobbing',
  'livesex',
  'masturbate',
  'masturbating',
  'masturbation',
  'milf',
  'muff diver',
  'muffdiving',
  'nympho',
  'nymphomania',
  'orgasm',
  'orgy',
  'pegging',
  'phone sex',
  'piece of shit',
  'pissing',
  'piss pig',
  'pisspig',
  'poontang',
  'punany',
  'poop chute',
  'poopchute',
  'porn',
  'porno',
  'pornography',
  'queaf',
  'queef',
  'quim',
  'raging boner',
  'reverse cowgirl',
  'rimjob',
  'rimming',
  'schlong',
  'scissoring',
  'sexcam',
  'shaved pussy',
  'shitblimp',
  'shitty',
  'shrimping',
  'skeet',
  'smut',
  'snowballing',
  'splooge',
  'spooge',
  'spunk',
  'strap on',
  'strapon',
  'tea bagging',
  'threesome',
  'tits',
  'titties',
  'titty',
  'topless',
  'tosser',
  'voyeur',
  'wank',
  'worldsex',
  'zoophilia'
];

// Banglish bad words (ASCII Romanized only; no Bangla script).
export const BANGLISH_BAD_WORDS: readonly string[] = [
  'chod',
  'choda',
  'chudi',
  'chudbo',
  'chudir',
  'chudir bhai',
  'chodna',
  'bokachoda',
  'banchod',
  'bainchod',
  'benchod',
  'madarchod',
  'madarchot',
  'magi',
  'magir',
  'khanki',
  'khankir',
  'baal',
  'bal',
  'balchal',
  'balsal',
  'shala',
  'sala',
  'shali',
  'harami',
  'haramjada',
  'haramzada',
  'haramkhor',
  'kuttar bacha',
  'kutta bacha',
  'shuorer bacha',
  'suorer baccha',
  'voda',
  'bhoda',
  'vodai',
  'putki',
  'shawya',
  'shauya',
  'sawya',
  'sudi'
];

// Only trigger when the ENTIRE cleaned message equals one of these tokens
// (avoids false positives like "gud morning", "MC question", or "bc I failed").
export const WHOLE_MESSAGE_ONLY_WORDS: readonly string[] = ['bc', 'mc', 'gud', 'dhon'];

export const BOT_INSULT_PHRASES: Record<'en' | 'bn', readonly string[]> = {
  en: ['stupid bot', 'useless bot', 'dumb bot', 'trash bot', 'idiot'],
  bn: ['faltu bot', 'boka bot', 'gadha', 'tui boka', 'baje bot']
};

export const RESEND_CLEAN_SUFFIX: Record<'en' | 'bn', string> = {
  en: " Resend your question cleanly without that word and I'll answer it.",
  bn: ' Gali chara proshno ta abar pathao, ami answer diye dibo.'
};

export const ROAST_LISTS = {
  en: {
    level1: [
      'Whoa, that keyboard needs soap 🧼 Try again, classy this time.',
      'Bro typed that with full confidence 💀 Now ask a real question with the same energy.',
      'Error 404: Manners not found. Please reinstall and retry.',
      "That word isn't in the EEE syllabus, chief 📚",
      'Your vocabulary just short-circuited ⚡ Reset and try again.',
      "I checked the database. That's not a course code.",
      'High voltage language detected. Please ground yourself ⚡',
      "Big word, small manners. Let's flip that 😌"
    ],
    level2: [
      'Round two? Your manners are running on 1% battery 🔋',
      'Even a diode knows how to block bad stuff. Be like a diode.',
      'Imagine your faculty reading this chat 👀',
      "Wi-Fi reached you but manners didn't 📶",
      'You had the whole dictionary and picked that one? 🤨',
      'Your filter needs a capacitor. Too much noise 📉'
    ],
    level3: [
      'Hat-trick of bad words 🏆 No trophy, just secondhand embarrassment.',
      "At this point even Gemini is glad I didn't call it 😌",
      "You're on manners probation. One clean question lifts it ✅",
      "You didn't come to ask, you came to practise swearing 💀"
    ]
  },
  bn: {
    level1: [
      'Arre bhai, mukh ta ektu Dettol diye dhuye asho 🧼',
      'Ei bhasha niye EEE porba? Circuit o lojja pabe ⚡',
      'Bhai, tomar keyboard er o ekta izzot ache 😶',
      'Eto confidence! Proshno ta o emon confidence e koro.',
      'TIPOLI shob bujhe, kintu oshobhota support kore na 🙅',
      'Manners.exe not responding 💀 Restart diye abar asho.',
      'Bhai eta course er jayga, tong er dokan na ☕',
      'Bhodro vabe bolo, ami o bhodro vabe bolbo 😌'
    ],
    level2: [
      'Abar? Tomar manners ki semester break e geche? 🏖️',
      'Faculty jodi ei chat dekhto, ki obostha hoto bhabo 👀',
      'Eto gorom keno? Ek glass thanda pani khao 🥤',
      'Tomar vocabulary te ki ei koyta word e ache? 🤨',
      'Bhai ekta resistor lagao, mukh er current beshi 🔌',
      'Eta chat box, rag jharar jayga na 😑'
    ],
    level3: [
      'Hat-trick! 🏆 Prize hisebe pacchho full lojja.',
      'Proshno korte asho nai, gali practice korte ashcho 💀',
      'Ekta bhodro message pathao, shob maaf ✅',
      'Eto talent gali te na diye CGPA te dao 📚'
    ]
  },
  insult: {
    en: [
      'Call me useless all you want, I still know the prerequisites 😌',
      'Roasting a bot? Bold life choice 💀',
      "I'd be offended, but I run on code and confidence ✨"
    ],
    bn: [
      'Ami boka hole amake jiggesh korcho keno? 🤔',
      'Bot ke boka bole ki CGPA barbe? 😭',
      'Rag koro na, proshno ta clear kore abar likho 😌'
    ]
  }
} as const;
