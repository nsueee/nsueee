import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  URLS,
  loadExistingBaseline,
  makeFactEntry,
  makeListEntry,
  makeNotAvailableEntry,
  validateAndWriteBatch
} from './lib-preset-builder.mjs';

const labs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/labs.json'), 'utf8'));
const gp = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/grading-policy.json'), 'utf8'));
const siteCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/site-config.json'), 'utf8'));

const LAB_LEGACY_FLAG = 'Official ECE Laboratories page (lists legacy hardware/software specs; verify current setup with lab instructor)';
const LAB_2025_FLAG = 'Official 2024-2025 NSU Offered Courses Lists (room assignments vary by semester — verify on RDS)';

function buildLabsBatch() {
  const entries = [];

  // 1. 14 detailed lab profiles from src/data/labs.json
  const labMeta = [
    {
      id: 'electrical-circuits', pid: 'lab-profile-electrical-circuits',
      kw: ['electrical', 'circuit', 'lab', 'equipment', 'dc', 'ac'], syn: ['circuits lab', 'circuit lab equipment'],
      blk: ['electrical machines', 'electronics lab', 'power electronics', 'sac 508', 'eee 141l']
    },
    {
      id: 'electronics', pid: 'lab-profile-electronics',
      kw: ['electronics', 'lab', 'op-amps', 'bjt', 'mosfet', 'equipment'], syn: ['analog electronics lab', 'electronics lab equipment'],
      blk: ['power electronics', 'electrical circuits', 'electrical machines', 'eee 111l']
    },
    {
      id: 'electrical-machines', pid: 'lab-profile-electrical-machines',
      kw: ['electrical', 'machines', 'lab', 'transformer', 'motor', 'equipment'], syn: ['machines lab', 'induction motor lab'],
      blk: ['power electronics', 'transmission', 'eee 363l', 'sac 501']
    },
    {
      id: 'power-electronics', pid: 'lab-profile-power-electronics',
      kw: ['power', 'electronics', 'lab', 'chopper', 'inverter', 'igbt'], syn: ['power electronics equipment', 'thyristor lab'],
      blk: ['electrical machines', 'transmission', 'eee 312l', 'sac 501']
    },
    {
      id: 'transmission-distribution', pid: 'lab-profile-transmission-distribution',
      kw: ['transmission', 'distribution', 'lab', 'power flow', 'lab-volt'], syn: ['power systems lab', 'transmission line lab'],
      blk: ['power electronics', 'electrical machines', 'eee 362l', 'sac 501']
    },
    {
      id: 'control-systems', pid: 'lab-profile-control-systems',
      kw: ['control', 'systems', 'lab', 'plc', 'servo', 'simulink'], syn: ['control lab equipment', 'control systems lab'],
      blk: ['signals', 'eee 342l', 'lib 607']
    },
    {
      id: 'signals-comms', pid: 'lab-profile-signals-comms',
      kw: ['signals', 'systems', 'communication', 'lab', 'dsp', 'octave'], syn: ['comms lab', 'signals lab software'],
      blk: ['fiber optic', 'control systems', 'eee 221', 'eee 321l']
    },
    {
      id: 'fiber-optic', pid: 'lab-profile-fiber-optic',
      kw: ['fiber', 'optic', 'lab', 'optisystem', 'wdm', 'otdr'], syn: ['optics lab', 'optical communication lab'],
      blk: ['nsu optics lab', 'eee 426']
    },
    {
      id: 'vlsi-verilog', pid: 'lab-profile-vlsi-verilog',
      kw: ['vlsi', 'verilog', 'hdl', 'lab', 'fpga', 'microwind', 'modelsim'], syn: ['fpga lab', 'chip layout lab'],
      blk: ['eee 411', 'eee 413', 'eee 414']
    },
    {
      id: 'is-ml-lab', pid: 'lab-profile-is-ml',
      kw: ['information', 'systems', 'machine', 'learning', 'lab', 'shazzad', 'rashedur'], syn: ['is ml lab', 'ml research lab'],
      blk: ['machine intelligence lab', 'database lab', 'house 225']
    },
    {
      id: 'database-lab', pid: 'lab-profile-database',
      kw: ['database', 'information', 'system', 'lab', 'oracle', 'mysql'], syn: ['db lab', 'sql lab ece'],
      blk: ['web programming', 'is-ml', 'lib 604']
    },
    {
      id: 'web-lab', pid: 'lab-profile-web-programming',
      kw: ['internet', 'web', 'programming', 'lab', 'html5', 'xampp', 'git'], syn: ['web lab', 'web dev lab ece'],
      blk: ['database lab', 'software engineering lab']
    },
    {
      id: 'computer-lab', pid: 'lab-profile-computer-labs',
      kw: ['computer', 'labs', '8', 'codeblocks', 'c programming'], syn: ['8 computer labs', 'general computer labs'],
      blk: ['software engineering lab', 'cse 115l', 'lib 602']
    },
    {
      id: 'software-eng-lab', pid: 'lab-profile-software-eng',
      kw: ['software', 'engineering', 'lab', '35', 'dell', 'altium', 'qt'], syn: ['se lab ece', '35 seat lab'],
      blk: ['8 computer labs', 'web programming lab', 'database lab']
    }
  ];

  for (const lm of labMeta) {
    const l = labs.find((x) => x.id === lm.id);
    if (!l) throw new Error(`Missing lab ${lm.id}`);
    const itemsEn = [];
    for (const sec of l.sections) {
      itemsEn.push(`${sec.label}: ${sec.items.join('; ')}`);
    }
    const shortName = l.name.replace('Laboratory', 'Lab');
    entries.push(makeListEntry({
      id: lm.pid,
      topic: 'labs',
      shortSummary: `${l.name} (${l.category}): ${l.summary}`,
      variants: [
        `What equipment and software are in the ${l.name}?`,
        `What topics are covered in the NSU ECE ${shortName}?`,
        `Tell me about the ${l.name} on NSUEEE`,
        `Which experiments or sub-labs run in the ${shortName}?`,
        `${l.name} highlights and equipment list`,
        `NSU ECE er ${shortName} e ki ki equipment ar software ache?`,
        `${l.name} te ki ki kaj ba experiment hoy?`,
        `${shortName} somporke details bolo NSUEEE theke`,
        `ECE ${shortName} er tools ar focus area ki?`,
        `${shortName} er list ar equipment dekhaw`
      ],
      keywords: lm.kw,
      synonyms: lm.syn,
      blockerWords: lm.blk,
      sourceUrl: URLS.INFOS,
      sourceLabel: 'NSUEEE Infos — ECE Labs (labs.json)',
      introEn: `${l.name} (${l.category}) — ${l.summary}`,
      introBn: `${l.name} (${l.category}) — ${l.summary}`,
      itemsEn,
      itemsBn: itemsEn,
      caveatEn: 'The official ECE labs page retains some legacy hardware/software specs (e.g., Windows 7, Oracle 11g, 4 GB RAM). Confirm current lab setups with your Lab Instructor.',
      caveatBn: 'Official ECE labs page e kichu purono hardware/software spec (jemon Windows 7, Oracle 11g, 4 GB RAM) royeche. Current setup apnar Lab Instructor er kache check korun.',
      oldDocFlag: LAB_LEGACY_FLAG,
      followUps: ['What are the weekly time slots for EEE hardware labs?', 'List all ECE teaching laboratories']
    }));
  }

  // 2. 6 individual research lab profiles from 05-labs-extra.txt
  const researchLabs = [
    {
      id: 'lab-research-nsuhci-dial', name: 'NSUHCI-DIAL',
      kw: ['nsuhci', 'dial', 'hci', 'research', 'lab'], syn: ['human computer interaction lab'],
      blk: ['tnr', 'optics', 'mahzabeen', 'robotics lab', 'machine intelligence'],
      en: 'NSUHCI-DIAL is an ECE Human-Computer Interaction (HCI) research laboratory listed on the official NSU ECE research labs page.',
      bn: 'NSUHCI-DIAL holo official NSU ECE research labs page e listed ekta Human-Computer Interaction (HCI) research laboratory.'
    },
    {
      id: 'lab-research-tnr', name: 'TnR Lab',
      kw: ['tnr', 'biomedical', 'research', 'lab', '2017'], syn: ['biomedical engineering lab nsu'],
      blk: ['nsuhci', 'optics', 'mahzabeen', 'robotics lab', 'machine intelligence'],
      en: 'TnR Lab is an ECE Biomedical Engineering research lab established in 2017, listed on the official NSU ECE research labs page.',
      bn: 'TnR Lab holo 2017 sale sthapito ECE Biomedical Engineering research lab, ja official NSU ECE research labs page e ache.'
    },
    {
      id: 'lab-research-optics', name: 'NSU Optics Lab',
      kw: ['optics', 'electromagnetics', 'research', 'lab', '2017'], syn: ['applied ml optics lab'],
      blk: ['fiber optic communication', 'tnr', 'mahzabeen', 'nsuhci'],
      en: 'NSU Optics Lab (est. 2017) is an ECE research lab focusing on Electromagnetics, Optics, and Applied Machine Learning for EEE & CSE.',
      bn: 'NSU Optics Lab (est. 2017) holo ekta ECE research lab ja Electromagnetics, Optics ebong EEE o CSE er jonno Applied ML niye kaj kore.'
    },
    {
      id: 'lab-research-mahzabeen', name: 'Mahzabeen Lab',
      kw: ['mahzabeen', 'biosensors', 'wearables', 'iot', 'research'], syn: ['mahzabeen research lab'],
      blk: ['tnr', 'optics', 'nsuhci', 'fariah mahzabeen advisor'],
      en: 'Mahzabeen Lab is an ECE research lab focusing on Biosensors, Wearables, IoT, AI/ML, and HCI.',
      bn: 'Mahzabeen Lab holo ekta ECE research lab ja Biosensors, Wearables, IoT, AI/ML ebong HCI niye kaj kore.'
    },
    {
      id: 'lab-research-intelligent-robotics', name: 'NSU Intelligent Robotics Lab',
      kw: ['intelligent', 'robotics', 'house', '225', '6791'], syn: ['robotics lab ext 6791'],
      blk: ['machine intelligence', 'tnr', 'optics', 'eee 432'],
      en: 'NSU Intelligent Robotics Lab is listed at House #225 with PABX Extension 6791 (+880-2-55668200, Ext. 6791).',
      bn: 'NSU Intelligent Robotics Lab House #225 e obosthito, PABX Extension 6791 (+880-2-55668200, Ext. 6791).'
    },
    {
      id: 'lab-research-machine-intelligence', name: 'Machine Intelligence Lab',
      kw: ['machine', 'intelligence', 'house', '225', '6792'], syn: ['mi lab ext 6792'],
      blk: ['intelligent robotics', 'is-ml', 'shazzad', 'rashedur'],
      en: 'Machine Intelligence Lab is listed at House #225 with PABX Extension 6792 (+880-2-55668200, Ext. 6792).',
      bn: 'Machine Intelligence Lab House #225 e obosthito, PABX Extension 6792 (+880-2-55668200, Ext. 6792).'
    }
  ];
  for (const rl of researchLabs) {
    entries.push(makeFactEntry({
      id: rl.id,
      topic: 'labs',
      shortSummary: `${rl.name}: ${rl.en.slice(0, 110)}`,
      variants: [
        `What is the ${rl.name} at NSU ECE?`,
        `What does the ${rl.name} research at North South University?`,
        `Tell me about ${rl.name} in NSU ECE`,
        `Research focus and details of ${rl.name}`,
        `Is ${rl.name} part of NSU ECE research labs?`,
        `NSU ECE er ${rl.name} ki niye kaj kore?`,
        `${rl.name} somporke details bolo`,
        `${rl.name} kon research lab NSU te?`,
        `ECE te ${rl.name} ache ki?`,
        `${rl.name} er location ba focus area ki?`
      ],
      keywords: rl.kw,
      synonyms: rl.syn,
      blockerWords: rl.blk,
      sourceUrl: URLS.ECE_RESEARCH_LABS,
      sourceLabel: 'ECE Research Labs Directory',
      statementEn: rl.en,
      statementBn: rl.bn,
      followUps: ['List all ECE research labs', 'What teaching labs exist in ECE?']
    }));
  }

  // 3. 13 individual room-lookup presets from 05-labs-extra.txt
  const rooms = [
    {
      room: 'SAC 501', id: 'lab-room-sac-501',
      en: 'In Fall 2025 offered-courses sheets, SAC 501 was used for EEE 312L (Power Electronics Lab), EEE 362L (Power Systems Lab), and EEE 363L (Electrical Machines Lab).',
      bn: 'Fall 2025 offered-courses sheet onujayi SAC 501 use kora hoyeche EEE 312L, EEE 362L ebong EEE 363L lab er jonno.'
    },
    {
      room: 'SAC 502', id: 'lab-room-sac-502',
      en: 'SAC 502 was used for EEE 499A / EEE 499B (Senior Design I & II), CSE 445, and CSE 173, and also houses the ECE Record Assistant / Office Support desk.',
      bn: 'SAC 502 use kora hoyeche EEE 499A / EEE 499B, CSE 445 ar CSE 173 er jonno; ekhane ECE Record Assistant / Office Support desk o ache.'
    },
    {
      room: 'SAC 503', id: 'lab-room-sac-503',
      en: 'SAC 503 was used for CSE/EEE/ETE 499A (Summer 2024) and CSE 225 (legacy 2019 notice).',
      bn: 'SAC 503 use kora hoyeche CSE/EEE/ETE 499A (Summer 2024) ebong CSE 225 (purono 2019 notice) er jonno.'
    },
    {
      room: 'SAC 504', id: 'lab-room-sac-504',
      en: 'In 2025 offered-courses sheets, SAC 504 was used for EEE 111L (Analog Electronics I Lab) and EEE 311L (Analog Electronics II Lab). Historically (2019 notices), it was also used for EEE 141L and EEE 211L.',
      bn: '2025 offered-courses sheet onujayi SAC 504 use hoyeche EEE 111L ar EEE 311L er jonno (2019 notice e EEE 141L o EEE 211L er jonno o chilo).'
    },
    {
      room: 'SAC 506', id: 'lab-room-sac-506',
      en: 'In Fall 2025 offered-courses sheets, SAC 506 was used for EEE 241L (Electrical Circuits II Lab).',
      bn: 'Fall 2025 offered-courses sheet onujayi SAC 506 use kora hoyeche EEE 241L (Electrical Circuits II Lab) er jonno.'
    },
    {
      room: 'SAC 507', id: 'lab-room-sac-507',
      en: 'In Spring 2025 offered-courses sheets, SAC 507 was used for CSE 231L (Digital Logic Design Lab).',
      bn: 'Spring 2025 offered-courses sheet onujayi SAC 507 use kora hoyeche CSE 231L (Digital Logic Design Lab) er jonno.'
    },
    {
      room: 'SAC 508', id: 'lab-room-sac-508',
      en: 'In Summer 2025 offered-courses sheets, SAC 508 was used for EEE 111L (Analog Electronics I Lab) and EEE 141L (Electrical Circuits I Lab).',
      bn: 'Summer 2025 offered-courses sheet onujayi SAC 508 use kora hoyeche EEE 111L ar EEE 141L lab er jonno.'
    },
    {
      room: 'SAC 801', id: 'lab-room-sac-801',
      en: 'In Summer 2025 offered-courses sheets, SAC 801 was used for EEE 211L (Digital Electronics / Digital Logic Design Lab).',
      bn: 'Summer 2025 offered-courses sheet onujayi SAC 801 use kora hoyeche EEE 211L (Digital Logic Design Lab) er jonno.'
    },
    {
      room: 'LIB 602 and LIB 603', id: 'lab-room-lib-602-603',
      en: 'In Summer 2025 offered-courses sheets, LIB 602 and LIB 603 were used for CSE 115L (Programming Language I Lab).',
      bn: 'Summer 2025 offered-courses sheet onujayi LIB 602 ebong LIB 603 use kora hoyeche CSE 115L (Programming Language I Lab) er jonno.'
    },
    {
      room: 'LIB 604 and LIB 605', id: 'lab-room-lib-604-605',
      en: 'In Summer 2024 notices, LIB 604 and LIB 605 were used for CSE 311L / ETE 335L (Database Lab) and CSE/EEE/ETE 499A (Senior Design I). Historically also CSE 331L / EEE 332L.',
      bn: 'Summer 2024 notice onujayi LIB 604 ebong LIB 605 use hoyeche CSE 311L / ETE 335L (Database Lab) ar 499A er jonno.'
    },
    {
      room: 'LIB 606', id: 'lab-room-lib-606',
      en: 'In Summer and Fall 2025 sheets, LIB 606 was used for EEE 154 (Engineering Drawing), plus CEE 110 (Fall 2025) and EEE 424L / ETE 424L (Fall 2021).',
      bn: 'Summer o Fall 2025 sheet onujayi LIB 606 use hoyeche EEE 154 (Engineering Drawing), CEE 110 (Fall 2025), ar EEE 424L (Fall 2021) er jonno.'
    },
    {
      room: 'LIB 607', id: 'lab-room-lib-607',
      en: 'In 2025 sheets, LIB 607 was used for EEE 342L (Control Engineering Lab, Summer 2025) and CSE 225L (Spring 2025); also EEE 424L / ETE 424L in Fall 2021.',
      bn: '2025 sheet onujayi LIB 607 use hoyeche EEE 342L (Control Engineering Lab, Summer 2025) ar CSE 225L (Spring 2025) er jonno.'
    },
    {
      room: 'LIB 608', id: 'lab-room-lib-608',
      en: 'In 2025 sheets, LIB 608 was used for EEE 154 (Engineering Drawing), EEE 299 (Junior Design), EEE 499A (Senior Design I), and EEE 499B (Senior Design II).',
      bn: '2025 sheet onujayi LIB 608 use hoyeche EEE 154, EEE 299, EEE 499A ebong EEE 499B er jonno.'
    }
  ];
  const allRoomTokens = ['sac 501', 'sac 502', 'sac 503', 'sac 504', 'sac 506', 'sac 507', 'sac 508', 'sac 509', 'sac 510', 'sac 801', 'lib 602', 'lib 603', 'lib 604', 'lib 605', 'lib 606', 'lib 607', 'lib 608'];

  for (const rm of rooms) {
    const numToks = rm.room.toLowerCase().match(/(?:sac|lib)\s*\d{3}/g) || [];
    const compactToks = numToks.map((t) => t.replace(/\s+/g, ''));
    const blk = allRoomTokens.filter((t) => !numToks.includes(t));
    entries.push(makeFactEntry({
      id: rm.id,
      topic: 'labs',
      shortSummary: `${rm.room}: ${rm.en}`,
      variants: [
        `Which courses used ${rm.room} in 2025?`,
        `What lab room is ${rm.room} at NSU?`,
        `Which ECE labs are held in ${rm.room}?`,
        `${rm.room} lab room NSU EEE details`,
        `Room ${rm.room} course assignments at NSU`,
        `${rm.room} e kon kon course ba lab hoyeche?`,
        `NSU te ${rm.room} kisher lab room?`,
        `${rm.room} room e kon lab class thake?`,
        `2025 sheet onujayi ${rm.room} e ki class chilo?`,
        `${rm.room} lab room somporke bolo`
      ],
      keywords: [...numToks, ...compactToks, 'room'],
      synonyms: [`room ${rm.room.toLowerCase()}`, `${rm.room.toLowerCase()} courses`],
      blockerWords: blk,
      sourceUrl: URLS.ECE_LUTFE,
      sourceLabel: 'Official 2024-2025 NSU Offered Courses Lists & ECE Notices',
      statementEn: rm.en,
      statementBn: rm.bn,
      caveatEn: 'Room assignments vary by section and semester — always check your assigned room on RDS.',
      caveatBn: 'Room assignment section o semester bhede change hoy — nijer assigned room RDS e check korun.',
      oldDocFlag: LAB_2025_FLAG,
      followUps: ['What are the weekly time slots for EEE hardware labs?', 'Which rooms are used by DMP for PHY 107L?']
    }));
  }

  // 4. 14 software / hardware lookup presets from src/data/labs.json
  const toolLookups = [
    {
      id: 'lab-tool-matlab-simulink', tool: 'MATLAB and Simulink',
      kw: ['matlab', 'simulink', 'lab'], syn: ['which lab has matlab', 'matlab toolbox'],
      blk: ['optisystem', 'microwind', 'oracle'],
      en: 'MATLAB & Simulink are listed in: Control Systems Lab (control simulation), Signals/Systems & Communication Lab (with Control, Communication, and DSP Toolboxes), and Software Engineering Lab (lists MATLAB/Simulink 2013b).',
      bn: 'MATLAB o Simulink listed ache: Control Systems Lab, Signals/Systems & Communication Lab (Control, Communication, DSP Toolbox soho), ebong Software Engineering Lab (2013b listed).'
    },
    {
      id: 'lab-tool-lab-volt', tool: 'Lab-Volt workstations',
      kw: ['lab-volt', 'labvolt', 'workstation', 'lab'], syn: ['lab volt rigs', 'power lab volt'],
      blk: ['matlab', 'optisystem', 'oracle'],
      en: 'Lab-Volt mobile workstations and rigs are listed in: Electrical Machines Lab, Power Electronics Lab, and Electrical Transmission & Distribution Lab.',
      bn: 'Lab-Volt mobile workstation ar module listed ache: Electrical Machines Lab, Power Electronics Lab, ebong Electrical Transmission & Distribution Lab e.'
    },
    {
      id: 'lab-tool-oscilloscopes', tool: 'oscilloscopes and function generators',
      kw: ['oscilloscopes', 'oscilloscope', 'function', 'generator', 'lab'], syn: ['signal generator', 'dso lab'],
      blk: ['optisystem', 'oracle', 'mysql'],
      en: 'Oscilloscopes and function/signal generators are listed in: Electrical Circuit Lab, Electronics Lab, and Power Electronics Lab.',
      bn: 'Oscilloscope ar function/signal generator listed ache: Electrical Circuit Lab, Electronics Lab, ebong Power Electronics Lab e.'
    },
    {
      id: 'lab-tool-lcr-multimeter', tool: 'LCR meters and digital multimeters',
      kw: ['lcr', 'meter', 'multimeter', 'dmm', 'lab'], syn: ['digital multimeter', 'lcr meter lab'],
      blk: ['optisystem', 'oracle', 'fpga'],
      en: 'LCR meters are listed in the Electrical Circuit Lab; digital multimeters and DC power supplies are listed in both the Electrical Circuit Lab and Electronics Lab.',
      bn: 'LCR meter listed ache Electrical Circuit Lab e; digital multimeter ar DC power supply Electrical Circuit Lab ebong Electronics Lab duitatei ache.'
    },
    {
      id: 'lab-tool-plc-rslogic', tool: 'PLC and RS Logic 500S',
      kw: ['plc', 'servo', 'rs', 'logic', '500s', 'lab'], syn: ['programmable logic controller', 'wind turbine lab'],
      blk: ['optisystem', 'oracle', 'vlsi'],
      en: 'The Programmable Logic Controller (PLC), LV Servo Motor, and RS Logic 500S software are listed in the Control Systems Lab.',
      bn: 'Programmable Logic Controller (PLC), LV Servo Motor, ebong RS Logic 500S software Control Systems Lab e listed ache.'
    },
    {
      id: 'lab-tool-gnu-radio-octave', tool: 'GNU Radio and GNU Octave',
      kw: ['gnu', 'radio', 'octave', 'lab'], syn: ['octave lab', 'gnuradio nsu'],
      blk: ['optisystem', 'plc', 'oracle'],
      en: 'GNU Octave and GNU Radio are listed in the Signals, Systems & Communication Lab alongside MATLAB/Simulink toolboxes.',
      bn: 'GNU Octave ebong GNU Radio Signals, Systems & Communication Lab e listed ache.'
    },
    {
      id: 'lab-tool-optisystem', tool: 'OptiSystem',
      kw: ['optisystem', 'wdm', 'edfa', 'otdr', 'lab'], syn: ['fiber optic software', 'optical simulation'],
      blk: ['matlab', 'oracle', 'microwind'],
      en: 'OptiSystem is listed in the Fiber Optic Communication System Lab for attenuation, dispersion, WDM, EDFA, OTDR, BER, and eye-pattern experiments.',
      bn: 'OptiSystem listed ache Fiber Optic Communication System Lab e (attenuation, dispersion, WDM, EDFA, OTDR, BER, eye pattern).'
    },
    {
      id: 'lab-tool-microwind', tool: 'Microwind 3.1',
      kw: ['microwind', 'cmos', 'layout', 'vlsi', 'lab'], syn: ['vlsi layout software', 'microwind 3.1'],
      blk: ['optisystem', 'oracle', 'matlab'],
      en: 'Microwind 3.1 (chip/gate layout design) is listed in the VLSI & Verilog HDL Laboratory.',
      bn: 'Microwind 3.1 (gate/chip layout design) VLSI & Verilog HDL Laboratory te listed ache.'
    },
    {
      id: 'lab-tool-fpga-modelsim-xilinx', tool: 'ModelSim, Xilinx, Quartus II, and Altera DE1 FPGA',
      kw: ['modelsim', 'xilinx', 'quartus', 'altera', 'de1', 'fpga'], syn: ['cyclone ii', 'verilog software'],
      blk: ['optisystem', 'oracle', 'codeblocks'],
      en: 'ModelSim 6.5b, Xilinx synthesizer, Quartus II Simulator, and Altera Cyclone II DE1 FPGA boards are listed in the VLSI & Verilog HDL Laboratory (ModelSim SE is also listed in the Software Engineering Lab).',
      bn: 'ModelSim 6.5b, Xilinx synthesizer, Quartus II Simulator, ar Altera Cyclone II DE1 FPGA board VLSI & Verilog HDL Laboratory te listed ache (Software Engineering Lab eo ModelSim SE listed ache).'
    },
    {
      id: 'lab-tool-oracle-erwin', tool: 'Oracle 11g and ERWin',
      kw: ['oracle', '11g', 'erwin', 'lab'], syn: ['oracle database lab', 'er modeling lab'],
      blk: ['optisystem', 'microwind', 'matlab'],
      en: 'Oracle 11g Database and ERWin are listed in the Database & Information System Lab (ERWin and Oracle are also listed in the Internet & Web Programming Lab; Oracle in Software Engineering Lab).',
      bn: 'Oracle 11g Database ar ERWin listed ache Database & Information System Lab e (Web Programming Lab eo ERWin o Oracle ache; Software Engineering Lab e Oracle).'
    },
    {
      id: 'lab-tool-mysql-workbench', tool: 'MySQL and MySQL Workbench',
      kw: ['mysql', 'workbench', 'sql', 'lab'], syn: ['sql server lab', 'sqlite lab'],
      blk: ['optisystem', 'microwind', 'plc'],
      en: 'MySQL and MySQL Workbench are listed in the Database & Information System Lab and the Internet & Web Programming Lab (MySQL/SQL Server/SQLite are also listed in Software Engineering Lab).',
      bn: 'MySQL o MySQL Workbench Database Lab ar Web Programming Lab e listed ache (Software Engineering Lab eo MySQL, SQL Server, SQLite ache).'
    },
    {
      id: 'lab-tool-codeblocks', tool: 'Code::Blocks IDE',
      kw: ['codeblocks', 'code', 'blocks', 'c', 'ide', 'lab'], syn: ['c programming lab software'],
      blk: ['optisystem', 'oracle', 'microwind'],
      en: 'Code::Blocks IDE (for C programming, compiling, and breakpoint debugging) is listed in the 8 general Computer Labs and in the Software Engineering Lab.',
      bn: 'Code::Blocks IDE (C programming er jonno) 8 ti general Computer Lab ebong Software Engineering Lab e listed ache.'
    },
    {
      id: 'lab-tool-xampp-wamp-git', tool: 'XAMPP, WAMP, and Git',
      kw: ['xampp', 'wamp', 'git', 'html5', 'filezilla', 'lab'], syn: ['web server lab', 'github lab'],
      blk: ['optisystem', 'microwind', 'plc'],
      en: 'XAMPP, WAMP, IIS7, Git (GitHub/Bitbucket), FileZilla, Brackets, Dreamweaver, and NetBeans are listed in the Internet & Web Programming Lab (XAMPP & WAMP also appear in Software Engineering Lab).',
      bn: 'XAMPP, WAMP, IIS7, Git, FileZilla, Brackets, Dreamweaver, NetBeans listed ache Internet & Web Programming Lab e (Software Engineering Lab eo XAMPP/WAMP ache).'
    },
    {
      id: 'lab-tool-altium-qt-ccs', tool: 'Altium 9.0, Qt Creator, Visual Studio, and TI CCS',
      kw: ['altium', 'qt', 'visual', 'studio', 'composer', 'autocad', 'rational'], syn: ['ti code composer', 'rational rose'],
      blk: ['optisystem', 'microwind', 'oracle'],
      en: 'The Software Engineering Lab lists Altium 9.0, AutoCAD, Rational Rose, Qt Creator, Visual Studio 2013, Office 2013 (Visio & Project), TI Code Composer Studio v5, Eclipse, and NetBeans.',
      bn: 'Software Engineering Lab e listed ache: Altium 9.0, AutoCAD, Rational Rose, Qt Creator, Visual Studio 2013, Office 2013 (Visio & Project), TI Code Composer Studio v5, Eclipse, ebong NetBeans.'
    }
  ];
  for (const tl of toolLookups) {
    entries.push(makeFactEntry({
      id: tl.id,
      topic: 'labs',
      shortSummary: `Where to find ${tl.tool}: ${tl.en.slice(0, 105)}`,
      variants: [
        `Which NSU ECE lab has ${tl.tool}?`,
        `Where can I use ${tl.tool} in NSU ECE labs?`,
        `Which lab lists ${tl.tool} in labs.json?`,
        `ECE lab software and equipment: ${tl.tool}`,
        `Is ${tl.tool} available in NSU ECE labs?`,
        `NSU ECE er kon lab e ${tl.tool} ache?`,
        `${tl.tool} kon lab e use kora hoy NSU te?`,
        `Kon lab e ${tl.tool} pawa jabe?`,
        `ECE labs e ${tl.tool} thake ki?`,
        `${tl.tool} kon lab e listed ache?`
      ],
      keywords: tl.kw,
      synonyms: tl.syn,
      blockerWords: tl.blk,
      sourceUrl: URLS.INFOS,
      sourceLabel: 'NSUEEE Infos — ECE Labs (labs.json)',
      statementEn: tl.en,
      statementBn: tl.bn,
      caveatEn: 'Software versions shown reflect the official ECE Laboratories directory (some legacy entries). Verify active versions with your Lab Instructor.',
      caveatBn: 'Software version gulo official ECE Laboratories directory onujayi (kichu purono entry). Current version Lab Instructor er kache check korun.',
      oldDocFlag: LAB_LEGACY_FLAG,
      followUps: ['List all ECE teaching laboratories']
    }));
  }

  // 5. 13 lab schedule / operational / legacy-room facts from 05-labs-extra.txt (NO banned lab-component-id-rule!)
  const extraLabFacts = [
    makeFactEntry({
      id: 'lab-slot-morning-block',
      topic: 'labs',
      shortSummary: 'EEE hardware lab Morning block (2025 sheets): 8:00 AM - 11:10 AM (3h 10m).',
      variants: [
        'What time is the morning hardware lab slot at NSU ECE?',
        'When does the 8 AM EEE hardware lab block end?',
        'Morning 3-hour-10-minute EEE lab timing',
        'NSU EEE morning lab session start and end time',
        'Is 8:00 AM to 11:10 AM a scheduled EEE lab block?',
        'Sokal er EEE hardware lab slot kokhon theke kokhon?',
        'Morning EEE lab 8:00 AM e shuru hoye kokhon sesh hoy?',
        'EEE morning lab timing ki 2025 sheet onujayi?',
        'Hardware lab morning block koto ghonta?',
        'Morning hardware lab somoy bolo NSU er'
      ],
      keywords: ['morning', 'hardware', 'lab', 'slot', '8:00', '11:10'],
      synonyms: ['morning lab block', '8am lab slot'],
      blockerWords: ['midday', 'afternoon', '11:20', '2:40'],
      sourceUrl: URLS.OFFERED_252,
      sourceLabel: 'NSU Offered Courses Sheet (2025)',
      statementEn: 'In 2025 NSU offered-courses schedules, the Morning 3-hour-10-minute EEE hardware lab block runs 8:00 AM - 11:10 AM.',
      statementBn: '2025 NSU offered-courses schedule onujayi Morning 3-hour-10-minute EEE hardware lab block chole 8:00 AM - 11:10 AM.',
      oldDocFlag: LAB_2025_FLAG,
      followUps: ['What is the midday EEE hardware lab slot?', 'What is the afternoon EEE hardware lab slot?']
    }),
    makeFactEntry({
      id: 'lab-slot-midday-block',
      topic: 'labs',
      shortSummary: 'EEE hardware lab Midday block (2025 sheets): 11:20 AM - 2:30 PM (3h 10m).',
      variants: [
        'What time is the midday hardware lab slot at NSU ECE?',
        'When does the 11:20 AM EEE hardware lab block end?',
        'Midday 3-hour-10-minute EEE lab timing',
        'NSU EEE midday lab session start and end time',
        'Is 11:20 AM to 2:30 PM a scheduled EEE lab block?',
        'Dupur er (midday) EEE hardware lab slot kokhon theke kokhon?',
        'Midday EEE lab 11:20 AM e shuru hoye kokhon sesh hoy?',
        'EEE midday lab timing ki 2025 sheet onujayi?',
        'Hardware lab midday block somoy bolo',
        '11:20 lab block kokhon sesh hoy?'
      ],
      keywords: ['midday', 'hardware', 'lab', 'slot', '11:20', '2:30'],
      synonyms: ['noon lab block', 'midday lab timing'],
      blockerWords: ['morning', 'afternoon', '8:00', '2:40'],
      sourceUrl: URLS.OFFERED_252,
      sourceLabel: 'NSU Offered Courses Sheet (2025)',
      statementEn: 'In 2025 NSU offered-courses schedules, the Midday 3-hour-10-minute EEE hardware lab block runs 11:20 AM - 2:30 PM.',
      statementBn: '2025 NSU offered-courses schedule onujayi Midday 3-hour-10-minute EEE hardware lab block chole 11:20 AM - 2:30 PM.',
      oldDocFlag: LAB_2025_FLAG,
      followUps: ['What is the morning EEE hardware lab slot?', 'What is the afternoon EEE hardware lab slot?']
    }),
    makeFactEntry({
      id: 'lab-slot-afternoon-block',
      topic: 'labs',
      shortSummary: 'EEE hardware lab Afternoon block (2025 sheets): 2:40 PM - 5:50 PM (3h 10m).',
      variants: [
        'What time is the afternoon hardware lab slot at NSU ECE?',
        'When does the 2:40 PM EEE hardware lab block end?',
        'Afternoon 3-hour-10-minute EEE lab timing',
        'NSU EEE afternoon lab session start and end time',
        'Is 2:40 PM to 5:50 PM a scheduled EEE lab block?',
        'Bikel er (afternoon) EEE hardware lab slot kokhon theke kokhon?',
        'Afternoon EEE lab 2:40 PM e shuru hoye kokhon sesh hoy?',
        'EEE afternoon lab timing ki 2025 sheet onujayi?',
        'Hardware lab afternoon block somoy bolo',
        '2:40 PM lab block kokhon sesh hoy?'
      ],
      keywords: ['afternoon', 'hardware', 'lab', 'slot', '2:40', '5:50'],
      synonyms: ['evening lab block', 'afternoon lab timing'],
      blockerWords: ['morning', 'midday', '8:00', '11:20'],
      sourceUrl: URLS.OFFERED_252,
      sourceLabel: 'NSU Offered Courses Sheet (2025)',
      statementEn: 'In 2025 NSU offered-courses schedules, the Afternoon 3-hour-10-minute EEE hardware lab block runs 2:40 PM - 5:50 PM.',
      statementBn: '2025 NSU offered-courses schedule onujayi Afternoon 3-hour-10-minute EEE hardware lab block chole 2:40 PM - 5:50 PM.',
      oldDocFlag: LAB_2025_FLAG,
      followUps: ['What is the morning EEE hardware lab slot?', 'What is the midday EEE hardware lab slot?']
    }),
    makeFactEntry({
      id: 'lab-days-six-days-week',
      topic: 'labs',
      shortSummary: 'Scheduled EEE hardware labs run across S, M, T, W, R, and A (Sun, Mon, Tue, Wed, Thu, Sat).',
      variants: [
        'Which days of the week do EEE hardware labs run at NSU?',
        'Are there EEE labs on Saturday (A) at NSU?',
        'What do S, M, T, W, R, A mean for lab schedules?',
        'Does NSU schedule hardware labs 6 days a week?',
        'Which days are excluded from EEE lab schedules?',
        'Soptaho er kon kon din EEE hardware lab hoy NSU te?',
        'Shonibar (A) te ki EEE lab thake NSU te?',
        'Lab schedule e S M T W R A mane ki?',
        'Friday te ki EEE hardware lab chole?',
        'Hardware lab week e koydin scheduled thake?'
      ],
      keywords: ['days', 'hardware', 'labs', 'saturday', 's', 'm', 't', 'w', 'r', 'a'],
      synonyms: ['lab days week', 'saturday lab'],
      blockerWords: ['st mw ra meaning', 'morning', 'midday', 'afternoon'],
      sourceUrl: URLS.OFFERED_252,
      sourceLabel: 'NSU Offered Courses Sheet (2025)',
      statementEn: 'In 2025 offered-courses sheets, scheduled EEE hardware labs run across S (Sun), M (Mon), T (Tue), W (Wed), R (Thu), and A (Sat).',
      statementBn: '2025 offered-courses sheet onujayi scheduled EEE hardware lab chole S (Sun), M (Mon), T (Tue), W (Wed), R (Thu), ebong A (Sat) bar e.',
      oldDocFlag: LAB_2025_FLAG,
      followUps: ['What are the 3 hardware lab time blocks?']
    }),
    makeFactEntry({
      id: 'lab-ece-facilities-overview-date',
      topic: 'labs',
      shortSummary: 'Official ece-teaching-lab-facilities/ overview page was last updated 29 January 2025 (overview only).',
      variants: [
        'When was the NSU ECE teaching lab facilities page last updated?',
        'Does the ECE teaching lab facilities page give room numbers and hours?',
        'What does the January 2025 ECE teaching lab overview page include?',
        'Is ece-teaching-lab-facilities just an overview without lab rules?',
        'Last update date of ECE teaching lab facilities webpage',
        'ECE teaching lab facilities page kobe last update hoyeche?',
        'January 2025 er lab facilities page e ki room ar hours ache?',
        'ECE lab facilities overview page ki shudhu summary dey?',
        'Teaching lab facilities page er update date ki?',
        'Lab facilities overview webpage somporke bolo'
      ],
      keywords: ['facilities', 'overview', '2025', 'january', 'updated'],
      synonyms: ['teaching lab facilities date', 'jan 29 2025 lab'],
      blockerWords: ['windows 7', 'safety manual', 'open access'],
      sourceUrl: URLS.ECE_RESEARCH_LABS,
      sourceLabel: 'ECE Teaching Lab Facilities Overview (29 Jan 2025)',
      statementEn: 'The official ECE teaching lab facilities page (ece-teaching-lab-facilities/, updated 29 January 2025) provides only an overview of lab facilities and does not publish room numbers, open hours, safety rules, or report policies.',
      statementBn: 'Official ECE teaching lab facilities page (29 January 2025 e updated) shudhu ekta overview dey; ete room number, open hours, safety rule ba report policy nei.',
      oldDocFlag: 'ECE teaching lab facilities page (updated 29 January 2025)',
      followUps: ['List all ECE teaching laboratories']
    }),
    makeFactEntry({
      id: 'lab-design-90min-times',
      topic: 'labs',
      shortSummary: 'EEE 154, 299, 499A, 499B single 90-min slots (2025 sheets): 8:00-9:30, 9:40-11:10, 11:20-12:50, 1:00-2:30, 2:40-4:10.',
      variants: [
        'What are the 90-minute time slots for EEE 154, 299, 499A, and 499B?',
        'When are single 90-minute design and drawing labs scheduled?',
        'Weekly slot times for junior and senior design projects in 2025',
        'Schedule times for EEE 154 and EEE 299 labs',
        'Single 90-minute slot options for EEE 499A/B',
        'EEE 154, 299, 499A ar 499B er 90-minute slot timing gulo ki?',
        'Design ar drawing lab gulor weekly time slot ki?',
        'EEE 499A/B er 90-min class kokhon kokhon hoy?',
        'Single 90-minute lab slot list dao 2025 sheet onujayi',
        'EEE 154 er weekly time block koto?'
      ],
      keywords: ['90', 'minute', 'design', 'slots', '154', '299', '499a', '499b'],
      synonyms: ['design lab times', 'drawing lab slots'],
      blockerWords: ['hardware lab', '3h10m', 'cse 115l'],
      sourceUrl: URLS.OFFERED_252,
      sourceLabel: 'NSU Offered Courses Sheet (2025)',
      statementEn: 'In 2025 offered-courses sheets, EEE 154, EEE 299, EEE 499A, and EEE 499B run in single 90-minute weekly slots: 08:00-09:30 AM, 09:40-11:10 AM, 11:20 AM-12:50 PM, 01:00-02:30 PM, or 02:40-04:10 PM.',
      statementBn: '2025 offered-courses sheet onujayi EEE 154, EEE 299, EEE 499A, ebong EEE 499B soptaho e 1 ti 90-minute slot e chole: 08:00-09:30 AM, 09:40-11:10 AM, 11:20 AM-12:50 PM, 01:00-02:30 PM, ba 02:40-04:10 PM.',
      oldDocFlag: LAB_2025_FLAG,
      followUps: ['Which LIB rooms were used for EEE 154 and design courses in 2025?']
    }),
    makeNotAvailableEntry({
      id: 'lab-master-room-directory-na',
      topic: 'labs',
      shortSummary: 'NSU/ECE does not publish a static room-to-lab-name directory online; check RDS for current room.',
      variants: [
        'Is there an official static room-to-lab-name directory for NSU ECE?',
        'Does ECE publish a complete map of which lab name is in each SAC room?',
        'Where is the master ECE lab room directory PDF?',
        'Official permanent room list for all ECE labs',
        'Why do ECE lab room numbers change every semester?',
        'NSU ECE er permanent room-to-lab directory ache ki online e?',
        'Kon SAC room e kon lab er naam ta official list ache ki?',
        'Master lab room directory PDF kothay pabo?',
        'Lab room list online e static bhabe publish kora hoy ki?',
        'ECE lab room directory link dao'
      ],
      keywords: ['master', 'room', 'directory', 'static', 'lab name'],
      synonyms: ['permanent lab room list', 'room to lab map'],
      blockerWords: ['sac 501', 'sac 504', 'sac 506', 'sac 508', 'lib 602'],
      sourceUrl: URLS.ECE_LUTFE,
      sourceLabel: 'Official ECE Pages & 2024-2025 Offered Courses Lists',
      whatEn: 'a static master room-to-lab-name directory (room assignments come only from semesterly offered-courses sheets and vary by section)',
      whatBn: 'kono static master room-to-lab-name directory (room assignment shudhu semester onujayi offered-courses sheet e change hoy)',
      officeEn: 'RDS or the ECE Department Office (SAC 9th Floor)',
      officeBn: 'RDS ba ECE Department Office (SAC 9th Floor)',
      contactEmail: 'ece@northsouth.edu',
      followUps: ['Which courses used SAC 501 in 2025?']
    }),
    makeFactEntry({
      id: 'lab-sample-weightage-20pct',
      topic: 'labs',
      shortSummary: 'Illustrative only (2023 ECE orientation): sample grading scheme listed Lab Performance at ~20%.',
      variants: [
        'How much weightage does Lab Performance usually carry in ECE courses?',
        'What percentage of a course grade is the lab component?',
        'Is lab performance 20% of the total grade in ECE?',
        'Typical lab grading weightage in NSU ECE courses',
        'Sample ECE course outline lab marks percentage',
        'NSU ECE course e lab performance er weightage koto percent?',
        'Course grade e lab marks ki sadharonoto 20% hoy?',
        'Lab marks distribution koto thake ECE course e?',
        'Sample orientation slide e lab weightage koto chilo?',
        'Lab er percentage koto thake total grade e?'
      ],
      keywords: ['lab', 'weightage', '20%', 'performance', 'marks'],
      synonyms: ['lab grade percentage', 'lab marks weight'],
      blockerWords: ['498r', 'plagiarism', 'similarity'],
      sourceUrl: URLS.ECE_EEE141L,
      sourceLabel: 'ECE Orientation Presentation (22 Jan 2023 — illustrative only)',
      statementEn: 'An older ECE orientation presentation (22 Jan 2023) showed Lab Performance at approximately 20% in an illustrative sample grading scheme. Actual lab weightage is decided per section in each course outline.',
      statementBn: 'Ekta purono ECE orientation slide (22 Jan 2023) e sample scheme hishebe Lab Performance pray 20% dekhano chilo. Asol weightage prottek course outline onujayi teacher thik koren.',
      oldDocFlag: 'UG_Orientation_ECE_Spring_2023.pdf (illustrative sample only, not universal policy)',
      followUps: ['What are the weekly lab report submission rules?']
    }),
    makeFactEntry({
      id: 'lab-capstone-similarity-rubric',
      topic: 'labs',
      shortSummary: 'Faculty-specific capstone rubric (not universal): <16% plagiarism similarity for 499A, <15% for 499B.',
      variants: [
        'What is the plagiarism similarity limit for 499A and 499B reports?',
        'Is there a Turnitin or similarity percentage threshold for capstone?',
        '16% vs 15% similarity limit for CSE/EEE 499A and 499B',
        'Capstone plagiarism percentage rule at NSU ECE',
        'Maximum allowed similarity score in 499B report',
        '499A ar 499B capstone report e plagiarism similarity limit koto?',
        'Capstone report e ki 16% ar 15% er niche similarity rakhte hoy?',
        'Turnitin similarity threshold koto EEE 499 er jonno?',
        '499A/B report plagiarism percentage niyom ki?',
        'Senior design similarity limit somporke bolo'
      ],
      keywords: ['similarity', 'plagiarism', '499a', '499b', '16%', '15%'],
      synonyms: ['turnitin limit 499', 'capstone similarity'],
      blockerWords: ['cheating penalty', 'lab performance', '498r'],
      sourceUrl: URLS.ECE_EEE499,
      sourceLabel: 'Individual ECE Faculty Capstone Evaluation Sheets (undated)',
      statementEn: 'Undated individual ECE faculty capstone rubrics specify <16% plagiarism similarity for 499A and <15% for 499B. This is verified only as a faculty-specific capstone rubric — NOT a universal lab policy.',
      statementBn: 'Ekjon ECE faculty er undated capstone rubric e 499A er jonno <16% ebong 499B er jonno <15% plagiarism similarity bola ache. Eta shudhu oi faculty-specific rubric — shob lab er universal rule na.',
      oldDocFlag: 'Undated individual faculty capstone evaluation PDFs (verify with your own supervisor)',
      followUps: ['Where can I download the 499 Capstone Final Report Template?']
    }),
    makeNotAvailableEntry({
      id: 'lab-manual-download-note',
      topic: 'labs',
      shortSummary: 'Public ECE lab course pages show a "Lab Manual Download" label with no extractable PDF text — get it from your Lab Instructor.',
      variants: [
        'Where can I download the official EEE 141L lab manual PDF?',
        'Are NSU ECE lab manuals publicly available online?',
        'Can NSUEEE give me the downloadable lab manual PDF?',
        'Why is the Lab Manual Download link missing text on ECE pages?',
        'Where to get experiment sheets for ECE labs',
        'EEE 141L ba onno lab er lab manual PDF kothay pabo?',
        'Lab manual ki ECE website theke download kora jay?',
        'NSU lab manual PDF online e ache ki?',
        'Experiment sheet ba lab manual kar kache pabo?',
        'Lab manual download somporke bolo'
      ],
      keywords: ['lab', 'manual', 'download', 'pdf'],
      synonyms: ['experiment manual', 'eee 141l manual'],
      blockerWords: ['499 report template', '498r template', 'cover page'],
      sourceUrl: URLS.ECE_EEE141L,
      sourceLabel: 'ECE Course Page (courses/eee-141l/)',
      whatEn: 'publicly extractable lab manual PDFs (course pages show a "Lab Manual Download" label without extractable text)',
      whatBn: 'publicly extractable lab manual PDF (course page e shudhu label dekhano ache)',
      officeEn: 'your section Lab Instructor (via Canvas or class distribution)',
      officeBn: 'apnar section er Lab Instructor (Canvas ba class e)',
      followUps: ['How do I log in to NSU Canvas LMS?']
    }),
    makeFactEntry({
      id: 'lab-canvas-submission-portal',
      topic: 'labs',
      shortSummary: 'Official Canvas LMS login instructions and assignment submission guides are posted on northsouth.edu/canvas/.',
      variants: [
        'Where can I find Canvas assignment submission guides for NSU labs?',
        'How do students submit lab assignments on NSU Canvas?',
        'Official NSU Canvas guide for student submissions',
        'Where is the NSU Canvas help and submission page?',
        'Lab report upload guide on NSU Canvas LMS',
        'NSU Canvas e assignment ba lab report submit korar guide kothay?',
        'Canvas submission guide link dao NSU er',
        'Lab report Canvas e upload korar official guide ache ki?',
        'NSU Canvas student submission instructions kothay pabo?',
        'Canvas LMS submission guide somporke bolo'
      ],
      keywords: ['canvas', 'submission', 'guide', 'assignment', 'upload'],
      synonyms: ['submit lab report canvas', 'canvas guide'],
      blockerWords: ['helpdesk ext', 'login google', 'virtual help desk'],
      sourceUrl: URLS.CANVAS,
      sourceLabel: 'NSU Canvas LMS Portal',
      statementEn: 'Official Canvas LMS login instructions and student assignment submission guides are hosted at https://www.northsouth.edu/canvas/. Actual lab report deadlines and formatting are set per section by the Lab Instructor.',
      statementBn: 'Official Canvas LMS login instructions ebong student assignment submission guide pawa jabe https://www.northsouth.edu/canvas/ e. Exact lab report deadline ar format apnar Lab Instructor thik koren.',
      followUps: ['What is the Canvas Google login link?']
    }),
    makeFactEntry({
      id: 'lab-room-lib-606-607-legacy-424l',
      topic: 'labs',
      shortSummary: 'Historical Fall 2021 room note: EEE 424L / ETE 424L used LIB 606 and LIB 607.',
      variants: [
        'Which room was used for EEE 424L / ETE 424L historically?',
        'Where was Mobile and Wireless Communication Lab (424L) held in Fall 2021?',
        'Historical lab room for EEE 424L at NSU',
        'Was EEE 424L in LIB 606 or LIB 607?',
        'Fall 2021 room assignment for ETE 424L',
        'EEE 424L ba ETE 424L age kon room e hoto?',
        'Fall 2021 e EEE 424L kon LIB room e chilo?',
        'Mobile and Wireless lab 424L er room ki?',
        'LIB 606 ar 607 e ki age EEE 424L hoto?',
        '424L room assignment somporke bolo'
      ],
      keywords: ['424l', 'ete 424l', 'lib 606', 'lib 607', '2021'],
      synonyms: ['eee424l room', 'wireless lab room'],
      blockerWords: ['eee 424 prereq', 'eee 154', 'eee 342l'],
      sourceUrl: URLS.ECE_LUTFE,
      sourceLabel: 'Official ECE Notice Archive (Fall 2021)',
      statementEn: 'In Fall 2021 records, EEE 424L / ETE 424L used rooms LIB 606 and LIB 607. Current semester offering and room assignments should be confirmed on RDS.',
      statementBn: 'Fall 2021 er record onujayi EEE 424L / ETE 424L use korechilo LIB 606 ebong LIB 607. Bortoman offering ar room RDS e check korun.',
      oldDocFlag: 'Fall 2021 ECE room record (verify current offering/room on RDS)',
      followUps: ['What are the details for EEE 424?']
    }),
    makeFactEntry({
      id: 'lab-directory-legacy-caveat',
      topic: 'labs',
      shortSummary: 'Official ECE Laboratories page (Copyright 2026) retains legacy PC/OS specs (Win 7, 4 GB RAM, Oracle 11g) and omits hours/safety.',
      variants: [
        'Are the specs on the official ECE Laboratories webpage up to date?',
        'Why does ece.northsouth.edu/resources/laboratories/ list Windows 7 and 4 GB RAM?',
        'Does the ECE labs directory webpage list operating hours and safety rules?',
        'How reliable are the old specs on the ECE lab facilities page?',
        'ECE teaching labs page outdated software caveat',
        'Official ECE Labs page er PC spec (Windows 7, 4GB RAM) ki ekhono updated?',
        'ECE lab directory page e keno purono software spec dekhay?',
        'Official lab page e ki operating hours ar safety rule deya ache?',
        'ECE laboratories webpage er limitation ki?',
        'Purono Windows 7 lab spec niye note ki?'
      ],
      keywords: ['windows', '7', 'legacy', 'specs', 'laboratories', 'page'],
      synonyms: ['outdated lab specs', '4 gb ram lab'],
      blockerWords: ['open access hours', 'safety manual'],
      sourceUrl: URLS.ECE_RESEARCH_LABS,
      sourceLabel: 'Official ECE Laboratories Page',
      statementEn: 'The official ECE Laboratories page (Copyright 2026) lists named teaching labs and course focus areas, but retains legacy specs (e.g., Windows 7, 4 GB RAM, Oracle 11g) and omits room numbers, operating hours, safety rules, and submission rules.',
      statementBn: 'Official ECE Laboratories page (Copyright 2026) e teaching lab gulor naam o focus deya ache, kintu purono spec (jemon Windows 7, 4 GB RAM, Oracle 11g) royeche ebong room number, open hours, safety ba submission rule nei.',
      oldDocFlag: LAB_LEGACY_FLAG,
      followUps: ['List all ECE teaching laboratories']
    })
  ];

  return [...entries, ...extraLabFacts];
}

// =====================================================================
// BATCH 04-D: GRADING SCALE, UNCOVERED POLICIES, SITE GUIDE, LINKS, ACRONYMS
// =====================================================================
function buildGradesPoliciesSiteBatch() {
  const entries = [];

  // 1. 11 individual letter grades + I + W = 13 entries
  const gradeNames = {
    'A': 'a-grade',
    'A-': 'a-minus',
    'B+': 'b-plus',
    'B': 'b-plain',
    'B-': 'b-minus',
    'C+': 'c-plus',
    'C': 'c-plain',
    'C-': 'c-minus',
    'D+': 'd-plus',
    'D': 'd-plain',
    'F': 'f-fail'
  };
  for (const row of gp.scale) {
    const slug = gradeNames[row.grade];
    const g = row.grade;
    const pts = row.points.toFixed(2);
    const otherGrades = gp.scale
      .map((r) => r.grade.toLowerCase())
      .filter((og) => og !== g.toLowerCase());

    entries.push(makeFactEntry({
      id: `grade-scale-${slug}`,
      topic: 'grades_retake',
      shortSummary: `NSU grade ${g}: ${row.range} marks = ${pts} GPA points.`,
      variants: [
        `What is the mark range and GPA point for grade ${g} at NSU?`,
        `How many marks do you need for ${g} grade at NSU?`,
        `How many GPA points is an ${g} grade worth at NSU?`,
        `NSU grading scale percentage for ${g}`,
        `Grade ${g} points and marks NSU`,
        `NSU te ${g} grade pete koto marks lagbe?`,
        `${g} grade er GPA point koto NSU te?`,
        `Grading scale e ${g} er range koto percent?`,
        `Koto number pele ${g} grade ashe NSU te?`,
        `NSU te ${g} grade somporke bolo`
      ],
      keywords: [g.toLowerCase(), 'grade', 'points', 'marks', 'scale'],
      synonyms: [`${g.toLowerCase()} gpa`, `${g.toLowerCase()} range`, `${g.toLowerCase()} marks`],
      blockerWords: ['retake', 'improve', 'koybar', 'repeat', 'table', ...otherGrades.filter((og) => og.length > 1 || og === 'f')],
      sourceUrl: URLS.GRADING_INFO,
      sourceLabel: 'NSU Grading Chart (grading-policy.json)',
      statementEn: `On the NSU grading scale, grade ${g} corresponds to ${row.range} marks and carries ${pts} GPA points.`,
      statementBn: `NSU grading scale onujayi ${g} grade er marks range holo ${row.range} ebong er GPA point ${pts}.`,
      followUps: ['What is the full NSU grading scale table?', 'Which grades are excluded from GPA calculation?']
    }));
  }

  entries.push(makeFactEntry({
    id: 'grade-scale-i-incomplete',
    topic: 'grades_retake',
    shortSummary: 'Grade I (Incomplete): 0.00 points and excluded from GPA/CGPA computation.',
    variants: [
      'How does an I (Incomplete) grade affect NSU GPA and CGPA?',
      'How many points is an Incomplete (I) grade worth at NSU?',
      'Is an I grade counted in NSU CGPA calculation?',
      'What does grade I stand for on an NSU transcript?',
      'I grade GPA weight North South University',
      'NSU te I (Incomplete) grade ki CGPA te count hoy?',
      'I grade er GPA point koto NSU te?',
      'Incomplete grade pele ki CGPA kome jay?',
      'Transcript e I grade mane ki NSU te?',
      'I grade GPA calculation somporke bolo'
    ],
    keywords: ['i', 'incomplete', 'grade', 'gpa', 'cgpa', 'excluded'],
    synonyms: ['incomplete grade gpa', 'i grade points'],
    blockerWords: ['deadline', 'turn to f', '1-month', 'convocation', 'degree app', 'w grade'],
    sourceUrl: URLS.GRADING_INFO,
    sourceLabel: 'NSU Grading Chart (grading-policy.json)',
    statementEn: 'On the official NSU grading chart, I (Incomplete) carries 0.0 points and is EXCLUDED from GPA/CGPA computation.',
    statementBn: 'Official NSU grading chart onujayi I (Incomplete) grade er point 0.0 ebong eta GPA/CGPA calculation theke bad (excluded) thake.',
    followUps: ['How does a W (Withdrawal) grade affect GPA?', 'Is the general I grade clearance deadline verified here?']
  }));

  entries.push(makeFactEntry({
    id: 'grade-scale-w-withdrawal',
    topic: 'grades_retake',
    shortSummary: 'Grade W (Withdrawal): 0.00 points and excluded from GPA/CGPA computation.',
    variants: [
      'How does a W (Withdrawal) grade affect NSU GPA and CGPA?',
      'How many points is a W grade worth at NSU?',
      'Does a W grade hurt your CGPA at North South University?',
      'Is a Withdrawal (W) grade counted in CGPA calculation?',
      'W grade GPA weight NSU',
      'NSU te W (Withdrawal) grade ki CGPA te count hoy?',
      'W grade er GPA point koto NSU te?',
      'W grade pele ki CGPA kome jay?',
      'Withdrawal grade GPA te affect kore ki?',
      'W grade GPA calculation somporke bolo'
    ],
    keywords: ['w', 'withdrawal', 'grade', 'gpa', 'cgpa', 'excluded'],
    synonyms: ['w grade affect cgpa', 'withdrawal points'],
    blockerWords: ['drop deadline', 'week 3', 'week 6', 'week 12', 'i grade'],
    sourceUrl: URLS.GRADING_INFO,
    sourceLabel: 'NSU Grading Chart (grading-policy.json)',
    statementEn: 'On the official NSU grading chart, W (Withdrawal) carries 0.0 points and is EXCLUDED from GPA/CGPA computation.',
    statementBn: 'Official NSU grading chart onujayi W (Withdrawal) grade er point 0.0 ebong eta GPA/CGPA calculation theke bad (excluded) thake.',
    followUps: ['When does a dropped course show W on the transcript?']
  }));

  // 2. 6 uncovered grading-policy.json FAQ policies
  const policyFaqs = [
    {
      id: 'pol-add-course-window',
      kw: ['add', 'course', 'week', '1', '2', 'advisor', 'instructor'],
      syn: ['add deadline', 'late course add'],
      blk: ['drop', 'withdraw', 'refund'],
      short: 'Adding a course: Week 1 with advisor OK (if space); Week 2 also needs instructor OK; no adding after.',
      vars: [
        'Until when can I add a course at NSU?',
        'Can I add a course in Week 2 at NSU?',
        'Whose permission is needed to add a course during Week 1 and Week 2?',
        'NSU course add deadline rule',
        'Is adding courses allowed after Week 2 at NSU?',
        'NSU te koy soptaho porjonto course add kora jay?',
        'Week 1 ar Week 2 te course add korte kar OK lagbe?',
        'Week 2 er por ki course add kora jay NSU te?',
        'Course add korar niyom ki NSU te?',
        'Late course add deadline kobe?'
      ],
      en: 'Course adding rule (NSU grading-policy.json): Week 1 with your advisor approval, if there is space. Week 2 also needs the instructor approval. After Week 2, no adding.',
      bn: 'Course add korar niyom: Seat thakle Week 1 e advisor er OK niye add kora jay. Week 2 te instructor er OK o lagbe. Erpor ar course add kora jay na.'
    },
    {
      id: 'pol-drop-missing-classes',
      kw: ['missing', 'classes', 'absent', '3', 'row', 'dropped'],
      syn: ['attendance drop', 'miss 3 classes', 'first 2 weeks absent'],
      blk: ['proxy', 'self drop', 'refund', 'w grade'],
      short: 'Missing 3 classes in a row or skipping the first 2 weeks without notice can get you dropped.',
      vars: [
        'Can I be dropped for missing classes at NSU?',
        'How many consecutive missed classes can get you dropped at NSU?',
        'What happens if you miss the first 2 weeks of class without telling the instructor?',
        'NSU consecutive absence drop policy',
        'Will an instructor drop me for skipping 3 classes in a row?',
        'Tana class miss korle ki NSU te course drop kore dey?',
        'Koyta class ektana miss korle drop hote pare?',
        'Prothom 2 soptaho class na korle ki hoy NSU te?',
        'Attendance na thakle ki dropped hoye jay?',
        'Missing classes drop rule bolo NSU er'
      ],
      en: 'Yes. Missing 3 classes in a row can get you dropped. So can never coming in the first 2 weeks without telling the instructor.',
      bn: 'Hyan. Ektana 3 ti class miss korle apnake drop kora hote pare. Prothom 2 soptaho instructor ke na janiye ekbaro na eleo drop hote pare.'
    },
    {
      id: 'pol-stop-attending-f-grade',
      kw: ['stop', 'going', 'classes', 'quit', 'f', 'withdraw'],
      syn: ['ghost class', 'leave term properly', 'semester withdrawal'],
      blk: ['retake', 'probation', 'refund'],
      short: 'Stopping classes without withdrawing gives F in every course; withdraw via Registrar by week 6 (12 sem).',
      vars: [
        'What if I just stop going to classes at NSU?',
        'How do I withdraw from an entire term properly at NSU?',
        'Do you get F in every course if you stop attending without dropping?',
        'Semester withdrawal deadline through Registrar Office at NSU',
        'Penalty for ghosting classes instead of officially withdrawing',
        'Class e jawa bondho kore dile ki hoy NSU te?',
        'Properly ekta term withdraw korbo kivabe?',
        'Na janiye class chere dile ki shob course e F ashe?',
        'Registrar Office diye semester withdraw er deadline ki?',
        'Just class quit korar consequence ki NSU te?'
      ],
      en: 'If you just stop going to classes, you get an F in every course. To leave a term properly, withdraw through the Registrar Office by week 6 (week 12 in the semester system).',
      bn: 'Shudhu class e jawa bondho kore dile shob course e F ashbe. Shothik bhabe term chere dite chaile week 6 (semester system e week 12) er moddhe Registrar Office er maddhome withdraw korun.'
    },
    {
      id: 'pol-full-time-credit-load',
      kw: ['full', 'time', 'credits', '12', '15', 'trimester'],
      syn: ['fulltime status', 'minimum full time'],
      blk: ['overload', 'max credit', '14 credits', 'waiver annual'],
      short: 'Full-time load at NSU: at least 12 credits per trimester, or 15 credits per semester.',
      vars: [
        'How many credits is full-time at NSU?',
        'Minimum credit load to be a full-time student in NSU trimester',
        'Full-time credits per trimester vs semester at NSU',
        'Is 12 credits considered full-time in BS-EEE?',
        'NSU full-time enrollment credit definition',
        'NSU te full-time student hote koy credit lagbe?',
        'Trimester e koto credit nile full-time dhora hoy?',
        '12 credit ki full-time BS-EEE te?',
        'Semester system e full-time credit koto?',
        'Full-time credit load rule ki NSU te?'
      ],
      en: 'Full-time enrollment at NSU is at least 12 credits per trimester, or 15 credits per semester.',
      bn: 'NSU te full-time enrollment holo trimester e kompokhe 12 credit, ba semester system e 15 credit.'
    },
    {
      id: 'pol-probation-graduate-threshold',
      kw: ['graduate', 'probation', '2.75', '2.70', 'emba', 'cgpa'],
      syn: ['grad probation cgpa', 'masters probation'],
      blk: ['undergrad', '2.00', 'woff'],
      short: 'Graduate probation CGPA: below 2.75 (below 2.70 for EMBA).',
      vars: [
        'What CGPA puts a graduate student on probation at NSU?',
        'What is the academic probation threshold for EMBA at NSU?',
        'Graduate vs EMBA probation CGPA at North South University',
        'Is masters probation below 2.75 CGPA at NSU?',
        'NSU MS / graduate probation CGPA rule',
        'Graduate / Masters student der probation CGPA koto NSU te?',
        'EMBA er jonno probation threshold koto?',
        '2.75 er niche gele ki grad student probation e pore?',
        'MS program e probation rule ki NSU te?',
        'Grad probation CGPA bolo NSU er'
      ],
      en: 'For graduate programs at NSU, academic probation starts below CGPA 2.75 (below 2.70 for EMBA).',
      bn: 'NSU er graduate program gulote CGPA 2.75 er niche gele probation hoy (EMBA er jonno 2.70 er niche).'
    },
    {
      id: 'pol-100-level-registration-lock',
      kw: ['100', 'level', 'locked', '3rd', 'term', 'twice'],
      syn: ['higher courses locked', 'failed 100 level twice'],
      blk: ['english hold', 'eng 105', '4th term', '5th semester'],
      short: 'Required 100-level courses must pass by 3rd term; failing one twice locks everything except English.',
      vars: [
        'Why are my higher courses locked after failing a 100-level course twice?',
        'By which term must I pass required 100-level courses at NSU?',
        'What happens if I fail a required 100-level course two times?',
        '100-level registration lock rule at NSU',
        'Why can I only register for English courses at NSU?',
        'Required 100-level course kon term er moddhe pass korte hoy?',
        'Ekta 100-level course duibar fail korle ki shob course lock hoy?',
        'Higher course register korte parchi na keno 100-level baki thakle?',
        '100-level fail lock rule ta ki NSU er?',
        'Required 100-level course 2 bar fail korle registration lock hoy kokhon?'
      ],
      en: 'Pass your required 100-level courses by your 3rd term, or other courses stay locked. Failing a required 100-level course twice locks everything except English until you pass it. (Note: for BS-EEE English hold deadline conflict, ask specifically about the English hold deadline.)',
      bn: 'Apnar required 100-level course gulo 3rd term er moddhe pass korte hoy, na hole onno course lock thake. Kono required 100-level course 2 bar fail korle pass na kora porjonto English chara shob lock hoye jay.'
    }
  ];
  for (const pf of policyFaqs) {
    entries.push(makeFactEntry({
      id: pf.id,
      topic: 'grades_retake',
      shortSummary: pf.short,
      variants: pf.vars,
      keywords: pf.kw,
      synonyms: pf.syn,
      blockerWords: pf.blk,
      sourceUrl: URLS.GRADING_POLICY,
      sourceLabel: 'NSU Academic Policies (grading-policy.json)',
      statementEn: pf.en,
      statementBn: pf.bn,
      followUps: ['What is the official NSU grading scale?', 'What CGPA puts an undergrad on probation?']
    }));
  }

  // 3. 2 grading summary lookups
  entries.push(makeFactEntry({
    id: 'grade-scale-minimum-passing',
    topic: 'grades_retake',
    shortSummary: 'Minimum passing grade at NSU is D (60 to 66 marks = 1.00 GPA point); below 60 is F (0.00).',
    variants: [
      'What is the minimum passing grade and mark at NSU?',
      'Do you need 60% to pass a course at NSU?',
      'What is the lowest passing letter grade at North South University?',
      'Passing marks threshold NSU grading scale',
      'Is D grade considered passing at NSU?',
      'NSU te pass korte minimum koto marks ar kon grade lagbe?',
      'Lowest passing grade ki D (60%) NSU te?',
      '60 er niche pele ki fail (F) hoy?',
      'Minimum pass mark koto NSU te?',
      'Passing grade rule bolo NSU er'
    ],
    keywords: ['minimum', 'passing', 'pass', 'grade', '60', 'd'],
    synonyms: ['lowest pass mark', 'pass threshold nsu'],
    blockerWords: ['graduation cgpa', 'probation', 'retake'],
    sourceUrl: URLS.GRADING_INFO,
    sourceLabel: 'NSU Grading Chart (grading-policy.json)',
    statementEn: 'The minimum passing grade at NSU is D (60 to 66 marks, 1.00 GPA point). Any score below 60 is F (0.00 GPA points).',
    statementBn: 'NSU te minimum passing grade holo D (60 theke 66 marks, 1.00 GPA point). 60 er niche pele F (0.00 GPA point).',
    followUps: ['What is the full NSU grading scale table?']
  }));

  entries.push(makeFactEntry({
    id: 'grade-scale-non-credit-excluded',
    topic: 'grades_retake',
    shortSummary: 'Non-credit grades excluded from GPA/CGPA: I (Incomplete) and W (Withdrawal).',
    variants: [
      'Which grades are excluded from NSU GPA and CGPA calculation?',
      'What are the non-credit grades on the NSU grading chart?',
      'List grades that carry 0.0 points and do not affect CGPA at NSU',
      'Which letter grades are ignored in GPA computation at NSU?',
      'Excluded grades I and W NSU',
      'NSU te kon kon grade GPA/CGPA calculation theke bad thake?',
      'Non-credit grade gulo ki ki NSU grading chart e?',
      'Kon grade er point 0.0 kintu CGPA te affect kore na?',
      'GPA te count hoy na kon kon grade?',
      'I ar W grade er common rule ki?'
    ],
    keywords: ['excluded', 'non-credit', 'grades', 'gpa', 'cgpa', 'i', 'w'],
    synonyms: ['ignored grades gpa', 'grades not in cgpa'],
    blockerWords: ['f grade', 'retake', 'drop deadline'],
    sourceUrl: URLS.GRADING_INFO,
    sourceLabel: 'NSU Grading Chart (grading-policy.json)',
    statementEn: 'Two grades are marked as non-credit and excluded from GPA/CGPA computation on the NSU grading chart: I (Incomplete) and W (Withdrawal), both listed with 0.0 points. (By contrast, F is 0.0 points and DOES count in CGPA until replaced.)',
    statementBn: 'NSU grading chart onujayi 2 ti grade non-credit ebong GPA/CGPA calculation theke bad thake: I (Incomplete) ebong W (Withdrawal), duitai 0.0 point. (Kintu F 0.0 holeo replace na howa porjonto CGPA te count hoy.)',
    followUps: ['What is the full NSU grading scale table?']
  }));

  // 4. 17 NSUEEE site pages, free tools & forms (from 01-site-guide.txt)
  const siteEntries = [
    {
      id: 'site-about-nsueee', url: URLS.NSUEEE,
      kw: ['about', 'nsueee', 'unofficial', 'free', 'ads'], syn: ['what is nsueee', 'nsueee official'],
      blk: ['who made you', 'who are you', 'tipoli'],
      short: 'NSUEEE is an unofficial, free, ad-free student resource portal for NSU BS-EEE students (not official NSU).',
      vars: [
        'Is nsueee.com an official North South University website?',
        'What is NSUEEE and who is it for?',
        'Does NSUEEE have ads, accounts, or fees?',
        'What timezone does nsueee.com use?',
        'Tell me about the NSUEEE website',
        'nsueee.com ki official NSU website?',
        'NSUEEE website ta ki ebong kader jonno?',
        'NSUEEE te ki ad, account ba kono taka lage?',
        'NSUEEE kon timezone follow kore?',
        'Ei website somporke bolo'
      ],
      en: 'NSUEEE (nsueee.com) is an unofficial, free, ad-free student resource portal for North South University (NSU) BS-EEE students. It is NOT an official NSU website, has no ads, no accounts, and no tracking cookies. Dates follow Asia/Dhaka (UTC+06:00).',
      bn: 'NSUEEE (nsueee.com) holo North South University (NSU) BS-EEE student der jonno ekta unofficial, free ebong ad-free student resource portal. Eta official NSU website na; kono ad, account ba tracking cookie nei. Shob date Asia/Dhaka (UTC+06:00) onujayi chole.'
    },
    {
      id: 'site-privacy-local-storage', url: URLS.NSUEEE,
      kw: ['privacy', 'localstorage', 'cookies', 'saved', 'data'], syn: ['does nsueee save grades', 'tracking cookies'],
      blk: ['chatbot privacy', 'student id', 'gemini'],
      short: 'NSUEEE has zero accounts/ads/tracking cookies; Course Map progress uses browser localStorage only; CGPA is never saved.',
      vars: [
        'Does nsueee.com save my grades or personal data?',
        'Does NSUEEE use tracking cookies or user accounts?',
        'Where is my Course Map completion progress stored?',
        'Is my CGPA calculator data saved anywhere on NSUEEE?',
        'Privacy policy of nsueee.com website',
        'nsueee.com ki amar grade ba personal data save kore?',
        'NSUEEE te ki tracking cookie ba login account ache?',
        'Course Map er progress kothay save thake?',
        'CGPA calculator er data ki save hoy?',
        'NSUEEE website er privacy rule ki?'
      ],
      en: 'NSUEEE has no user accounts, no ads, and no tracking cookies. The CGPA calculator runs purely in memory and never saves grades. Course Map progress is stored only inside your own browser (localStorage).',
      bn: 'NSUEEE te kono account, ad ba tracking cookie nei. CGPA calculator shudhu memory te chole ebong grade kothao save kore na. Course Map progress shudhu apnar browser er localStorage e save thake.'
    },
    {
      id: 'site-chatbot-privacy-note', url: URLS.NSUEEE,
      kw: ['chatbot', 'privacy', 'share', 'id', 'phone', 'password'], syn: ['safe to share id', 'tipoli privacy'],
      blk: ['localstorage', 'cookies', 'cgpa saved'],
      short: 'Do not share student IDs, passwords, phone numbers, emails, or personal info in this chat.',
      vars: [
        'Should I share my student ID or password in this chat?',
        'What personal info should I avoid typing in TIPOLI?',
        'Can I paste my phone number or email into the chatbot?',
        'Why does TIPOLI warn against sharing personal information?',
        'Privacy rules for chatting with TIPOLI',
        'Ei chat e ki amar student ID ba password deya jabe?',
        'TIPOLI te kon kon personal tottho deya nishedh?',
        'Chatbot e ki phone number ba email share kora safe?',
        'TIPOLI te personal information na deyar warning keno?',
        'Chat privacy rule ki NSUEEE te?'
      ],
      en: 'Do not share your student ID, password, phone number, email address, or personal information in this chat. Ask questions in general terms; personal records can only be checked on RDS or with the right NSU office.',
      bn: 'Ei chat e apnar student ID, password, phone number, email ba kono personal tottho diben na. General bhabe proshno korun; personal record shudhu RDS ba official NSU office e check korte parben.'
    },
    {
      id: 'site-page-home', url: URLS.NSUEEE,
      kw: ['home', 'page', 'homepage', 'features'], syn: ['nsueee home', 'landing page'],
      blk: ['course map', 'calculator', 'events page', 'notices page'],
      short: 'NSUEEE Home (/): quick course search, 12-semester roadmap preview, FAQ chips, notices, events, and NSU links.',
      vars: [
        'What is on the NSUEEE home page?',
        'Where do I find quick course search on nsueee.com?',
        'Features available on the nsueee.com homepage',
        'What shortcuts are shown on NSUEEE Home?',
        'Overview of nsueee.com landing page',
        'NSUEEE er home page e ki ki ache?',
        'Quick course search kothay pabo nsueee.com e?',
        'Homepage e ki notice ar event dekhay?',
        'NSUEEE main page er feature gulo ki?',
        'Home page somporke bolo nsueee.com er'
      ],
      en: 'The NSUEEE Home page (/) includes quick course search, a 12-semester roadmap preview, quick academic FAQ chips, latest notices, recent chapter events, and official NSU links.',
      bn: 'NSUEEE Home page (/) e ache quick course search, 12-semester roadmap preview, quick academic FAQ chip, latest notice, chapter event, ebong official NSU link.'
    },
    {
      id: 'site-page-courses-map', url: URLS.COURSES,
      kw: ['course', 'map', 'page', 'flowchart', 'png', 'pdf'], syn: ['courses page', 'prerequisite flowchart'],
      blk: ['home page', 'core courses page', 'credits page'],
      short: 'Course Map (/courses): 12-semester BS-EEE flowchart, 98 entries (130 cr), completion tracker, drop-impact, PDF & PNG export.',
      vars: [
        'What features does the NSUEEE Course Map page (/courses) have?',
        'Can I export the BS-EEE flowchart as PDF or PNG on NSUEEE?',
        'Does NSUEEE have a drop-impact checker and completion tracker?',
        'Where is the interactive 12-semester BS-EEE prerequisite map?',
        'How to use nsueee.com/courses',
        'NSUEEE er Course Map (/courses) page e ki ki feature ache?',
        'Course flowchart ki PDF ba PNG te export kora jay?',
        'Completion tracker ar drop-impact checker kothay pabo?',
        'Interactive 12-semester map kon page e ache?',
        'Course Map page somporke bolo nsueee.com er'
      ],
      en: 'Course Map (/courses): interactive 12-semester BS-EEE prerequisite flowchart covering 98 entries (130 credits counted once per choice group), browser-only completion tracker, drop-impact checker, trail browser, PDF print, and PNG export.',
      bn: 'Course Map (/courses): 98 ti entry er interactive 12-semester BS-EEE prerequisite flowchart (choice group ekbar count kore 130 credit), browser completion tracker, drop-impact checker, trail browser, PDF print ebong PNG export.'
    },
    {
      id: 'site-page-cgpa-calculator', url: URLS.NSUEEE,
      kw: ['cgpa', 'calculator', 'page', 'target', 'retake'], syn: ['gpa calculator nsueee', 'calculate cgpa'],
      blk: ['probation', 'grading scale', 'course map'],
      short: 'CGPA Calculator (/calculator): in-memory CGPA, semester GPA, retake, and target CGPA calculator (nothing saved).',
      vars: [
        'Does NSUEEE have a free CGPA calculator?',
        'What can the NSUEEE CGPA Calculator (/calculator) calculate?',
        'Can I calculate semester GPA and target CGPA on nsueee.com?',
        'Where is the NSU CGPA calculator page?',
        'Free online NSU target CGPA calculator',
        'NSUEEE te ki CGPA calculator ache?',
        '/calculator page e ki ki calculate kora jay?',
        'Target CGPA ar semester GPA calculate korbo kothay?',
        'NSU CGPA calculator er link ba path ki?',
        'CGPA calculator tool somporke bolo'
      ],
      en: 'CGPA Calculator (/calculator): free in-memory tool for cumulative CGPA, semester GPA, retake calculations, and target CGPA planning. Nothing is saved to disk or sent to any server.',
      bn: 'CGPA Calculator (/calculator): free in-memory tool, jekhane CGPA, semester GPA, retake ebong target CGPA calculate kora jay. Kono grade save hoy na.'
    },
    {
      id: 'site-page-events', url: URLS.EVENTS,
      kw: ['events', 'page', 'ics', 'poster', 'upcoming'], syn: ['events calendar nsueee', 'download ics'],
      blk: ['2027 acm events', '2027 ieee events', 'notices'],
      short: 'Events (/events): IEEE & ACM events sorted Upcoming / Ongoing / Past (Asia/Dhaka), poster viewer & .ics download.',
      vars: [
        'What does the NSUEEE Events page (/events) offer?',
        'Can I download .ics calendar files for chapter events on NSUEEE?',
        'How are events sorted on nsueee.com/events?',
        'Where can I view IEEE and ACM event posters on NSUEEE?',
        'NSUEEE events page features',
        'NSUEEE er Events (/events) page e ki ki ache?',
        'Event er .ics calendar file ki download kora jay?',
        'Events gulo Upcoming / Ongoing / Past kivabe sort hoy?',
        'IEEE ar ACM er event poster kothay dekhbo?',
        'Events page somporke bolo nsueee.com er'
      ],
      en: 'Events (/events): IEEE and ACM chapter events sorted Upcoming / Ongoing / Past using Asia/Dhaka time (+06:00), with a poster viewer (crop/full modal) and .ics calendar download.',
      bn: 'Events (/events): Asia/Dhaka (+06:00) somoy onujayi IEEE o ACM er event Upcoming / Ongoing / Past bhabe dekhano hoy, poster viewer ebong .ics calendar download soho.'
    },
    {
      id: 'site-page-notices', url: URLS.NSUEEE,
      kw: ['notices', 'page', 'circulars', 'advising'], syn: ['nsueee notices', 'official notices page'],
      blk: ['events page', 'infos page', 'fall 2026 final'],
      short: 'Notices (/notices): official NSU exam, grade submission, and advising notices linked to northsouth.edu.',
      vars: [
        'What is on the NSUEEE Notices page (/notices)?',
        'Where can I read archived and pinned NSU notices on nsueee.com?',
        'Do notices on NSUEEE link back to official northsouth.edu pages?',
        'NSUEEE notices page overview',
        'Where to check advising and exam notices on NSUEEE',
        'NSUEEE er Notices (/notices) page e ki ki pawa jay?',
        'NSU exam ar advising notice gulo nsueee.com er kon page e?',
        'Notices page ki official northsouth.edu link dey?',
        'Pinned notice kothay dekhbo NSUEEE te?',
        'Notices page somporke bolo'
      ],
      en: 'Notices (/notices): official NSU exam, grade submission, and advising notices linked directly to northsouth.edu sources.',
      bn: 'Notices (/notices): official NSU exam, grade submission, ebong advising notice gulo, ja sorasori northsouth.edu source er sathe link kora.'
    },
    {
      id: 'site-page-infos', url: URLS.INFOS,
      kw: ['infos', 'page', 'tabs', 'reference'], syn: ['nsueee infos', 'student reference page'],
      blk: ['notices page', 'events page', 'credits page'],
      short: 'Infos (/infos): tabbed reference for 14 ECE labs, NSU grading scale/policies, and 67 Code of Conduct rules.',
      vars: [
        'What is on the NSUEEE Infos page (/infos)?',
        'Which tabs are inside nsueee.com/infos?',
        'Where can I browse labs, grading scale, and conduct rules together?',
        'NSUEEE /infos reference page summary',
        'Student reference tabs on nsueee.com',
        'NSUEEE er Infos (/infos) page e ki ki tab ache?',
        'Lab, grading scale ar code of conduct ek sathe kon page e pabo?',
        'nsueee.com/infos page e ki ki tottho ache?',
        'Infos page er summary dao',
        'Student reference page somporke bolo'
      ],
      en: 'Infos (/infos): tabbed student reference covering 14 ECE labs, NSU grading scale and academic policies, and 67 searchable Code of Conduct rules.',
      bn: 'Infos (/infos): tabbed student reference jekhane 14 ti ECE lab, NSU grading scale o academic policy, ebong 67 ti searchable Code of Conduct rule ache.'
    },
    {
      id: 'site-page-credits', url: URLS.NSUEEE,
      kw: ['credits', 'page', 'breakdown', '130'], syn: ['nsueee credits page', 'graduation breakdown page'],
      blk: ['core courses page', 'electives page', 'total cost'],
      short: 'Credits Breakdown (/credits): 130-credit BS-EEE graduation breakdown by category and semester.',
      vars: [
        'What is on the NSUEEE Credits Breakdown page (/credits)?',
        'Where can I see BS-EEE credits broken down by category and semester?',
        'NSUEEE /credits page overview',
        'Link or path to the 130-credit breakdown on nsueee.com',
        'Graduation credit breakdown page on NSUEEE',
        'NSUEEE er Credits Breakdown (/credits) page e ki ache?',
        'Category ar semester onujayi 130 credit breakdown kothay dekhbo?',
        '/credits page somporke bolo',
        'BS-EEE credit distribution page konta?',
        'NSUEEE credits page ki dekhay?'
      ],
      en: 'Credits Breakdown (/credits): shows the 130-credit BS-EEE graduation breakdown organized by course category and semester.',
      bn: 'Credits Breakdown (/credits): course category ebong semester onujayi 130-credit BS-EEE graduation breakdown dekhay.'
    },
    {
      id: 'site-page-core-courses', url: URLS.NSUEEE,
      kw: ['core', 'courses', 'page', 'filterable'], syn: ['nsueee core courses', 'filter core courses'],
      blk: ['course map', 'electives page', 'credits page'],
      short: 'Core Courses (/core-courses): filterable list of BS-EEE core, GED, lab, and capstone courses.',
      vars: [
        'What is on the NSUEEE Core Courses page (/core-courses)?',
        'Where can I filter BS-EEE core, GED, lab, and capstone courses?',
        'NSUEEE /core-courses page summary',
        'Filterable list of mandatory courses on nsueee.com',
        'Where is the core courses list page on NSUEEE?',
        'NSUEEE er Core Courses (/core-courses) page e ki ache?',
        'Core, GED, lab ar capstone filter korar page konta?',
        '/core-courses page somporke bolo',
        'Mandatory course list kon page e ache NSUEEE te?',
        'Core courses page ki dekhay?'
      ],
      en: 'Core Courses (/core-courses): provides a filterable list of BS-EEE core, GED, lab, and capstone courses.',
      bn: 'Core Courses (/core-courses): BS-EEE er core, GED, lab ebong capstone course gulor filterable list dey.'
    },
    {
      id: 'site-page-electives', url: URLS.NSUEEE,
      kw: ['electives', 'page', '29', '5', 'trails'], syn: ['nsueee electives page', 'browse trails'],
      blk: ['core courses page', 'credits page', 'solid state trail'],
      short: 'Electives (/electives): 29 BS-EEE major electives grouped across 5 specialization trails.',
      vars: [
        'What is on the NSUEEE Electives page (/electives)?',
        'Where can I browse all 29 BS-EEE electives across 5 trails?',
        'NSUEEE /electives page summary',
        'Specialization trails directory page on nsueee.com',
        'Path to view BS-EEE major electives on NSUEEE',
        'NSUEEE er Electives (/electives) page e ki ache?',
        '5 ta trail er 29 ta elective ek sathe kon page e dekhbo?',
        '/electives page somporke bolo',
        'Major electives page konta NSUEEE te?',
        'Electives page ki dekhay?'
      ],
      en: 'Electives (/electives): lists all 29 BS-EEE major electives grouped across the 5 specialization trails.',
      bn: 'Electives (/electives): 5 ti specialization trail e bhag kora 29 ti BS-EEE major elective dekhay.'
    },
    {
      id: 'site-page-conduct', url: URLS.CONDUCT,
      kw: ['conduct', 'page', 'searchable', '67', 'rules'], syn: ['nsueee conduct page', 'code of conduct page'],
      blk: ['smoking', 'parking', 'proxy', 'complaint'],
      short: 'Code of Conduct page (/conduct): dedicated searchable page of all 67 NSU student conduct rules.',
      vars: [
        'What is on the NSUEEE Code of Conduct page (/conduct)?',
        'Where can I search all 67 NSU Code of Conduct rules?',
        'Link to the searchable Code of Conduct page on nsueee.com',
        'NSUEEE /conduct page overview',
        'Dedicated page for NSU disciplinary rules on NSUEEE',
        'NSUEEE er Code of Conduct (/conduct) page e ki ache?',
        '67 ta code of conduct rule search korar page konta?',
        'nsueee.com/conduct page er link dao',
        'Code of conduct dedicated page somporke bolo',
        'Searchable conduct rules kothay pabo?'
      ],
      en: 'Code of Conduct page (/conduct): dedicated searchable page listing all 67 NSU Code of Conduct rules across 7 categories, penalty definitions, and the 4-step complaint/appeal procedure.',
      bn: 'Code of Conduct page (/conduct): 7 ti category er 67 ti searchable NSU Code of Conduct rule, penalty definition ebong 4-step complaint/appeal procedure ek jagay pawa jay.'
    },
    {
      id: 'site-tool-lab-cover-page', url: URLS.TOOLS,
      kw: ['lab', 'cover', 'page', 'generator', 'pdf', 'png'], syn: ['lab report cover', 'ece cover maker'],
      blk: ['assignment cover', 'docx', '499 report template'],
      short: 'Lab Cover Page Generator (/tools/lab-cover-page): free NSU ECE lab report cover maker with PDF & PNG export.',
      vars: [
        'Does NSUEEE have a Lab Report Cover Page Generator?',
        'Where can I make an NSU ECE lab cover page for free?',
        'Can I export a lab cover page as PDF or PNG on nsueee.com?',
        'Path to the Lab Cover Page tool on NSUEEE',
        'Free NSU lab report cover page maker',
        'NSUEEE te ki Lab Report Cover Page Generator ache?',
        'Free te NSU ECE lab cover page kothay banabo?',
        'Lab cover page ki PDF ba PNG te export hoy?',
        '/tools/lab-cover-page tool ta ki?',
        'Lab cover maker somporke bolo'
      ],
      en: 'NSU ECE Lab Report Cover Page Generator (/tools/lab-cover-page): free tool to create lab report cover pages with PDF and PNG export.',
      bn: 'NSU ECE Lab Report Cover Page Generator (/tools/lab-cover-page): PDF ebong PNG export soho free lab report cover page bananor tool.'
    },
    {
      id: 'site-tool-assignment-maker', url: URLS.TOOLS,
      kw: ['assignment', 'cover', 'page', 'maker', 'docx', 'pdf', 'png'], syn: ['assignment cover maker', 'word cover page'],
      blk: ['lab cover', '499 report template'],
      short: 'Assignment Cover Page Maker (/tools/assignment-maker): any NSU department; exports PDF, DOCX, and PNG.',
      vars: [
        'Does NSUEEE have an Assignment Cover Page Maker?',
        'Can non-EEE NSU departments use the assignment cover maker?',
        'Can I export an assignment cover page as DOCX, PDF, or PNG?',
        'Where is the free NSU assignment cover maker tool?',
        'nsueee.com/tools/assignment-maker features',
        'NSUEEE te ki Assignment Cover Page Maker ache?',
        'Any department er student ki assignment cover page banate parbe?',
        'Assignment cover page ki DOCX, PDF ar PNG te download hoy?',
        '/tools/assignment-maker tool ta ki?',
        'Assignment cover maker somporke bolo'
      ],
      en: 'NSU Assignment Cover Page Maker (/tools/assignment-maker): works for any NSU department and exports PDF, DOCX, and PNG files for free.',
      bn: 'NSU Assignment Cover Page Maker (/tools/assignment-maker): NSU er je kono department er jonno kaj kore ebong PDF, DOCX, o PNG file free te export kore.'
    },
    {
      id: 'site-form-report-outdated', url: URLS.REPORT_FORM,
      kw: ['report', 'outdated', 'form', 'google', 'feedback'], syn: ['fix wrong info', 'report error nsueee'],
      blk: ['submit resource', 'submit event', 'complaint proctor'],
      short: 'Report outdated info on NSUEEE using the linked Google Form (no login/backend on site).',
      vars: [
        'How do I report outdated or wrong info on nsueee.com?',
        'Is there a Google Form to report errors on NSUEEE?',
        'Where is the report outdated info link on NSUEEE?',
        'How to tell NSUEEE about a broken link or wrong prerequisite',
        'Feedback form for wrong data on nsueee.com',
        'nsueee.com e kono bhul ba purono tottho thakle report korbo kivabe?',
        'Report outdated info er Google Form link dao',
        'NSUEEE te wrong info fix korte kothay janabo?',
        'Feedback ba correction form ache ki nsueee.com e?',
        'Outdated info report form somporke bolo'
      ],
      en: 'To report outdated or incorrect info on NSUEEE, use the linked Google Form: https://docs.google.com/forms/d/e/1FAIpQLSf2MTBWMVSUcrF0tZ_oFFoclHvl6EN6K--AlNStIN0NQ9S88A/viewform',
      bn: 'NSUEEE e kono purono ba bhul tottho report korte ei Google Form ti use korun: https://docs.google.com/forms/d/e/1FAIpQLSf2MTBWMVSUcrF0tZ_oFFoclHvl6EN6K--AlNStIN0NQ9S88A/viewform'
    },
    {
      id: 'site-forms-submit-resource-pending', url: URLS.NSUEEE,
      kw: ['submit', 'resource', 'notes', 'event', 'form'], syn: ['upload notes form', 'submit event form'],
      blk: ['report outdated', 'report wrong info'],
      short: 'Submit Resource and Submit Event Google Forms are not yet configured in site-config.json.',
      vars: [
        'Is there a form to submit notes or resources to NSUEEE?',
        'How can a chapter submit a new event form to nsueee.com?',
        'Are the submit resource and submit event forms live on NSUEEE?',
        'Where do I upload study notes on nsueee.com?',
        'Status of NSUEEE submit resource and submit event URLs',
        'NSUEEE te note ba resource submit korar form ache ki?',
        'Event submit korar Google Form link ache ki nsueee.com e?',
        'Submit resource ar submit event form ki ekhono configure hoyeche?',
        'Study notes upload korar link kothay?',
        'Resource submit form somporke bolo'
      ],
      en: 'Submit Resource and Submit Event Google Forms are not yet configured in NSUEEE site-config.json (left blank pending maintainer setup). Only the Report Outdated Info form is currently wired.',
      bn: 'Submit Resource ebong Submit Event er Google Form ekhono NSUEEE site-config.json e configure kora hoyni (maintainer setup pending). Shudhu Report Outdated Info form ti ekhon active ache.'
    }
  ];
  for (const se of siteEntries) {
    entries.push(makeFactEntry({
      id: se.id,
      topic: 'site_guide',
      shortSummary: se.short,
      variants: se.vars,
      keywords: se.kw,
      synonyms: se.syn,
      blockerWords: se.blk,
      sourceUrl: se.url,
      sourceLabel: 'NSUEEE Site Guide (site-config.json / 01-site-guide.txt)',
      statementEn: se.en,
      statementBn: se.bn,
      followUps: ['What free tools are available on NSUEEE?', 'What is the official RDS portal link?']
    }));
  }

  // 5. 8 official evergreen NSU links (from site-config.json)
  const linkMeta = [
    { idx: 0, id: 'link-nsu-rds-portal', kw: ['rds', 'portal', 'link', 'url'], syn: ['rds3 link', 'rds login url'], blk: ['canvas', 'library', 'admissions', 'calendar', 'announcements'] },
    { idx: 1, id: 'link-nsu-canvas-lms', kw: ['canvas', 'lms', 'link', 'url'], syn: ['canvas guide url', 'canvas portal link'], blk: ['rds', 'library', 'admissions', 'helpdesk'] },
    { idx: 2, id: 'link-nsu-academic-calendar', kw: ['academic', 'calendar', 'link', 'url'], syn: ['calendar page url', 'calendar link'], blk: ['2027 published', 'rds', 'library'] },
    { idx: 3, id: 'link-nsu-library', kw: ['library', 'link', 'url', 'journals'], syn: ['nsu library website', 'library portal'], blk: ['rds', 'canvas', 'library fee', 'it helpdesk'] },
    { idx: 4, id: 'link-nsu-ece-department', kw: ['ece', 'department', 'link', 'url', 'website'], syn: ['ece portal url', 'ece website'], blk: ['rds', 'canvas', 'ece office room', 'advising'] },
    { idx: 5, id: 'link-nsu-announcements', kw: ['announcements', 'notices', 'link', 'url'], syn: ['nsu circular link', 'announcements page'], blk: ['rds', 'calendar', 'admissions'] },
    { idx: 6, id: 'link-nsu-admissions', kw: ['admissions', 'portal', 'link', 'url'], syn: ['nsu admission website', 'admission portal'], blk: ['requirements', 'tuition', 'waiver'] },
    { idx: 7, id: 'link-nsu-ug-admission-req', kw: ['undergraduate', 'admission', 'requirements', 'link'], syn: ['ug eligibility url', 'admission criteria link'], blk: ['tuition', 'waiver', 'merit'] }
  ];
  for (const lm of linkMeta) {
    const lk = siteCfg.evergreenLinks[lm.idx];
    entries.push(makeFactEntry({
      id: lm.id,
      topic: 'site_guide',
      shortSummary: `${lk.label}: ${lk.url} — ${lk.note}`,
      variants: [
        `What is the official link for ${lk.label}?`,
        `Give me the URL of NSU's ${lk.label}`,
        `Where can I access ${lk.label} online?`,
        `Official website address for ${lk.label}`,
        `${lk.label} link NSU`,
        `${lk.label} er official link dao`,
        `NSU ${lk.label} website er URL ki?`,
        `${lk.label} kothay pabo online e?`,
        `${lk.label} er portal link ki?`,
        `NSU er ${lk.label} address bolo`
      ],
      keywords: lm.kw,
      synonyms: lm.syn,
      blockerWords: lm.blk,
      sourceUrl: lm.id === 'link-nsu-rds-portal' || lm.id === 'link-nsu-announcements' ? URLS.NSUEEE : lk.url,
      sourceLabel: 'NSUEEE Official Evergreen NSU Links (site-config.json)',
      statementEn: `${lk.label}: ${lk.url} — ${lk.note}`,
      statementBn: `${lk.label}: ${lk.url} — ${lk.note}`,
      followUps: ['What is the official RDS portal link?', 'What is the official ECE Department website?']
    }));
  }

  // 6. 5 chapter Facebook quick-links (from site-config.json)
  const chFbMeta = [
    { slug: 'ieee-sb', id: 'link-fb-ieee-sb', kw: ['facebook', 'ieee', 'sb', 'page'], syn: ['ieee nsu fb'], blk: ['pes', 'wie', 'ias', 'acm', 'join', 'recruiting'] },
    { slug: 'ieee-pes', id: 'link-fb-ieee-pes', kw: ['facebook', 'ieee', 'pes', 'page'], syn: ['ieee pes fb'], blk: ['wie', 'ias', 'acm', '1 dollar', 'advisor'] },
    { slug: 'ieee-wie', id: 'link-fb-ieee-wie', kw: ['facebook', 'ieee', 'wie', 'page'], syn: ['ieee wie fb'], blk: ['pes', 'ias', 'acm', 'advisor'] },
    { slug: 'ieee-ias', id: 'link-fb-ieee-ias', kw: ['facebook', 'ieee', 'ias', 'page'], syn: ['ieee ias fb'], blk: ['pes', 'wie', 'acm', 'advisor'] },
    { slug: 'acm', id: 'link-fb-acm', kw: ['facebook', 'acm', 'page'], syn: ['nsu acm fb'], blk: ['ieee', 'pes', 'wie', 'ias', 'join', 'email'] }
  ];
  for (const cf of chFbMeta) {
    const ch = siteCfg.chapters.find((c) => c.slug === cf.slug);
    entries.push(makeFactEntry({
      id: cf.id,
      topic: 'chapters',
      shortSummary: `${ch.name} (${ch.short}) official Facebook page: ${ch.socialUrl}`,
      variants: [
        `What is the official Facebook page for ${ch.name}?`,
        `Give me the Facebook link for NSU ${ch.short}`,
        `Where can I follow ${ch.short} on Facebook?`,
        `Official FB page URL of ${ch.name}`,
        `${ch.short} Facebook link NSU`,
        `${ch.name} er official Facebook page link dao`,
        `NSU ${ch.short} er FB page URL ki?`,
        `Facebook e ${ch.short} ke kothay follow korbo?`,
        `${ch.short} er facebook page konta?`,
        `${ch.name} FB link bolo`
      ],
      keywords: cf.kw,
      synonyms: cf.syn,
      blockerWords: cf.blk,
      sourceUrl: URLS.EVENTS,
      sourceLabel: 'NSUEEE Chapter Links (site-config.json)',
      statementEn: `Official Facebook page for ${ch.name} (${ch.short}): ${ch.socialUrl}`,
      statementBn: `${ch.name} (${ch.short}) er official Facebook page: ${ch.socialUrl}`,
      followUps: ['What is on the NSUEEE Events page?']
    }));
  }

  // 7. 17 NSU acronym / glossary definitions grounded strictly in repo files
  const acronyms = [
    ['rds', 'RDS', 'Registration and Data System — NSU official student portal for course registration, advising, grades, attendance, and billing.', 'RDS (Registration and Data System) holo NSU er official student portal — course registration, advising, grade, attendance ar billing er jonno.', URLS.NSUEEE],
    ['sims', 'SIMS', 'Student Information Management System — the internal NSU system departments use to verify and forward degree applications to the Controller of Examinations.', 'SIMS holo internal NSU system jar maddhome department degree application verify kore Controller of Examinations e pathay.', URLS.CONTROLLER],
    ['noc', 'NOC', 'No Objection Certificate (Form NOC.001 for 498R internship) — official permission letter required from the host company and/or ECE Department.', 'NOC (No Objection Certificate, jemon Form NOC.001) holo official onumoti potro, ja 498R internship ba concurrent course er jonno lage.', URLS.ECE_INTERNSHIP],
    ['loa-loaf', 'LOAF.001 / LOA', 'LOA = Leave of Absence (certificate 100 BDT via RDS). LOAF.001 = 498R internship final report attachment form.', 'LOA = Leave of Absence (RDS e 100 BDT certificate). LOAF.001 = 498R internship final report er attachment form.', URLS.ECE_INTERNSHIP],
    ['moi', 'MOI', 'Medium of Instruction Certificate — an official certificate from C of E confirming instruction is in English (100 BDT via RDS).', 'MOI (Medium of Instruction) holo C of E theke neya official certificate (RDS e 100 BDT).', URLS.CONTROLLER],
    ['fao', 'FAO', 'Financial Aid Office (Admin Building, Level 3) — handles tuition waivers, scholarships, renewals, and need-based aid applications.', 'FAO (Financial Aid Office, Admin Building Level 3) — tuition waiver, scholarship, renewal ebong need-based aid handle kore.', URLS.FAO],
    ['cpc', 'CPC', 'Career & Placement Center — NSU office handling professional career, job placement, and internship advising (room/hours/email unlisted in verified notes).', 'CPC (Career & Placement Center) — NSU er career, job placement ar internship advising office (exact room/hour/email amader note e nei).', URLS.NSUEEE],
    ['coe', 'C of E', 'Office of the Controller of Examinations — oversees exams, convocation approvals, transcripts, and main/provisional degree certificates.', 'C of E (Office of the Controller of Examinations) — porikkha, convocation approval, transcript ebong degree certificate handle kore.', URLS.CONTROLLER],
    ['woff', 'WoFF', 'Wards of Freedom Fighters — statutory tuition waiver quota under the Private University Act 2010 for children of freedom fighters.', 'WoFF (Wards of Freedom Fighters) — Private University Act 2010 onujayi muktijoddhader shontan der jonno quota-based tuition waiver.', URLS.FAO],
    ['arc', 'ARC', 'Academic Review Committee — endorses internal change-of-major applications from non-ECE NSU departments before Registrar updates records.', 'ARC (Academic Review Committee) — onno NSU department theke major change application endorse kore Registrar update er age.', URLS.ECE_FORMS],
    ['seps', 'SEPS', 'School of Engineering and Physical Sciences — the NSU school housing ECE (BS-EEE, BS-CSE, BS-ETE), DMP, and CEE.', 'SEPS (School of Engineering and Physical Sciences) — NSU er school jar adhine ECE, DMP ebong CEE ache.', URLS.ECE],
    ['dmp', 'DMP', 'Department of Mathematics & Physics — offers MAT and PHY courses (including PHY 107L labs in SAC 509/510) required for BS-EEE.', 'DMP (Department of Mathematics & Physics) — BS-EEE er jonno proyojoniyo MAT ar PHY course (SAC 509/510 e PHY 107L soho) offer kore.', URLS.OFFERED_252],
    ['dhp', 'DHP', 'Department of History & Philosophy — offers required Humanities GED courses such as HIS 102 and HIS 103.', 'DHP (Department of History & Philosophy) — HIS 102 o HIS 103 er moto Humanities GED course offer kore.', URLS.ECE_FAQ],
    ['insb', 'INSB', 'IEEE NSU Student Branch — established in 2007 under the ECE Department, covering PES, IAS, RAS chapters and WIE affinity group.', 'INSB (IEEE NSU Student Branch) — 2007 sale ECE er adhine sthapito, jar adhine PES, IAS, RAS chapter ebong WIE AG ache.', URLS.IEEE],
    ['sig', 'SIG', 'Special Interest Group — optional parallel working groups inside NSU ACM SC (R&D, Web, Admin, M&D, D&D, Cultural).', 'SIG (Special Interest Group) — NSU ACM SC er bhetore optional parallel group (R&D, Web, Admin, M&D, D&D, Cultural).', URLS.ACM_JOIN],
    ['mdt', 'MDT', 'Membership Development Team — the team running semesterly on-campus recruitment booths for IEEE NSU Student Branch.', 'MDT (Membership Development Team) — IEEE NSU Student Branch er semesterly campus recruitment booth run kore.', URLS.IEEE_JOIN],
    ['bdt', 'BDT / tk', 'Bangladeshi Taka — currency used for all NSU local tuition, semester, admission, and certificate fees.', 'BDT / tk (Bangladeshi Taka) — NSU er shob local tuition, semester, admission ar certificate fee er mudra.', URLS.TUITION]
  ];
  for (const [slug, term, enDef, bnDef, url] of acronyms) {
    const tok = term.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    entries.push(makeFactEntry({
      id: `glossary-${slug}`,
      topic: 'site_guide',
      shortSummary: `${term}: ${enDef.slice(0, 115)}`,
      variants: [
        `What does ${term} stand for at NSU?`,
        `What is the full form of ${term} at North South University?`,
        `Explain the term ${term} in NSU context`,
        `Meaning of ${term} for NSU BS-EEE students`,
        `${term} abbreviation meaning NSU`,
        `NSU te ${term} er full form ba mane ki?`,
        `${term} bolte ki bujhay NSU te?`,
        `${term} er ortho ki?`,
        `BS-EEE te ${term} mane ki?`,
        `${term} somporke shonkhepe bolo`
      ],
      keywords: [tok, 'meaning', 'full form', 'stand for'],
      synonyms: [`${tok} definition`, `what is ${tok}`],
      blockerWords: ['fee amount', 'office hours', 'deadline', 'contact email', 'join'],
      sourceUrl: url,
      sourceLabel: 'NSU Official Knowledge Base / Glossary',
      statementEn: `${term}: ${enDef}`,
      statementBn: bnDef,
      followUps: ['What is on the NSUEEE Infos page?']
    }));
  }

  return entries;
}

const baseline = loadExistingBaseline(new Set(['batch-04-c-labs-rooms.json', 'batch-04-d-grades-policies-site.json']));
const labsEntries = buildLabsBatch();
const gradesSiteEntries = buildGradesPoliciesSiteBatch();

validateAndWriteBatch('batch-04-c-labs-rooms.json', labsEntries, baseline);
validateAndWriteBatch('batch-04-d-grades-policies-site.json', gradesSiteEntries, baseline);
console.log(`Batch 04 C+D total: ${labsEntries.length + gradesSiteEntries.length}`);
