import { attachVoiceInput } from './voice-input';
import coursesRaw from '../data/courses.json';

interface CourseCardInfo {
  code: string;
  title: string;
  credits: number;
  lab: string;
  semester: number | null;
  prerequisiteRule: string;
}

const COURSE_CARD_MAP = new Map<string, CourseCardInfo>();
for (const c of coursesRaw as CourseCardInfo[]) {
  if (c && typeof c.code === 'string') {
    COURSE_CARD_MAP.set(c.code.replace(/\s+/g, ' ').trim().toUpperCase(), c);
  }
}

const COURSE_MENTION_RE =
  /\b(?:EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS)\s*\d{3}[A-Z]?\b/gi;

function extractMentionedCourses(text: string): CourseCardInfo[] {
  const seen = new Set<string>();
  const out: CourseCardInfo[] = [];
  for (const m of text.matchAll(COURSE_MENTION_RE)) {
    const key = m[0].replace(/([A-Z])(\d)/i, '$1 $2').replace(/\s+/g, ' ').trim().toUpperCase();
    if (seen.has(key)) continue;
    const info = COURSE_CARD_MAP.get(key);
    if (info) {
      seen.add(key);
      out.push(info);
      if (out.length >= 3) break;
    }
  }
  return out;
}

interface HistoryTurn {
  role: 'user' | 'model';
  text: string;
}

interface PageLink {
  label: string;
  url: string;
}

interface SavedTurn {
  role: 'user' | 'bot' | 'note';
  text: string;
  sourceLabel?: string;
  sourceUrl?: string;
  lastVerified?: string;
  followUps?: string[];
  pageLinks?: PageLink[];
}

interface HandoffState {
  sessionId?: unknown;
  history?: unknown;
  transcript?: unknown;
  draft?: unknown;
  reportsAvailable?: unknown;
  lastValidReply?: unknown;
}

const HANDOFF_KEY = 'tipoli_chat_handoff_v1';

interface CachedReply {
  reply: string;
  source: string;
  matchedId?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  lastVerified?: string;
  expiry: string | null;
  followUps: string[];
  pageLinks: PageLink[];
}

interface ChatResponsePayload {
  reply?: unknown;
  error?: unknown;
  privacyWarning?: unknown;
  source?: unknown;
  cacheable?: unknown;
  matchedId?: unknown;
  sourceLabel?: unknown;
  sourceUrl?: unknown;
  lastVerified?: unknown;
  expiry?: unknown;
  reportsEnabled?: unknown;
  followUps?: unknown;
  pageLinks?: unknown;
}

function isSafeRelativePageLink(rawUrl: string): string | null {
  return /^\/(?!\/)[a-z0-9/_-]*$/i.test(rawUrl) ? rawUrl : null;
}

const ALLOWED_LINK_HOSTS = [
  'nsueee.com',
  'mahathirjneloy.github.io',
  'northsouth.edu',
  'northsouth.instructure.com',
  'iebbd.org',
  'baetebangladesh.org',
  'ieeensusb.org',
  'nsusc.acm.org',
  'dash.nsuacmsc.org',
  'facebook.com',
  'docs.google.com',
  'forms.gle'
];

const URL_RE = /https:\/\/[^\s<>")']+/g;
const MAX_LOCAL_HISTORY = 4;
const MAX_CHARS = 500;
const SHOW_COUNT_AT = 380;
const REQUEST_TIMEOUT_MS = 25000;
const MOBILE_QUERY = '(max-width: 640px)';
const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';
const REPEAT_COMMANDS = new Set([
  'again',
  'repeat',
  'repeat please',
  'say that again',
  'abar',
  'abar bolo',
  'abar bolun'
]);
const CACHEABLE_SOURCES = new Set(['preset', 'conflict', 'ai', 'clarify']);
const NON_FEEDBACK_SOURCES = new Set(['guard', 'fallback', 'smalltalk', 'cache', 'creator', 'followup']);
const COURSE_CODE_STRIP_RE =
  /\b(?:EEE|CSE|ETE|ENG|BAN|BEN|HIS|PHI|LBA|MAT|PHY|CHE|BIO|CEE|ECO|POL|SOC|ANT|ENV|GEO|BUS|ACT|MIS|FIN|MKT|MGT|ARC|PBH|MIC|BBT|PAD|INB|CEG)\s*[-_]?\s*\d{3}[A-Z]?\b/gi;
const FOLLOW_UP_CLIENT_RE =
  /(?:^|[\s,.;:!?()'"-])(?:he|him|himself|he's|hes|she|her|hers|herself|she's|shes|his(?!\s*-?\s*\d{3}\b)|they|them|their|theirs|it|its|uni|onar|unar|onr|onake|unake|tini|tar|take|tarpor|tarpore|erpor|erpore|oita|oitai|oitar|etar|etai|ota|otar|sheta|shetar|উনি|ওনার|উনার|ওনাকে|উনাকে|তিনি|তাঁর|তার|তাঁকে|তাকে|ওর|ওকে)(?=$|[\s,.;:!?()'"-])|\b(?:what\s+about|how\s+about|more\s+about|tell\s+me\s+more|what\s+else|anything\s+else|same\s+(?:for|with|thing))\b/i;

const PRONOUN_LESS_FOLLOWUP_CLIENT_RE =
  /^(?:more\s+)?(?:details?|detail|info|information|bio|biography|profile|background|intro|introduction|summary|lore|facts?|overview|more|skills?|skillset|tech\s*stack|stack|tools?|projects?|experience|website|web\s*site|portfolio|personal\s+site|github|socials?|aro(?:\s+bolo|\s+bolen|\s+dao)?|aaro(?:\s+bolo)?|bistaro|bistarito|porichoy|email|mail|office|room|chamber|desk|designation|rank|position|title|podobi|department|dept|initial|initials|status|adjunct|on\s+leave|active|prereq|prerequisite|prerequisites|credits?|cr|lab|labs|formula|formulas|equation|sutro|unit|units|ekok|use|uses|application|applications|unlocks?|next\s+course|what\s+comes\s+after|which\s+course|which\s+semester|semester|why|keno|koto\s+credit|lab\s+ache|er\s+por\s+ki|er\s+prereq|er\s+lab|er\s+credit|full\s+form(?:\s+ki)?|parthokko|difference)(?:\s+(?:please|pls|plz|dao|din|den|bolo|bolen|ki|koto|naki|ache))?$/i;

const DIFF_FOLLOWUP_CLIENT_RE =
  /^(?:(?:vs|versus|compare\s+with|difference\s+with|diff\s+with)\s+[a-z0-9-]+(?:\s+[a-z0-9-]+)?|[a-z0-9-]+(?:\s+[a-z0-9-]+)?\s+er\s+sathe\s+(?:parthokko|difference|diff|tofat|compare)(?:\s+(?:ki|koro))?)$/i;

const SITUATIONAL_FOLLOWUP_CLIENT_RE =
  /^(?:koto\s+semester|koy\s+semester|koto\s+term|koybar|kotobar|taka\s+ferot|refund|cgpa\s+kome|cgpa\s+te\s+effect|best\s+grade|average|parents\s+lagbe|guardian\s+lagbe|chair\s+er\s+kache|undertaking|how\s+to\s+get\s+out|ber\s+hobo\s+kivabe|kivabe\s+ber\s+hobo|how\s+to\s+apply|kivabe\s+apply\s+korbo|keep\s+waiver|waiver\s+rakhte|extra\s+credit|clear\s+korte|koto\s+din|deadline|last\s+date|kobe\s+last\s+date|after\s+deadline|deadline\s+par\s+hole|readmit|abar\s+bhorti|fresh\s+start|probation\s+count|trails?|elective\s+trails?|kon\s+kon\s+trail|library\s+hours|library\s+timing|turnitin|plagiarism|ieb\s+membership|engr\s+title|amieb|mieb|fieb|documents?|ki\s+ki\s+document|ae\s+exam|grid\s+voltage|first\s+class|second\s+class|gold\s+medal|honors|cum\s+laude|summa)(?:\s+(?:time\s+pabo|pabo|lagbe|lage|hobe|hoy|kobe|koto|naki|ache|korbo|kora\s+jay|dewa\s+jay|count\s+hoy))?$/i;

function isFollowUpForClientCache(raw: string): boolean {
  if (FOLLOW_UP_CLIENT_RE.test(raw.replace(COURSE_CODE_STRIP_RE, ' '))) return true;
  const rawTrim = raw.trim().replace(/[?!.,;:]+$/g, '').trim();
  if (DIFF_FOLLOWUP_CLIENT_RE.test(rawTrim)) return true;
  const trimmed = raw.replace(COURSE_CODE_STRIP_RE, ' ').trim().replace(/[?!.,;:]+$/g, '').trim();
  return PRONOUN_LESS_FOLLOWUP_CLIENT_RE.test(trimmed) || DIFF_FOLLOWUP_CLIENT_RE.test(trimmed) || SITUATIONAL_FOLLOWUP_CLIENT_RE.test(trimmed);
}

function normalizeCacheKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\w\s%+.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRepeatCommand(raw: string): boolean {
  const key = raw
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return REPEAT_COMMANDS.has(key);
}

function getDhakaToday(): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const parts = fmt.formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to fixed UTC+6 offset
  }
  const dhakaMs = Date.now() + 6 * 60 * 60 * 1000;
  return new Date(dhakaMs).toISOString().slice(0, 10);
}

function isExpiryValid(expiry: string | null): boolean {
  return !expiry || expiry >= getDhakaToday();
}

function isAllowedLink(rawUrl: string): string | null {
  let cleaned = rawUrl.replace(/[.,;:!?]+$/, '');
  while (cleaned.endsWith(')') && (cleaned.match(/\(/g) || []).length < (cleaned.match(/\)/g) || []).length) {
    cleaned = cleaned.slice(0, -1);
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const ok = ALLOWED_LINK_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
    return ok ? parsed.toString() : null;
  } catch {
    return null;
  }
}

// Removes the trailing duplicate "Source: ... \nhttps://..." footer line when .askai-meta renders it below.
function stripDuplicateTrailingSource(
  text: string,
  sourceUrl?: string,
  sourceLabel?: string
): string {
  if (!sourceUrl && !sourceLabel) return text;
  const lines = text.split('\n');
  while (lines.length > 0 && !lines[lines.length - 1].trim()) {
    lines.pop();
  }
  if (lines.length < 2) return text;

  const last = lines[lines.length - 1].trim();
  const prev = lines[lines.length - 2].trim();
  const lastMatchesUrl = Boolean(sourceUrl && last === sourceUrl);
  const prevIsSourceHeader = /^Source:\s*/i.test(prev);

  if (lastMatchesUrl && prevIsSourceHeader) {
    lines.splice(lines.length - 2, 2);
    while (lines.length > 0 && !lines[lines.length - 1].trim()) {
      lines.pop();
    }
    return lines.join('\n').trim() || text;
  }

  if (prevIsSourceHeader && sourceUrl && last.startsWith('https://') && last.includes(sourceUrl)) {
    lines.splice(lines.length - 2, 2);
    while (lines.length > 0 && !lines[lines.length - 1].trim()) {
      lines.pop();
    }
    return lines.join('\n').trim() || text;
  }

  return text;
}

// Safely populates a bubble using DOM text nodes and allowlisted HTTPS links only.
function renderSafePlainText(target: HTMLElement, text: string): void {
  target.textContent = '';
  let lastIndex = 0;
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (start > lastIndex) {
      target.appendChild(document.createTextNode(text.slice(lastIndex, start)));
    }
    const safeUrl = isAllowedLink(raw);
    if (safeUrl) {
      const a = document.createElement('a');
      a.href = safeUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = safeUrl;
      target.appendChild(a);
    } else {
      target.appendChild(document.createTextNode(raw));
    }
    lastIndex = start + raw.length;
  }
  if (lastIndex < text.length) {
    target.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function initTipoli(): void {
  // Belt-and-suspenders guard: never initialize on /admin or /admin/*
  if (/^\/admin(\/|$)/.test(window.location.pathname)) {
    const existing = document.getElementById('askAiRoot');
    if (existing) existing.remove();
    return;
  }

  const root = document.getElementById('askAiRoot');
  const launcher = document.getElementById('askAiLauncher') as HTMLButtonElement | null;
  const backdrop = document.getElementById('askAiBackdrop');
  const panel = document.getElementById('askAiPanel');
  const grabber = document.getElementById('askAiGrabber');
  const header = document.getElementById('askAiHeader');
  const closeBtn = document.getElementById('askAiClose') as HTMLButtonElement | null;
  const maximizeBtn = document.getElementById('askAiMaximize') as HTMLAnchorElement | null;
  const clearBtn = document.getElementById('askAiClear') as HTMLButtonElement | null;
  const messages = document.getElementById('askAiMessages');
  const starters = document.getElementById('askAiStarters');
  const form = document.getElementById('askAiForm') as HTMLFormElement | null;
  const input = document.getElementById('askAiInput') as HTMLTextAreaElement | null;
  const sendBtn = document.getElementById('askAiSend') as HTMLButtonElement | null;
  const charCount = document.getElementById('askAiCharCount');

  if (!root || !panel || !messages || !form || !input || !sendBtn) return;
  const isPageMode = root.dataset.mode === 'page';
  if (!isPageMode && !launcher) return;

  const mobileMql = window.matchMedia(MOBILE_QUERY);
  const finePointerMql = window.matchMedia(FINE_POINTER_QUERY);
  const reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CLOSE_ANIM_MS = 200;

  const apiUrl = root.dataset.apiUrl?.trim() || '';
  const reportUrl = apiUrl ? apiUrl.replace(/\/api\/chat\/?$/, '/api/report') : '';
  const defaultStarters = starters
    ? Array.from(starters.querySelectorAll('button')).map((b) => ({
        label: b.dataset.askaiLabel || b.textContent?.trim() || '',
        prompt: b.dataset.askaiStarter || ''
      }))
    : [];

  const makeEphemeralSessionId = (): string => {
    try {
      return crypto.randomUUID();
    } catch {
      return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }
  };
  let chatSessionId = makeEphemeralSessionId();
  let history: HistoryTurn[] = [];
  let transcript: SavedTurn[] = [];
  let busy = false;
  let activeController: AbortController | null = null;
  let activeTimeoutId: number | null = null;
  let chatGeneration = 0;
  const replyCache = new Map<string, CachedReply>();
  let lastValidReply: CachedReply | null = null;
  let reportsAvailable = false;
  let isOpen = false;
  let closeTimerId: number | null = null;

  function canAutoFocus(): boolean {
    return finePointerMql.matches && !mobileMql.matches;
  }

  function clearMobileViewportStyles(): void {
    if (!panel) return;
    panel.style.height = '';
    panel.style.maxHeight = '';
    panel.style.bottom = '';
    panel.style.top = '';
    panel.style.transform = '';
    panel.style.transition = '';
  }

  function syncMobileViewport(): void {
    if (!panel || panel.hidden || !mobileMql.matches) {
      clearMobileViewportStyles();
      return;
    }

    const vv = window.visualViewport;
    if (!vv) {
      clearMobileViewportStyles();
      return;
    }

    const layoutH = window.innerHeight || document.documentElement.clientHeight;
    const keyboardOpen = layoutH - vv.height > 110;
    const bottomGap = Math.max(0, Math.round(layoutH - (vv.height + vv.offsetTop)));

    if (keyboardOpen) {
      const targetH = Math.max(220, Math.round(vv.height));
      panel.style.height = `${targetH}px`;
      panel.style.maxHeight = `${targetH}px`;
      panel.style.bottom = `${bottomGap}px`;
      panel.style.top = 'auto';
      scrollToBottom();
    } else {
      clearMobileViewportStyles();
    }
  }

  function syncScrollLock(open: boolean): void {
    const lock = open && mobileMql.matches;
    document.documentElement.classList.toggle('askai-scroll-locked', lock);
    document.body.classList.toggle('askai-scroll-locked', lock);
    if (backdrop) {
      backdrop.hidden = !lock;
    }
  }

  function hideAllFeedbackElements(): void {
    messages?.querySelectorAll<HTMLElement>('.askai-feedback, .askai-report-box').forEach((el) => {
      el.hidden = true;
      el.style.display = 'none';
    });
  }

  function syncComposerState(): void {
    if (!input || !sendBtn || !panel) return;
    const len = input.value.length;
    const hasText = input.value.trim().length > 0;
    sendBtn.disabled = busy || !hasText;

    if (charCount) {
      charCount.hidden = len < SHOW_COUNT_AT;
      charCount.textContent = `${len}/${MAX_CHARS}`;
    }

    if (panel.hidden || len === 0) {
      input.style.height = '';
      return;
    }

    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 112)}px`;
  }

  function cancelActiveRequest(): void {
    if (activeTimeoutId !== null) {
      window.clearTimeout(activeTimeoutId);
      activeTimeoutId = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  function finalizeClose(restoreFocus: boolean): void {
    if (!root || !panel || !launcher) return;
    closeTimerId = null;
    if (isOpen) return;
    panel.hidden = true;
    root.classList.remove('is-open', 'is-closing');
    syncScrollLock(false);
    clearMobileViewportStyles();
    if (restoreFocus && canAutoFocus()) {
      launcher.focus();
    }
  }

  function setOpen(open: boolean, restoreFocus = true): void {
    if (!root || !panel || !launcher) return;
    if (closeTimerId !== null) {
      window.clearTimeout(closeTimerId);
      closeTimerId = null;
    }

    if (open) {
      isOpen = true;
      root.classList.remove('is-closing');
      panel.hidden = false;
      root.classList.add('is-open');
      launcher.setAttribute('aria-expanded', 'true');
      launcher.setAttribute('aria-label', 'Close TIPOLI');
      panel.setAttribute('aria-modal', mobileMql.matches ? 'true' : 'false');
      syncScrollLock(true);
      syncMobileViewport();
      requestAnimationFrame(() => {
        syncComposerState();
        if (canAutoFocus()) {
          input?.focus();
        }
      });
      return;
    }

    if (!isOpen) return;
    isOpen = false;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-label', 'Open TIPOLI');
    panel.setAttribute('aria-modal', 'false');

    if (reducedMotionMql.matches) {
      finalizeClose(restoreFocus);
      return;
    }

    root.classList.add('is-closing');
    closeTimerId = window.setTimeout(() => {
      finalizeClose(restoreFocus);
    }, CLOSE_ANIM_MS);
  }

  function scrollToBottom(): void {
    if (!messages) return;
    if (isPageMode) {
      form?.scrollIntoView({ behavior: reducedMotionMql.matches ? 'auto' : 'smooth', block: 'nearest' });
      return;
    }
    messages.scrollTop = messages.scrollHeight;
  }

  function scrollAfterBotReply(botRow: HTMLElement): void {
    if (!messages) return;
    if (isPageMode) {
      const rect = botRow.getBoundingClientRect();
      if (rect.bottom > window.innerHeight - 24 || rect.top < 72) {
        botRow.scrollIntoView({ behavior: reducedMotionMql.matches ? 'auto' : 'smooth', block: 'nearest' });
      }
      return;
    }
    const viewportH = messages.clientHeight;
    if (viewportH > 0 && botRow.offsetHeight > viewportH * 0.7) {
      messages.scrollTop = Math.max(0, botRow.offsetTop - 10);
    } else {
      scrollToBottom();
    }
  }

  function appendMetaAndActions(
    row: HTMLElement,
    options: {
      sourceLabel?: string;
      sourceUrl?: string;
      lastVerified?: string;
      followUps?: string[];
      pageLinks?: PageLink[];
      retryPrompt?: string;
      retryRows?: HTMLElement[];
      feedback?: { question: string; source: string; matchedId?: string };
    }
  ): void {
    const safeSourceUrl = options.sourceUrl ? isAllowedLink(options.sourceUrl) : null;
    if (safeSourceUrl || options.lastVerified) {
      const meta = document.createElement('div');
      meta.className = 'askai-meta';
      if (safeSourceUrl) {
        const a = document.createElement('a');
        a.href = safeSourceUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = options.sourceLabel || 'Source';
        meta.appendChild(a);
      } else if (options.sourceLabel) {
        const span = document.createElement('span');
        span.textContent = options.sourceLabel;
        meta.appendChild(span);
      }
      if (options.lastVerified) {
        const ver = document.createElement('span');
        ver.className = 'askai-verified';
        ver.textContent = `Verified ${options.lastVerified}`;
        meta.appendChild(ver);
      }
      row.appendChild(meta);
    }

    const bubbleTextEl = row.querySelector<HTMLElement>('.askai-bubble');
    const copyableText = bubbleTextEl?.textContent?.trim() || '';
    const mentionedCourses = copyableText ? extractMentionedCourses(copyableText) : [];

    // Generate smart contextual follow-up chips when backend didn't send any
    const effectiveFollowUps =
      options.followUps && options.followUps.length > 0
        ? options.followUps
        : (() => {
            if (!copyableText || options.retryPrompt) return [];
            if (mentionedCourses.length > 0) {
              const first = mentionedCourses[0].code;
              return [`${first} prerequisite?`, `${first} lab ache?`, `What comes after ${first}?`];
            }
            const low = copyableText.toLowerCase();
            if (/\b(tuition|fee|taka|bdt|credit)\b/.test(low)) {
              return ['261 batch tuition koto?', 'Waiver rakhte koto CGPA lagbe?', 'Retake fee koto?'];
            }
            if (/\b(retake|grade|cgpa|probation)\b/.test(low)) {
              return ['Can I retake a B+?', 'Probation rules?', 'What grade is 88?'];
            }
            if (/\b(advising|semester|phase|registration|deadline|final|midterm)\b/.test(low)) {
              return ['When is Spring 2027 Phase-2 advising?', 'Course drop deadline?', 'Final exam schedule?'];
            }
            if (/\b(lab|room|equipment)\b/.test(low)) {
              return ['Which lab rooms are used for EEE courses?', 'EEE 141L credits?', 'Lab report rules?'];
            }
            return ['EEE 141 prerequisite?', '261 batch tuition koto?', 'Can I retake a B+?'];
          })();

    if (effectiveFollowUps.length > 0) {
      const wrap = document.createElement('div');
      wrap.className = 'askai-chips';
      wrap.setAttribute('aria-label', 'Related questions');
      for (const q of effectiveFollowUps.slice(0, 3)) {
        const clean = q.trim();
        if (!clean) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'askai-chip';
        btn.textContent = clean;
        btn.addEventListener('click', () => {
          void sendQuestion(clean);
        });
        wrap.appendChild(btn);
      }
      row.appendChild(wrap);
    }

    if (options.pageLinks && options.pageLinks.length > 0) {
      const wrap = document.createElement('div');
      wrap.className = 'askai-chips';
      wrap.setAttribute('aria-label', 'Useful pages');
      for (const pl of options.pageLinks) {
        const safePath = isSafeRelativePageLink(pl.url);
        if (!safePath || !pl.label) continue;
        const a = document.createElement('a');
        a.className = 'askai-chip askai-chip--link';
        a.href = safePath;
        a.textContent = pl.label;
        wrap.appendChild(a);
      }
      row.appendChild(wrap);
    }

    if (options.retryPrompt && options.retryRows) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'askai-retry';
      retryBtn.textContent = 'Retry';
      retryBtn.setAttribute('aria-label', 'Retry last question');
      retryBtn.addEventListener('click', () => {
        if (!busy) void sendQuestion(options.retryPrompt!, options.retryRows);
      });
      row.appendChild(retryBtn);
    }

    // Instant tappable course cards inside TIPOLI replies (up to 3 mentioned courses)
    if (mentionedCourses.length > 0) {
      const mentioned = mentionedCourses;
        const cardsWrap = document.createElement('div');
        cardsWrap.className = 'askai-course-cards';
        for (const c of mentioned) {
          const card = document.createElement('a');
          card.className = 'askai-course-card';
          card.href = '/courses';

          const top = document.createElement('div');
          top.className = 'askai-course-card-top';
          const codeEl = document.createElement('strong');
          codeEl.textContent = c.code;
          const metaEl = document.createElement('span');
          const labLabel = c.lab === 'yes' ? ' · Lab' : '';
          const semLabel = typeof c.semester === 'number' ? ` · Sem ${c.semester}` : '';
          metaEl.textContent = `${c.credits} cr${labLabel}${semLabel}`;
          top.append(codeEl, metaEl);

          const titleEl = document.createElement('div');
          titleEl.className = 'askai-course-card-title';
          titleEl.textContent = c.title;

          card.append(top, titleEl);

          if (c.prerequisiteRule && c.prerequisiteRule !== 'None') {
            const preEl = document.createElement('div');
            preEl.className = 'askai-course-card-pre';
            preEl.textContent = `Prereq: ${c.prerequisiteRule}`;
            card.appendChild(preEl);
          }

          cardsWrap.appendChild(card);
        }
        row.appendChild(cardsWrap);
      }
    const appendCopyButton = (targetRow: HTMLElement): void => {
      if (!copyableText) return;
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'askai-fb-btn askai-copy-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.setAttribute('aria-label', 'Copy answer');
      copyBtn.addEventListener('click', () => {
        void (async () => {
          try {
            await navigator.clipboard.writeText(copyableText);
            copyBtn.textContent = 'Copied!';
            window.setTimeout(() => {
              copyBtn.textContent = 'Copy';
            }, 1600);
          } catch {
            copyBtn.textContent = 'Failed';
            window.setTimeout(() => {
              copyBtn.textContent = 'Copy';
            }, 1600);
          }
        })();
      });
      targetRow.appendChild(copyBtn);
    };

    if (
      reportsAvailable &&
      options.feedback &&
      reportUrl &&
      !NON_FEEDBACK_SOURCES.has(options.feedback.source)
    ) {
      const fb = options.feedback;
      const fbWrap = document.createElement('div');
      fbWrap.className = 'askai-feedback';

      const status = document.createElement('span');
      status.className = 'askai-fb-status';
      status.setAttribute('aria-live', 'polite');

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'askai-fb-btn';
      upBtn.textContent = 'Helpful';
      upBtn.setAttribute('aria-label', 'Mark answer helpful');

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'askai-fb-btn';
      downBtn.textContent = 'Not helpful';
      downBtn.setAttribute('aria-label', 'Mark answer not helpful');

      const reportBox = document.createElement('div');
      reportBox.className = 'askai-report-box';
      reportBox.hidden = true;

      const notice = document.createElement('p');
      notice.className = 'askai-report-note';
      notice.textContent =
        'Optional: report this question to improve TIPOLI. Student IDs, emails, and phones are removed; auto-deleted after 30 days.';

      const reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.className = 'askai-report-btn';
      reportBtn.textContent = 'Report';

      reportBox.appendChild(notice);
      reportBox.appendChild(reportBtn);

      upBtn.addEventListener('click', () => {
        upBtn.disabled = true;
        downBtn.disabled = true;
        reportBox.hidden = true;
        status.textContent = 'Thanks for the feedback.';
      });

      downBtn.addEventListener('click', () => {
        upBtn.disabled = true;
        downBtn.disabled = true;
        reportBox.hidden = false;
        scrollToBottom();
      });

      reportBtn.addEventListener('click', () => {
        reportBtn.disabled = true;
        status.textContent = 'Sending...';
        void (async () => {
          try {
            const resp = await fetch(reportUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                question: fb.question,
                source: fb.source,
                matchedId: fb.matchedId || null,
                reason: 'thumbs_down_report'
              })
            });
            if (resp.ok) {
              reportBox.hidden = true;
              status.textContent = 'Reported (auto-deletes in 30 days).';
            } else if (resp.status === 503) {
              reportsAvailable = false;
              hideAllFeedbackElements();
            } else {
              let errData: { error?: unknown } = {};
              try {
                errData = (await resp.json()) as { error?: unknown };
              } catch {
                errData = {};
              }
              reportBtn.disabled = false;
              status.textContent =
                typeof errData.error === 'string' && errData.error.trim()
                  ? errData.error.trim()
                  : 'Could not save report right now.';
            }
          } catch {
            reportBtn.disabled = false;
            status.textContent = 'Could not reach report service.';
          }
        })();
      });

      fbWrap.appendChild(upBtn);
      fbWrap.appendChild(downBtn);
      appendCopyButton(fbWrap);
      fbWrap.appendChild(status);
      row.appendChild(fbWrap);
      row.appendChild(reportBox);
    }
  }

  function appendMessage(role: 'user' | 'bot' | 'error' | 'note', text: string): HTMLElement {
    const row = document.createElement('div');
    row.className = `askai-row ${role === 'user' ? 'askai-row--user' : 'askai-row--bot'}`;

    const bubble = document.createElement('div');
    bubble.className =
      role === 'user'
        ? 'askai-bubble askai-bubble--user'
        : role === 'error'
          ? 'askai-bubble askai-bubble--bot askai-bubble--error'
          : role === 'note'
            ? 'askai-bubble askai-bubble--bot askai-bubble--note'
            : 'askai-bubble askai-bubble--bot';
    renderSafePlainText(bubble, text);
    row.appendChild(bubble);

    messages!.appendChild(row);
    scrollToBottom();
    return row;
  }

  function appendTyping(): HTMLElement {
    const row = document.createElement('div');
    row.className = 'askai-row askai-row--bot';
    const bubble = document.createElement('div');
    bubble.className = 'askai-bubble askai-bubble--bot askai-typing';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-label', 'TIPOLI is typing');
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement('span');
      dot.className = 'askai-dot';
      bubble.appendChild(dot);
    }
    row.appendChild(bubble);
    messages!.appendChild(row);
    scrollToBottom();
    return row;
  }

  function buildWelcomeAndStarters(): void {
    if (!messages) return;
    messages.textContent = '';

    if (isPageMode) {
      if (clearBtn) clearBtn.hidden = true;
      return;
    }

    const welcome = document.createElement('div');
    welcome.className = 'askai-welcome';
    const p = document.createElement('p');
    p.className = 'askai-welcome-text';
    p.textContent = "Hi, I'm TIPOLI. Ask about NSU BS-EEE courses, policies, labs, or notices.";
    welcome.appendChild(p);
    messages.appendChild(welcome);

    const starterWrap = document.createElement('div');
    starterWrap.id = 'askAiStarters';
    starterWrap.className = 'askai-starters';
    starterWrap.setAttribute('role', 'group');
    starterWrap.setAttribute('aria-label', 'Quick categories');

    for (const item of defaultStarters) {
      if (!item.prompt) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'askai-starter';
      btn.dataset.askaiStarter = item.prompt;
      btn.dataset.askaiLabel = item.label;
      btn.textContent = item.label || item.prompt;
      btn.addEventListener('click', () => {
        void sendQuestion(item.prompt);
      });
      starterWrap.appendChild(btn);
    }
    messages.appendChild(starterWrap);
  }

  function setBusy(state: boolean): void {
    busy = state;
    if (input) input.disabled = state;
    syncComposerState();
  }

  function saveHandoffState(): void {
    try {
      const payload = {
        sessionId: chatSessionId,
        history: history.slice(-MAX_LOCAL_HISTORY),
        transcript: transcript.slice(-40),
        draft: input?.value || '',
        reportsAvailable,
        lastValidReply
      };
      sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors (private browsing / restricted storage)
    }
  }

  function clearHandoffState(): void {
    try {
      sessionStorage.removeItem(HANDOFF_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function restoreHandoffState(): void {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(HANDOFF_KEY);
      if (raw !== null) sessionStorage.removeItem(HANDOFF_KEY);
    } catch {
      return;
    }
    if (!raw) return;

    let parsed: HandoffState | null = null;
    try {
      parsed = JSON.parse(raw) as HandoffState;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    if (typeof parsed.sessionId === 'string' && parsed.sessionId.trim()) {
      chatSessionId = parsed.sessionId.trim();
    }
    if (typeof parsed.reportsAvailable === 'boolean') {
      reportsAvailable = parsed.reportsAvailable;
    }
    if (Array.isArray(parsed.history)) {
      history = parsed.history
        .filter(
          (t): t is HistoryTurn =>
            Boolean(t) &&
            typeof t === 'object' &&
            ((t as HistoryTurn).role === 'user' || (t as HistoryTurn).role === 'model') &&
            typeof (t as HistoryTurn).text === 'string'
        )
        .slice(-MAX_LOCAL_HISTORY);
    }
    if (parsed.lastValidReply && typeof parsed.lastValidReply === 'object') {
      const lvr = parsed.lastValidReply as CachedReply;
      if (typeof lvr.reply === 'string' && typeof lvr.source === 'string') {
        lastValidReply = lvr;
      }
    }
    if (typeof parsed.draft === 'string' && input) {
      input.value = parsed.draft.slice(0, MAX_CHARS);
    }

    if (Array.isArray(parsed.transcript) && parsed.transcript.length > 0) {
      for (const item of parsed.transcript) {
        if (!item || typeof item !== 'object') continue;
        const turn = item as SavedTurn;
        if (
          (turn.role !== 'user' && turn.role !== 'bot' && turn.role !== 'note') ||
          typeof turn.text !== 'string' ||
          !turn.text
        ) {
          continue;
        }
        transcript.push(turn);
        const row = appendMessage(turn.role, turn.text);
        if (turn.role === 'bot') {
          appendMetaAndActions(row, {
            sourceLabel: typeof turn.sourceLabel === 'string' ? turn.sourceLabel : undefined,
            sourceUrl: typeof turn.sourceUrl === 'string' ? turn.sourceUrl : undefined,
            lastVerified: typeof turn.lastVerified === 'string' ? turn.lastVerified : undefined,
            followUps: Array.isArray(turn.followUps)
              ? turn.followUps.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
              : undefined,
            pageLinks: Array.isArray(turn.pageLinks)
              ? turn.pageLinks.filter(
                  (pl): pl is PageLink =>
                    Boolean(pl) &&
                    typeof pl === 'object' &&
                    typeof pl.label === 'string' &&
                    typeof pl.url === 'string'
                )
              : undefined
          });
        }
      }
      if (transcript.length > 0 && clearBtn) {
        clearBtn.hidden = false;
      }
    }
  }

  function replayCachedReply(entry: CachedReply, questionForHistory?: string): void {
    const displayText = stripDuplicateTrailingSource(entry.reply, entry.sourceUrl, entry.sourceLabel);
    const botRow = appendMessage('bot', displayText);
    transcript.push({
      role: 'bot',
      text: displayText,
      sourceLabel: entry.sourceLabel,
      sourceUrl: entry.sourceUrl,
      lastVerified: entry.lastVerified,
      followUps: entry.followUps,
      pageLinks: entry.pageLinks
    });
    appendMetaAndActions(botRow, {
      sourceLabel: entry.sourceLabel,
      sourceUrl: entry.sourceUrl,
      lastVerified: entry.lastVerified,
      followUps: entry.followUps,
      pageLinks: entry.pageLinks
    });
    scrollAfterBotReply(botRow);

    if (
      questionForHistory &&
      (history.length === 0 ||
        history[history.length - 1].role !== 'model' ||
        history[history.length - 1].text !== entry.reply)
    ) {
      history.push({ role: 'user', text: questionForHistory });
      history.push({ role: 'model', text: entry.reply });
      if (history.length > MAX_LOCAL_HISTORY) {
        history = history.slice(-MAX_LOCAL_HISTORY);
      }
    }
  }

  async function sendQuestion(rawQuestion: string, replaceRows?: HTMLElement[]): Promise<void> {
    const question = rawQuestion.trim();
    if (!question || busy) return;
    if (question.length > MAX_CHARS) {
      appendMessage('error', `Please keep your question under ${MAX_CHARS} characters.`);
      return;
    }

    if (replaceRows && replaceRows.length > 0) {
      for (const el of replaceRows) el.remove();
      if (transcript.length > 0 && transcript[transcript.length - 1].role === 'user' && transcript[transcript.length - 1].text === question) {
        transcript.pop();
      }
    }

    if (!isPageMode) {
      const activeStarters = document.getElementById('askAiStarters');
      if (activeStarters) activeStarters.hidden = true;
    } else if (clearBtn) {
      clearBtn.hidden = false;
    }

    const userRow = appendMessage('user', question);
    transcript.push({ role: 'user', text: question });
    if (input) {
      input.value = '';
      syncComposerState();
      if (!canAutoFocus()) {
        input.blur();
      }
    }

    if (isRepeatCommand(question)) {
      if (lastValidReply && isExpiryValid(lastValidReply.expiry)) {
        replayCachedReply(lastValidReply);
      } else {
        lastValidReply = null;
        appendMessage('note', 'Nothing to repeat yet. Please ask a question first.');
      }
      if (canAutoFocus()) input?.focus();
      return;
    }

    const isFollowUpMessage = history.length > 0 || isFollowUpForClientCache(question);
    const cacheKey = isFollowUpMessage ? '' : normalizeCacheKey(question);
    if (cacheKey) {
      const cached = replyCache.get(cacheKey);
      if (cached) {
        if (isExpiryValid(cached.expiry)) {
          lastValidReply = cached;
          replayCachedReply(cached, question);
          if (canAutoFocus()) input?.focus();
          return;
        }
        replyCache.delete(cacheKey);
      }
    }

    if (!apiUrl) {
      appendMessage('error', 'TIPOLI is not connected yet. Please browse Course Map, Notices, and Infos.');
      return;
    }

    const myGeneration = chatGeneration;
    cancelActiveRequest();
    const controller = new AbortController();
    activeController = controller;
    let timedOut = false;
    activeTimeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    setBusy(true);
    const typingRow = appendTyping();

    try {
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: question,
          history: history.slice(-MAX_LOCAL_HISTORY),
          sessionId: chatSessionId
        })
      });

      if (myGeneration !== chatGeneration) return;
      typingRow.remove();

      let data: ChatResponsePayload = {};
      try {
        data = (await resp.json()) as ChatResponsePayload;
      } catch {
        data = {};
      }

      if (myGeneration !== chatGeneration) return;

      if (!resp.ok) {
        const friendly =
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : resp.status === 429
              ? 'TIPOLI is busy right now. Please wait a few seconds and try again.'
              : 'TIPOLI could not reply right now. Please try again shortly.';
        const errRow = appendMessage('error', friendly);
        appendMetaAndActions(errRow, { retryPrompt: question, retryRows: [userRow, errRow] });
        scrollToBottom();
        return;
      }

      if (typeof data.reportsEnabled === 'boolean') {
        reportsAvailable = data.reportsEnabled;
        if (!reportsAvailable) {
          hideAllFeedbackElements();
        }
      }

      const replyText = typeof data.reply === 'string' ? data.reply.trim() : '';
      if (!replyText) {
        const errRow = appendMessage('error', 'No reply received. Please try again.');
        appendMetaAndActions(errRow, { retryPrompt: question, retryRows: [userRow, errRow] });
        scrollToBottom();
        return;
      }

      const followUps = Array.isArray(data.followUps)
        ? data.followUps.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const pageLinks = Array.isArray(data.pageLinks)
        ? data.pageLinks.filter(
            (x): x is PageLink =>
              Boolean(x) &&
              typeof x === 'object' &&
              typeof (x as PageLink).label === 'string' &&
              typeof (x as PageLink).url === 'string'
          )
        : [];
      const sourceStr = typeof data.source === 'string' ? data.source : 'ai';
      const sourceLabel = typeof data.sourceLabel === 'string' ? data.sourceLabel : undefined;
      const sourceUrl = typeof data.sourceUrl === 'string' ? data.sourceUrl : undefined;
      const lastVerified = typeof data.lastVerified === 'string' ? data.lastVerified : undefined;
      const matchedId = typeof data.matchedId === 'string' ? data.matchedId : undefined;
      const rawExpiry = data.expiry;
      const hasValidExpiryField = rawExpiry === undefined || rawExpiry === null;
      const expiry =
        typeof rawExpiry === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawExpiry.trim())
          ? rawExpiry.trim().slice(0, 10)
          : null;
      const canTrustExpiry = hasValidExpiryField || expiry !== null;

      const displayText = stripDuplicateTrailingSource(replyText, sourceUrl, sourceLabel);
      const botRow = appendMessage('bot', displayText);
      transcript.push({
        role: 'bot',
        text: displayText,
        sourceLabel,
        sourceUrl,
        lastVerified,
        followUps,
        pageLinks
      });

      appendMetaAndActions(botRow, {
        sourceLabel,
        sourceUrl,
        lastVerified,
        followUps,
        pageLinks,
        feedback:
          reportsAvailable && !NON_FEEDBACK_SOURCES.has(sourceStr)
            ? {
                question,
                source: sourceStr,
                matchedId
              }
            : undefined
      });
      scrollAfterBotReply(botRow);

      if (
        cacheKey &&
        !isFollowUpMessage &&
        data.cacheable !== false &&
        CACHEABLE_SOURCES.has(sourceStr) &&
        data.privacyWarning !== true &&
        canTrustExpiry &&
        isExpiryValid(expiry)
      ) {
        const entry: CachedReply = {
          reply: replyText,
          source: sourceStr,
          matchedId,
          sourceLabel,
          sourceUrl,
          lastVerified,
          expiry,
          followUps,
          pageLinks
        };
        replyCache.set(cacheKey, entry);
        lastValidReply = entry;
      }

      if (data.privacyWarning === true) {
        const noteText = "Reminder: Don't share student IDs, phone numbers, emails, or passwords.";
        appendMessage('note', noteText);
        transcript.push({ role: 'note', text: noteText });
      }

      if (data.source !== 'fallback' && sourceStr !== 'smalltalk') {
        history.push({ role: 'user', text: question });
        history.push({ role: 'model', text: replyText });
        if (history.length > MAX_LOCAL_HISTORY) {
          history = history.slice(-MAX_LOCAL_HISTORY);
        }
      }
    } catch {
      if (myGeneration !== chatGeneration) return;
      typingRow.remove();
      const errMsg = timedOut
        ? 'TIPOLI took too long to reply. Please try again.'
        : 'TIPOLI is temporarily unreachable. Please try again in a moment.';
      const errRow = appendMessage('error', errMsg);
      appendMetaAndActions(errRow, { retryPrompt: question, retryRows: [userRow, errRow] });
      scrollToBottom();
    } finally {
      if (myGeneration === chatGeneration) {
        cancelActiveRequest();
        setBusy(false);
        if (canAutoFocus()) {
          input?.focus();
        }
      }
    }
  }

  // Swipe-down gesture on mobile grabber/header to dismiss sheet naturally.
  function attachSwipeClose(el: HTMLElement | null): void {
    if (!el || !panel) return;
    let startY: number | null = null;
    let currentDelta = 0;

    el.addEventListener(
      'touchstart',
      (e) => {
        if (!mobileMql.matches || panel.hidden) return;
        const target = e.target as HTMLElement | null;
        if (target && target.closest('button')) return;
        startY = e.touches[0]?.clientY ?? null;
        currentDelta = 0;
        panel.style.transition = 'none';
      },
      { passive: true }
    );

    el.addEventListener(
      'touchmove',
      (e) => {
        if (startY === null || !mobileMql.matches) return;
        const y = e.touches[0]?.clientY ?? startY;
        const delta = Math.max(0, y - startY);
        currentDelta = delta;
        panel.style.transform = delta > 0 ? `translateY(${delta}px)` : '';
      },
      { passive: true }
    );

    const endSwipe = () => {
      if (startY === null) return;
      startY = null;
      panel.style.transition = 'transform 160ms ease';
      if (currentDelta > 72) {
        panel.style.transform = '';
        panel.style.transition = '';
        setOpen(false);
      } else {
        panel.style.transform = '';
        window.setTimeout(() => {
          if (panel) panel.style.transition = '';
        }, 170);
      }
      currentDelta = 0;
    };

    el.addEventListener('touchend', endSwipe, { passive: true });
    el.addEventListener('touchcancel', endSwipe, { passive: true });
  }

  if (!isPageMode && launcher) {
    launcher.addEventListener('click', () => {
      setOpen(!isOpen);
    });

    backdrop?.addEventListener('click', () => {
      setOpen(false, false);
    });
    backdrop?.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );
    backdrop?.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );

    closeBtn?.addEventListener('click', () => {
      setOpen(false);
    });

    maximizeBtn?.addEventListener('click', () => {
      saveHandoffState();
    });

    document.addEventListener('pointerdown', (e) => {
      if (!isOpen) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (panel.contains(target) || launcher.contains(target)) return;
      setOpen(false, false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        setOpen(false, true);
      }
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncMobileViewport);
      window.visualViewport.addEventListener('scroll', syncMobileViewport);
    }
    mobileMql.addEventListener('change', () => {
      if (!panel.hidden) {
        syncScrollLock(true);
        syncMobileViewport();
        panel.setAttribute('aria-modal', mobileMql.matches ? 'true' : 'false');
      } else {
        syncScrollLock(false);
        clearMobileViewportStyles();
      }
    });

    attachSwipeClose(grabber);
    attachSwipeClose(header);
  }

  let voiceHandle: ReturnType<typeof attachVoiceInput> | null = null;
  clearBtn?.addEventListener('click', () => {
    chatGeneration += 1;
    cancelActiveRequest();
    voiceHandle?.reset();
    chatSessionId = makeEphemeralSessionId();
    history = [];
    transcript = [];
    replyCache.clear();
    lastValidReply = null;
    clearHandoffState();
    setBusy(false);
    buildWelcomeAndStarters();
    if (canAutoFocus()) {
      input.focus();
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void sendQuestion(input.value);
  });

  input.addEventListener('input', syncComposerState);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input.value);
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-askai-starter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.askaiStarter || '';
      void sendQuestion(q);
    });
  });

  const micBtn = document.getElementById('askAiMic') as HTMLButtonElement | null;
  const voiceLangBtn = document.getElementById('askAiVoiceLang') as HTMLButtonElement | null;
  const voiceStatusEl = document.getElementById('askAiVoiceStatus');

  if (micBtn && voiceLangBtn && voiceStatusEl) {
    voiceHandle = attachVoiceInput({
      micBtn,
      langBtn: voiceLangBtn,
      statusEl: voiceStatusEl,
      input,
      onTranscriptChange: syncComposerState,
      onFinalTranscript: (text) => {
        void sendQuestion(text);
      },
      isBusy: () => busy
    });
  }

  if (isPageMode) {
    restoreHandoffState();
  }
  syncComposerState();
  if (isPageMode && canAutoFocus()) {
    input.focus();
  }
}

initTipoli();
