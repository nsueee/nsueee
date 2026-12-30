import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  URLS,
  loadExistingBaseline,
  makeFactEntry,
  makeListEntry,
  makeProcedureEntry,
  validateAndWriteBatch
} from './lib-preset-builder.mjs';

const coc = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/code-of-conduct.json'), 'utf8'));
const courses = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/courses.json'), 'utf8'));
const courseMap = new Map(courses.map((c) => [c.code, c]));

const OLD_COC = 'NSU Code of Conduct for Students (2021 copy, user-supplied summary)';
const COC_CAVEAT_EN =
  'Listed penalties are maximums from the 2021 Code of Conduct copy. NSU evaluates each case individually and may assign a lesser penalty.';
const COC_CAVEAT_BN =
  'Ei shasti gulo 2021 saler Code of Conduct onujayi maximum shasti. NSU protiti ghotona alada bhabe bichar kore kom shastio dite pare.';

// Hand-crafted distinct metadata per Code of Conduct rule (keyed by `${catIdx}-${ruleIdx}`, skipping 2-0 cheating overlap with pol-academic-honesty)
const COC_RULE_SPECS = [
  {
    key: '0-0', id: 'coc-smoking-on-campus',
    enTopic: 'smoking or vaping on campus', bnTopic: 'campus er bhetore dhumpon ba vape kora',
    kw: ['smoking', 'vaping', 'cigarette', 'campus'], syn: ['dhumpon', 'vape', 'smoke fine', 'smoking fine'],
    blk: ['near campus', 'outside campus', 'carrying', 'alcohol', 'drugs', 'lighter'],
    vars: [
      'What is the penalty for smoking or vaping on NSU campus?',
      'What is the fine for smoking inside NSU campus?',
      'How much is the 1st and 2nd offense fine for vaping on campus?',
      'Does smoking on campus cause suspension on the 3rd time?',
      'NSU campus smoking penalty code of conduct',
      'NSU campus e dhumpon ba vape korle ki shasti?',
      'Campus er bhetore cigarette khele fine koto?',
      'NSU te vaping korle 1st ar 2nd bar fine koto?',
      'Campus e tinbar smoking korle ki suspension hoy?',
      'Campus er bhetore smoking er niyom ki?'
    ]
  },
  {
    key: '0-1', id: 'coc-carrying-cigarettes-vape',
    enTopic: 'carrying cigarettes, a vape, or fire-starting items', bnTopic: 'cigarette, vape ba agun dhoranor jinish rakha',
    kw: ['carrying', 'cigarettes', 'vape', 'fire'], syn: ['lighter', 'matchbox', 'possession cigarette', 'vape seized'],
    blk: ['smoking or vaping', 'near campus', 'knife', 'stick', 'alcohol', 'firearms'],
    vars: [
      'What happens if you carry cigarettes or a vape at NSU?',
      'Penalty for carrying a vape or fire-starting item on campus',
      'Will NSU confiscate cigarettes or a vape if found in your bag?',
      'What is the 2nd offense penalty for carrying cigarettes at NSU?',
      'NSU code of conduct for possessing cigarettes or vape',
      'Bag e cigarette ba vape niye NSU te dhukle ki hoy?',
      'Campus e vape ba agun dhoranor jinish rakhle shasti ki?',
      'Cigarette ba vape dhora porle ki niye ney?',
      'Duitibar cigarette niye dhora porle ki guardian dakbe?',
      'NSU te vape carry korar shasti ki?'
    ]
  },
  {
    key: '0-2', id: 'coc-smoking-near-campus',
    enTopic: 'smoking near campus', bnTopic: 'campus er ashe pashe dhumpon kora',
    kw: ['smoking', 'near', 'campus'], syn: ['outside campus smoking', 'near gate smoking', 'nearby dhumpon'],
    blk: ['on campus', 'vaping', 'carrying', 'alcohol', 'drugs'],
    vars: [
      'What is the penalty for smoking near NSU campus?',
      'Can you get fined for smoking outside near NSU gates?',
      'What happens on the 1st, 2nd, and 3rd offense for smoking near campus?',
      'Is smoking outside near North South University punished?',
      'NSU code of conduct smoking near campus rule',
      'NSU campus er pashe dhumpon korle ki shasti?',
      'Campus er baire ba gate er kache cigarette khele ki fine hoy?',
      'Near campus smoking e tinbar dhora porle fine koto?',
      'Campus er ashepashe smoking korle warning dey ki?',
      'NSU er pashe smoking er niyom ki?'
    ]
  },
  {
    key: '0-3', id: 'coc-drinking-alcohol-drugs',
    enTopic: 'drinking alcohol or taking drugs on campus', bnTopic: 'campus e alcohol pan ba drug neya',
    kw: ['drinking', 'alcohol', 'drugs', 'campus'], syn: ['substance use', 'mod', 'madok', 'taking drugs'],
    blk: ['drunk or high', 'making', 'selling', 'smoking', 'weapons'],
    vars: [
      'What is the penalty for drinking alcohol on NSU campus?',
      'What happens if a student takes drugs on campus at NSU?',
      'Is drinking alcohol or using drugs on campus immediate expulsion?',
      'NSU drug and alcohol use on campus code of conduct',
      'Penalty for consuming alcohol or narcotics inside NSU',
      'NSU campus e alcohol ba drug nile ki shasti?',
      'Campus er bhetore mod ba madok grohon korle ki expulsion hoy?',
      'Drug nite giye dhora porle prothom barei ki bahishkar?',
      'NSU te alcohol khele ki shasti dey?',
      'Campus e drug use korar penalty ki?'
    ]
  },
  {
    key: '0-4', id: 'coc-coming-drunk-high',
    enTopic: 'coming to campus drunk or high', bnTopic: 'matal ba nesha obosthay campus e asha',
    kw: ['drunk', 'high', 'intoxicated', 'campus'], syn: ['matal', 'nesha', 'under influence', 'sober'],
    blk: ['drinking alcohol', 'selling', 'making', 'smoking'],
    vars: [
      'What is the penalty for coming to NSU campus drunk or high?',
      'How much is the fine for entering NSU intoxicated?',
      'What happens on the 1st and 2nd offense for arriving drunk at NSU?',
      'NSU code of conduct entering campus under the influence',
      'Penalty for being high or drunk inside NSU',
      'Matal ba nesha kore NSU campus e ashle ki shasti?',
      'Drunk obosthay campus e dhukle fine koto?',
      'Nesha kore ashle prothom o ditiyo bare ki shasti hoy?',
      'Campus e high hoye ashle ki guardian dakbe?',
      'NSU te intoxicated obosthay ashar penalty ki?'
    ]
  },
  {
    key: '0-5', id: 'coc-selling-having-alcohol-drugs',
    enTopic: 'making, selling, or having alcohol or drugs', bnTopic: 'alcohol ba drug toiri, bikri ba rakha',
    kw: ['making', 'selling', 'having', 'alcohol', 'drugs'], syn: ['drug dealing', 'possession drugs', 'sell alcohol'],
    blk: ['drunk or high', 'drinking alcohol or taking', 'smoking', 'weapons'],
    vars: [
      'What is the penalty for selling drugs or alcohol at NSU?',
      'What happens if someone has or makes alcohol or drugs on campus?',
      'NSU punishment for possessing alcohol or drugs',
      '1st and 2nd offense for selling drugs at North South University',
      'Code of conduct rule for making or trading drugs at NSU',
      'NSU te alcohol ba drug bikri ba rakhle ki shasti?',
      'Drug ba alcohol kache rakhle prothom bare ki hoy?',
      'Campus e drug toiri ba sell korle ki expulsion hoy?',
      'Alcohol carry ba sell korar NSU penalty ki?',
      'Madok bikri ba rakhar shasti ki NSU te?'
    ]
  },
  {
    key: '0-6', id: 'coc-using-firearms-explosives',
    enTopic: 'using firearms, explosives, or unapproved fireworks', bnTopic: 'firearms, bisforok ba onumodonchara atoshbaji bebohar',
    kw: ['firearms', 'explosives', 'fireworks', 'using'], syn: ['gun', 'bomb', 'atoshbaji', 'unapproved fireworks'],
    blk: ['having arms', 'chemicals', 'knife', 'stick', 'lighter'],
    vars: [
      'What is the penalty for using firearms or explosives at NSU?',
      'What happens if a student sets off unapproved fireworks at NSU?',
      'NSU punishment for firing a gun or using explosives on campus',
      'Is using fireworks without approval immediate expulsion at NSU?',
      'Code of conduct rule on using guns, explosives, or fireworks',
      'NSU te firearm ba bisforok bebohar korle ki shasti?',
      'Onumodon chara campus e atoshbaji ba fireworks phutale ki hoy?',
      'Gun ba explosive use korle ki prothom barei expulsion?',
      'Fireworks use korar NSU penalty ki?',
      'Campus e bisforok use korle jinish niye ney ki?'
    ]
  },
  {
    key: '0-7', id: 'coc-having-arms-chemicals',
    enTopic: 'having arms, explosives, or dangerous chemicals', bnTopic: 'ostro, bisforok ba bipodjonok chemical rakha',
    kw: ['having', 'arms', 'explosives', 'dangerous', 'chemicals'], syn: ['weapon possession', 'acid', 'hazardous chemical'],
    blk: ['using firearms', 'fireworks', 'knife', 'stick', 'lighters'],
    vars: [
      'What is the penalty for having arms or dangerous chemicals at NSU?',
      'What happens if someone possesses explosives on NSU campus?',
      'NSU code of conduct rule for bringing weapons or chemicals',
      '1st and 2nd offense penalty for possessing arms at NSU',
      'Dangerous chemical possession punishment at NSU',
      'NSU te ostro, bisforok ba bipodjonok chemical rakhle ki shasti?',
      'Campus e dangerous chemical niye ashle ki suspension hoy?',
      'Ostro ba explosive kache rakhle ditiyo bare ki shasti?',
      'Arms carry korar NSU code of conduct penalty ki?',
      'Campus e chemical rakhle ki item niye ney?'
    ]
  },
  {
    key: '0-8', id: 'coc-carrying-knife-stick-lighter',
    enTopic: 'carrying a knife, stick, lighter, matches, or harmful items', bnTopic: 'churi, lathi, lighter ba deshlai er moto khotikor jinish rakha',
    kw: ['knife', 'stick', 'lighters', 'matches', 'hurt'], syn: ['churi', 'lathi', 'lighter', 'sharp object', 'match'],
    blk: ['firearms', 'explosives', 'chemicals', 'vape', 'cigarettes'],
    vars: [
      'What is the penalty for carrying a knife or stick on NSU campus?',
      'Do lighters and matches count as harmful items at NSU?',
      'What happens on 1st, 2nd, and 3rd offense for carrying a knife at NSU?',
      'NSU code of conduct rule for lighters, matches, or sticks',
      'Can a student carry a pocket knife or lighter inside NSU?',
      'NSU campus e churi, lathi ba lighter rakhle ki shasti?',
      'Lighter ar matches ki NSU code of conduct e prohibited?',
      'Knife ba stick niye dhora porle tinbar ki shasti hoy?',
      'Campus e deshlai ba lighter rakhle guardian dake ki?',
      'Churi ba agun dhoranor kathi rakhle penalty ki?'
    ]
  },
  {
    key: '1-0', id: 'coc-proxy-attendance-friend',
    enTopic: 'giving proxy attendance for an absent friend', bnTopic: 'onuposthit bondhur jonno proxy attendance deya',
    kw: ['proxy', 'attendance', 'absent', 'friend'], syn: ['hazira', 'fake attendance', 'sign attendance'],
    blk: ['giving your id', 'renting out', 'copy of your own id', 'outsider'],
    vars: [
      'What is the penalty for giving proxy attendance at NSU?',
      'How much is the fine for proxy attendance for an absent friend?',
      'What happens on 1st, 2nd, and 3rd proxy attendance offense at NSU?',
      'NSU code of conduct rule for fake class attendance',
      'Can you get expelled for giving proxy attendance repeatedly at NSU?',
      'NSU te bondhur hoye proxy attendance dile ki shasti?',
      'Proxy hazira dile prothom bare fine koto taka?',
      'Tinbar proxy attendance dile ki expulsion hoy?',
      'Class e friend er proxy sign korle ki guardian dakbe?',
      'Proxy attendance er penalty ki NSU te?'
    ]
  },
  {
    key: '1-1', id: 'coc-giving-id-for-proxy',
    enTopic: 'giving your ID card to someone for proxy', bnTopic: 'proxy er jonno nijer ID card onnoke deya',
    kw: ['giving', 'id', 'proxy', 'someone'], syn: ['lend id', 'share id card', 'id proxy'],
    blk: ['renting out', 'making a copy', 'absent friend', 'outsider'],
    vars: [
      'What is the penalty for giving your NSU ID card to someone for proxy?',
      'How much is the fine if I lend my ID for proxy attendance?',
      'Does giving your ID for proxy lead to expulsion on the 2nd offense?',
      'NSU rule for handing your student ID card to another person',
      'Penalty for letting someone use your NSU ID card',
      'Nijer NSU ID card onnoke proxy er jonno dile ki shasti?',
      'ID card proxy te dile fine koto taka?',
      'Ditiyobar proxy te nijer ID dile ki expulsion hoy?',
      'Friend ke nijer ID card use korte dile penalty ki?',
      'Student ID proxy rule ki NSU te?'
    ]
  },
  {
    key: '1-2', id: 'coc-renting-out-id',
    enTopic: 'renting out your ID card (original or copy)', bnTopic: 'nijer ID card (original ba copy) bhara deya',
    kw: ['renting', 'id', 'original', 'copy'], syn: ['rent id', 'id bhara', 'lease id card'],
    blk: ['making a copy', 'giving your id to someone', 'outsider', 'another student'],
    vars: [
      'What is the penalty for renting out your NSU ID card?',
      'Is renting out an original or copied NSU ID immediate expulsion?',
      'What happens if a student rents their student ID card at NSU?',
      'NSU code of conduct penalty for ID card rental',
      'Rule on renting out a copy of your NSU ID',
      'Nijer NSU ID card bhara dile ki shasti?',
      'Original ba copy ID card rent out korle ki prothom barei expulsion?',
      'NSU te ID card bhara deyar penalty ki?',
      'Student ID copy bhara dile ki bahishkar hoy?',
      'ID rental niye NSU er niyom ki?'
    ]
  },
  {
    key: '1-3', id: 'coc-copying-own-id',
    enTopic: 'making a copy of your own ID card', bnTopic: 'nijer ID card er copy banano',
    kw: ['making', 'copy', 'own', 'id'], syn: ['duplicate id', 'photocopy id', 'fake copy own id'],
    blk: ['renting out', 'outsider', 'another student', 'giving your id'],
    vars: [
      'What is the penalty for making a copy of your own NSU ID card?',
      'How much is the fine for duplicating your own student ID at NSU?',
      'What happens on the 2nd offense for copying your own ID card?',
      'Is cloning your own NSU ID card punishable?',
      'NSU code of conduct rule for duplicating own ID',
      'Nijer NSU ID card er duplicate copy banale ki shasti?',
      'Own ID copy korar fine koto taka?',
      'Ditiyobar nijer ID copy korle ki suspension hoy?',
      'Nijer student ID card er copy rakhle ki problem?',
      'ID card duplicate korar penalty ki?'
    ]
  },
  {
    key: '1-4', id: 'coc-helping-outsider-enter',
    enTopic: 'helping an outsider get into campus', bnTopic: 'bahirer kaoke campus e dhukte sahajjo kora',
    kw: ['helping', 'outsider', 'campus', 'enter'], syn: ['sneak outsider', 'guest without permission', 'unauthorized visitor'],
    blk: ['making an id', 'another student', 'parking', 'refusing security'],
    vars: [
      'What is the penalty for helping an outsider enter NSU campus?',
      'How much is the fine for sneaking a non-student into NSU?',
      '2nd offense penalty for bringing an outsider into campus',
      'NSU code of conduct rule for helping outsiders bypass gate security',
      'Can you get suspended for helping an outsider enter NSU?',
      'Bahirer kaoke (outsider) NSU campus e dhukte help korle ki shasti?',
      'Non-student ke campus e dhukale fine koto taka?',
      'Outsider enter korate ditiyobar dhora porle ki hoy?',
      'Friend je NSU er na take campus e dhukale penalty ki?',
      'Gate diye outsider dhokanor shasti ki?'
    ]
  },
  {
    key: '1-5', id: 'coc-making-id-for-outsider',
    enTopic: 'making an ID so an outsider can get in', bnTopic: 'outsider campus e dhokar jonno ID banano',
    kw: ['making', 'id', 'outsider'], syn: ['fake id outsider', 'forge outsider id', '35000 fine'],
    blk: ['another student', 'own id', 'helping an outsider get', 'parking'],
    vars: [
      'What is the penalty for making an ID for an outsider at NSU?',
      'How much is the fine for forging an NSU ID so an outsider can enter?',
      'Which NSU code of conduct rule carries a BDT 35,000 fine?',
      '2nd offense penalty for creating an ID card for an outsider',
      'NSU punishment for fabricating a student ID for a non-student',
      'Outsider er jonno NSU ID card banale ki shasti?',
      'Non-student ke dhokate fake ID banale fine koto taka?',
      '35,000 taka fine kon NSU rule e hoy?',
      'Outsider ID make korle ditiyobar ki suspension hoy?',
      'Bahirer manush er jonno fake ID bananor penalty ki?'
    ]
  },
  {
    key: '1-6', id: 'coc-helping-student-unlawfully',
    enTopic: 'helping another student get into campus unlawfully', bnTopic: 'onno student ke obaidho bhabe campus e dhukte sahajjo kora',
    kw: ['helping', 'another', 'student', 'unlawfully'], syn: ['sneak student', 'unauthorized student entry'],
    blk: ['outsider', 'making an id', 'parking', 'proxy'],
    vars: [
      'What is the penalty for helping another student enter NSU unlawfully?',
      'Fine for letting another student sneak into campus without proper entry',
      'What happens on 1st, 2nd, and 3rd offense for helping a student enter illegally?',
      'NSU code of conduct rule for unlawful campus entry assistance',
      'Penalty if you sneak another NSU student inside campus',
      'Onno student ke obaidho bhabe campus e dhukte help korle ki shasti?',
      'Unlawfully onno student ke dhukale fine koto?',
      'Tinbar onno student ke gate faki diye dhukale ki hoy?',
      'Illegal entry te student ke help korar penalty ki?',
      'Another student ke unlawfully enter koranor niyom ki?'
    ]
  },
  {
    key: '1-7', id: 'coc-making-id-for-student',
    enTopic: 'making an ID card for another student', bnTopic: 'onno student er jonno ID card banano',
    kw: ['making', 'id', 'another', 'student'], syn: ['fake id student', 'duplicate friend id'],
    blk: ['outsider', 'own id', 'renting out', 'giving your id'],
    vars: [
      'What is the penalty for making an ID card for another NSU student?',
      'Fine for creating a fake or duplicate ID for another student',
      'What happens on 1st, 2nd, and 3rd offense for making an ID for a student?',
      'NSU rule on forging an ID card for a classmate',
      'Can you get suspended for making an ID for another student?',
      'Onno student er jonno fake ID banale ki shasti NSU te?',
      'Classmate er jonno duplicate ID card banale fine koto?',
      'Tinbar onno student er ID banale ki guardian dake ar suspension hoy?',
      'Another student er ID create korar penalty ki?',
      'Friend er ID duplicate korle NSU ki shasti dey?'
    ]
  },
  {
    key: '1-8', id: 'coc-refusing-security-check',
    enTopic: 'refusing a security check or not showing your ID or parking card', bnTopic: 'security check na mana ba ID/parking card na dekhano',
    kw: ['refusing', 'security', 'check', 'showing', 'parking card'], syn: ['guard check', 'show id', 'id check'],
    blk: ['wrong parking', 'speeding', 'outsider', 'unapproved visitors'],
    vars: [
      'What happens if you refuse a security check at NSU?',
      'Penalty for not showing your ID card or parking card to guards',
      '1st, 2nd, and 3rd offense for refusing security check at NSU',
      'Can you be suspended for refusing to show your student ID?',
      'NSU code of conduct rule for security checks',
      'NSU te security check na manle ba ID card na dekhale ki shasti?',
      'Guard ke ID ba parking card na dekhale ki hoy?',
      'Security check refuse korle tinbare ki suspension hoy?',
      'ID card dekhate oswikar korle ki warning dey?',
      'Gate e security check er niyom ki?'
    ]
  },
  {
    key: '1-9', id: 'coc-wrong-parking-speeding',
    enTopic: 'wrong parking or speeding in or around campus', bnTopic: 'campus e ba ashepashe bhul parking ba overspeeding',
    kw: ['wrong', 'parking', 'speeding', 'gari'], syn: ['overspeeding', 'parking fine', 'parking card held', '100 taka'],
    blk: ['unapproved visitors', 'security check', 'late at night'],
    vars: [
      'What is the fine for wrong parking or speeding at NSU?',
      'How long is your parking card held for wrong parking?',
      '1st, 2nd, and 3rd offense for speeding or bad parking at NSU',
      'NSU campus parking penalty code of conduct',
      'What happens if you park wrongly around NSU campus?',
      'NSU te bhul parking ba overspeeding korle fine koto?',
      'Wrong parking korle parking card koydin joma rakhe?',
      'Campus e jore gari chalale ki shasti?',
      'Speeding ba wrong parking er tinbar er shasti ki?',
      'NSU parking rule violation penalty ki?'
    ]
  },
  {
    key: '1-10', id: 'coc-visitors-through-parking',
    enTopic: 'bringing unapproved visitors in through parking', bnTopic: 'onumodonchara visitor ke parking diye bhetore ana',
    kw: ['unapproved', 'visitors', 'parking'], syn: ['visitor car', 'parking gate outsider'],
    blk: ['wrong parking', 'speeding', 'security check', 'making an id'],
    vars: [
      'What is the penalty for bringing unapproved visitors through NSU parking?',
      'Fine for sneaking visitors in via the parking area at NSU',
      '1st, 2nd, and 3rd offense for unauthorized visitors in parking',
      'Can bringing unapproved visitors via parking cause expulsion?',
      'NSU code of conduct rule for parking gate visitors',
      'Parking diye onumodon chara visitor dhukale ki shasti?',
      'Unapproved guest parking diye anle fine koto taka?',
      'Parking diye visitor dhokale tinbar ki expulsion hoy?',
      'Car e kore outsider anle NSU penalty ki?',
      'Parking area visitor rule ki NSU te?'
    ]
  },
  {
    key: '1-11', id: 'coc-late-night-campus',
    enTopic: 'staying on campus late at night without VC office permission', bnTopic: 'VC office er onumodon chara rate campus e thaka',
    kw: ['staying', 'late', 'night', 'vc'], syn: ['overnight campus', 'after hours', 'late night stay'],
    blk: ['parking', 'security check', 'outsider'],
    vars: [
      'What is the penalty for staying on NSU campus late at night without permission?',
      'Whose permission is needed to stay late at night on campus?',
      '1st and 2nd offense for staying overnight at NSU without VC approval',
      'Can you get suspended for being on campus late at night?',
      'NSU rule about staying late on campus',
      'VC office er onumodon chara rate NSU campus e thakle ki shasti?',
      'Late night campus e thakle prothom bare ki suspension hoy?',
      'Rate campus e thakar jonno kar onumodon lage?',
      'Ditiyobar onumodon chara rate thakle ki expulsion hoy?',
      'NSU late night stay penalty ki?'
    ]
  },
  // Skipping 2-0 (Cheating, copying, plagiarism) — already summarized in pol-academic-honesty
  {
    key: '2-1', id: 'coc-helping-students-finished-course',
    enTopic: 'helping current students with a course you already finished', bnTopic: 'nijer sesh kora course e onno student ke help kora',
    kw: ['helping', 'current', 'finished', 'course'], syn: ['senior helping exam', 'completed course help', '20000', '30000'],
    blk: ['cheating', 'forging', 'false complaint', 'admission process', 'ta'],
    vars: [
      'What is the penalty for helping current students in a course you already finished?',
      'Fine for assisting juniors with a completed course at NSU',
      '1st and 2nd offense for helping students in a course you passed',
      'NSU code of conduct rule on aiding current students after finishing a course',
      'Can a senior get fined up to BDT 30,000 for helping with an old course?',
      'Nijer sesh kora course e bortoman student ke help korle ki shasti?',
      'Finished course e junior der help korle fine koto?',
      'Ager sesh kora course e exam help dile ditiyobar ki shasti?',
      'Completed course e onnoke assist korar NSU penalty ki?',
      'Course sesh korar por help korle ki guardian dakbe?'
    ]
  },
  {
    key: '2-2', id: 'coc-forging-university-records',
    enTopic: 'forging or misusing university papers, records, or money', bnTopic: 'university paper, record ba taka jal kora ba opobebohar',
    kw: ['forging', 'misusing', 'papers', 'records', 'money'], syn: ['fake transcript', 'fake receipt', 'document forgery'],
    blk: ['medical papers', 'false information', 'cheating', 'sponsor'],
    vars: [
      'What is the penalty for forging university papers or records at NSU?',
      'What happens if a student misuses university money or official papers?',
      'Is document forgery at NSU immediate expulsion?',
      'NSU code of conduct rule for fake receipts or forged records',
      'Punishment for tampering with official NSU documents or funds',
      'NSU er paper, record ba taka jal (forge) korle ki shasti?',
      'University document misuse korle ki prothom barei expulsion?',
      'Fake receipt ba forged record er penalty ki NSU te?',
      'NSU er kagoj jal korle ki loss ferot dite hoy?',
      'University record forgery rule ki?'
    ]
  },
  {
    key: '2-3', id: 'coc-false-complaint',
    enTopic: 'making a false complaint about someone', bnTopic: 'onno karor biruddhe mittha obhijog (false complaint) deya',
    kw: ['false', 'complaint', 'someone'], syn: ['mittha obhijog', 'fake report', 'wrong accusation'],
    blk: ['medical papers', 'academic data', 'admission process', 'consent form'],
    vars: [
      'What is the penalty for making a false complaint about someone at NSU?',
      'What happens on 1st and 2nd offense for filing a fake complaint?',
      'Can you get expelled for making a false accusation at NSU?',
      'NSU code of conduct rule on false complaints',
      'Punishment for lying in a complaint against a student or staff member',
      'NSU te karo biruddhe mittha obhijog (false complaint) dile ki shasti?',
      'Fake complaint korle prothom bare ki guardian dakbe ar suspension hobe?',
      'Ditiyobar mittha obhijog dile ki expulsion hoy?',
      'False report submit korar NSU penalty ki?',
      'Mittha complaint er niyom ki NSU te?'
    ]
  },
  {
    key: '2-4', id: 'coc-fake-guardian-medical-papers',
    enTopic: 'fake guardian, fake medical papers, or lying to staff', bnTopic: 'bhua guardian, fake medical paper ba staff ke mittha bola',
    kw: ['fake', 'guardian', 'medical', 'papers', 'lies'], syn: ['fake doctor note', 'imposter guardian', 'fake prescription'],
    blk: ['forging', 'false complaint', 'academic data', 'admission'],
    vars: [
      'What is the penalty for submitting fake medical papers at NSU?',
      'What happens if a student brings a fake guardian or lies to NSU staff?',
      'Fine for using a fake doctor prescription or fake guardian at NSU',
      '1st, 2nd, and 3rd offense for fake medical notes at NSU',
      'NSU code of conduct rule for lying to university staff',
      'NSU te fake medical paper ba bhua guardian anle ki shasti?',
      'Staff er kache mittha kotha ba fake certificate dile fine koto?',
      'Fake doctor note dile tinbar ki expulsion hoy?',
      'Nokol guardian niye ashle NSU ki shasti dey?',
      'Medical certificate jal korar penalty ki NSU te?'
    ]
  },
  {
    key: '2-5', id: 'coc-faking-academic-data',
    enTopic: 'false academic information or faking academic data', bnTopic: 'academic bishoye mittha tottho ba data jal kora',
    kw: ['false', 'academic', 'data', 'faking'], syn: ['fake data', 'fabricate research', 'false academic info'],
    blk: ['medical papers', 'false complaint', 'admission process', 'cheating'],
    vars: [
      'What is the penalty for faking academic data at NSU?',
      'What happens if a student gives false information on academic matters?',
      '1st and 2nd offense for fabricating research or lab data at NSU',
      'NSU code of conduct rule on academic data falsification',
      'Can faking academic data cause suspension or expulsion at NSU?',
      'Academic bishoye mittha tottho ba data fake korle ki shasti?',
      'Research ba lab data jal korle prothom bare ki suspension hoy?',
      'Ditiyobar academic data fake korle ki expulsion hoy?',
      'False academic info deyar NSU penalty ki?',
      'Academic data fabrications er shasti ki NSU te?'
    ]
  },
  {
    key: '2-6', id: 'coc-interfering-admission',
    enTopic: 'interfering with the admission process', bnTopic: 'vorti (admission) prokriyay badha ba hostokhep kora',
    kw: ['interfering', 'admission', 'process'], syn: ['admission tampering', 'disturb admission test'],
    blk: ['forging', 'false complaint', 'medical papers', 'transfer'],
    vars: [
      'What is the penalty for interfering with the NSU admission process?',
      'What happens if a student tampers with NSU admissions?',
      '1st and 2nd offense for disrupting the admission process at NSU',
      'NSU code of conduct rule for admission interference',
      'Can interfering with admissions lead to expulsion?',
      'NSU er admission process e badha ba hostokhep korle ki shasti?',
      'Vorti prokriyay jamela korle prothom bare ki suspension hoy?',
      'Ditiyobar admission interfere korle ki expulsion hoy?',
      'Admission test ba process e tampering er penalty ki?',
      'Admission interfere korar shasti ki?'
    ]
  },
  {
    key: '3-0', id: 'coc-disrupting-classes-events',
    enTopic: 'disrupting classes, exams, events, or offices (including online)', bnTopic: 'class, exam, event ba office e (online soho) bighno ghotano',
    kw: ['disrupting', 'classes', 'exams', 'events', 'offices', 'online'], syn: ['disturb class', 'noise', 'interrupt lecture'],
    blk: ['arguing', 'restricted areas', 'club promotion', 'religious'],
    vars: [
      'What is the penalty for disrupting classes or exams at NSU?',
      'Does disrupting online classes or offices count under NSU Code of Conduct?',
      '1st, 2nd, and 3rd offense for disturbing events or offices at NSU',
      'NSU rule for interrupting classes, exams, or campus offices',
      'Can disrupting classes repeatedly cause expulsion at NSU?',
      'Class, exam, event ba office e bighno ghotale ki shasti NSU te?',
      'Online class disturb korle ki NSU code of conduct lage?',
      'Class disrupt korle prothom bare ki guardian dakbe?',
      'Tinbar class ba exam disrupt korle ki expulsion hoy?',
      'Campus event ba office e jamela korar penalty ki?'
    ]
  },
  {
    key: '3-1', id: 'coc-arguing-refusing-official',
    enTopic: 'arguing with or refusing an official instruction', bnTopic: 'kormokortar sathe torko ba nirdesh amanno kora',
    kw: ['arguing', 'refusing', 'official', 'instructions'], syn: ['disobey staff', 'argue faculty', 'refuse instruction'],
    blk: ['security check', 'disrupting classes', 'restricted areas', 'social media'],
    vars: [
      'What is the penalty for arguing with or refusing an NSU official?',
      'Fine for disobeying instructions from university officials at NSU',
      '1st, 2nd, and 3rd offense for refusing an official instruction',
      'NSU code of conduct rule for disrespecting or disobeying staff',
      'Can arguing with staff lead to a BDT 10,000 fine or suspension?',
      'NSU official er sathe torko ba kotha na manle ki shasti?',
      'Kormokortar nirdesh amanno korle ditiyobar fine koto?',
      'Tinbar official er kotha refuse korle ki suspension hoy?',
      'Staff ba official er sathe misbehave korar penalty ki?',
      'Official instruction na manar niyom ki NSU te?'
    ]
  },
  {
    key: '3-2', id: 'coc-entering-restricted-areas',
    enTopic: 'entering restricted areas (staff rooms, other gender lounge or toilet)', bnTopic: 'nishiddho elakay (staff room, onno linger lounge/toilet) probesh',
    kw: ['entering', 'restricted', 'areas', 'staff', 'lounge', 'toilet'], syn: ['opposite gender', 'restricted room', 'washroom'],
    blk: ['disrupting', 'arguing', 'late at night', 'club room'],
    vars: [
      'What is the penalty for entering restricted areas at NSU?',
      'What happens if someone enters a staff room or the other gender lounge or toilet?',
      '1st, 2nd, and 3rd offense for entering restricted zones at NSU',
      'Fine for entering the wrong gender washroom or lounge at NSU',
      'NSU code of conduct rule on restricted rooms and lounges',
      'Restricted area, staff room ba onno gender er lounge/toilet e dhukle ki shasti?',
      'Staff room e onumodon chara dhukle fine koto?',
      'Onno gender er washroom e dhukle tinbar ki suspension hoy?',
      'NSU er nishiddho jaygay probesh korar penalty ki?',
      'Restricted room e dhokar niyom ki NSU te?'
    ]
  },
  {
    key: '3-3', id: 'coc-disrespect-religion-race-gender',
    enTopic: 'serious disrespect over religion, gender, race, politics, or class', bnTopic: 'dhormo, lingo, jati, rajniti ba sreni niye oshomman',
    kw: ['disrespect', 'religion', 'gender', 'race', 'politics', 'class'], syn: ['hate speech', 'discrimination', 'slur'],
    blk: ['sexual harassment', 'obscene language', 'hitting', 'threats'],
    vars: [
      'What is the penalty for disrespect over religion, gender, or race at NSU?',
      'Does NSU punish discrimination over politics or social class?',
      '1st, 2nd, and 3rd offense for religious or racial disrespect at NSU',
      'NSU code of conduct rule on discriminatory disrespect',
      'Can hate speech based on gender or religion lead to expulsion at NSU?',
      'Dhormo, gender, jati ba rajniti niye oshomman korle ki shasti?',
      'Religion ba race niye serious disrespect dekhale prothom bare ki hoy?',
      'Tinbar discriminatory disrespect korle ki expulsion hoy?',
      'NSU te discrimination er penalty ki?',
      'Class ba politics niye opoman korle shasti ki?'
    ]
  },
  {
    key: '3-4', id: 'coc-threats-pressure',
    enTopic: 'threats or pressure on someone (including social media)', bnTopic: 'kaoke humki ba chap deya (social media soho)',
    kw: ['threats', 'pressure', 'social media'], syn: ['humki', 'blackmail', 'intimidate', 'threaten'],
    blk: ['hitting', 'pushing', 'secretly recording', 'sexual harassment'],
    vars: [
      'What is the penalty for threatening or pressuring someone at NSU?',
      'Does threatening someone on social media trigger NSU penalties?',
      '1st and 2nd offense for threats or intimidation at NSU',
      'NSU code of conduct rule for threatening messages online or offline',
      'Can making threats lead to suspension or expulsion at NSU?',
      'NSU te kaoke humki ba chap dile ki shasti?',
      'Social media te threat dile ki guardian dakbe ar suspension hobe?',
      'Ditiyobar threat ba pressure dile ki expulsion hoy?',
      'Onnoke intimidate ba threaten korar penalty ki?',
      'Online humki deyar shasti ki NSU te?'
    ]
  },
  {
    key: '3-5', id: 'coc-hitting-physical-threat',
    enTopic: 'hitting, pushing, or physically threatening someone', bnTopic: 'kaoke mara, dhakka deya ba sharirik humki deya',
    kw: ['hitting', 'pushing', 'physically', 'threatening'], syn: ['fight', 'assault', 'marpit', 'violence', 'slap'],
    blk: ['sexual harassment', 'cruelty', 'secretly recording', 'social media'],
    vars: [
      'What is the penalty for hitting or pushing someone at NSU?',
      'What happens if students get into a physical fight on campus?',
      '1st and 2nd offense for physically threatening someone at NSU',
      'NSU code of conduct rule for physical assault or violence',
      'Can fighting on campus lead to expulsion at NSU?',
      'Campus e kaoke marle, dhakka dile ba marpit korle ki shasti?',
      'Physical fight hole prothom bare ki suspension hoy?',
      'Ditiyobar assault ba marpit korle ki expulsion hoy?',
      'NSU te kaoke sharirik bhabe threat dile penalty ki?',
      'Maramari korar NSU code of conduct shasti ki?'
    ]
  },
  {
    key: '3-6', id: 'coc-sexual-harassment',
    enTopic: 'sexual harassment (in person or online)', bnTopic: 'jounopiron / sexual harassment (sorasori ba online)',
    kw: ['sexual', 'harassment', 'online'], syn: ['harass', 'eve teasing', 'inappropriate messages'],
    blk: ['public display', 'affection', 'indecent exposure', 'trolling'],
    vars: [
      'What is the penalty for sexual harassment at NSU?',
      'Does online sexual harassment fall under the NSU Code of Conduct?',
      '1st and 2nd offense for sexual harassment at NSU',
      'NSU disciplinary penalty for harassing someone online or in person',
      'Can sexual harassment result in expulsion at NSU?',
      'NSU te sexual harassment (sorasori ba online) er shasti ki?',
      'Online e sexual harassment korle prothom bare ki suspension hoy?',
      'Ditiyobar sexual harassment korle ki expulsion hoy?',
      'Campus e harassment er biruddhe NSU rule ki?',
      'Sexual harassment er penalty ki NSU code of conduct e?'
    ]
  },
  {
    key: '3-7', id: 'coc-secretly-recording-threat',
    enTopic: 'secretly recording someone to threaten them', bnTopic: 'humki deyar jonno gopone karor video/audio record kora',
    kw: ['secretly', 'recording', 'threaten'], syn: ['hidden camera', 'secret video', 'blackmail video'],
    blk: ['sexual harassment', 'social media', 'public display', 'hitting'],
    vars: [
      'What is the penalty for secretly recording someone to threaten them at NSU?',
      'What happens if a student records someone secretly for blackmail?',
      'NSU code of conduct rule for secret recording and threats',
      'Does secretly filming someone at NSU cause suspension?',
      'Punishment for taking hidden videos to intimidate another student',
      'Kaoke humki deyar jonno gopone record korle ki shasti NSU te?',
      'Secret video ba audio record kore threat dile ki suspension hoy?',
      'Hidden recording er penalty ki NSU code of conduct e?',
      'Blackmail er jonno video korle ki guardian dakbe?',
      'Gopone video korar shasti ki NSU te?'
    ]
  },
  {
    key: '3-8', id: 'coc-sexual-behaviour-pda',
    enTopic: 'sexual behaviour or public display of affection (PDA) on campus', bnTopic: 'campus e sexual behaviour ba PDA (public display of affection)',
    kw: ['sexual', 'behaviour', 'pda', 'affection'], syn: ['public display of affection', 'inappropriate behaviour'],
    blk: ['sexual harassment', 'indecent exposure', 'trolling'],
    vars: [
      'What is the penalty for PDA or public display of affection at NSU?',
      'What happens for sexual behaviour on NSU campus?',
      '1st and 2nd offense for PDA under the NSU Code of Conduct',
      'Can PDA on campus lead to suspension or expulsion at NSU?',
      'NSU campus rule on public display of affection',
      'NSU campus e PDA ba sexual behaviour korle ki shasti?',
      'Public display of affection er prothom barer shasti ki?',
      'Ditiyobar PDA te dhora porle ki expulsion hoy?',
      'Campus e sexual behaviour er penalty ki NSU te?',
      'NSU te PDA allowed kina ar shasti ki?'
    ]
  },
  {
    key: '3-9', id: 'coc-indecent-exposure',
    enTopic: 'indecent exposure', bnTopic: 'indecent exposure / oshlil prokash',
    kw: ['indecent', 'exposure'], syn: ['indecent act', 'exposing'],
    blk: ['pda', 'affection', 'harassment', 'obscene language'],
    vars: [
      'What is the penalty for indecent exposure at NSU?',
      '1st, 2nd, and 3rd offense for indecent exposure at NSU',
      'How much is the maximum fine for a 3rd indecent exposure offense?',
      'NSU code of conduct rule on indecent exposure',
      'Is indecent exposure first punished with a verbal warning at NSU?',
      'NSU te indecent exposure korle ki shasti?',
      'Indecent exposure er 1st, 2nd, ar 3rd barer penalty ki?',
      'Tinbar indecent exposure korle fine koto taka?',
      'Indecent exposure ki warning diye shuru hoy?',
      'Indecent exposure er rule ki NSU code of conduct e?'
    ]
  },
  {
    key: '3-10', id: 'coc-obscene-trolling-cyberbullying',
    enTopic: 'obscene language, trolling, stalking, or cyber-bullying', bnTopic: 'oshlil bhasha, trolling, stalking ba cyber-bullying',
    kw: ['obscene', 'language', 'trolling', 'stalking', 'cyber'], syn: ['bullying', 'cyberbullying', 'gali', 'online abuse'],
    blk: ['sexual harassment', 'religion', 'insult faculty', 'public posts'],
    vars: [
      'What is the penalty for cyber-bullying or trolling at NSU?',
      'What happens if someone uses obscene language or stalks another student?',
      '1st, 2nd, and 3rd offense for stalking or bullying under NSU rules',
      'How much is the fine for a 2nd cyber-bullying offense at NSU?',
      'NSU code of conduct rule on obscene language and stalking',
      'NSU te cyber-bullying, trolling ba stalking korle ki shasti?',
      'Oshlil bhasha (obscene language) bebohar korle fine koto?',
      'Tinbar trolling ba cyber-bullying korle ki suspension hoy?',
      'Stalking ba online bully korar penalty ki NSU te?',
      'Gali ba abusive comment er shasti ki NSU code of conduct e?'
    ]
  },
  {
    key: '3-11', id: 'coc-cruelty-people-animals',
    enTopic: 'cruelty to people or animals', bnTopic: 'manush ba pranir proti nishthurata (cruelty)',
    kw: ['cruelty', 'people', 'animals'], syn: ['animal abuse', 'hurting cats', 'abuse animals'],
    blk: ['hitting', 'pushing', 'harassment', 'trolling'],
    vars: [
      'What is the penalty for cruelty to animals or people at NSU?',
      'Does NSU punish animal cruelty on campus?',
      '1st, 2nd, and 3rd offense for cruelty under NSU Code of Conduct',
      'Can harming campus animals lead to expulsion at NSU?',
      'NSU rule against cruelty to people or animals',
      'NSU campus e manush ba pranir proti nishthurata dekhale ki shasti?',
      'Campus e prani (animal) ke kosto dile ki suspension hoy?',
      'Cruelty to animals er tinbar er shasti ki?',
      'Animal abuse korar NSU penalty ki?',
      'Prani ba manusher proti cruelty er niyom ki?'
    ]
  },
  {
    key: '4-0', id: 'coc-damaging-nsu-reputation',
    enTopic: 'damaging NSU reputation online or offline', bnTopic: 'online ba offline e NSU er shunam nosto kora',
    kw: ['damaging', 'reputation', 'online', 'offline'], syn: ['defame nsu', 'shunam nosto', 'harm reputation'],
    blk: ['public posts', 'insult faculty', 'leaked', 'logo', 'provoke'],
    vars: [
      'What is the penalty for damaging NSU reputation online or offline?',
      'Is harming North South University reputation immediate expulsion?',
      'NSU code of conduct rule for defaming the university',
      'What happens if a student damages NSU image on social media?',
      '1st offense penalty for damaging NSU reputation',
      'Online ba offline e NSU er shunam (reputation) nosto korle ki shasti?',
      'NSU er image damage korle ki prothom barei expulsion?',
      'Social media te NSU er reputation nosto korar penalty ki?',
      'University er name kharap korle NSU ki shasti dey?',
      'Reputation damage niye NSU code of conduct e ki ache?'
    ]
  },
  {
    key: '4-1', id: 'coc-spreading-provoking-messages',
    enTopic: 'spreading messages that insult or provoke NSU people', bnTopic: 'NSU er manushke opoman ba ushkani deya message chhorano',
    kw: ['spreading', 'messages', 'insult', 'provoke'], syn: ['provocative message', 'rumor', 'inciting'],
    blk: ['public posts', 'faculty', 'leaked', 'reputation', 'extremism'],
    vars: [
      'What is the penalty for spreading messages that insult or provoke NSU people?',
      'What happens on 1st and 2nd offense for spreading provocative posts about NSU?',
      'Can inciting messages against NSU people cause expulsion?',
      'NSU code of conduct rule on provocative or insulting messages',
      'Punishment for forwarding insulting messages targeting NSU community',
      'NSU er manushke opoman ba ushkani deya message chhorale ki shasti?',
      'Provoking message spread korle prothom bare ki suspension hoy?',
      'Ditiyobar insulting message chhorale ki expulsion hoy?',
      'NSU te provocative message deyar penalty ki?',
      'Opomanjonok message forward korar shasti ki?'
    ]
  },
  {
    key: '4-2', id: 'coc-insulting-faculty-posts',
    enTopic: 'public posts or comments insulting faculty, officials, or NSU', bnTopic: 'faculty, official ba NSU ke opoman kore public post ba comment kora',
    kw: ['public', 'posts', 'comments', 'insult', 'faculty', 'officials'], syn: ['facebook post teacher', 'defame faculty', 'insult teacher'],
    blk: ['leaked', 'reputation', 'logo', 'provoke', 'consent form'],
    vars: [
      'What is the penalty for public posts insulting NSU faculty or officials?',
      'How much is the fine for insulting teachers in public comments online?',
      '1st, 2nd, and 3rd offense for insulting NSU officials publicly',
      'Can Facebook posts attacking NSU faculty lead to expulsion?',
      'NSU code of conduct rule on social media posts about teachers',
      'Faculty, official ba NSU ke opoman kore public post/comment korle ki shasti?',
      'Teacher der niye kharap Facebook post dile fine koto?',
      'Public post e faculty ke insult korle ditiyobar fine koto?',
      'Tinbar NSU official der opoman kore post dile ki expulsion hoy?',
      'Social media te faculty insult korar penalty ki?'
    ]
  },
  {
    key: '4-3', id: 'coc-sharing-leaked-notices',
    enTopic: 'sharing leaked or unofficial NSU announcements or documents', bnTopic: 'leak howa ba unofficial NSU notice/document share kora',
    kw: ['sharing', 'leaked', 'unofficial', 'announcements', 'documents'], syn: ['leak notice', 'internal document', 'secret notice'],
    blk: ['logo', 'donations', 'public posts', 'reputation'],
    vars: [
      'What is the penalty for sharing leaked NSU announcements or documents?',
      'What happens if a student shares unofficial internal NSU documents?',
      '1st and 2nd offense for leaking NSU notices',
      'Can posting leaked university documents cause expulsion at NSU?',
      'NSU code of conduct rule for leaked or unofficial announcements',
      'Leak howa ba unofficial NSU notice/document share korle ki shasti?',
      'Unofficial announcement share korle prothom bare ki suspension hoy?',
      'Ditiyobar leaked document post korle ki expulsion hoy?',
      'Internal notice leak korar penalty ki NSU te?',
      'NSU document leak niye code of conduct e ki ache?'
    ]
  },
  {
    key: '4-4', id: 'coc-using-nsu-name-logo',
    enTopic: 'using NSU name or logo without approval for benefit', bnTopic: 'onumodon chara NSU er naam ba logo bebohar kora',
    kw: ['using', 'name', 'logo', 'approval', 'alumni'], syn: ['nsu logo', 'brand misuse', 'unauthorized logo'],
    blk: ['donations', 'collecting money', 'business', 'promo material'],
    vars: [
      'What is the penalty for using the NSU name or logo without approval?',
      'Can students use the NSU logo for student or alumni benefit projects?',
      '1st and 2nd offense for unauthorized use of NSU name or logo',
      'Must you pay back losses if you misuse the NSU logo?',
      'NSU code of conduct rule on using the university name and logo',
      'Onumodon chara NSU er naam ba logo bebohar korle ki shasti?',
      'Student ba alumni der benefit er jonno NSU logo use korle ki suspension hoy?',
      'Ditiyobar NSU name/logo misuse korle ki expulsion hoy?',
      'NSU logo unauthorized use er penalty ki?',
      'University er naam permission chara use korle ki loss dite hoy?'
    ]
  },
  {
    key: '4-5', id: 'coc-collecting-money-donations',
    enTopic: 'collecting money or donations without written approval', bnTopic: 'likhito onumodon chara taka ba chanda (donation) tola',
    kw: ['collecting', 'money', 'donations', 'written', 'approval'], syn: ['chanda', 'fundraising', 'unauthorized collection'],
    blk: ['sponsor', 'club money', 'logo', 'business'],
    vars: [
      'What is the penalty for collecting money or donations without written approval at NSU?',
      'Can students raise funds on campus without written NSU permission?',
      '1st and 2nd offense for unauthorized donation collection at NSU',
      'NSU code of conduct rule for unapproved fundraising',
      'Must you pay back losses for unapproved donation drives at NSU?',
      'Likhito onumodon chara NSU te taka ba donation tulle ki shasti?',
      'Fundraising ba chanda tolar jonno permission na nile ki suspension hoy?',
      'Ditiyobar unauthorized donation collect korle ki expulsion hoy?',
      'Campus e chanda tolar NSU penalty ki?',
      'Permission chara money collect korar niyom ki?'
    ]
  },
  {
    key: '4-6', id: 'coc-supporting-extremism',
    enTopic: 'supporting extremism or terrorism', bnTopic: 'jongibad ba extremism/terrorism shomorthon kora',
    kw: ['supporting', 'extremism', 'terrorism'], syn: ['terrorist', 'militancy', 'handed to police'],
    blk: ['reputation', 'provoke', 'donations', 'logo'],
    vars: [
      'What is the penalty for supporting extremism or terrorism at NSU?',
      'Does NSU hand students over to police for supporting terrorism?',
      'NSU code of conduct rule on extremism and terrorism',
      'Is supporting extremism immediate expulsion at North South University?',
      'Punishment for promoting terrorism at NSU',
      'NSU te extremism ba terrorism support korle ki shasti?',
      'Jongibad shomorthon korle ki prothom barei expulsion ar police e deya hoy?',
      'Terrorism support er NSU penalty ki?',
      'Extremism niye NSU code of conduct e ki lekha ache?',
      'Terrorist activity support korle NSU ki byabostha ney?'
    ]
  },
  {
    key: '4-7', id: 'coc-promoting-business-no-approval',
    enTopic: 'promoting a business or cause on campus without Proctor approval', bnTopic: 'Proctor office er onumodon chara campus e business ba cause promote kora',
    kw: ['promoting', 'business', 'cause', 'proctor'], syn: ['100000', 'marketing', 'brand promo', 'commercial promo'],
    blk: ['bigger than allowed', 'wrong spot', 'club promotion', 'donations'],
    vars: [
      'What is the penalty for promoting a business on NSU campus without Proctor approval?',
      'Which NSU rule carries a fine up to BDT 100,000?',
      '1st, 2nd, and 3rd offense for unapproved business promotion at NSU',
      'Whose approval is needed to promote a business or cause at NSU?',
      'NSU code of conduct rule for unauthorized commercial marketing',
      'Proctor Office er onumodon chara campus e business promote korle ki shasti?',
      'Permission chara campus e marketing korle fine koto taka porjonto?',
      '1,00,000 taka fine kon rule e hoy NSU te?',
      'Tinbar unauthorized business promo korle ki expulsion hoy?',
      'Campus e business promotion er niyom ki?'
    ]
  },
  {
    key: '4-8', id: 'coc-oversized-promo-material',
    enTopic: 'promo material bigger than allowed or in the wrong spot', bnTopic: 'onumodito size er cheye boro ba bhul jagay poster/promo lagano',
    kw: ['promo', 'material', 'bigger', 'wrong', 'spot'], syn: ['banner size', 'poster placement', 'wrong spot poster'],
    blk: ['promoting a business', 'club rules', 'rubbish'],
    vars: [
      'What is the penalty for putting promo material in the wrong spot at NSU?',
      'Fine for banners or posters bigger than allowed at NSU',
      '1st, 2nd, and 3rd offense for oversized promo material',
      'NSU code of conduct rule on poster size and placement',
      'How much is the fine for wrong-spot posters on the 2nd and 3rd time?',
      'Poster ba banner boro size er hole ba bhul jagay lagale ki shasti?',
      'Promo material wrong spot e lagale ditiyo o tritiyo bare fine koto?',
      'Banner size rule bhangar penalty ki NSU te?',
      'Campus e bhul jagay poster lagale ki warning dey?',
      'Oversized promo material er niyom ki NSU te?'
    ]
  },
  {
    key: '4-9', id: 'coc-complaining-after-consent',
    enTopic: 'complaining publicly about something agreed to on a consent form', bnTopic: 'consent form e rajee howar por public e obhijog kora',
    kw: ['complaining', 'publicly', 'consent', 'form'], syn: ['signed consent', 'consent agreement'],
    blk: ['false complaint', 'public posts', 'insult faculty'],
    vars: [
      'What is the penalty for complaining publicly after signing a consent form at NSU?',
      'What happens if you publicly complain about something you agreed to in writing?',
      '1st and 2nd offense for breaking a consent form publicly at NSU',
      'NSU code of conduct rule on consent form disputes',
      'Can complaining publicly about a consent form cause expulsion?',
      'Consent form e sign korar por public e complain korle ki shasti?',
      'Nije rajee hoye pore public complain korle prothom bare ki suspension hoy?',
      'Ditiyobar consent form niye public complain korle ki expulsion hoy?',
      'Consent form rule ki NSU code of conduct e?',
      'Agreement sign korar por public complaint er penalty ki?'
    ]
  },
  {
    key: '5-0', id: 'coc-arson-damaging-property',
    enTopic: 'arson or damaging NSU property on purpose or by negligence', bnTopic: 'agun deya (arson) ba icchakrito/obohélay NSU er sompotti nosto kora',
    kw: ['arson', 'damaging', 'property', 'purpose', 'negligence'], syn: ['vandalism', 'fire damage', 'destroy property'],
    blk: ['reckless', 'lifts', 'locks', 'hacking', 'stolen'],
    vars: [
      'What is the penalty for arson or damaging NSU property on purpose?',
      'What happens if a student damages university property by negligence?',
      'Is intentional property damage at NSU immediate expulsion?',
      'NSU code of conduct rule on vandalism and arson',
      'Must you pay for damages after arson or property destruction at NSU?',
      'Agun lagano (arson) ba NSU er sompotti nosto korle ki shasti?',
      'Ichhakrito ba obohelay property damage korle ki prothom barei expulsion?',
      'Vandalism korle ki khoroch (damage cost) dite hoy?',
      'University property nosto korar penalty ki NSU te?',
      'Arson ba negligence damage er rule ki?'
    ]
  },
  {
    key: '5-1', id: 'coc-reckless-property-damage',
    enTopic: 'reckless behaviour that damages property', bnTopic: 'beporoya achoron er karone sompotti nosto howa',
    kw: ['reckless', 'behaviour', 'damages', 'property'], syn: ['double value', 'accidental reckless damage'],
    blk: ['arson', 'lifts', 'locks', 'hacking', 'stolen'],
    vars: [
      'What is the penalty for reckless behaviour that damages NSU property?',
      'When does NSU charge a fine of double the value for property damage?',
      '1st and 2nd offense for reckless property damage at NSU',
      'NSU code of conduct rule on reckless destruction of property',
      'Can reckless damage cause guardian call, suspension, and double fine?',
      'Beporoya achorone NSU er property damage hole ki shasti?',
      'Reckless damage e ki damage pay er sathe double value fine lage?',
      'Ditiyobar reckless property damage korle ki expulsion hoy?',
      'Reckless behaviour damage er NSU penalty ki?',
      'Khoti korar por double fine kon rule e lage?'
    ]
  },
  {
    key: '5-2', id: 'coc-tampering-lifts-hacking',
    enTopic: 'tampering with lifts, locks, equipment, or hacking NSU systems', bnTopic: 'lift, tala, equipment nosto ba NSU system hack kora',
    kw: ['tampering', 'lifts', 'locks', 'equipment', 'hacking'], syn: ['hack rds', 'hack nsu', 'elevator tamper', 'system hack'],
    blk: ['arson', 'reckless', 'stolen', 'club money'],
    vars: [
      'What is the penalty for hacking NSU systems or tampering with lifts and locks?',
      'What happens if a student tampers with campus equipment or elevators?',
      '1st and 2nd offense for hacking NSU servers or tampering locks',
      'NSU code of conduct rule on IT hacking and lift tampering',
      'Does tampering with lifts carry a fine of double the value?',
      'NSU er lift, tala, equipment tamper ba system hack korle ki shasti?',
      'NSU system hack korle prothom bare ki warning ar double fine hoy?',
      'Ditiyobar lift ba lock tamper korle ki suspension hoy?',
      'Campus hacking er NSU penalty ki?',
      'Elevator ba equipment e tamper korar shasti ki?'
    ]
  },
  {
    key: '5-3', id: 'coc-misusing-university-money-space',
    enTopic: 'misusing university money, equipment, or space', bnTopic: 'university er taka, equipment ba jayga opobebohar kora',
    kw: ['misusing', 'university', 'money', 'equipment', 'space'], syn: ['embezzle', 'misuse funds', 'misuse space'],
    blk: ['sponsor', 'club money', 'forging', 'stolen'],
    vars: [
      'What is the penalty for misusing NSU money, equipment, or space?',
      'Is misusing university funds or space immediate expulsion at NSU?',
      'NSU code of conduct rule on misusing university equipment',
      'Must you pay back losses for misusing NSU money?',
      '1st offense penalty for unauthorized use of university funds or space',
      'NSU er taka, equipment ba space opobebohar korle ki shasti?',
      'University money misuse korle ki prothom barei expulsion?',
      'Equipment ba jayga misuse korle ki taka ferot dite hoy?',
      'Misusing NSU funds er penalty ki?',
      'University space opobebohar korar shasti ki?'
    ]
  },
  {
    key: '5-4', id: 'coc-stolen-goods',
    enTopic: 'having or moving stolen goods', bnTopic: 'churi kora jinish rakha ba soriye neya',
    kw: ['having', 'moving', 'stolen', 'goods'], syn: ['theft', 'churi', 'stolen item'],
    blk: ['helping steal', 'hide university', 'sponsor', 'club money'],
    vars: [
      'What is the penalty for having or moving stolen goods at NSU?',
      '1st and 2nd offense for possessing stolen items on campus',
      'Does moving stolen goods carry a fine of double the value at NSU?',
      'NSU code of conduct rule on theft and stolen property',
      'Can possessing stolen goods lead to expulsion at NSU?',
      'Churi kora jinish (stolen goods) rakhle ba soraile ki shasti NSU te?',
      'Stolen goods kache rakhle prothom bare ki suspension o double fine?',
      'Ditiyobar stolen goods e dhora porle ki expulsion hoy?',
      'Churir mal rakhar NSU penalty ki?',
      'Stolen item move korar shasti ki NSU te?'
    ]
  },
  {
    key: '5-5', id: 'coc-helping-steal-hide',
    enTopic: 'helping steal or hide university property', bnTopic: 'NSU er sompotti churi ba lukate sahajjo kora',
    kw: ['helping', 'steal', 'hide', 'university', 'property'], syn: ['theft help', 'hide stolen', 'accomplice theft'],
    blk: ['moving stolen goods', 'sponsor', 'arson', 'reckless'],
    vars: [
      'What is the penalty for helping steal or hide NSU property?',
      'What happens if a student hides university property on campus?',
      '1st and 2nd offense for aiding theft of NSU property',
      'NSU code of conduct rule on helping steal university items',
      'Fine for assisting theft of campus property',
      'NSU er sompotti churi ba lukate help korle ki shasti?',
      'University property lukiye rakhle prothom bare ki suspension o double fine?',
      'Ditiyobar NSU property churi te help korle ki expulsion hoy?',
      'Churi te shahajjo korar NSU penalty ki?',
      'Campus property hide korar shasti ki?'
    ]
  },
  {
    key: '5-6', id: 'coc-misusing-sponsor-club-money',
    enTopic: 'misusing sponsor or club money', bnTopic: 'sponsor ba club er taka opobebohar kora',
    kw: ['misusing', 'sponsor', 'club', 'money'], syn: ['club fund fraud', 'sponsor fund misuse', 'embezzle club'],
    blk: ['university money', 'donations', 'stolen'],
    vars: [
      'What is the penalty for misusing club or sponsor money at NSU?',
      'What happens if a club officer steals or misuses sponsor funds?',
      '1st and 2nd offense for club money misuse at NSU',
      'Does misusing sponsor money carry a fine of double the amount?',
      'NSU code of conduct rule on club fund misuse',
      'Club ba sponsor er taka opobebohar (misuse) korle ki shasti?',
      'Sponsor fund misuse korle ki taka ferot o double fine dite hoy?',
      'Ditiyobar club money misuse korle ki expulsion hoy?',
      'Club er taka mere khele NSU ki shasti dey?',
      'Club funding misuse er penalty ki?'
    ]
  },
  {
    key: '6-0', id: 'coc-club-promo-disturbing-class',
    enTopic: 'unapproved club promotion or club activity disturbing classes', bnTopic: 'onumodon chara club promotion ba class disturb kora',
    kw: ['club', 'promotion', 'approval', 'disturbs', 'classes'], syn: ['club promo', 'unapproved club drive'],
    blk: ['wrong promo material', 'bigger than allowed', 'business', 'probation'],
    vars: [
      'What is the penalty for club promotion without approval at NSU?',
      'Who decides the punishment if a club promo disturbs classes?',
      'NSU code of conduct rule on unapproved club promotions',
      'Can a club promote during class hours without permission at NSU?',
      'Consequences of noisy or unapproved club promotion on campus',
      'Onumodon chara club promotion ba class disturb korle ki shasti?',
      'Club er promo class disturb korle ke siddhanto ney?',
      'Unapproved club promotion er NSU penalty ki?',
      'Permission chara club campaign korle ki hoy?',
      'Club promotion disturbance er niyom ki?'
    ]
  },
  {
    key: '6-1', id: 'coc-breaking-club-rules-promo',
    enTopic: 'breaking club rules or posting wrong promo material', bnTopic: 'club er niyom bhanga ba bhul promo material lagano',
    kw: ['breaking', 'club', 'rules', 'wrong', 'promo'], syn: ['club suspended 1 semester', 'club suspended 1 year'],
    blk: ['bigger than allowed', 'disturbs classes', 'non-members', 'dirty'],
    vars: [
      'What happens if a club breaks club rules or posts wrong promo material at NSU?',
      'When is an NSU club suspended for 1 semester or 1 year?',
      '1st, 2nd, and 3rd offense for breaking NSU club rules',
      'NSU code of conduct rule on club rule violations',
      'Penalty for clubs posting wrong promotional materials',
      'NSU te club er niyom bhangla ba bhul promo material dile ki shasti?',
      'Club rules break korle ditiyobar club koy semester suspended hoy?',
      'Tritiyobar club rule bhangla club koy bochor bondho thake?',
      'Wrong club promo material er penalty ki?',
      'Club suspension er niyom ki NSU te?'
    ]
  },
  {
    key: '6-2', id: 'coc-club-ineligible-member',
    enTopic: 'a club member who does not meet NSU requirements', bnTopic: 'NSU er joggyota na thaka club member',
    kw: ['member', 'meet', 'nsu', 'requirements', 'club'], syn: ['ineligible member', 'removed from club', 'banned all clubs'],
    blk: ['former', 'non-members', 'probation', '2.5'],
    vars: [
      'What is the penalty for being a club member who does not meet NSU requirements?',
      'Can an ineligible student be banned from all NSU clubs?',
      '1st, 2nd, and 3rd offense for an ineligible club member at NSU',
      'Fine for joining an NSU club without meeting requirements',
      'NSU code of conduct rule on ineligible club membership',
      'NSU er requirement na mileo club member thakle ki shasti?',
      'Ineligible club member er fine koto taka?',
      'Tinbar club requirement bhangla ki shob club theke ban hoy?',
      'Joggyota chara club e dhokar penalty ki?',
      'NSU club member requirement rule ki?'
    ]
  },
  {
    key: '6-3', id: 'coc-club-former-non-members',
    enTopic: 'former or non-members using a club room or joining in', bnTopic: 'praktan ba non-member der club room bebohar ba jog deya',
    kw: ['former', 'non-members', 'club', 'room'], syn: ['ex member club room', 'non member entering club'],
    blk: ['members letting them in', 'dirty', 'windows', 'probation'],
    vars: [
      'What is the penalty if former or non-members use an NSU club room?',
      'Can alumni or non-members hang out inside NSU club rooms?',
      '1st and 2nd offense for non-members joining club activities at NSU',
      'Fine for former members entering a club room without permission',
      'NSU code of conduct rule for non-members in club rooms',
      'Praktan (former) ba non-member club room use korle ki shasti?',
      'Non-member club room e dhukle prothom bare fine koto?',
      'Ditiyobar non-member dhora porle ki shob club theke ban?',
      'Ex-member club room e boshe thakle penalty ki?',
      'Club room e non-member dhokar niyom ki?'
    ]
  },
  {
    key: '6-4', id: 'coc-club-letting-non-members-in',
    enTopic: 'club members letting former or non-members into the club room', bnTopic: 'member hoye former ba non-member ke club room e dhukte deya',
    kw: ['members', 'letting', 'club', 'room'], syn: ['allow non member', 'membership cancelled'],
    blk: ['former or non-members using', 'dirty', 'windows', 'probation'],
    vars: [
      'What is the penalty for club members who let non-members into the club room?',
      'Can your club membership be cancelled for letting ex-members in?',
      '1st, 2nd, and 3rd offense for letting non-members use a club room',
      'Does letting outsiders into a club room suspend the whole club on 3rd offense?',
      'NSU rule for members bringing non-members inside club rooms',
      'Club member hoye non-member ke room e dhukte dile ki shasti?',
      'Ex-member ke club room e dhukale ki membership cancel o 10,000 fine hoy?',
      'Tinbar non-member dhokale ki club 1 semester suspend hoy?',
      'Member letting outsider into club room er penalty ki?',
      'Club room e bondhu (non-member) anle shasti ki?'
    ]
  },
  {
    key: '6-5', id: 'coc-club-dirty-room',
    enTopic: 'leaving the club room or event area dirty', bnTopic: 'club room ba event er jayga nogra rekhe jawa',
    kw: ['leaving', 'club', 'room', 'event', 'dirty'], syn: ['messy club room', 'unclean club'],
    blk: ['rubbish', 'promo material', 'windows', 'doors'],
    vars: [
      'What is the penalty for leaving an NSU club room or event area dirty?',
      'Can club leaders be removed for keeping the club room messy?',
      '1st, 2nd, and 3rd offense for leaving a club room dirty',
      'NSU code of conduct rule on club room cleanliness',
      'When is a club suspended for leaving an event area dirty?',
      'Club room ba event area nogra (dirty) rakhle ki shasti NSU te?',
      'Ditiyobar club room nogra rakhle ki leader der bad deya hoy?',
      'Tinbar event area dirty rakhle club koy bochor suspend hoy?',
      'Club room cleanliness er NSU penalty ki?',
      'Event er jayga porishkar na korle shasti ki?'
    ]
  },
  {
    key: '6-6', id: 'coc-club-rubbish-after-event',
    enTopic: 'leaving rubbish or promo material after a club event', bnTopic: 'event er por moyla ba promo material fele rekhe jawa',
    kw: ['leaving', 'rubbish', 'promo', 'after', 'event'], syn: ['litter', 'trash after event', '1000 fine'],
    blk: ['dirty', 'bigger than allowed', 'windows', 'doors'],
    vars: [
      'What is the penalty for leaving rubbish or promo material after an NSU event?',
      'Fine for not cleaning up trash after a club event at NSU',
      '1st, 2nd, and 3rd offense for leaving litter after campus events',
      'NSU code of conduct rule on post-event cleanup',
      'Can leaving promo items behind ban you from all NSU clubs?',
      'Event sesh e moyla (rubbish) ba promo material fele rakhle ki shasti?',
      'Event er por litter rakhle prothom bare fine koto?',
      'Ditiyobar rubbish fele rakhle ki club 1 semester suspend hoy?',
      'Post-event cleanup na korle tinbar ki shasti?',
      'Club event er por promo fele rakhle penalty ki?'
    ]
  },
  {
    key: '6-7', id: 'coc-club-covering-windows-doors',
    enTopic: 'covering club room windows or doors', bnTopic: 'club room er janala ba dorja dheke rakha',
    kw: ['covering', 'club', 'room', 'windows', 'doors'], syn: ['block window', 'cover glass', 'curtain club'],
    blk: ['dirty', 'rubbish', 'non-members', 'probation'],
    vars: [
      'What is the penalty for covering NSU club room windows or doors?',
      'Are clubs allowed to block or cover their room glass doors or windows?',
      '1st, 2nd, and 3rd offense for covering club room windows',
      'NSU code of conduct rule on transparent club room windows and doors',
      'Can covering a club door suspend the club for 1 semester or 1 year?',
      'Club room er janala (windows) ba dorja (doors) dheke rakhle ki shasti?',
      'Club room glass cover korle ditiyobar club koy semester suspend hoy?',
      'Tritiyobar window cover korle ki 1 bochor club suspend hoy?',
      'Club door cover korar NSU penalty ki?',
      'Club room janala dhaka nishedh keno ar shasti ki?'
    ]
  },
  {
    key: '6-8', id: 'coc-club-taking-probation-members',
    enTopic: 'clubs taking members on probation or with CGPA under 2.5', bnTopic: 'probation e thaka ba CGPA 2.5 er niche student ke club e neya',
    kw: ['taking', 'members', 'probation', '2.5', 'club'], syn: ['club cgpa 2.5', 'probation club member', 'under 2.5 club'],
    blk: ['non-members', 'dirty', 'windows', 'does not meet'],
    vars: [
      'Can NSU clubs recruit students on probation or with CGPA under 2.5?',
      'What is the minimum CGPA requirement for NSU club membership under the Code of Conduct?',
      'Penalty if a club takes members with CGPA below 2.5 or on probation',
      '1st, 2nd, and 3rd offense for clubs recruiting probation students',
      'NSU club probation and 2.5 CGPA rule',
      'Probation e thaka ba CGPA 2.5 er niche student ke club e nile ki shasti?',
      'NSU club join korte minimum CGPA ki 2.5 lagbe code of conduct onujayi?',
      'CGPA 2.5 er kom student ke member nile club leader der ki hoy?',
      'Tinbar probation student ke club e nile club koy bochor suspend hoy?',
      'Under 2.5 CGPA niye club member rule ki?'
    ]
  },
  {
    key: '6-9', id: 'coc-ta-misconduct',
    enTopic: 'a TA doing unapproved work or treating a student unfairly', bnTopic: 'TA (Teaching Assistant) onumodonhin kaj ba onnay achoron korle',
    kw: ['ta', 'unapproved', 'unfairly', 'contract'], syn: ['teaching assistant', 'ta misconduct', 'biased ta'],
    blk: ['club', 'helping current students', 'cheating'],
    vars: [
      'What is the penalty if a TA treats a student unfairly at NSU?',
      'What happens if a Teaching Assistant does unapproved work at NSU?',
      '1st, 2nd, and 3rd offense for TA misconduct at NSU',
      'Can an NSU TA contract be ended for unfair treatment?',
      'NSU code of conduct rule for Teaching Assistants',
      'NSU te TA (Teaching Assistant) onnay achoron ba unapproved kaj korle ki shasti?',
      'TA biasness ba unfair treatment korle ki contract cancel hoy?',
      'Ditiyobar o tritiyobar TA misconduct e ki shasti?',
      'Teaching Assistant er code of conduct penalty ki?',
      'TA er biruddhe rule bhangar shasti ki?'
    ]
  }
];

function fmtPenaltiesEn(penalties) {
  return penalties.map((p) => `${p.occurrence}: ${p.penalty}`).join(' | ');
}
function fmtPenaltiesBn(penalties) {
  return penalties
    .map((p) => `${p.occurrence}: ${p.penalty}`)
    .join(' | ');
}

function buildConductBatch() {
  const entries = [];
  const allRulesFlat = [];
  coc.categories.forEach((cat, ci) => {
    cat.rules.forEach((r, ri) => {
      allRulesFlat.push({ ci, ri, catName: cat.category, rule: r });
    });
  });

  // 1. 66 individual rule presets
  for (const spec of COC_RULE_SPECS) {
    const [ci, ri] = spec.key.split('-').map(Number);
    const cat = coc.categories[ci];
    const r = cat.rules[ri];
    if (!r) throw new Error(`Missing CoC rule ${spec.key}`);
    const penEn = fmtPenaltiesEn(r.penalties);
    const penBn = fmtPenaltiesBn(r.penalties);

    entries.push(makeFactEntry({
      id: spec.id,
      topic: 'code_of_conduct',
      shortSummary: `CoC (${cat.category}): ${r.offense} -> ${penEn} (2021 copy, max penalty).`,
      variants: spec.vars,
      keywords: [...spec.kw, 'penalty', 'conduct'],
      synonyms: [...spec.syn, 'code of conduct penalty'],
      blockerWords: spec.blk,
      sourceUrl: URLS.CONDUCT,
      sourceLabel: OLD_COC,
      statementEn: `Under the NSU Code of Conduct (${cat.category}), "${r.offense}" carries: ${penEn}.`,
      statementBn: `NSU Code of Conduct (${cat.category}) onujayi, ${spec.bnTopic} er maximum shasti: ${penBn}.`,
      caveatEn: COC_CAVEAT_EN,
      caveatBn: COC_CAVEAT_BN,
      oldDocFlag: OLD_COC,
      followUps: ['What are the 4 complaint and appeal steps?', 'What does suspension vs expulsion mean at NSU?']
    }));
  }

  // 2. 7 category overview lists
  const catMeta = [
    {
      ci: 0, id: 'coc-cat-smoking-weapons', bnLabel: 'Smoking, alcohol o weapons',
      kw: ['smoking', 'alcohol', 'weapons', 'category', 'list'], syn: ['substance rules', 'tobacco weapons rules'],
      blk: ['parking', 'proxy', 'club', 'social media', 'hacking'],
      vars: [
        'List all NSU smoking, alcohol, and weapons conduct rules',
        'What are the smoking and drug rules in the NSU Code of Conduct?',
        'NSU weapons and alcohol rules overview',
        'All offenses under Smoking, alcohol and weapons at NSU',
        'Code of conduct category smoking alcohol weapons summary',
        'NSU code of conduct e smoking, alcohol ar weapon er shob niyom ki?',
        'Dhumpon, drug ar ostro niye NSU er shob rule er list dao',
        'Smoking ar weapons category te koyta rule ache?',
        'NSU te alcohol ar cigarette niye shob rule ki ki?',
        'Drug ar firearm rules summary bolo NSU er'
      ]
    },
    {
      ci: 1, id: 'coc-cat-attendance-id-parking', bnLabel: 'Attendance, ID card o parking',
      kw: ['attendance', 'id', 'parking', 'category', 'list'], syn: ['id card rules', 'campus entry rules'],
      blk: ['smoking', 'alcohol', 'social media', 'club room', 'theft'],
      vars: [
        'List all NSU attendance, ID card, and parking conduct rules',
        'What are the ID card misuse and parking rules at NSU?',
        'NSU Code of Conduct rules for proxy, ID cards, and parking',
        'All offenses under Attendance, ID card and parking at NSU',
        'Campus gate entry and ID card rules list NSU',
        'NSU code of conduct e attendance, ID card ar parking er shob niyom ki?',
        'Proxy, ID card ar parking niye NSU er shob rule er list dao',
        'ID card ar parking category te koyta rule ache?',
        'NSU campus entry ar ID card misuse rule summary bolo',
        'Parking o ID niye shob niyom ki ki NSU te?'
      ]
    },
    {
      ci: 2, id: 'coc-cat-exams-honesty', bnLabel: 'Exams o honesty',
      kw: ['exams', 'honesty', 'category', 'list'], syn: ['integrity rules', 'forgery rules'],
      blk: ['smoking', 'parking', 'club', 'social media'],
      vars: [
        'List all NSU exams and honesty conduct rules',
        'What are the honesty and forgery rules in the NSU Code of Conduct?',
        'NSU Code of Conduct rules under Exams and honesty',
        'All academic honesty and document rules list NSU',
        'Code of conduct category exams and honesty summary',
        'NSU code of conduct e exams ar honesty er shob niyom ki?',
        'Porikkha o honesty niye NSU er shob rule er list dao',
        'Exams and honesty category te koyta rule ache?',
        'NSU te fake paper o honesty rule summary bolo',
        'Academic integrity er shob conduct rule ki ki?'
      ]
    },
    {
      ci: 3, id: 'coc-cat-behaviour-respect', bnLabel: 'Behaviour o respect',
      kw: ['behaviour', 'respect', 'category', 'list'], syn: ['behavior rules', 'harassment rules list'],
      blk: ['smoking', 'parking', 'club room', 'logo'],
      vars: [
        'List all NSU behaviour and respect conduct rules',
        'What are the student behaviour rules in the NSU Code of Conduct?',
        'NSU Code of Conduct rules under Behaviour and respect',
        'All offenses related to respect, threats, and harassment at NSU',
        'Code of conduct category behaviour and respect summary',
        'NSU code of conduct e behaviour ar respect er shob niyom ki?',
        'Achoron o shomman niye NSU er shob rule er list dao',
        'Behaviour and respect category te koyta rule ache?',
        'NSU te respect, bullying ar threat rule summary bolo',
        'Student behaviour er shob conduct rule ki ki?'
      ]
    },
    {
      ci: 4, id: 'coc-cat-social-media-promo', bnLabel: 'Social media, NSU name o promotions',
      kw: ['social', 'media', 'promotions', 'category', 'list'], syn: ['online rules', 'logo promo rules'],
      blk: ['smoking', 'parking', 'club room', 'theft'],
      vars: [
        'List all NSU social media, name, and promotions conduct rules',
        'What are the online and social media rules in NSU Code of Conduct?',
        'NSU Code of Conduct rules under Social media, NSU name and promotions',
        'All offenses related to NSU logo, posts, and promotions',
        'Code of conduct category social media and promo summary',
        'NSU code of conduct e social media, NSU name ar promotion er shob niyom ki?',
        'Facebook post, logo ar promo niye NSU er shob rule er list dao',
        'Social media category te koyta rule ache?',
        'NSU te online rule ar reputation rule summary bolo',
        'Promotion o social media er shob rule ki ki?'
      ]
    },
    {
      ci: 5, id: 'coc-cat-property-money', bnLabel: 'Property o money',
      kw: ['property', 'money', 'category', 'list'], syn: ['damage rules', 'theft rules list'],
      blk: ['smoking', 'parking', 'social media', 'club room'],
      vars: [
        'List all NSU property and money conduct rules',
        'What are the vandalism, theft, and hacking rules at NSU?',
        'NSU Code of Conduct rules under Property and money',
        'All offenses involving university property and funds at NSU',
        'Code of conduct category property and money summary',
        'NSU code of conduct e property ar money er shob niyom ki?',
        'Sompotti, churi ar taka niye NSU er shob rule er list dao',
        'Property and money category te koyta rule ache?',
        'NSU te vandalism o hacking rule summary bolo',
        'Property damage ar theft er shob rule ki ki?'
      ]
    },
    {
      ci: 6, id: 'coc-cat-clubs-tas', bnLabel: 'Clubs o TAs',
      kw: ['clubs', 'tas', 'category', 'list'], syn: ['club rules list', 'ta conduct list'],
      blk: ['smoking', 'parking', 'social media', 'arson'],
      vars: [
        'List all NSU clubs and TAs conduct rules',
        'What are the club room and TA rules in NSU Code of Conduct?',
        'NSU Code of Conduct rules under Clubs and TAs',
        'All offenses involving student clubs and Teaching Assistants at NSU',
        'Code of conduct category clubs and TAs summary',
        'NSU code of conduct e club ar TA der shob niyom ki?',
        'Club room ar Teaching Assistant niye NSU er shob rule er list dao',
        'Clubs and TAs category te koyta rule ache?',
        'NSU club rules ar TA rule summary bolo',
        'Club o TA er shob conduct rule ki ki?'
      ]
    }
  ];

  for (const cm of catMeta) {
    const cat = coc.categories[cm.ci];
    entries.push(makeListEntry({
      id: cm.id,
      topic: 'code_of_conduct',
      shortSummary: `CoC category "${cat.category}" (${cat.rules.length} rules; 2021 copy, max penalties).`,
      variants: cm.vars,
      keywords: cm.kw,
      synonyms: cm.syn,
      blockerWords: cm.blk,
      sourceUrl: URLS.CONDUCT,
      sourceLabel: OLD_COC,
      introEn: `NSU Code of Conduct — ${cat.category} (${cat.rules.length} rules):`,
      introBn: `NSU Code of Conduct — ${cm.bnLabel} (${cat.rules.length} ti niyom):`,
      itemsEn: cat.rules.map((r) => `${r.offense} (${fmtPenaltiesEn(r.penalties)})`),
      itemsBn: cat.rules.map((r) => `${r.offense} (${fmtPenaltiesBn(r.penalties)})`),
      caveatEn: COC_CAVEAT_EN,
      caveatBn: COC_CAVEAT_BN,
      oldDocFlag: OLD_COC,
      followUps: ['What are the 4 complaint and appeal steps?', 'Which NSU offenses cause immediate expulsion on the 1st time?']
    }));
  }

  // 3. 5 penalty definitions
  const defSpecs = [
    {
      idx: 0, id: 'coc-def-verbal-warning',
      kw: ['verbal', 'warning', 'meaning'], syn: ['what is verbal warning', 'verbal warning file'],
      blk: ['written warning', 'suspension', 'expulsion', 'fine'],
      vars: [
        'What does a verbal warning mean in the NSU Code of Conduct?',
        'Is an NSU verbal warning recorded in your student file?',
        'Define verbal warning under NSU disciplinary rules',
        'Does a verbal warning go on your record at NSU?',
        'Verbal warning definition NSU code of conduct',
        'NSU te verbal warning mane ki?',
        'Verbal warning dile ki student file e note thake?',
        'Code of conduct e verbal warning er ortho ki?',
        'Verbal warning ki serious punishment NSU te?',
        'Verbal warning somporke bolo NSU er'
      ],
      bn: 'Verbal warning: Ekti official shotorkobarta, ja apnar student file e note kore rakha hoy.'
    },
    {
      idx: 1, id: 'coc-def-written-warning-guardian',
      kw: ['written', 'warning', 'guardian', 'bond'], syn: ['guardian called', 'sign a bond', 'final warning'],
      blk: ['verbal warning', 'suspension', 'expulsion', 'fine'],
      vars: [
        'What does written warning with guardian called mean at NSU?',
        'Do you and your guardian have to sign a bond at NSU?',
        'Define written warning under the NSU Code of Conduct',
        'What is a final warning and bond at North South University?',
        'Written warning guardian bond meaning NSU',
        'NSU te written warning ar guardian called mane ki?',
        'Guardian dakle ki duijonkei bond sign korte hoy?',
        'Code of conduct e written warning er ortho ki?',
        'Final warning ar bond signing niyom ki NSU te?',
        'Written warning somporke bolo NSU er'
      ],
      bn: 'Written warning, guardian called: Ekti chudanto (final) warning. Apnar guardian ke daka hoy ebong apni o guardian duijonkei ekta bond e sign korte hoy.'
    },
    {
      idx: 2, id: 'coc-def-fine',
      kw: ['fine', 'up to', 'meaning'], syn: ['fine definition', 'upto fine', 'code of conduct fine'],
      blk: ['late payment', 'verbal warning', 'written warning', 'suspension', 'expulsion'],
      vars: [
        'What does "Fine up to" mean in the NSU Code of Conduct?',
        'How is the exact fine amount chosen under NSU conduct rules?',
        'Define fine in the NSU disciplinary code',
        'Does "fine up to BDT 10,000" mean always paying the full amount?',
        'Meaning of "up to" for NSU conduct fines',
        'NSU code of conduct e "Fine up to" mane ki?',
        'Fine up to lekha thakle ki shob somoy puro taka dite hoy?',
        'NSU fine amount kivabe thik kore?',
        'Code of conduct e fine er ortho ki?',
        'Up to fine mane ki bujhay NSU te?'
      ],
      bn: 'Fine: Jorimana ja apnake dite hoy. "Up to" mane NSU amount ta thik kore, kintu sheta sorbochho oi porimaner moddhei thake.'
    },
    {
      idx: 3, id: 'coc-def-suspension',
      kw: ['suspension', 'meaning', 'semesters'], syn: ['suspended', 'how long suspension'],
      blk: ['expulsion', 'verbal warning', 'written warning', 'probation'],
      vars: [
        'What does suspension mean in the NSU Code of Conduct?',
        'How long can an NSU disciplinary suspension last?',
        'Can a suspended student attend classes or enter campus at NSU?',
        'Define suspension under NSU conduct rules',
        'Suspension meaning North South University',
        'NSU te suspension mane ki?',
        'Suspension hole ki campus ba class e asha jay?',
        'Code of conduct suspension koy semester er hote pare?',
        'Suspension er ortho ki NSU te?',
        'Suspended student ki campus use korte pare?'
      ],
      bn: 'Suspension: Kichu somoyer jonno (jemon sorbochho 2 semester) apni class korte ba campus bebohar korte parben na.'
    },
    {
      idx: 4, id: 'coc-def-expulsion',
      kw: ['expulsion', 'meaning', 'transcript'], syn: ['expelled', 'permanent removal', 'bahishkar'],
      blk: ['suspension', 'verbal warning', 'written warning', 'probation'],
      vars: [
        'What does expulsion mean in the NSU Code of Conduct?',
        'Does expulsion show on your academic transcript at NSU?',
        'Difference between permanent expulsion and temporary removal at NSU',
        'Define expulsion under North South University disciplinary rules',
        'Expulsion meaning transcript NSU',
        'NSU te expulsion mane ki?',
        'Expulsion hole ki sheta transcript e lekha thake?',
        'Code of conduct e expulsion er ortho ki?',
        'NSU theke bahishkar (expulsion) hole ki chirokal er jonno?',
        'Expulsion somporke bolo NSU er'
      ],
      bn: 'Expulsion: Apnake chirokal er jonno NSU theke bad deya hoy. Eta apnar transcript eo dekhano thake.'
    }
  ];

  for (const ds of defSpecs) {
    const def = coc.definitions[ds.idx];
    entries.push(makeFactEntry({
      id: ds.id,
      topic: 'code_of_conduct',
      shortSummary: `CoC term "${def.term}": ${def.meaning}`,
      variants: ds.vars,
      keywords: ds.kw,
      synonyms: ds.syn,
      blockerWords: ds.blk,
      sourceUrl: URLS.CONDUCT,
      sourceLabel: OLD_COC,
      statementEn: `${def.term}: ${def.meaning}`,
      statementBn: ds.bn,
      caveatEn: COC_CAVEAT_EN,
      caveatBn: COC_CAVEAT_BN,
      oldDocFlag: OLD_COC,
      followUps: ['What are the 4 complaint and appeal steps?', 'Which NSU offenses cause immediate expulsion on the 1st time?']
    }));
  }

  // 4. 5 complaint & appeal procedure entries (1 full + 4 steps)
  entries.push(makeProcedureEntry({
    id: 'coc-complaint-appeal-procedure',
    topic: 'code_of_conduct',
    shortSummary: 'NSU disciplinary complaint & appeal flow (4 steps; 10-day written appeal to Disciplinary Committee Chair).',
    variants: [
      'What is the disciplinary complaint procedure at NSU?',
      'How do hearings and appeals work under the NSU Code of Conduct?',
      'Explain all 4 steps of the NSU Proctor complaint process',
      'How can I appeal a disciplinary decision at NSU?',
      'NSU Code of Conduct complaint and appeal steps',
      'NSU te disciplinary complaint o appeal er 4 ta step ki?',
      'Proctor office e complaint korle ki bhabe bichar hoy?',
      'Code of conduct er hearing ar appeal process ki?',
      'NSU te shastir biruddhe appeal korar niyom ki?',
      'Complaint procedure somporke bolo NSU er'
    ],
    keywords: ['complaint', 'appeal', 'procedure', 'hearing', 'proctor'],
    synonyms: ['disciplinary process', '4 steps complaint', 'appeal decision'],
    blockerWords: ['false complaint', 'contact proctor', 'extension'],
    sourceUrl: URLS.PROCTOR,
    sourceLabel: `${OLD_COC} / Proctor Office`,
    introEn: 'NSU Code of Conduct disciplinary complaint and appeal procedure (4 steps):',
    introBn: 'NSU Code of Conduct er complaint ebong appeal process (4 ti step):',
    stepsEn: coc.complaintProcedure,
    stepsBn: [
      'Keu Proctor Office e likhito obhijog joma dey, ba email e pathay.',
      'Prothome apni ebong apnar guardian likhito bhabe charge gulo pan.',
      'Hearing e apni nijeder kotha bolen ebong proman o shakkhi ante paren. Na ele apnake charai hearing chole.',
      'Siddhanto pochondo na hole 10 diner moddhe Disciplinary Committee Chairperson er kache likhito appeal korun. Shei siddhantoi chudanto.'
    ],
    caveatEn: COC_CAVEAT_EN,
    caveatBn: COC_CAVEAT_BN,
    oldDocFlag: OLD_COC,
    followUps: ['How many days do I have to appeal an NSU disciplinary decision?', 'Where is the Proctor Office at NSU?']
  }));

  const stepSpecs = [
    {
      id: 'coc-complaint-step-1-file', step: 1,
      kw: ['file', 'complaint', 'proctor', 'email'], syn: ['submit complaint', 'how to complain'],
      blk: ['false complaint', '10 days', 'appeal', 'witnesses', 'hearing'],
      en: `Step 1 (Filing a complaint): ${coc.complaintProcedure[0]}`,
      bn: 'Step 1 (Obhijog dakhil): Keu Proctor Office e likhito obhijog joma dey, othoba email er maddhome pathay.',
      vars: [
        'How do I file a disciplinary complaint at NSU?',
        'Can a complaint be filed by email to the NSU Proctor Office?',
        'Step 1 of the NSU Code of Conduct complaint process',
        'Where do students submit a written complaint at NSU?',
        'Filing a complaint against misconduct at NSU',
        'NSU te Proctor Office e complaint joma dibo kivabe?',
        'Email diye ki disciplinary complaint kora jay NSU te?',
        'Complaint process er prothom step ki NSU te?',
        'Likhito obhijog kothay joma dite hoy NSU te?',
        'Misconduct er complaint file korar niyom ki?'
      ]
    },
    {
      id: 'coc-complaint-step-2-charges', step: 2,
      kw: ['charges', 'writing', 'guardian', 'notice'], syn: ['written charges', 'charge sheet'],
      blk: ['appeal', '10 days', 'witnesses', 'file complaint'],
      en: `Step 2 (Written charges): ${coc.complaintProcedure[1]}`,
      bn: 'Step 2 (Likhito charge): Prothome apni ebong apnar guardian likhito bhabe obhijog/charge gulo pan.',
      vars: [
        'Do you and your guardian receive written charges before an NSU hearing?',
        'What is Step 2 of the NSU disciplinary complaint procedure?',
        'Will my guardian be informed of charges in writing at NSU?',
        'Notice of charges under NSU Code of Conduct',
        'How are accused students notified of charges at NSU?',
        'Hearing er age ki guardian ke likhito charge pathano hoy?',
        'NSU complaint process er ditiyo step ki?',
        'Charges ki likhito bhabe deya hoy NSU te?',
        'Accused student o guardian ki charge copy pay?',
        'Disciplinary notice niye Step 2 ki NSU te?'
      ]
    },
    {
      id: 'coc-complaint-step-3-hearing', step: 3,
      kw: ['hearing', 'evidence', 'witnesses', 'absent'], syn: ['bring witness', 'miss hearing', 'proctor hearing'],
      blk: ['appeal', '10 days', 'written charges', 'file complaint'],
      en: `Step 3 (Hearing): ${coc.complaintProcedure[2]}`,
      bn: 'Step 3 (Hearing): Hearing e apni nijeder boktobbo bolen ebong proman (evidence) o shakkhi (witnesses) ante paren. Na ele apnake charai hearing chole.',
      vars: [
        'Can I bring evidence and witnesses to an NSU disciplinary hearing?',
        'What happens if you do not attend an NSU Proctor hearing?',
        'Explain Step 3 of the NSU Code of Conduct hearing procedure',
        'Does an NSU disciplinary hearing continue without the student?',
        'Rights during an NSU disciplinary hearing',
        'NSU hearing e ki proman (evidence) ar shakkhi (witness) ana jay?',
        'Proctor hearing e na gele ki hoy NSU te?',
        'Complaint process er tritiyo step ki?',
        'Hearing skip korle ki amar charai siddhanto hoye jay?',
        'NSU disciplinary hearing e ki korte hoy?'
      ]
    },
    {
      id: 'coc-complaint-step-4-appeal', step: 4,
      kw: ['appeal', '10', 'days', 'disciplinary', 'chairperson'], syn: ['10-day appeal', 'appeal deadline', 'final decision'],
      blk: ['hearing', 'witnesses', 'written charges', 'file complaint'],
      en: `Step 4 (Appeal): ${coc.complaintProcedure[3]}`,
      bn: 'Step 4 (Appeal): Siddhanto pochondo na hole 10 diner moddhe Disciplinary Committee Chairperson er kache likhito appeal korun. Shei siddhantoi chudanto.',
      vars: [
        'How many days do I have to appeal an NSU disciplinary decision?',
        'Who do you submit a written appeal to under NSU Code of Conduct?',
        'Is the Disciplinary Committee Chairperson appeal decision final at NSU?',
        'Step 4 appeal process after an NSU hearing',
        'How to challenge a Proctor Office decision at NSU',
        'NSU disciplinary siddhanter biruddhe koy diner moddhe appeal korte hoy?',
        'Appeal kar kache likhito bhabe joma dite hoy NSU te?',
        '10 diner moddhe appeal korar niyom ki NSU te?',
        'Disciplinary Committee Chairperson er siddhanto ki chudanto?',
        'Complaint process er choturtho step (appeal) ki?'
      ]
    }
  ];

  for (const ss of stepSpecs) {
    entries.push(makeFactEntry({
      id: ss.id,
      topic: 'code_of_conduct',
      shortSummary: `CoC Complaint Step ${ss.step}: ${coc.complaintProcedure[ss.step - 1]}`,
      variants: ss.vars,
      keywords: ss.kw,
      synonyms: ss.syn,
      blockerWords: ss.blk,
      sourceUrl: URLS.PROCTOR,
      sourceLabel: `${OLD_COC} / Proctor Office`,
      statementEn: ss.en,
      statementBn: ss.bn,
      caveatEn: COC_CAVEAT_EN,
      caveatBn: COC_CAVEAT_BN,
      oldDocFlag: OLD_COC,
      followUps: ['What are all 4 steps of the NSU complaint and appeal process?']
    }));
  }

  // 5. 7 penalty-grouped lookup lists computed deterministically from code-of-conduct.json
  const penaltyGroups = [
    {
      id: 'coc-list-first-offense-expulsion',
      filter: (r) => r.penalties.some((p) => p.occurrence === '1st' && p.severity === 'expulsion'),
      titleEn: 'Offenses carrying Expulsion on the 1st offense (NSU Code of Conduct, 2021 copy):',
      titleBn: 'Prothom barei Expulsion hote pare emon NSU offense gulo (2021 copy):',
      summaryPrefix: '1st-offense expulsion list',
      kw: ['1st', 'first', 'expulsion', 'immediate', 'list'],
      syn: ['direct expulsion', 'instant expulsion', 'first time expelled'],
      blk: ['500', '5000', '10000', 'double', 'club suspended'],
      vars: [
        'Which offenses cause immediate expulsion on the 1st time at NSU?',
        'List all NSU rules with 1st-offense expulsion',
        'What can get you expelled on your very first offense at NSU?',
        'First offense expulsion crimes NSU Code of Conduct',
        'Instant expulsion offenses list North South University',
        'Kon kon kajer jonno NSU te prothom barei expulsion hoy?',
        '1st offense ei expulsion hoy emon shob rule er list dao',
        'Prothom bare bahishkar (expulsion) hote pare ki ki karone?',
        'NSU te direct expulsion er list ki?',
        'First time e expulsion rule gulo bolo NSU er'
      ]
    },
    {
      id: 'coc-list-fine-500',
      filter: (r) => r.penalties.some((p) => /BDT 500\b/.test(p.penalty)),
      titleEn: 'Offenses listing a BDT 500 fine:',
      titleBn: 'Je offense gulote BDT 500 fine ache:',
      summaryPrefix: 'BDT 500 fine offenses',
      kw: ['500', 'fine', 'list', 'conduct'],
      syn: ['500 taka fine', 'bdt 500 penalty'],
      blk: ['renewal fee', 'waiver', '5000', '10000', '25000'],
      vars: [
        'Which NSU Code of Conduct offenses have a BDT 500 fine?',
        'List rules that carry a 500 taka fine at NSU',
        'What offenses result in a 500 BDT penalty under NSU conduct rules?',
        'NSU 500 taka conduct fine list',
        'All violations with a BDT 500 fine at NSU',
        'Kon kon NSU rule bhangla 500 taka fine hoy?',
        '500 BDT fine hoy emon offense er list dao',
        'Code of conduct e 500 taka jorimana kiser jonno?',
        'NSU te 500 tk fine er shob rule ki ki?',
        'BDT 500 conduct penalty list bolo'
      ]
    },
    {
      id: 'coc-list-fine-5000',
      filter: (r) => r.penalties.some((p) => /BDT 5,000\b/.test(p.penalty)),
      titleEn: 'Offenses listing a fine up to BDT 5,000:',
      titleBn: 'Je offense gulote BDT 5,000 porjonto fine ache:',
      summaryPrefix: 'BDT 5,000 fine offenses',
      kw: ['5000', 'fine', 'list', 'conduct'],
      syn: ['5000 taka fine', 'bdt 5000 penalty'],
      blk: ['graduation fee', 'convocation', '10000', '25000'],
      vars: [
        'Which NSU Code of Conduct offenses carry a fine up to BDT 5,000?',
        'List rules with a 5,000 taka conduct fine at NSU',
        'What violations can be fined 5,000 BDT under NSU rules?',
        'NSU 5,000 taka conduct fine list',
        'All offenses listing up to BDT 5,000 fine',
        'Kon kon NSU rule bhangla 5,000 taka fine hoy?',
        '5,000 BDT fine hoy emon offense er list dao',
        'Code of conduct e 5000 taka jorimana kiser jonno?',
        'NSU te 5000 tk fine er shob rule ki ki?',
        'BDT 5,000 conduct penalty list bolo'
      ]
    },
    {
      id: 'coc-list-fine-10000',
      filter: (r) => r.penalties.some((p) => /BDT 10,000\b/.test(p.penalty)),
      titleEn: 'Offenses listing a fine up to BDT 10,000:',
      titleBn: 'Je offense gulote BDT 10,000 porjonto fine ache:',
      summaryPrefix: 'BDT 10,000 fine offenses',
      kw: ['10000', 'fine', 'list', 'conduct'],
      syn: ['10000 taka fine', 'bdt 10000 penalty'],
      blk: ['caution', 'admission fee', '25000', '5000'],
      vars: [
        'Which NSU Code of Conduct offenses carry a fine up to BDT 10,000?',
        'List rules with a 10,000 taka conduct fine at NSU',
        'What violations can be fined 10,000 BDT under NSU rules?',
        'NSU 10,000 taka conduct fine list',
        'All offenses listing up to BDT 10,000 fine',
        'Kon kon NSU rule bhangla 10,000 taka fine hoy?',
        '10,000 BDT fine hoy emon offense er list dao',
        'Code of conduct e 10000 taka jorimana kiser jonno?',
        'NSU te 10000 tk fine er shob rule ki ki?',
        'BDT 10,000 conduct penalty list bolo'
      ]
    },
    {
      id: 'coc-list-fine-25000-plus',
      filter: (r) => r.penalties.some((p) => /BDT (?:25,000|30,000|35,000|100,000)\b/.test(p.penalty)),
      titleEn: 'Offenses listing a fine up to BDT 25,000 or more (25k / 30k / 35k / 100k):',
      titleBn: 'Je offense gulote BDT 25,000 ba tar beshi fine ache (25k / 30k / 35k / 100k):',
      summaryPrefix: 'BDT 25,000+ high fine offenses',
      kw: ['25000', '35000', '100000', 'fine', 'list', 'highest'],
      syn: ['high fines', 'biggest fine', 'max fine conduct'],
      blk: ['admission fee', '500', '5000', '10000'],
      vars: [
        'Which NSU Code of Conduct offenses have fines of BDT 25,000 or more?',
        'What are the highest conduct fines at NSU?',
        'List rules with 25,000, 30,000, 35,000, or 100,000 BDT fines',
        'Biggest disciplinary fines at North South University',
        'NSU heavy fine violations list',
        'Kon kon NSU rule e 25,000 taka ba tar beshi fine hoy?',
        'NSU code of conduct e shobcheye boro fine gulo ki ki?',
        '25k, 35k ar 1 lakh taka fine er offense list dao',
        'Heavy fine violations list NSU er',
        'Highest conduct fine ki NSU te?'
      ]
    },
    {
      id: 'coc-list-double-value-fine',
      filter: (r) => r.penalties.some((p) => /double the (?:value|amount)/i.test(p.penalty)),
      titleEn: 'Offenses carrying a fine of double the value/amount:',
      titleBn: 'Je offense gulote value/amount er double fine lage:',
      summaryPrefix: 'Double-value fine offenses',
      kw: ['double', 'value', 'fine', 'list'],
      syn: ['2x fine', 'double damage fine', 'double amount'],
      blk: ['500', '5000', '10000', 'expulsion'],
      vars: [
        'Which NSU offenses carry a fine of double the value?',
        'List all rules where you pay double the damage or amount at NSU',
        'When does NSU charge a 2x double-value penalty?',
        'Double value fine offenses NSU Code of Conduct',
        'Violations requiring double repayment fine at NSU',
        'Kon kon NSU rule bhangla khotir double fine dite hoy?',
        'Double the value fine lage emon offense er list dao',
        '2x fine kon kon karone hoy NSU code of conduct e?',
        'Double damage fine list NSU er',
        'Value er digun fine kon niyome hoy?'
      ]
    },
    {
      id: 'coc-list-club-suspension-rules',
      filter: (r) => r.penalties.some((p) => /Club suspended/i.test(p.penalty)),
      titleEn: 'Offenses that can suspend an entire NSU club (1 semester or 1 year):',
      titleBn: 'Je offense gulor karone puro club 1 semester ba 1 bochor suspend hote pare:',
      summaryPrefix: 'Club suspension offenses',
      kw: ['club', 'suspended', 'semester', 'year', 'list'],
      syn: ['suspend club', 'club ban', 'why club suspended'],
      blk: ['expulsion', 'double', '500', 'ta'],
      vars: [
        'What offenses can get an NSU club suspended?',
        'List all rules that suspend a club for 1 semester or 1 year',
        'Why would North South University suspend a student club?',
        'Club suspension offenses NSU Code of Conduct',
        'Violations causing 1-semester or 1-year club suspension',
        'Kon kon karone NSU te ekta club suspend hoy?',
        'Club 1 semester ba 1 bochor suspend howar shob rule ki ki?',
        'Club suspension er list dao NSU code of conduct theke',
        'Student club bondho ba suspend hoy ki ki niyom bhangla?',
        'All club suspension rules NSU'
      ]
    }
  ];

  for (const pg of penaltyGroups) {
    const matches = allRulesFlat.filter(({ rule }) => pg.filter(rule));
    entries.push(makeListEntry({
      id: pg.id,
      topic: 'code_of_conduct',
      shortSummary: `${pg.summaryPrefix}: ${matches.length} rules (2021 Code of Conduct copy).`,
      variants: pg.vars,
      keywords: pg.kw,
      synonyms: pg.syn,
      blockerWords: pg.blk,
      sourceUrl: URLS.CONDUCT,
      sourceLabel: OLD_COC,
      introEn: `${pg.titleEn} (${matches.length} rules)`,
      introBn: `${pg.titleBn} (${matches.length} ti rule)`,
      itemsEn: matches.map((m) => `${m.rule.offense} — ${fmtPenaltiesEn(m.rule.penalties)}`),
      itemsBn: matches.map((m) => `${m.rule.offense} — ${fmtPenaltiesBn(m.rule.penalties)}`),
      caveatEn: COC_CAVEAT_EN,
      caveatBn: COC_CAVEAT_BN,
      oldDocFlag: OLD_COC,
      followUps: ['What are the 4 complaint and appeal steps?', 'What does expulsion mean at NSU?']
    }));
  }

  return entries;
}

// =====================================================================
// BATCH 04-B: UNCOVERED COURSES, SEMESTERS, TRAILS, UNLOCKS & ANALYTICS
// =====================================================================
function compact(code) {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}
function fmtPrereqEn(c) {
  if (!c.prerequisites || c.prerequisites.length === 0) {
    if (c.creditsRequired) return `${c.creditsRequired} completed credits`;
    if (c.prerequisiteRule && c.prerequisiteRule !== 'None') return c.prerequisiteRule;
    return 'None';
  }
  const j = c.prerequisites.map((g) => g.join(' or ')).join(' and ');
  return c.creditsRequired ? `${j} and ${c.creditsRequired} completed credits` : j;
}
function fmtPrereqBn(c) {
  if (!c.prerequisites || c.prerequisites.length === 0) {
    if (c.creditsRequired) return `${c.creditsRequired} completed credit`;
    if (c.prerequisiteRule && c.prerequisiteRule !== 'None') return c.prerequisiteRule;
    return 'kono prerequisite nei';
  }
  const j = c.prerequisites.map((g) => g.join(' ba ')).join(' ebong ');
  return c.creditsRequired ? `${j} ebong ${c.creditsRequired} completed credit` : j;
}

function makeCourseDetail(code, id, extraBlk, extraVars = []) {
  const c = courseMap.get(code);
  if (!c) throw new Error(`Missing course ${code}`);
  const crEn = `${c.credits} ${c.credits === 1 ? 'credit' : 'credits'}`;
  const crBn = `${c.credits} credit`;
  const semEn =
    c.semester === 'UNVERIFIED' ? 'semester UNVERIFIED' : c.semester === null ? `${c.trail || 'elective'} (varies by offering)` : `Semester ${c.semester}`;
  const semBn =
    c.semester === 'UNVERIFIED' ? 'semester UNVERIFIED' : c.semester === null ? `${c.trail || 'elective'} (offering onujayi)` : `Semester ${c.semester}`;
  const labEn = c.lab === 'yes' ? 'Includes a lab component.' : c.lab === 'UNVERIFIED' ? 'Lab requirement is UNVERIFIED in the dataset.' : 'No lab component required.';
  const labBn = c.lab === 'yes' ? 'Ete lab component ache.' : c.lab === 'UNVERIFIED' ? 'Lab requirement dataset e UNVERIFIED.' : 'Kono lab component lage na.';
  const aliasEn = c.aliases?.length ? ` Cross-listed / alias: ${c.aliases.join(', ')}.` : '';
  const aliasBn = c.aliases?.length ? ` Alias: ${c.aliases.join(', ')}.` : '';
  const noteEn = c.notes ? ` Note: ${c.notes}` : '';
  const discEn = c.pdfWebDiscrepancy ? ` Discrepancy note: ${c.pdfWebDiscrepancy}` : '';
  const cavEn = (discEn + noteEn + (c.pdfWebDiscrepancy || c.semester === 'UNVERIFIED' ? ' Verify active details on RDS or with ECE Advising before registering.' : '')).trim() || undefined;
  const cavBn = c.pdfWebDiscrepancy || c.semester === 'UNVERIFIED'
    ? 'Register korar age RDS ba ECE Advising e exact tottho verify kore nin.'
    : undefined;
  const cleanTitle = c.title.replace(/\(.*\)/g, '').trim();
  const baseCode = c.code;
  const codeTok = compact(baseCode);

  const defaultVars = [
    `What is the prerequisite for ${baseCode}?`,
    `How many credits is ${baseCode} (${cleanTitle})?`,
    `Which semester or trail is ${baseCode} in BS-EEE?`,
    `Does ${baseCode} have a lab requirement?`,
    `${baseCode} course details NSU BS-EEE`,
    `${baseCode} er prerequisite ki?`,
    `${baseCode} koy credit er course?`,
    `BS-EEE te ${baseCode} kon semester ba trail e?`,
    `${baseCode} te ki lab ache?`,
    `NSU EEE te ${baseCode} somporke bolo`
  ];

  return makeFactEntry({
    id,
    topic: 'courses_curriculum',
    shortSummary: `${baseCode} (${c.title}): ${crEn}, ${semEn}, prereq ${fmtPrereqEn(c)}.`,
    variants: [...extraVars, ...defaultVars],
    keywords: [baseCode.toLowerCase(), codeTok, ...(c.aliases || []).map((a) => a.toLowerCase())],
    synonyms: [c.title.toLowerCase(), `${codeTok} prereq`, `${codeTok} credits`],
    blockerWords: [...extraBlk, 'unlock', 'unlocks', 'requires it', 'come after'],
    sourceUrl: URLS.COURSES,
    sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
    statementEn: `${baseCode} (${c.title}) is a ${crEn} ${c.category}${c.trail ? ` (${c.trail})` : ''} course placed in ${semEn}. Prerequisite: ${fmtPrereqEn(c)}. ${labEn}${aliasEn}`,
    statementBn: `${baseCode} (${c.title}) holo ${crBn} er ${c.category}${c.trail ? ` (${c.trail})` : ''} course, ${semBn} e rakha hoy. Prerequisite: ${fmtPrereqBn(c)}. ${labBn}${aliasBn}`,
    caveatEn: cavEn,
    caveatBn: cavBn,
    followUps: ['How many BS-EEE elective trails exist?', 'Which courses unlock after core prerequisites?']
  });
}

function buildCoursesBatch() {
  const entries = [];

  // 1. 21 uncovered EEE Major Electives
  const electives = [
    ['EEE 413', 'course-eee-413', ['eee 414', 'eee 415', 'eee 410', 'eee 411']],
    ['EEE 414', 'course-eee-414', ['eee 413', 'eee 415', 'eee 410', 'eee 411']],
    ['EEE 415', 'course-eee-415', ['eee 413', 'eee 414', 'eee 410', 'eee 411']],
    ['EEE 491', 'course-eee-491', ['eee 492', 'eee 493', 'eee 494', 'eee 495']],
    ['EEE 461', 'course-eee-461', ['eee 462', 'eee 464', 'eee 465', 'eee 362']],
    ['EEE 462', 'course-eee-462', ['eee 461', 'eee 464', 'eee 465', 'eee 362']],
    ['EEE 464', 'course-eee-464', ['eee 461', 'eee 462', 'eee 465', 'eee 362']],
    ['EEE 465', 'course-eee-465', ['eee 461', 'eee 462', 'eee 464', 'eee 362']],
    ['EEE 492', 'course-eee-492', ['eee 491', 'eee 493', 'eee 494', 'eee 495']],
    ['EEE 427', 'course-eee-427', ['eee 422', 'eee 424', 'eee 426', 'eee 428']],
    ['EEE 428', 'course-eee-428', ['eee 422', 'eee 424', 'eee 426', 'eee 427']],
    ['EEE 493', 'course-eee-493', ['eee 491', 'eee 492', 'eee 494', 'eee 495']],
    ['EEE 433', 'course-eee-433', ['eee 432', 'eee 436', 'eee 453', 'eee 468']],
    ['EEE 436', 'course-eee-436', ['eee 432', 'eee 433', 'eee 453', 'eee 468']],
    ['EEE 453', 'course-eee-453', ['eee 432', 'eee 433', 'eee 436', 'eee 468']],
    ['EEE 494', 'course-eee-494', ['eee 491', 'eee 492', 'eee 493', 'eee 495']],
    ['EEE 331', 'course-eee-331', ['eee 421', 'eee 423', 'eee 451', 'eee 471']],
    ['EEE 421', 'course-eee-421', ['eee 331', 'eee 423', 'eee 451', 'eee 471']],
    ['EEE 423', 'course-eee-423', ['eee 331', 'eee 421', 'eee 451', 'eee 471']],
    ['EEE 451', 'course-eee-451', ['eee 331', 'eee 421', 'eee 423', 'eee 471']],
    ['EEE 495', 'course-eee-495', ['eee 491', 'eee 492', 'eee 493', 'eee 494']]
  ];
  for (const [code, id, blk] of electives) {
    entries.push(makeCourseDetail(code, id, blk));
  }

  // 2. 7 uncovered University Core courses
  const uniCore = [
    ['POL 101', 'course-pol-101', ['pol 104', 'soc 101', 'ant 101', 'eco 101']],
    ['POL 104', 'course-pol-104', ['pol 101', 'soc 101', 'ant 101', 'eco 104']],
    ['SOC 101', 'course-soc-101', ['ant 101', 'env 203', 'geo 205', 'pol 101']],
    ['ANT 101', 'course-ant-101', ['soc 101', 'env 203', 'geo 205', 'pol 104']],
    ['HIS 101', 'course-his-101', ['his 102', 'his 103', 'lba 101', 'lba 102']],
    ['ENG 115', 'course-eng-115', ['eng 102', 'eng 103', 'eng 105', 'eng 111', 'ban 205', 'ben 205']]
  ];
  for (const [code, id, blk] of uniCore) {
    entries.push(makeCourseDetail(code, id, blk));
  }
  // ENV 203/GEO 205 special code display
  {
    const c = courseMap.get('ENV 203/GEO 205');
    entries.push(makeFactEntry({
      id: 'course-env-203-geo-205',
      topic: 'courses_curriculum',
      shortSummary: `ENV 203 / GEO 205 (${c.title}): ${c.credits} credits, no lab, Sem ${c.semester}, choice group ${c.choiceGroup}.`,
      variants: [
        'What is ENV 203 / GEO 205 in the BS-EEE course map?',
        'How many credits is ENV 203 (Introduction to Bangladesh Geography)?',
        'How many credits is GEO 205 in BS-EEE?',
        'Which semester is ENV 203 or GEO 205 placed in?',
        'Does ENV 203 / GEO 205 have any prerequisite or lab?',
        'BS-EEE te ENV 203 ba GEO 205 koy credit er course?',
        'ENV 203 ar GEO 205 kon semester e neya hoy?',
        'GEO 205 er prerequisite ar lab ache ki?',
        'Bangladesh Geography ENV 203 course details bolo',
        'ENV 203/GEO 205 somporke bolo NSU EEE te'
      ],
      keywords: ['env 203', 'geo 205', 'env203', 'geo205', 'geography'],
      synonyms: ['bangladesh geography', 'env203 geo205'],
      blockerWords: ['soc 101', 'ant 101', 'pol 101'],
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      statementEn: `ENV 203 / GEO 205 (${c.title}) is a ${c.credits}-credit University Core course with no lab placed in Semester ${c.semester}. Prerequisite: None. It belongs to choice group ${c.choiceGroup} (pick one of SOC 101, ANT 101, or ENV 203/GEO 205 — counted once for 3 credits).`,
      statementBn: `ENV 203 / GEO 205 (${c.title}) holo ${c.credits} credit er University Core course, lab nei, Semester ${c.semester} e rakha hoy. Prerequisite nei. Eta choice group ${c.choiceGroup} er ongsho (SOC 101, ANT 101, ba ENV 203/GEO 205 er je kono ekta nin — ekbar 3 credit count hoy).`,
      followUps: ['How does the SOC 101 / ANT 101 / ENV 203 choice group work?']
    }));
  }

  // 3. 4 curriculum slot nodes
  const slots = [
    {
      code: 'ELECT1', id: 'course-slot-elect1', label: 'EEE Major Elective I',
      blk: ['elect2', 'elect3', 'open elect'],
      vars: [
        'Which semester is EEE Major Elective I (ELECT1) placed in?',
        'How many credits is ELECT1 in the BS-EEE roadmap?',
        'What is the ELECT1 slot in Semester 11?',
        'BS-EEE Major Elective I slot details',
        'Does ELECT1 have a fixed prerequisite in the course map?',
        'BS-EEE te ELECT1 ba Major Elective I kon semester e?',
        'ELECT1 slot koy credit er?',
        'Semester 11 e ELECT1 mane ki?',
        'Major Elective I slot niye bolo BS-EEE te',
        'ELECT1 er lab status ki?'
      ]
    },
    {
      code: 'ELECT2', id: 'course-slot-elect2', label: 'EEE Major Elective II',
      blk: ['elect1', 'elect3', 'open elect'],
      vars: [
        'Which semester is EEE Major Elective II (ELECT2) placed in?',
        'How many credits is ELECT2 in the BS-EEE roadmap?',
        'What is the ELECT2 slot in Semester 11?',
        'BS-EEE Major Elective II slot details',
        'Does ELECT2 have a fixed prerequisite in the course map?',
        'BS-EEE te ELECT2 ba Major Elective II kon semester e?',
        'ELECT2 slot koy credit er?',
        'Semester 11 e ELECT2 mane ki?',
        'Major Elective II slot niye bolo BS-EEE te',
        'ELECT2 er lab status ki?'
      ]
    },
    {
      code: 'ELECT3', id: 'course-slot-elect3', label: 'EEE Major Elective III',
      blk: ['elect1', 'elect2', 'open elect'],
      vars: [
        'Which semester is EEE Major Elective III (ELECT3) placed in?',
        'How many credits is ELECT3 in the BS-EEE roadmap?',
        'What is the ELECT3 slot in Semester 12?',
        'BS-EEE Major Elective III slot details',
        'Does ELECT3 have a fixed prerequisite in the course map?',
        'BS-EEE te ELECT3 ba Major Elective III kon semester e?',
        'ELECT3 slot koy credit er?',
        'Semester 12 e ELECT3 mane ki?',
        'Major Elective III slot niye bolo BS-EEE te',
        'ELECT3 er lab status ki?'
      ]
    },
    {
      code: 'OPEN ELECT', id: 'course-slot-open-elect', label: 'Open Elective',
      blk: ['elect1', 'elect2', 'elect3'],
      vars: [
        'Which semester is the Open Elective placed in BS-EEE?',
        'How many credits is the BS-EEE Open Elective slot?',
        'Does the Open Elective in BS-EEE have a lab requirement?',
        'What is OPEN ELECT in Semester 12 of BS-EEE?',
        'Can I take 3 credits of Open Elective in Semester 12?',
        'BS-EEE te Open Elective kon semester e ar koy credit?',
        'OPEN ELECT slot ki Semester 12 e thake?',
        'BS-EEE Open Elective e ki kono lab lage?',
        'Open Elective slot niye bolo BS-EEE er',
        'Semester 12 er Open Elective details ki?'
      ]
    }
  ];
  for (const sl of slots) {
    const c = courseMap.get(sl.code);
    entries.push(makeFactEntry({
      id: sl.id,
      topic: 'courses_curriculum',
      shortSummary: `${sl.label} (${sl.code}): ${c.credits} credits, Semester ${c.semester}.`,
      variants: sl.vars,
      keywords: [sl.code.toLowerCase(), compact(sl.code), 'slot', `semester ${c.semester}`],
      synonyms: [sl.label.toLowerCase(), `${sl.code.toLowerCase()} credits`],
      blockerWords: sl.blk,
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      statementEn: `${sl.label} (${sl.code}) is a ${c.credits}-credit ${c.category} slot placed in Semester ${c.semester}. Lab requirement: ${c.lab === 'no' ? 'No lab required.' : 'UNVERIFIED (depends on the chosen elective course).'}${c.notes ? ` ${c.notes}` : ''}`,
      statementBn: `${sl.label} (${sl.code}) holo ${c.credits} credit er ${c.category} slot, Semester ${c.semester} e rakha hoy. Lab: ${c.lab === 'no' ? 'Lab lage na.' : 'UNVERIFIED (select kora elective course er upor nirbhor kore).' }`,
      followUps: ['How many BS-EEE elective trails exist?', 'List all Semester 11 and 12 BS-EEE courses']
    }));
  }

  // 4. 12 semester-by-semester BS-EEE roadmap presets (computed strictly from courses.json)
  for (let sem = 1; sem <= 12; sem++) {
    const list = courses.filter((c) => c.semester === sem);
    const seenGroups = new Set();
    let totalCr = 0;
    const itemsEn = [];
    const itemsBn = [];
    for (const c of list) {
      if (c.choiceGroup) {
        if (!seenGroups.has(c.choiceGroup)) {
          seenGroups.add(c.choiceGroup);
          totalCr += c.choiceGroupCreditsCountedOnce || c.credits;
        }
        itemsEn.push(`${c.code}: ${c.title} (${c.credits} cr, choice group ${c.choiceGroup} — counted once)`);
        itemsBn.push(`${c.code}: ${c.title} (${c.credits} cr, choice group ${c.choiceGroup} — ekbar count hoy)`);
      } else {
        totalCr += c.credits;
        itemsEn.push(`${c.code}: ${c.title} (${c.credits} cr)`);
        itemsBn.push(`${c.code}: ${c.title} (${c.credits} cr)`);
      }
    }
    const otherSems = Array.from({ length: 12 }, (_, i) => i + 1)
      .filter((n) => n !== sem)
      .map((n) => `semester ${n}`);

    entries.push(makeListEntry({
      id: `roadmap-semester-${sem}`,
      topic: 'courses_curriculum',
      shortSummary: `BS-EEE Semester ${sem} roadmap: ${totalCr} credits (${list.length} entries, choice groups counted once).`,
      variants: [
        `Which courses are in Semester ${sem} of NSU BS-EEE?`,
        `How many credits are in BS-EEE Semester ${sem}?`,
        `List Semester ${sem} BS-EEE courses and credits`,
        `NSU EEE Semester ${sem} roadmap`,
        `What should I take in Semester ${sem} for BS-EEE?`,
        `BS-EEE Semester ${sem} e ki ki course thake?`,
        `Semester ${sem} e mot koy credit nite hoy BS-EEE te?`,
        `NSU EEE te ${sem}th semester er course list dao`,
        `BS-EEE course map e Semester ${sem} er details bolo`,
        `Semester ${sem} roadmap dekhaw BS-EEE er`
      ],
      keywords: ['semester', String(sem), `sem ${sem}`, 'roadmap', 'courses'],
      synonyms: [`semester ${sem} courses`, `sem${sem} bseee`, `term ${sem}`],
      blockerWords: [...otherSems, 'trimester vs', 'phase'],
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      introEn: `NSU BS-EEE Semester ${sem} course map (${totalCr} credits, counting choice groups once):`,
      introBn: `NSU BS-EEE Semester ${sem} course map (${totalCr} credit, choice group ekbar count kore):`,
      itemsEn,
      itemsBn,
      caveatEn: 'Semester placement follows the suggested 12-semester BS-EEE roadmap; actual offering depends on RDS each term.',
      caveatBn: 'Eta suggested 12-semester BS-EEE roadmap; prottek semester er actual offering RDS e check korun.',
      followUps: [
        sem < 12 ? `Which courses are in Semester ${sem + 1} of NSU BS-EEE?` : 'How many total credits are needed to graduate BS-EEE?',
        'What is the maximum credit limit per semester in ECE?'
      ]
    }));
  }

  // 5. 5 elective trail lists
  const trailDefs = [
    { name: 'Solid State Electronics Trail', id: 'trail-solid-state', kw: ['solid', 'state', 'electronics', 'vlsi', 'trail'], blk: ['power system', 'communications engineering', 'robotics', 'telecommunication'] },
    { name: 'Power System Engineering Trail', id: 'trail-power-system', kw: ['power', 'system', 'engineering', 'trail'], blk: ['solid state', 'communications engineering', 'robotics', 'telecommunication'] },
    { name: 'Communications Engineering Trail', id: 'trail-communications', kw: ['communications', 'engineering', 'wireless', 'trail'], blk: ['solid state', 'power system', 'robotics', 'telecommunication'] },
    { name: 'Robotics and Intelligence System Trail', id: 'trail-robotics-ai', kw: ['robotics', 'intelligence', 'ai', 'trail'], blk: ['solid state', 'power system', 'communications engineering', 'telecommunication'] },
    { name: 'Telecommunication System Trail', id: 'trail-telecommunication', kw: ['telecommunication', 'telecom', 'dsp', 'trail'], blk: ['solid state', 'power system', 'communications engineering', 'robotics'] }
  ];
  for (const td of trailDefs) {
    const tCourses = courses.filter((c) => c.trail === td.name);
    const shortName = td.name.replace(' Trail', '');
    entries.push(makeListEntry({
      id: td.id,
      topic: 'courses_curriculum',
      shortSummary: `${td.name}: ${tCourses.length} BS-EEE elective courses.`,
      variants: [
        `List all courses in the ${td.name}`,
        `Which electives are under ${shortName} in NSU BS-EEE?`,
        `How many courses are in the ${shortName} trail?`,
        `NSU BS-EEE ${shortName} trail electives`,
        `${shortName} specialization courses for BS-EEE`,
        `BS-EEE er ${shortName} trail e ki ki course ache?`,
        `${shortName} trail e koyta elective course ache?`,
        `NSU EEE te ${shortName} trail er list dao`,
        `${shortName} specialization e kon kon elective newa jay?`,
        `${td.name} er course list bolo`
      ],
      keywords: td.kw,
      synonyms: [td.name.toLowerCase(), `${shortName.toLowerCase()} electives`],
      blockerWords: td.blk,
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      introEn: `BS-EEE ${td.name} (${tCourses.length} elective courses):`,
      introBn: `BS-EEE ${td.name} (${tCourses.length} ti elective course):`,
      itemsEn: tCourses.map((c) => `${c.code}: ${c.title} (${c.credits} cr, prereq: ${fmtPrereqEn(c)}, lab: ${c.lab})`),
      itemsBn: tCourses.map((c) => `${c.code}: ${c.title} (${c.credits} cr, prereq: ${fmtPrereqBn(c)}, lab: ${c.lab})`),
      caveatEn: 'Pick at least 2 electives from one trail plus 1 from another trail (9 credits total). Check active offerings on RDS.',
      caveatBn: 'Ek trail theke kompokhe 2 ti ebong onno trail theke 1 ti elective nin (mot 9 credit). Offering RDS e check korun.',
      followUps: ['How do the 5 BS-EEE elective trails work?', 'What is the Open Elective slot in Semester 12?']
    }));
  }

  // 6. 26 reverse-prerequisite ("What does X unlock?") entries
  const unlocks = new Map();
  for (const c of courses) {
    for (const grp of c.prerequisites || []) {
      for (const p of grp) {
        if (!unlocks.has(p)) unlocks.set(p, []);
        if (!unlocks.get(p).includes(c.code)) unlocks.get(p).push(c.code);
      }
    }
  }
  for (const [pCode, nextCodes] of [...unlocks.entries()].sort()) {
    const pObj = courseMap.get(pCode);
    const nextDescEn = nextCodes.map((nc) => `${nc} (${courseMap.get(nc)?.title || ''})`).join(', ');
    const nextDescBn = nextCodes.map((nc) => `${nc} (${courseMap.get(nc)?.title || ''})`).join(', ');
    const slug = pCode.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    entries.push(makeListEntry({
      id: `unlock-${slug}`,
      topic: 'courses_curriculum',
      shortSummary: `Passing ${pCode} unlocks ${nextCodes.length} course(s): ${nextCodes.join(', ')}.`,
      variants: [
        `Which courses require ${pCode} as a prerequisite?`,
        `What courses does ${pCode} unlock in BS-EEE?`,
        `If I drop ${pCode}, which next courses get delayed?`,
        `What comes after ${pCode} in the NSU BS-EEE flowchart?`,
        `Courses unlocked by completing ${pCode}`,
        `${pCode} pass korle kon kon course unlock hoy?`,
        `${pCode} kon kon course er prerequisite?`,
        `${pCode} drop korle kon poroborti course atke jabe?`,
        `BS-EEE flowchart e ${pCode} er por ki ki course ashe?`,
        `${pCode} complete na korle kon course gulo nite parbo na?`
      ],
      keywords: [pCode.toLowerCase(), compact(pCode), 'unlock', 'unlocks', 'requires', 'after'],
      synonyms: [`after ${compact(pCode)}`, `drop impact ${compact(pCode)}`, `depend on ${compact(pCode)}`],
      blockerWords: ['how many credits', 'which semester', 'koy credit', 'prerequisite for', 'prereq of'],
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      introEn: `In the BS-EEE course map, ${pCode}${pObj ? ` (${pObj.title})` : ''} is listed as a prerequisite for ${nextCodes.length} course(s):`,
      introBn: `BS-EEE course map onujayi, ${pCode}${pObj ? ` (${pObj.title})` : ''} pass korle niche deya ${nextCodes.length} ti course unlock hoy:`,
      itemsEn: nextCodes.map((nc) => `${nc} — ${courseMap.get(nc)?.title || ''} (Sem ${courseMap.get(nc)?.semester ?? 'elective'})`),
      itemsBn: nextCodes.map((nc) => `${nc} — ${courseMap.get(nc)?.title || ''} (Sem ${courseMap.get(nc)?.semester ?? 'elective'})`),
      caveatEn: `Verify active prerequisites on RDS if you plan to drop or reorder ${pCode}.`,
      caveatBn: `${pCode} drop ba order change korar age RDS e active prerequisite check korun.`,
      followUps: [`What is the prerequisite for ${pCode}?`, 'List all 12 semesters of BS-EEE']
    }));
  }

  // 7. 3 remaining choice groups + 1 choice group rule + 28 analytics/chain entries = 32 entries
  // Choice groups
  entries.push(makeFactEntry({
    id: 'choice-group-pol-101-104',
    topic: 'courses_curriculum',
    shortSummary: 'POL 101 OR POL 104: pick one 3-credit University Core course in Semester 8 (no lab, no prereq).',
    variants: [
      'Do I have to take both POL 101 and POL 104 in BS-EEE?',
      'POL 101 vs POL 104 choice group rule',
      'Which semester is the POL 101 / POL 104 choice in?',
      'How many credits does the POL choice group count?',
      'Pick one between POL 101 and POL 104 BS-EEE',
      'BS-EEE te ki POL 101 ar POL 104 duitai nite hoy?',
      'POL 101 ba POL 104 er moddhe ekta nile hobe ki?',
      'POL choice group kon semester e ar koy credit?',
      'POL 101 naki POL 104 nibo BS-EEE te?',
      'POL choice group rule bolo BS-EEE er'
    ],
    keywords: ['pol 101', 'pol 104', 'pol101', 'pol104', 'choice', 'group'],
    synonyms: ['political science choice', 'governance choice'],
    blockerWords: ['eco 101', 'soc 101', 'ant 101', 'env 203'],
    sourceUrl: URLS.COURSES,
    sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
    statementEn: 'Pick ONE: POL 101 (Introduction to Political Science, 3 cr) OR POL 104 (Introduction to Governance, 3 cr). Both sit in Semester 8 as choice group POL_101_OR_POL_104 (counted once for 3 credits, no lab, prerequisite: None).',
    statementBn: 'Je kono ekta nin: POL 101 (Introduction to Political Science, 3 cr) ba POL 104 (Introduction to Governance, 3 cr). Duitai Semester 8 e choice group POL_101_OR_POL_104 (ekbar 3 credit count hoy, lab nei, prerequisite nei).',
    followUps: ['How does the SOC 101 / ANT 101 / ENV 203 choice group work?']
  }));

  entries.push(makeFactEntry({
    id: 'choice-group-soc-ant-env',
    topic: 'courses_curriculum',
    shortSummary: 'SOC 101 OR ANT 101 OR ENV 203/GEO 205: pick one 3-credit course in Semester 10 (no lab, no prereq).',
    variants: [
      'Do I need all three of SOC 101, ANT 101, and ENV 203?',
      'How does the SOC 101 / ANT 101 / ENV 203 choice group work?',
      'Which semester is the SOC 101, ANT 101, or GEO 205 choice?',
      'How many credits does SOC_101_OR_ANT_101_OR_ENV_203 count?',
      'Pick one between Sociology, Anthropology, and Bangladesh Geography',
      'BS-EEE te ki SOC 101, ANT 101 ar ENV 203 tintai nite hoy?',
      'SOC 101 ba ANT 101 ba GEO 205 er moddhe koyta nite hoy?',
      'SOC choice group kon semester e ar koy credit?',
      'Sociology naki Anthropology naki Geography nibo BS-EEE te?',
      'SOC 101 / ANT 101 / ENV 203 choice rule ki?'
    ],
    keywords: ['soc 101', 'ant 101', 'env 203', 'geo 205', 'choice', 'group'],
    synonyms: ['sociology anthropology geography choice', 'soc ant env'],
    blockerWords: ['pol 101', 'eco 101', 'his 103'],
    sourceUrl: URLS.COURSES,
    sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
    statementEn: 'Pick ONE: SOC 101 (Introduction to Sociology, 3 cr) OR ANT 101 (Introduction to Anthropology, 3 cr) OR ENV 203/GEO 205 (Introduction to Bangladesh Geography, 3 cr). Placed in Semester 10 as choice group SOC_101_OR_ANT_101_OR_ENV_203 (counted once for 3 credits, no lab, prerequisite: None).',
    statementBn: 'Je kono ekta nin: SOC 101 (Introduction to Sociology, 3 cr), ANT 101 (Introduction to Anthropology, 3 cr), ba ENV 203/GEO 205 (Introduction to Bangladesh Geography, 3 cr). Semester 10 e choice group SOC_101_OR_ANT_101_OR_ENV_203 (ekbar 3 credit count hoy, lab nei, prerequisite nei).',
    followUps: ['How does the POL 101 / POL 104 choice group work?']
  }));

  entries.push(makeListEntry({
    id: 'curr-choice-groups-overview',
    topic: 'courses_curriculum',
    shortSummary: '5 BS-EEE dashed choice groups (each counted once for 3 credits in the 130-credit sum).',
    variants: [
      'List all 5 choice groups in the BS-EEE course map',
      'What do the dashed choice group boxes mean on the Course Map?',
      'Why does the Course Map have 98 entries but only 130 credits?',
      'How are choice group credits counted in BS-EEE?',
      'All OR-choice courses in NSU BS-EEE curriculum',
      'BS-EEE course map e 5 ta choice group ki ki?',
      'Course map er dashed box gulor mane ki?',
      '98 ta course thakleo total 130 credit kivabe hoy?',
      'Choice group er credit kivabe count hoy BS-EEE te?',
      'BS-EEE te kon kon course er moddhe OR choice ache?'
    ],
    keywords: ['choice', 'groups', 'dashed', 'counted', 'once'],
    synonyms: ['all choice groups', 'or choice courses', 'dashed nodes'],
    blockerWords: ['pol 101 vs pol 104', 'eco 101 vs eco 104'],
    sourceUrl: URLS.COURSES,
    sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
    introEn: 'The BS-EEE Course Map contains 5 choice groups (dashed boxes). Each group counts ONCE for 3 credits toward the 130-credit sum:',
    introBn: 'BS-EEE Course Map e 5 ti choice group (dashed box) ache. Prottek group 130 credit sum e ekbar 3 credit hishebe count hoy:',
    itemsEn: [
      'BEN_205_OR_ENG_115 (Sem 5, 3 cr) — current batches 163+ take BAN/BEN 205; legacy up to 162 took ENG 115.',
      'HIS_101_OR_HIS_103 (Sem 7, 3 cr) — current batches 163+ take HIS 103; legacy up to 162 took HIS 101.',
      'POL_101_OR_POL_104 (Sem 8, 3 cr) — pick one.',
      'ECO_101_OR_ECO_104 (Sem 9, 3 cr) — pick one.',
      'SOC_101_OR_ANT_101_OR_ENV_203 (Sem 10, 3 cr) — pick one.'
    ],
    itemsBn: [
      'BEN_205_OR_ENG_115 (Sem 5, 3 cr) — batch 163+ BAN/BEN 205 ney; ager batch ENG 115.',
      'HIS_101_OR_HIS_103 (Sem 7, 3 cr) — batch 163+ HIS 103 ney; ager batch HIS 101.',
      'POL_101_OR_POL_104 (Sem 8, 3 cr) — je kono ekta nin.',
      'ECO_101_OR_ECO_104 (Sem 9, 3 cr) — je kono ekta nin.',
      'SOC_101_OR_ANT_101_OR_ENV_203 (Sem 10, 3 cr) — je kono ekta nin.'
    ],
    followUps: ['How many total credits are in University Core?']
  }));

  entries.push(makeFactEntry({
    id: 'curr-curriculum-version-info',
    topic: 'courses_curriculum',
    shortSummary: 'Current BS-EEE 130-credit curriculum was UGC approved March 2015 and effective Spring 2018.',
    variants: [
      'Which version of the BS-EEE curriculum is on NSUEEE?',
      'When was the 130-credit BS-EEE curriculum approved by UGC?',
      'When did the 130-credit BS-EEE curriculum become effective?',
      'NSU BS-EEE 130-credit UGC approval date',
      'Curriculum version of the BS-EEE course map',
      'NSUEEE er BS-EEE 130-credit curriculum kon version er?',
      '130-credit BS-EEE curriculum kobe UGC approve koreche?',
      '130 credit curriculum kobe theke effective hoyeche?',
      'BS-EEE curriculum version somporke bolo',
      'UGC approved Spring 2018 curriculum kon ta?'
    ],
    keywords: ['curriculum', 'version', 'ugc', '2015', '2018'],
    synonyms: ['ugc approved', 'effective spring 2018', '130 credit version'],
    blockerWords: ['135-credit', 'eee 336', 'eng 105'],
    sourceUrl: URLS.COURSES,
    sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
    statementEn: 'The BS-EEE course dataset tracks the 130-credit curriculum (UGC approved March 2015, effective Spring 2018), compiled from the ECE BS-EEE program page and official 130-credit semester PDF. Older legacy references sometimes mention the obsolete 135-credit curriculum.',
    statementBn: 'BS-EEE course dataset ti 130-credit curriculum (UGC approved March 2015, effective Spring 2018) onujayi toiri, ja ECE BS-EEE page ar official 130-credit semester PDF theke neya. Purono reference e kothao 135-credit curriculum thakte pare.',
    followUps: ['How many total courses and electives are in BS-EEE?']
  }));

  // Helper to sum unique credits respecting choice groups
  function sumCategory(pred) {
    const list = courses.filter(pred);
    const seen = new Set();
    let total = 0;
    for (const c of list) {
      if (c.choiceGroup) {
        if (seen.has(c.choiceGroup)) continue;
        seen.add(c.choiceGroup);
        total += c.choiceGroupCreditsCountedOnce || c.credits;
      } else {
        total += c.credits;
      }
    }
    return { list, total };
  }

  // Category lists & totals
  const catLists = [
    {
      id: 'curr-list-university-core', pred: (c) => c.category === 'University Core' && c.semester !== 'UNVERIFIED',
      labelEn: 'University Core (GED) courses in the 12-semester roadmap',
      labelBn: '12-semester roadmap er University Core (GED) course gulo',
      kw: ['university', 'core', 'ged', 'list', 'credits'], syn: ['ged courses', 'uni core bseee'],
      blk: ['seps core', 'eee major core', 'elective'],
      vars: [
        'List all University Core (GED) courses in NSU BS-EEE',
        'How many credits of University Core courses are in BS-EEE?',
        'Which GED courses are required for BS-EEE?',
        'BS-EEE University Core course list and credit total',
        'All humanities, language, and social science courses in BS-EEE',
        'BS-EEE er University Core (GED) course list dao',
        'BS-EEE te GED ba University Core koy credit?',
        'NSU EEE te kon kon University Core course ache?',
        'GED courses list ar total credit bolo BS-EEE er',
        'Uni core course gulo ki ki BS-EEE te?'
      ]
    },
    {
      id: 'curr-list-seps-core', pred: (c) => c.category === 'SEPS Core',
      labelEn: 'SEPS Core courses (Math, Physics, Chemistry, Programming, Drawing, Economics)',
      labelBn: 'SEPS Core course gulo (Math, Physics, Chemistry, Programming, Drawing, Economics)',
      kw: ['seps', 'core', 'list', 'credits'], syn: ['seps courses bseee', 'school core'],
      blk: ['university core', 'eee major core', 'elective', 'core lab', 'labs'],
      vars: [
        'List all SEPS Core courses in NSU BS-EEE',
        'How many credits are in the BS-EEE SEPS Core?',
        'Which math, science, and CSE courses count as SEPS Core?',
        'BS-EEE SEPS Core course list and credit sum',
        'All SEPS Core entries for BS-EEE',
        'BS-EEE er SEPS Core course list dao',
        'BS-EEE te SEPS Core mot koy credit?',
        'SEPS Core e ki ki course ache NSU EEE te?',
        'Math physics chemistry cse core list bolo',
        'SEPS core courses somporke bolo BS-EEE er'
      ]
    },
    {
      id: 'curr-list-eee-major-core', pred: (c) => c.category === 'EEE Major Core',
      labelEn: 'EEE Major Core courses (lectures + labs)',
      labelBn: 'EEE Major Core course gulo (lecture + lab)',
      kw: ['eee', 'major', 'core', 'list', 'credits'], syn: ['major core courses', 'core eee courses'],
      blk: ['university core', 'seps core', 'elective', 'lab courses', 'core labs'],
      vars: [
        'List all EEE Major Core courses in NSU BS-EEE',
        'How many credits are in the EEE Major Core?',
        'Which core EEE courses and labs are compulsory for BS-EEE?',
        'BS-EEE Major Core course list and credit total',
        'All mandatory EEE Major Core entries',
        'BS-EEE er EEE Major Core course list dao',
        'EEE Major Core mot koy credit BS-EEE te?',
        'Compulsory EEE core course gulo ki ki?',
        'Major core lecture ar lab list bolo BS-EEE er',
        'NSU EEE te kon kon core course mandatory?'
      ]
    },
    {
      id: 'curr-list-seps-labs', pred: (c) => c.category === 'SEPS Core' && c.lab === 'yes',
      labelEn: 'SEPS Core lab courses',
      labelBn: 'SEPS Core lab course gulo',
      kw: ['seps', 'labs', 'list', 'phy', 'che', 'cse'], syn: ['science labs', 'non eee labs'],
      blk: ['eee major core', 'power electronics', 'vlsi', 'seps core course list'],
      vars: [
        'List all SEPS Core lab courses required for BS-EEE',
        'Which Physics, Chemistry, and CSE labs do BS-EEE students take?',
        'How many SEPS Core labs are in BS-EEE?',
        'BS-EEE science and programming lab list',
        'Does BS-EEE require PHY 107L, PHY 108L, CHE 101L, and CSE 115L?',
        'BS-EEE te kon kon SEPS Core lab nite hoy?',
        'Physics, Chemistry ar CSE er kon kon lab lage EEE te?',
        'SEPS Core e mot koyta lab course ache?',
        'Science ar programming lab er list dao BS-EEE er',
        'BS-EEE er non-EEE lab gulo ki ki?'
      ]
    },
    {
      id: 'curr-list-eee-major-labs', pred: (c) => c.category === 'EEE Major Core' && c.code.endsWith('L'),
      labelEn: 'EEE Major Core lab courses (credits per courses.json)',
      labelBn: 'EEE Major Core lab course gulo (courses.json onujayi credit)',
      kw: ['eee', 'major', 'core', 'labs', 'list'], syn: ['all eee labs', 'eee core lab courses'],
      blk: ['seps core', 'teaching labs', 'research labs', 'rooms'],
      vars: [
        'List all EEE Major Core lab courses in BS-EEE',
        'Which EEE core labs are listed as 1 credit vs 0 credit in the dataset?',
        'How many EEE Major Core lab courses are required?',
        'All EEE core L-suffix lab courses in BS-EEE',
        'BS-EEE core hardware lab course list',
        'BS-EEE te kon kon EEE Major Core lab ache?',
        'EEE er core lab course gulor list dao',
        'Kon EEE lab 1 credit ar kon ta 0 credit dataset e?',
        'EEE core lab mot koyta ache BS-EEE te?',
        'Mandatory EEE core lab course gulo ki ki?'
      ]
    },
    {
      id: 'curr-list-zero-credit-entries', pred: (c) => c.credits === 0,
      labelEn: '0-credit courses and labs in the BS-EEE dataset (verify 2025 sheet differences on RDS)',
      labelBn: 'BS-EEE dataset e 0-credit course ar lab gulo (2025 sheet discrepancy RDS e check korun)',
      kw: ['0', 'zero', 'credit', 'list', 'labs'], syn: ['non credit courses', '0 credit labs bseee'],
      blk: ['1 credit', '4 credit', '1.5 credit'],
      vars: [
        'Which courses and labs are listed as 0 credits in BS-EEE?',
        'List all 0-credit entries in the NSU BS-EEE course map',
        'Are there non-credit courses or labs in the BS-EEE dataset?',
        'Zero-credit courses and labs list for BS-EEE',
        'Which labs are 0 credits in courses.json?',
        'BS-EEE course map e kon kon course ba lab 0 credit?',
        'Zero credit course ar lab gulor list dao BS-EEE er',
        'NSU EEE te kon lab gulo 0 credit lekha ache?',
        'Non-credit entry koyta ache dataset e?',
        '0 credit course gulo ki ki BS-EEE te?'
      ]
    },
    {
      id: 'curr-list-one-credit-entries', pred: (c) => c.credits === 1,
      labelEn: '1-credit courses and labs in the BS-EEE dataset',
      labelBn: 'BS-EEE dataset er 1-credit course ar lab gulo',
      kw: ['1', 'one', 'credit', 'list'], syn: ['1 credit courses', '1cr labs'],
      blk: ['0 credit', '4 credit', '1.5 credit'],
      vars: [
        'Which courses and labs are 1 credit in BS-EEE?',
        'List all 1-credit courses in the NSU BS-EEE course map',
        'How many 1-credit courses or labs are in BS-EEE?',
        'One-credit lab and project courses in BS-EEE',
        '1-credit BS-EEE entries list',
        'BS-EEE te kon kon course ba lab 1 credit?',
        '1 credit course ar lab gulor list dao BS-EEE er',
        'NSU EEE te 1 credit er koyta course ache?',
        'One credit lab list bolo BS-EEE er',
        '1 credit project o lab gulo ki ki?'
      ]
    },
    {
      id: 'curr-list-four-credit-electives', pred: (c) => c.credits === 4,
      labelEn: '4-credit standalone courses in BS-EEE',
      labelBn: 'BS-EEE er 4-credit standalone course',
      kw: ['4', 'four', 'credit', 'courses'], syn: ['4 credit course', '4cr eee'],
      blk: ['0 credit', '1 credit', '1.5 credit'],
      vars: [
        'Are there any 4-credit standalone courses in NSU BS-EEE?',
        'Which BS-EEE course is worth 4 credits by itself?',
        'List all 4-credit entries in courses.json for BS-EEE',
        'Is EEE 426 the only 4-credit course in BS-EEE?',
        'Four-credit course in the BS-EEE curriculum',
        'BS-EEE te kono 4 credit er standalone course ache ki?',
        'Kon course ektatei 4 credit NSU EEE te?',
        '4 credit er course konta BS-EEE course map e?',
        'Four credit course er list dao BS-EEE er',
        'EEE 426 chara ar kono 4 credit course ache?'
      ]
    },
    {
      id: 'curr-list-electives-with-lab', pred: (c) => c.category === 'EEE Major Elective' && c.lab === 'yes',
      labelEn: 'BS-EEE Major Electives marked as having a lab',
      labelBn: 'Lab thaka BS-EEE Major Elective course gulo',
      kw: ['electives', 'lab', 'list', 'yes'], syn: ['elective lab courses', 'lab elective eee'],
      blk: ['major core', 'seps core', 'bio 103'],
      vars: [
        'Which BS-EEE major electives have a lab component?',
        'List all EEE elective courses marked lab = yes',
        'Are there lab-based electives in BS-EEE?',
        'Which trail electives include labs at NSU EEE?',
        'Lab electives list NSU BS-EEE',
        'BS-EEE er kon kon elective course e lab ache?',
        'Lab thaka major elective gulor list dao',
        'Trail elective er moddhe kon gulote lab lage?',
        'Elective lab course gulo ki ki NSU EEE te?',
        'Lab-based elective koyta ache BS-EEE te?'
      ]
    },
    {
      id: 'curr-list-special-topics', pred: (c) => /Special Topics/i.test(c.title),
      labelEn: 'Special Topics electives across the 5 BS-EEE trails (EEE 491-495)',
      labelBn: '5 ti BS-EEE trail er Special Topics elective course gulo (EEE 491-495)',
      kw: ['special', 'topics', '491', '492', '493', '494', '495'], syn: ['special topics electives', 'eee 491 to 495'],
      blk: ['498', '499'],
      vars: [
        'What are the Special Topics electives (EEE 491 to EEE 495)?',
        'Which trail does each Special Topics course (491-495) belong to?',
        'List all Special Topics courses in BS-EEE',
        'How many credits are EEE 491, 492, 493, 494, and 495?',
        'Special Topics elective codes in NSU BS-EEE',
        'BS-EEE te Special Topics elective (EEE 491-495) gulo kon trail er?',
        'EEE 491, 492, 493, 494, 495 somporke bolo',
        'Special Topics course gulo koy credit er?',
        'Kon trail er Special Topics code konta?',
        'BS-EEE Special Topics list dao'
      ]
    },
    {
      id: 'curr-list-unverified-courses', pred: (c) => c.semester === 'UNVERIFIED' || String(c.category).includes('UNVERIFIED'),
      labelEn: 'Entries marked UNVERIFIED in the BS-EEE course map JSON',
      labelBn: 'BS-EEE course map JSON e UNVERIFIED lekha entry gulo',
      kw: ['flagged', 'entries', 'list', 'courses', 'map'], syn: ['flagged courses', 'unverified codes'],
      blk: ['phi 101 unverified', 'lba 101 unverified', 'lba 102 unverified', 'cse 225', 'cse 332'],
      vars: [
        'Which courses are marked UNVERIFIED in the NSUEEE course map?',
        'List all UNVERIFIED entries in courses.json for BS-EEE',
        'Why are some courses flagged UNVERIFIED in the course map?',
        'All UNVERIFIED course codes on nsueee.com/courses',
        'Summary of unverified courses in BS-EEE dataset',
        'NSUEEE course map e kon kon course UNVERIFIED lekha ache?',
        'UNVERIFIED course gulor list dao BS-EEE er',
        'Course map e koyta entry UNVERIFIED flag kora ache?',
        'Flagged unverified code gulo ki ki NSU EEE te?',
        'Courses.json er unverified list bolo'
      ]
    },
    {
      id: 'curr-list-pdf-web-discrepancies', pred: (c) => Boolean(c.pdfWebDiscrepancy),
      labelEn: 'BS-EEE courses with PDF vs ECE webpage discrepancies in courses.json',
      labelBn: 'courses.json e PDF ar ECE webpage er discrepancy thaka BS-EEE course gulo',
      kw: ['discrepancy', 'discrepancies', 'pdf', 'web', 'courses'], syn: ['pdf vs web', 'mismatch courses'],
      blk: ['mat 116', 'eee 154', 'his 103', 'ben 205'],
      vars: [
        'Which BS-EEE courses have PDF vs web discrepancies?',
        'List all courses flagged with pdfWebDiscrepancy in NSUEEE',
        'Where do the BS-EEE PDF and ECE webpage disagree on prerequisites?',
        'Summary of PDF vs website conflicts in the course map',
        'How many courses have discrepancy warnings in the drawer?',
        'BS-EEE course map e kon kon course e PDF ar website e discrepancy ache?',
        'PDF vs web mismatch thaka course gulor list dao',
        'Course drawer e kiser discrepancy warning dekhay?',
        'Kon course gulor prereq PDF ar web e alada?',
        'Discrepancy flagged course list bolo BS-EEE er'
      ]
    },
    {
      id: 'curr-list-aliased-courses', pred: (c) => Array.isArray(c.aliases) && c.aliases.length > 0,
      labelEn: 'BS-EEE courses with cross-listed or legacy aliases',
      labelBn: 'Cross-listed ba legacy alias thaka BS-EEE course gulo',
      kw: ['aliases', 'alias', 'cross-listed', 'legacy', 'ete', 'cse'], syn: ['equivalent codes', 'cross list courses'],
      blk: ['lba 101', 'lba 102', 'cse 332'],
      vars: [
        'Which BS-EEE courses have cross-listed ETE or CSE aliases?',
        'List all course aliases in the NSUEEE BS-EEE course map',
        'Which EEE courses share codes with CSE or ETE?',
        'Cross-listed courses in the BS-EEE curriculum',
        'All aliased course codes in courses.json',
        'BS-EEE er kon kon course er CSE ba ETE alias ache?',
        'Cross-listed course gulor list dao BS-EEE er',
        'Kon EEE course gulor legacy ba equivalent code ache?',
        'Alias thaka course list bolo NSU EEE er',
        'ETE/CSE cross-listed EEE course gulo ki ki?'
      ]
    },
    {
      id: 'curr-list-no-prereq-courses', pred: (c) => c.semester !== 'UNVERIFIED' && (!c.prerequisites || c.prerequisites.length === 0) && !c.creditsRequired && c.category !== 'EEE Major Elective' && c.category !== 'EEE Major Elective Slot' && c.category !== 'Open Elective',
      labelEn: 'Core/GED courses with no course prerequisite in the dataset',
      labelBn: 'Dataset e kono prerequisite na thaka Core/GED course gulo',
      kw: ['no', 'prerequisite', 'courses', 'list'], syn: ['zero prereq', 'freshman courses', 'beginner courses'],
      blk: ['semester 1', 'eng 102', 'eee 141'],
      vars: [
        'Which BS-EEE core and GED courses have no prerequisite?',
        'List courses you can take with zero prerequisites in BS-EEE',
        'Beginner BS-EEE courses without any prerequisite',
        'Core courses that require no earlier course in NSU EEE',
        'No-prerequisite course list BS-EEE',
        'BS-EEE te kon kon core ba GED course er kono prerequisite nei?',
        'Prerequisite chara kon kon course newa jay BS-EEE te?',
        'Zero prereq course gulor list dao',
        'Prothom dike kon course gulote prereq lage na?',
        'No prerequisite core list bolo BS-EEE er'
      ]
    }
  ];

  for (const cl of catLists) {
    const { list, total } = sumCategory(cl.pred);
    const itemsEn = list.map((c) => `${c.code} (${c.credits} cr${c.aliases?.length ? `, alias: ${c.aliases.join('/')}` : ''})`);
    const itemsBn = itemsEn;
    entries.push(makeListEntry({
      id: cl.id,
      topic: 'courses_curriculum',
      shortSummary: `${cl.labelEn}: ${list.length} entries (${total} unique credits where counted).`,
      variants: cl.vars,
      keywords: cl.kw,
      synonyms: cl.syn,
      blockerWords: cl.blk,
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      introEn: `${cl.labelEn} (${list.length} entries):`,
      introBn: `${cl.labelBn} (${list.length} ti entry):`,
      itemsEn,
      itemsBn,
      caveatEn: 'Always verify active requirements, offerings, and discrepancies on RDS or with ECE Advising.',
      caveatBn: 'Active requirement, offering ebong discrepancy RDS ba ECE Advising e verify korun.',
      followUps: ['How many total credits are needed for BS-EEE?']
    }));
  }

  // Year 1..4 grouped summaries (Sem 1-3, 4-6, 7-9, 10-12)
  const years = [
    { yr: 1, sems: [1, 2, 3], id: 'curr-year-1-roadmap' },
    { yr: 2, sems: [4, 5, 6], id: 'curr-year-2-roadmap' },
    { yr: 3, sems: [7, 8, 9], id: 'curr-year-3-roadmap' },
    { yr: 4, sems: [10, 11, 12], id: 'curr-year-4-roadmap' }
  ];
  for (const y of years) {
    const { total } = sumCategory((c) => y.sems.includes(c.semester));
    const perSem = y.sems.map((s) => {
      const r = sumCategory((c) => c.semester === s);
      return `Semester ${s} (${r.total} cr): ${r.list.map((c) => c.code).join(', ')}`;
    });
    const otherYears = [1, 2, 3, 4].filter((n) => n !== y.yr).map((n) => `year ${n}`);
    entries.push(makeListEntry({
      id: y.id,
      topic: 'courses_curriculum',
      shortSummary: `BS-EEE Year ${y.yr} (Semesters ${y.sems.join(', ')}): ${total} credits total.`,
      variants: [
        `What courses are in Year ${y.yr} of NSU BS-EEE?`,
        `How many credits are in BS-EEE Year ${y.yr} (Semesters ${y.sems[0]}-${y.sems[2]})?`,
        `Year ${y.yr} BS-EEE course roadmap summary`,
        `List Semesters ${y.sems[0]} to ${y.sems[2]} courses for BS-EEE`,
        `NSU EEE ${y.yr}st/nd/rd/th year courses overview`.replace('2st/nd/rd/th', '2nd').replace('1st/nd/rd/th', '1st').replace('3st/nd/rd/th', '3rd').replace('4st/nd/rd/th', '4th'),
        `BS-EEE er Year ${y.yr} e ki ki course thake?`,
        `Sem ${y.sems[0]} theke Sem ${y.sems[2]} porjonto mot koy credit?`,
        `NSU EEE te bochor ${y.yr} er course roadmap dao`,
        `Year ${y.yr} er total credit koto BS-EEE te?`,
        `BS-EEE Semesters ${y.sems[0]}-${y.sems[2]} summary bolo`
      ],
      keywords: ['year', String(y.yr), 'roadmap', 'semesters', String(y.sems[0]), String(y.sems[2])],
      synonyms: [`year ${y.yr} courses`, `semesters ${y.sems[0]}-${y.sems[2]}`],
      blockerWords: [...otherYears, '4 year total cost', 'tuition'],
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      introEn: `BS-EEE Year ${y.yr} overview (Semesters ${y.sems[0]}-${y.sems[2]}, ${total} credits total):`,
      introBn: `BS-EEE Year ${y.yr} summary (Semester ${y.sems[0]}-${y.sems[2]}, mot ${total} credit):`,
      itemsEn: perSem,
      itemsBn: perSem,
      followUps: [`Which courses are in Semester ${y.sems[0]} of NSU BS-EEE?`]
    }));
  }

  // Prerequisite chains & thematic blocks (10 entries)
  const chains = [
    {
      id: 'curr-summary-total-courses-counts',
      type: 'fact',
      short: 'BS-EEE dataset has 98 entries summing to 130 credits across 12 semesters (29 electives across 5 trails).',
      kw: ['total', 'entries', '98', '29', 'electives', 'how many'],
      syn: ['total courses bseee', 'course count'],
      blk: ['total cost', 'tuition', '1166000'],
      vars: [
        'How many total course entries are in the NSUEEE BS-EEE course map?',
        'How many major electives are listed in BS-EEE?',
        'How many semesters and credits are in NSU BS-EEE?',
        'BS-EEE curriculum overview: courses, credits, and trails',
        'Total number of core and elective entries in BS-EEE',
        'BS-EEE course map e mot koyta entry ar koyta elective ache?',
        'NSU EEE te mot koyta trail ar koyta semester ache?',
        '130 credit er BS-EEE curriculum summary bolo',
        'Course map e koyta elective course list kora ache?',
        'BS-EEE er mot course sonkha koto?'
      ],
      en: 'The NSUEEE BS-EEE course map contains 98 entries summing to 130.0 credits across Semesters 1-12 (counting each of the 5 choice groups once). Breakdown: 20 University Core entries (incl. choice options), 17 SEPS Core, 22 EEE Major Core, 3 Capstone Design, 1 Internship/498, 29 EEE Major Electives across 5 trails, 3 elective slots, 1 Open Elective slot, and 2 UNVERIFIED referenced CSE codes (CSE 225, CSE 332).',
      bn: 'NSUEEE BS-EEE course map e mot 98 ti entry ache, jar sum Semester 1-12 e 130.0 credit (5 ti choice group ekbar count kore). Category: 20 University Core, 17 SEPS Core, 22 EEE Major Core, 3 Capstone Design, 1 Internship/498, 5 ti trail e 29 Major Elective, 3 elective slot, 1 Open Elective slot, ebong 2 ti UNVERIFIED referenced CSE code (CSE 225, CSE 332).'
    },
    {
      id: 'curr-chain-math-sequence',
      type: 'fact',
      short: 'BS-EEE Math sequence: MAT 116 -> MAT 120 -> MAT 130 -> MAT 250 -> MAT 350 & MAT 361 (plus MAT 125 after MAT 116).',
      kw: ['math', 'sequence', 'mat', 'chain', 'order'],
      syn: ['calculus order', 'math roadmap bseee'],
      blk: ['phy 107', 'eee 141'],
      vars: [
        'What is the Math course sequence in NSU BS-EEE?',
        'In what order do I take MAT 116, 120, 125, 130, 250, 350, and 361?',
        'BS-EEE calculus and math prerequisite chain',
        'How are the MAT courses connected in BS-EEE?',
        'Math roadmap for NSU EEE students',
        'BS-EEE te Math (MAT) course gulor order ba sequence ki?',
        'Kon MAT course er por kon ta nite hoy NSU EEE te?',
        'MAT 116 theke 361 porjonto chain ta bolo',
        'Calculus sequence ki NSU BS-EEE te?',
        'EEE math roadmap dekhaw'
      ],
      en: 'BS-EEE Math sequence: MAT 116 (Sem 1, Pre-Calculus) unlocks MAT 120 (Sem 2, Calculus-I) and MAT 125 (Sem 2, Linear Algebra) plus CSE 115. MAT 120 -> MAT 130 (Sem 3, Calculus II) -> MAT 250 (Sem 4, Calculus III). MAT 250 then splits to MAT 350 (Sem 5, Engineering Mathematics) and MAT 361 (Sem 6, Probability and Statistics).',
      bn: 'BS-EEE Math sequence: MAT 116 (Sem 1) theke MAT 120 (Sem 2) ar MAT 125 (Sem 2) ebong CSE 115 unlock hoy. MAT 120 -> MAT 130 (Sem 3) -> MAT 250 (Sem 4). Tarpor MAT 250 theke MAT 350 (Sem 5) ebong MAT 361 (Sem 6) e jawa jay.'
    },
    {
      id: 'curr-chain-circuits-power',
      type: 'fact',
      short: 'Power chain: EEE 141 -> EEE 241 (+ EEE 111) -> EEE 363 -> EEE 362.',
      kw: ['power', 'chain', 'circuits', 'machines', 'sequence'],
      syn: ['eee 141 to 362', 'power core sequence'],
      blk: ['electronics chain', 'signals', 'control'],
      vars: [
        'What is the Circuits to Power Systems prerequisite chain in BS-EEE?',
        'How do EEE 141, 241, 363, and 362 connect?',
        'Order of courses to reach EEE 362 Power Systems',
        'BS-EEE power engineering core chain',
        'Circuits to Electrical Machines to Power Systems sequence',
        'EEE 141 theke Power Systems (EEE 362) er prerequisite chain ki?',
        'Circuits, Machines ar Power Systems er sequence bolo',
        'EEE 362 nite age kon kon course lagbe chain onujayi?',
        'Power core chain ki BS-EEE te?',
        'EEE 141 -> 241 -> 363 -> 362 chain somporke bolo'
      ],
      en: 'Power & Circuits core chain: EEE 141/L (Sem 1) -> EEE 241/L (Sem 2) AND EEE 111/L (Sem 4) -> EEE 363/L (Sem 8, Electrical Machines) -> EEE 362/L (Sem 9, Power Systems).',
      bn: 'Power o Circuits core chain: EEE 141/L (Sem 1) -> EEE 241/L (Sem 2) ebong EEE 111/L (Sem 4) -> EEE 363/L (Sem 8, Electrical Machines) -> EEE 362/L (Sem 9, Power Systems).'
    },
    {
      id: 'curr-chain-electronics-power-electronics',
      type: 'fact',
      short: 'Electronics chain: EEE 141 -> EEE 111 -> EEE 311 -> EEE 312 (and EEE 111 -> EEE 211 / EEE 410).',
      kw: ['electronics', 'chain', 'analog', 'power electronics', 'sequence'],
      syn: ['eee 141 to 312', 'electronics core sequence'],
      blk: ['power systems', 'eee 362', 'signals'],
      vars: [
        'What is the Electronics prerequisite chain in BS-EEE?',
        'How do EEE 141, 111, 311, and 312 connect?',
        'Order of courses to reach EEE 312 Power Electronics',
        'BS-EEE analog electronics sequence from Sem 1 to Sem 9',
        'Which electronics courses lead to VLSI (EEE 410/411)?',
        'EEE 141 theke Power Electronics (EEE 312) er chain ki?',
        'Analog Electronics er sequence bolo BS-EEE te',
        'EEE 312 nite kon kon course par korte hoy?',
        'Electronics chain somporke bolo NSU EEE er',
        'EEE 111 er por electronics ar VLSI kon dike jay?'
      ],
      en: 'Electronics core chain: EEE 141/L (Sem 1) -> EEE 111/L (Sem 4, Analog Electronics-I) -> EEE 311/L (Sem 5, Analog Electronics II) -> EEE 312/L (Sem 9, Power Electronics). Separately, EEE 111 also unlocks EEE 211/L (Sem 5, Digital Logic Design) and Solid State trail chain EEE 410 -> EEE 411 -> EEE 415.',
      bn: 'Electronics core chain: EEE 141/L (Sem 1) -> EEE 111/L (Sem 4) -> EEE 311/L (Sem 5) -> EEE 312/L (Sem 9, Power Electronics). Alada bhabe EEE 111 theke EEE 211/L (Sem 5) ebong Solid State trail chain EEE 410 -> EEE 411 -> EEE 415 unlock hoy.'
    },
    {
      id: 'curr-chain-signals-control-comms',
      type: 'fact',
      short: 'Signals chain: MAT 350 + CSE 115 -> EEE 221 -> EEE 342 (w/ MAT 125) & EEE 321 (w/ MAT 361).',
      kw: ['signals', 'control', 'comms', 'chain', 'sequence'],
      syn: ['eee 221 to 321', 'eee 221 to 342'],
      blk: ['power electronics', 'eee 312', 'vlsi'],
      vars: [
        'What is the Signals, Control, and Communications chain in BS-EEE?',
        'How do MAT 350, EEE 221, EEE 342, and EEE 321 connect?',
        'Course chain leading to EEE 342 Control and EEE 321 Communications',
        'BS-EEE signals and systems downstream sequence',
        'Prerequisite path from MAT 350 to Communications Systems',
        'Signals theke Control ar Comms er prerequisite chain ki?',
        'EEE 221, 342 ar 321 kivabe connected BS-EEE te?',
        'EEE 321 ar EEE 342 er full path bolo',
        'Signals sequence ki NSU EEE te?',
        'MAT 350 er por signal o control chain ta ki?'
      ],
      en: 'Signals chain: MAT 350 (Sem 5) + CSE 115 (Sem 3) -> EEE 221 (Sem 7, Signals and Systems). EEE 221 + MAT 125 -> EEE 342/L (Sem 8, Control Engineering). EEE 221 + MAT 361 -> EEE 321/L (Sem 10, Communications Systems).',
      bn: 'Signals chain: MAT 350 (Sem 5) + CSE 115 (Sem 3) -> EEE 221 (Sem 7, Signals and Systems). EEE 221 + MAT 125 -> EEE 342/L (Sem 8, Control Engineering). EEE 221 + MAT 361 -> EEE 321/L (Sem 10, Communications Systems).'
    },
    {
      id: 'curr-chain-solid-state-vlsi',
      type: 'fact',
      short: 'Solid State trail chain: EEE 111 -> EEE 410 -> EEE 411 -> EEE 415 (CMOS Analog Circuit Design).',
      kw: ['solid', 'state', 'chain', '410', '411', '415'],
      syn: ['vlsi chain', 'cmos prereq chain'],
      blk: ['power system', 'robotics', 'telecom'],
      vars: [
        'What is the Solid State / VLSI elective prerequisite chain?',
        'How do EEE 410, EEE 411, and EEE 415 connect?',
        'What courses lead up to EEE 415 CMOS Analog Circuit Design?',
        'Solid State Electronics trail course sequence',
        'Path to VLSI Design (EEE 411) and CMOS (EEE 415)',
        'Solid State / VLSI trail e course chain ta ki?',
        'EEE 410, 411 ar 415 er sequence ki?',
        'EEE 415 (CMOS Analog) nite age ki ki korte hoy?',
        'VLSI design path ta bolo BS-EEE te',
        'Solid state chain somporke bolo'
      ],
      en: 'Solid State Electronics trail chain: EEE 111 (Analog Electronics-I) -> EEE 410 (Semiconductor Devices and Technology) -> EEE 411 (Introduction to VLSI Design) -> EEE 415 (CMOS Analog Circuit Design). EEE 413, EEE 414, and EEE 491 have no listed prerequisite in courses.json.',
      bn: 'Solid State Electronics trail chain: EEE 111 -> EEE 410 -> EEE 411 (VLSI Design) -> EEE 415 (CMOS Analog Circuit Design). courses.json onujayi EEE 413, 414 ebong 491 e kono prerequisite listed nei.'
    },
    {
      id: 'curr-block-languages-12cr',
      type: 'fact',
      short: 'BS-EEE Languages block (12 credits): ENG 102, ENG 103, ENG 111, and BAN 205 (legacy ENG 115).',
      kw: ['languages', 'block', '12', 'credits', 'eng', 'ban'],
      syn: ['language ged block', 'english bangla 12 credits'],
      blk: ['humanities', 'social sciences', 'sciences'],
      vars: [
        'What courses are in the BS-EEE Languages block (12 credits)?',
        'How many Language credits are required for NSU BS-EEE?',
        'List the English and Bangla language courses in BS-EEE',
        'BS-EEE University Core Languages section breakdown',
        'Which 4 courses make up the 12-credit Languages block?',
        'BS-EEE te Languages block (12 credit) e ki ki course ache?',
        'English ar Bangla miliye koy credit required BS-EEE te?',
        'Languages GED block er course list dao',
        '12 credit Languages section e kon kon course?',
        'BS-EEE Languages requirements bolo'
      ],
      en: 'The BS-EEE Languages block totals 12 credits: ENG 102 (3 cr, Sem 1), ENG 103 (3 cr, Sem 2), ENG 111 (3 cr, Sem 3), and BAN/BEN 205 (3 cr, Sem 5; legacy up to batch 162 took ENG 115).',
      bn: 'BS-EEE Languages block e mot 12 credit: ENG 102 (3 cr, Sem 1), ENG 103 (3 cr, Sem 2), ENG 111 (3 cr, Sem 3), ebong BAN/BEN 205 (3 cr, Sem 5; purono batch 162 porjonto ENG 115).'
    },
    {
      id: 'curr-block-humanities-9cr',
      type: 'fact',
      short: 'BS-EEE Humanities block (9 credits): PHI 104 (Ethics), HIS 102, and HIS 103 (legacy HIS 101).',
      kw: ['humanities', 'block', '9', 'credits', 'phi', 'his'],
      syn: ['humanities ged block', 'history ethics 9 credits'],
      blk: ['languages', 'social sciences', 'phi 101 vs'],
      vars: [
        'What courses are in the BS-EEE Humanities block (9 credits)?',
        'How many Humanities credits are required in NSU BS-EEE?',
        'List the required Philosophy and History courses for BS-EEE',
        'BS-EEE University Core Humanities section breakdown',
        'Which 3 courses fulfill the 9-credit Humanities requirement?',
        'BS-EEE te Humanities block (9 credit) e ki ki course ache?',
        'Humanities e mot koy credit required BS-EEE te?',
        'Philosophy ar History kon kon course lagbe BS-EEE te?',
        '9 credit Humanities block er list dao',
        'BS-EEE Humanities requirements bolo'
      ],
      en: 'The BS-EEE Humanities block totals 9 credits: PHI 104 (Introduction to Ethics, 3 cr, Sem 4), HIS 102 (Introduction to World Civilization, 3 cr, Sem 6), and HIS 103 (Emergence of Bangladesh, 3 cr, Sem 7; legacy up to batch 162 took HIS 101).',
      bn: 'BS-EEE Humanities block e mot 9 credit: PHI 104 (Ethics, 3 cr, Sem 4), HIS 102 (World Civilization, 3 cr, Sem 6), ebong HIS 103 (Emergence of Bangladesh, 3 cr, Sem 7; purono batch 162 porjonto HIS 101).'
    },
    {
      id: 'curr-block-social-sciences-9cr',
      type: 'fact',
      short: 'BS-EEE Social Sciences block (9 credits): 1 POL (101/104) + 1 ECO (101/104) + 1 SOC/ANT/ENV.',
      kw: ['social', 'sciences', 'block', '9', 'credits', 'pol', 'eco', 'soc'],
      syn: ['social science ged', 'pol eco soc block'],
      blk: ['languages', 'humanities', 'natural sciences'],
      vars: [
        'What courses are in the BS-EEE Social Sciences block (9 credits)?',
        'How many Social Science credits are required in NSU BS-EEE?',
        'Which POL, ECO, and SOC/ANT/ENV courses fulfill Social Sciences?',
        'BS-EEE University Core Social Sciences breakdown',
        'Three choice groups in BS-EEE Social Sciences',
        'BS-EEE te Social Sciences block (9 credit) e ki ki course ache?',
        'Social Science e mot koy credit nite hoy BS-EEE te?',
        'POL, ECO ar SOC/ANT/ENV er block ta bolo',
        '9 credit Social Sciences block er list dao',
        'BS-EEE Social Science requirements ki?'
      ],
      en: 'The BS-EEE Social Sciences block totals 9 credits via three 3-credit choice groups: (1) POL 101 or POL 104 (Sem 8), (2) ECO 101 or ECO 104 (Sem 9), and (3) SOC 101, ANT 101, or ENV 203/GEO 205 (Sem 10).',
      bn: 'BS-EEE Social Sciences block e mot 9 credit, tinta 3-credit choice group diye: (1) POL 101 ba POL 104 (Sem 8), (2) ECO 101 ba ECO 104 (Sem 9), ebong (3) SOC 101, ANT 101, ba ENV 203/GEO 205 (Sem 10).'
    },
    {
      id: 'curr-elective-two-plus-one-rule',
      type: 'fact',
      short: 'BS-EEE Major Electives rule: 3 courses (9 cr) — at least 2 from one trail + 1 from another trail.',
      kw: ['electives', '2', '1', 'rule', 'trail', 'credits'],
      syn: ['two plus one trail', 'major elective rule'],
      blk: ['open elective', 'solid state trail list', 'power system trail list'],
      vars: [
        'Can I take all 3 BS-EEE major electives from the same trail?',
        'How must BS-EEE students split their 3 major electives across trails?',
        'Explain the 2+1 elective trail rule in NSU BS-EEE',
        'Do I have to take electives from two different trails in BS-EEE?',
        'How are the 9 credits of Major Electives distributed across trails?',
        'BS-EEE te 3 ta Major Elective ki eki trail theke nite parbo?',
        '2+1 elective trail niyom ta ki NSU EEE te?',
        'Major elective 9 credit kon trail theke koyta nite hoy?',
        'Alada trail theke elective neya ki mandatory BS-EEE te?',
        'BS-EEE elective distribution rule bolo'
      ],
      en: 'For the 9 credits (3 courses) of BS-EEE Major Electives, students pick at least 2 courses from one chosen specialization trail and 1 course from a different trail (confirmed in the BS-EEE 130-credit curriculum summary).',
      bn: 'BS-EEE Major Elective er 9 credit (3 ti course) er jonno ekta trail theke kompokhe 2 ti course ebong onno arekta trail theke 1 ti course nite hoy (130-credit curriculum summary onujayi).'
    }
  ];

  for (const ch of chains) {
    entries.push(makeFactEntry({
      id: ch.id,
      topic: 'courses_curriculum',
      shortSummary: ch.short,
      variants: ch.vars,
      keywords: ch.kw,
      synonyms: ch.syn,
      blockerWords: ch.blk,
      sourceUrl: URLS.COURSES,
      sourceLabel: 'NSUEEE Verified BS-EEE Course Map (courses.json)',
      statementEn: ch.en,
      statementBn: ch.bn,
      followUps: ['List all 5 choice groups in the BS-EEE course map', 'How many total entries are in the course map?']
    }));
  }

  return entries;
}

const baseline = loadExistingBaseline(new Set(['batch-04-a-conduct.json', 'batch-04-b-courses-maps.json']));
const conductEntries = buildConductBatch();
const courseEntries = buildCoursesBatch();

validateAndWriteBatch('batch-04-a-conduct.json', conductEntries, baseline);
validateAndWriteBatch('batch-04-b-courses-maps.json', courseEntries, baseline);
console.log(`Batch 04 A+B total: ${conductEntries.length + courseEntries.length}`);
