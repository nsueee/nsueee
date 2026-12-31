// Task 5: Conservative off-topic trivia guard (zero Gemini call for obvious non-EEE trivia).
// Only triggers when a question clearly asks general trivia AND contains NO EEE, NSU, or study term.
// When unsure, returns null so the question passes through to Gemini.

import { analyzeQuery } from './normalize.ts';

export interface OffTopicResult {
  matched: true;
  lang: 'en' | 'bn';
  reply: string;
}

const DOMAIN_TERM_RE =
  /\b(?:nsu|north\s*south|eee|ece|cse|ete|bseee|bs\s*eee|course|courses|credit|credits|prereq|prerequisite|lab|labs|semester|trimester|advising|registration|tuition|fee|fees|waiver|scholarship|grade|grades|grading|cgpa|gpa|retake|probation|drop|withdraw|exam|midterm|final|quiz|assignment|report|capstone|498r?|499a|499b|internship|graduation|convocation|transcript|notice|calendar|deadline|office|faculty|teacher|professor|chair|registrar|proctor|rds|canvas|ieee|acm|pes|wie|ias|circuit|voltage|current|resistance|resistor|capacitor|inductor|diode|transistor|bjt|mosfet|jfet|opamp|op\s*amp|amplifier|transformer|motor|generator|relay|fuse|breaker|power|energy|charge|ohm|kcl|kvl|kirchhoff|thevenin|norton|impedance|reactance|resonance|phasor|ac|dc|rms|frequency|hertz|signal|fourier|laplace|nyquist|filter|rectifier|inverter|converter|smps|pwm|pid|control|sensor|actuator|arduino|esp32|stm32|microcontroller|microprocessor|fpga|verilog|vhdl|pcb|breadboard|oscilloscope|multimeter|matlab|proteus|multisim|logic|gate|flip\s*flop|mux|adc|dac|uart|spi|i2c|semiconductor|silicon|germanium|doping|robotics|iot|vlsi|study|pora|porashona|math|physics|chemistry|calculus|matrix|vector|derivative|integral|solve|calculate|formula|sutro)\b/i;

const CLEAR_TRIVIA_RE =
  /\b(?:capital\s+of|president\s+of|prime\s+minister\s+of|population\s+of|currency\s+of|who\s+won\s+(?:the\s+)?(?:world\s+cup|oscar|nobel|match|game|ipl|bpl)|weather\s+(?:in|today|tomorrow)|forecast\s+for|recipe\s+for|how\s+to\s+cook|biryani\s+recipe|movie\s+recommendation|best\s+movie|who\s+is\s+(?:messi|ronaldo|shakib|virat|taylor\s+swift|elon\s+musk|trump|biden|modi)|lyrics\s+of|tell\s+me\s+a\s+joke|joke\s+bolo|horoscope|zodiac\s+sign|stock\s+price|bitcoin\s+price|cricket\s+score|football\s+score|premier\s+league|rajdhani\s+ki)\b/i;

export function checkOffTopic(rawQuery: string): OffTopicResult | null {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) return null;

  const q = analyzeQuery(trimmed);
  if (q.courseCodes.length > 0) return null;
  if (DOMAIN_TERM_RE.test(trimmed) || DOMAIN_TERM_RE.test(q.normalized)) return null;
  if (!CLEAR_TRIVIA_RE.test(trimmed) && !CLEAR_TRIVIA_RE.test(q.normalized)) return null;

  const lang: 'en' | 'bn' = q.isBanglish ? 'bn' : 'en';
  return {
    matched: true,
    lang,
    reply: lang === 'bn'
      ? 'Ami shudhu NSU BS-EEE course, academic niyom, advising, notice, ar basic EEE study topic niye help korte pari. Doya kore EEE ba NSU related kono proshno korun.'
      : 'I can only help with NSU BS-EEE courses, academic policies, advising, notices, and basic EEE study topics. Please ask an EEE or NSU-related question.'
  };
}
