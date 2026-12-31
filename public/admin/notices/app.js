// Private Role-Based Admin Dashboard (NSU Notices + IEEE/ACM Chapter Events)
// Google Sign-In verified strictly server-side by nsueee-notice-admin Worker.
// Zero emails, zero passwords, zero GitHub tokens are stored in this file.

const WORKER_URL = 'https://nsueee-notice-admin.nsueee2009.workers.dev';
const TOKEN_KEY = 'nsueee-notice-google-id-token';
const TIMEZONE = 'Asia/Dhaka';

const CHAPTER_LABELS = {
  'ieee-sb': 'IEEE SB',
  'ieee-pes': 'IEEE PES',
  'ieee-wie': 'IEEE WIE',
  'ieee-ias': 'IEEE IAS',
  acm: 'ACM'
};

const ALLOWED_NOTICE_DOMAINS = [
  'northsouth.edu', 'www.northsouth.edu', 'ece.northsouth.edu',
  'rds3.northsouth.edu', 'rds2.northsouth.edu', 'library.northsouth.edu',
  'admissions.northsouth.edu', 'drive.google.com', 'docs.google.com',
  'forms.gle', 'youtube.com', 'www.youtube.com', 'youtu.be',
  'github.com', 'ieee.org', 'www.ieee.org', 'acm.org', 'www.acm.org'
];

const ALLOWED_EVENT_DOMAINS = [
  ...ALLOWED_NOTICE_DOMAINS,
  'events.vtools.ieee.org', 'facebook.com', 'www.facebook.com',
  'instagram.com', 'www.instagram.com', 'linkedin.com', 'www.linkedin.com'
];

const ALLOWED_CHAT_DOMAINS = [
  ...ALLOWED_EVENT_DOMAINS,
  'nsueee.com', 'www.nsueee.com', 'northsouth.instructure.com',
  'ieeensusb.org', 'portal.ieeensusb.org', 'nsusc.acm.org',
  'dash.nsuacmsc.org', 'nsuacmsc.org'
];

const BANNED_CHAT_SOURCE_ROOTS = new Set([
  'https://rds3.northsouth.edu',
  'https://www.northsouth.edu/nsu-announcements'
]);

function isBannedChatSourceUrl(raw) {
  try {
    const parsed = new URL(raw);
    const root = `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
    return BANNED_CHAT_SOURCE_ROOTS.has(root);
  } catch {
    return true;
  }
}

const authGate = document.getElementById('authGate');
const authStatus = document.getElementById('authStatus');
const authError = document.getElementById('authError');
const googleBtnWrap = document.getElementById('googleBtnWrap');
const dashboard = document.getElementById('dashboard');
const sessionWarn = document.getElementById('sessionWarn');
const signOutBtn = document.getElementById('signOutBtn');
const signedInUser = document.getElementById('signedInUser');
const roleSummary = document.getElementById('roleSummary');
const tabNotices = document.getElementById('tabNotices');
const tabEvents = document.getElementById('tabEvents');
const tabChatQa = document.getElementById('tabChatQa');
const tabAllQ = document.getElementById('tabAllQ');
const tabNoticesCount = document.getElementById('tabNoticesCount');
const tabEventsCount = document.getElementById('tabEventsCount');
const tabChatQaCount = document.getElementById('tabChatQaCount');
const tabAllQCount = document.getElementById('tabAllQCount');
const panelNotices = document.getElementById('panelNotices');
const panelEvents = document.getElementById('panelEvents');
const panelChatQa = document.getElementById('panelChatQa');
const panelAllQ = document.getElementById('panelAllQ');

// Notices DOM
const formHeading = document.getElementById('formHeading');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const form = document.getElementById('noticeForm');
const publishBtn = document.getElementById('publishBtn');
const clearFormBtn = document.getElementById('clearFormBtn');
const formStatus = document.getElementById('formStatus');
const refreshBtn = document.getElementById('refreshBtn');
const listStatus = document.getElementById('listStatus');
const noticesList = document.getElementById('noticesList');
const noticePendingWrap = document.getElementById('noticePendingWrap');
const listSearch = document.getElementById('listSearch');
const filterTabs = document.querySelectorAll('#panelNotices .ad-tab');

const fTitle = document.getElementById('fTitle');
const fCategory = document.getElementById('fCategory');
const fPublished = document.getElementById('fPublished');
const fStart = document.getElementById('fStart');
const fEnd = document.getElementById('fEnd');
const fUrl = document.getElementById('fUrl');
const urlHint = document.getElementById('urlHint');
const fSource = document.getElementById('fSource');
const fSummary = document.getElementById('fSummary');
const summaryCount = document.getElementById('summaryCount');
const fBody = document.getElementById('fBody');
const fUrgent = document.getElementById('fUrgent');
const fPinned = document.getElementById('fPinned');

// Events DOM
const evFormHeading = document.getElementById('evFormHeading');
const evCancelEditBtn = document.getElementById('evCancelEditBtn');
const eventForm = document.getElementById('eventForm');
const evChapter = document.getElementById('evChapter');
const evSemester = document.getElementById('evSemester');
const evTitle = document.getElementById('evTitle');
const evStart = document.getElementById('evStart');
const evEnd = document.getElementById('evEnd');
const evVenue = document.getElementById('evVenue');
const evFee = document.getElementById('evFee');
const evAudience = document.getElementById('evAudience');
const evRegUrl = document.getElementById('evRegUrl');
const evUrlHint = document.getElementById('evUrlHint');
const evRegDeadline = document.getElementById('evRegDeadline');
const evDropzone = document.getElementById('evDropzone');
const evDropText = document.getElementById('evDropText');
const evPosterFile = document.getElementById('evPosterFile');
const evPosterPreviewWrap = document.getElementById('evPosterPreviewWrap');
const evPosterPreviewImg = document.getElementById('evPosterPreviewImg');
const evPosterInfo = document.getElementById('evPosterInfo');
const evPosterClearBtn = document.getElementById('evPosterClearBtn');
const evPosterAlt = document.getElementById('evPosterAlt');
const evSummary = document.getElementById('evSummary');
const evSummaryCount = document.getElementById('evSummaryCount');
const evBody = document.getElementById('evBody');
const evFormStatus = document.getElementById('evFormStatus');
const evPublishBtn = document.getElementById('evPublishBtn');
const evClearBtn = document.getElementById('evClearBtn');
const evRefreshBtn = document.getElementById('evRefreshBtn');
const evChapterTabs = document.getElementById('evChapterTabs');
const evListSearch = document.getElementById('evListSearch');
const evListStatus = document.getElementById('evListStatus');
const eventPendingWrap = document.getElementById('eventPendingWrap');
const eventsList = document.getElementById('eventsList');

// Chat Q&A DOM (main admins only)
const qaRefreshBtn = document.getElementById('qaRefreshBtn');
const chatQaPendingWrap = document.getElementById('chatQaPendingWrap');
const qaStatus = document.getElementById('qaStatus');
const qaPendingCount = document.getElementById('qaPendingCount');
const qaPendingStatus = document.getElementById('qaPendingStatus');
const qaPendingList = document.getElementById('qaPendingList');
const qaForm = document.getElementById('qaForm');
const qaManualHeading = document.getElementById('qaManualHeading');
const qaCancelCandidateBtn = document.getElementById('qaCancelCandidateBtn');
const qaQuestion = document.getElementById('qaQuestion');
const qaExtraVariants = document.getElementById('qaExtraVariants');
const qaAnswer = document.getElementById('qaAnswer');
const qaAnswerCount = document.getElementById('qaAnswerCount');
const qaLang = document.getElementById('qaLang');
const qaTopic = document.getElementById('qaTopic');
const qaExpiryMode = document.getElementById('qaExpiryMode');
const qaExpiryDateWrap = document.getElementById('qaExpiryDateWrap');
const qaExpiryDate = document.getElementById('qaExpiryDate');
const qaSourceLabel = document.getElementById('qaSourceLabel');
const qaSourceUrl = document.getElementById('qaSourceUrl');
const qaApproveBtn = document.getElementById('qaApproveBtn');
const qaClearBtn = document.getElementById('qaClearBtn');
const qaApprovedSearch = document.getElementById('qaApprovedSearch');
const qaApprovedStatus = document.getElementById('qaApprovedStatus');
const qaApprovedList = document.getElementById('qaApprovedList');

// All Questions DOM (main admins only)
const allQRefreshBtn = document.getElementById('allQRefreshBtn');
const allQFilterTabs = document.querySelectorAll('#allQFilterTabs .ad-tab');
const allQSearch = document.getElementById('allQSearch');
const allQStatus = document.getElementById('allQStatus');
const allQListStatus = document.getElementById('allQListStatus');
const allQList = document.getElementById('allQList');
const allQFormHeading = document.getElementById('allQFormHeading');
const allQCancelBtn = document.getElementById('allQCancelBtn');
const allQForm = document.getElementById('allQForm');
const allQQuestion = document.getElementById('allQQuestion');
const allQExtraVariants = document.getElementById('allQExtraVariants');
const allQAnswer = document.getElementById('allQAnswer');
const allQAnswerCount = document.getElementById('allQAnswerCount');
const allQLang = document.getElementById('allQLang');
const allQTopic = document.getElementById('allQTopic');
const allQExpiryMode = document.getElementById('allQExpiryMode');
const allQExpiryDateWrap = document.getElementById('allQExpiryDateWrap');
const allQExpiryDate = document.getElementById('allQExpiryDate');
const allQSourceLabel = document.getElementById('allQSourceLabel');
const allQSourceUrl = document.getElementById('allQSourceUrl');
const allQPublishBtn = document.getElementById('allQPublishBtn');
const allQClearBtn = document.getElementById('allQClearBtn');

function readToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function writeToken(t) {
  try { sessionStorage.setItem(TOKEN_KEY, t); } catch { /* ignore blocked storage */ }
}
function clearToken() {
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore blocked storage */ }
}

let idToken = readToken();
let sessionRoles = { canNotices: false, isMainAdmin: false, chapters: [] };
let sessionTimer = null;

let editingNotice = null;
let cachedNotices = [];
let activeNoticeFilter = 'all';

let editingEvent = null;
let cachedEvents = [];
let cachedPendingPrs = [];
let cachedQaPending = [];
let cachedQaApproved = [];
let cachedAllQuestions = [];
let activeQaCandidate = null;
let activeAllQItem = null;
let activeAllQFilter = 'all';
let activeEventChapter = 'all';
let preparedPoster = null;
let currentPosterLabel = '';

function todayDhaka() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function defaultSemesterTag() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (m <= 4) return `Spring ${y}`;
  if (m <= 8) return `Summer ${y}`;
  return `Fall ${y}`;
}

function showAlert(el, msg, type = 'ok') {
  if (!el) return;
  el.textContent = msg;
  el.className = `ad-alert ${type === 'err' ? 'ad-alert-err' : type === 'warn' ? 'ad-alert-warn' : 'ad-alert-ok'}`;
  el.hidden = false;
}

function showAlertWithLink(el, msg, href, text, type = 'warn') {
  if (!el) return;
  el.textContent = '';
  el.append(document.createTextNode(`${msg} `));
  let safeHref = '';
  if (href) {
    try {
      const parsed = new URL(href);
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'github.com') {
        safeHref = parsed.href;
      }
    } catch { /* ignore invalid link */ }
  }
  if (safeHref) {
    const a = document.createElement('a');
    a.href = safeHref;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.color = 'inherit';
    a.style.textDecoration = 'underline';
    a.textContent = text || 'Open PR →';
    el.appendChild(a);
  }
  el.className = `ad-alert ${type === 'err' ? 'ad-alert-err' : type === 'ok' ? 'ad-alert-ok' : 'ad-alert-warn'}`;
  el.hidden = false;
}

function hideAlert(el) { if (el) el.hidden = true; }

function isSafePosterPath(raw, chapter) {
  if (typeof raw !== 'string') return false;
  const re = new RegExp(`^/media/events/${chapter}/[a-z0-9][a-z0-9-]{1,80}\\.webp$`);
  return re.test(raw);
}

function isAllowedUrl(raw, domains) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return domains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function slugify(s) {
  const base = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 56);
  return base || `item-${Date.now().toString(36).slice(-4)}`;
}

function toDatetimeLocalValue(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return m ? m[1] : '';
}

function parseDhakaDateMs(raw) {
  if (!raw) return NaN;
  const s = String(raw).trim();
  const hasOffset = /[zZ]|[+-]\d{2}:\d{2}$/.test(s);
  return Date.parse(hasOffset ? s : `${s}+06:00`);
}

function findUnsafeContentIssue(text, label, allowedDomains) {
  if (!text) return '';
  if (/<[a-z/!]/i.test(text)) return `${label} cannot contain raw HTML tags.`;
  if (/\b(?:javascript|vbscript|data)\s*:/i.test(text)) return `${label} contains a disallowed link scheme.`;
  if (/\bhttp:\/\//i.test(text)) return `Remove plain http:// links from ${label} (use https:// only).`;
  if (Array.isArray(allowedDomains)) {
    for (const m of text.matchAll(/https:\/\/[^\s"'<>]+/gi)) {
      let cleaned = m[0].replace(/[.,;:!?]+$/, '');
      while (cleaned.endsWith(')') && (cleaned.match(/\(/g) || []).length < (cleaned.match(/\)/g) || []).length) {
        cleaned = cleaned.slice(0, -1);
      }
      if (!isAllowedUrl(cleaned, allowedDomains)) {
        return `${label} contains a non-approved link (${cleaned.slice(0, 60)}).`;
      }
    }
  }
  return '';
}

function formatAgeShort(iso) {
  const ms = Date.parse(iso || '');
  if (Number.isNaN(ms)) return '';
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function checkStateBadgeInfo(checks) {
  const state = checks?.state || 'none';
  if (state === 'failure') return { text: 'FAILED', cls: 'ad-pill is-urgent' };
  if (state === 'in_progress') return { text: 'RUNNING', cls: 'ad-pill is-active' };
  if (state === 'queued') return { text: 'QUEUED ON GITHUB', cls: 'ad-pill is-warn' };
  if (state === 'success') return { text: 'READY TO MERGE', cls: 'ad-pill is-ok' };
  return { text: 'WAITING', cls: 'ad-pill is-warn' };
}

function safeGithubUrl(href) {
  try {
    const parsed = new URL(href || '');
    if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'github.com') return parsed.href;
  } catch { /* ignore invalid */ }
  return '';
}

// Decode JWT exp purely for gentle UI expiry warning (real verification is always server-side)
function checkSessionExpiry() {
  if (!idToken || !sessionWarn) return;
  try {
    const parts = idToken.split('.');
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded));
    const secLeft = (payload.exp || 0) - Math.floor(Date.now() / 1000);
    if (secLeft <= 0) {
      sessionWarn.textContent = 'Your Google sign-in expired. Click "Sign out" and sign in again before publishing (your form text is safe).';
      sessionWarn.hidden = false;
    } else if (secLeft <= 300) {
      sessionWarn.textContent = `Heads up: your sign-in expires in ${Math.max(1, Math.ceil(secLeft / 60))} minute(s).`;
      sessionWarn.hidden = false;
    } else {
      sessionWarn.hidden = true;
    }
  } catch {
    sessionWarn.hidden = true;
  }
}

async function apiFetch(path, options = {}) {
  return fetch(`${WORKER_URL}${path}`, {
    ...options,
    headers: {
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
}

// Fast check-aware auto-merge poll (stops immediately on failure or prolonged GitHub runner queueing)
async function finishAutoMerge(prNumber, statusEl, successMsg, prUrl, initialChecks) {
  const initState = initialChecks?.state || 'none';
  if (initState === 'failure') {
    showAlertWithLink(statusEl, initialChecks.summary || `GitHub check failed on PR #${prNumber}:`, prUrl, 'Open PR →', 'err');
    await loadPendingPrs();
    return false;
  }
  const initLabel = initialChecks?.summary ? `${initialChecks.summary}` : 'waiting for GitHub checks';
  showAlertWithLink(statusEl, `PR #${prNumber} opened — ${initLabel}`, prUrl, 'Open PR →', 'warn');

  let queuedPolls = initState === 'queued' ? 1 : 0;
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 3500));
    try {
      const mr = await apiFetch(`/merge-pr/${prNumber}`, { method: 'POST' });
      const mj = await mr.json().catch(() => ({}));
      if (mr.status === 401 || mr.status === 403) {
        showAlertWithLink(statusEl, mj.error || `Session expired while merging PR #${prNumber}.`, prUrl, 'Open PR →', 'err');
        return false;
      }
      if (mj.merged) {
        showAlert(statusEl, `${successMsg} Merged automatically — live in ~30–60s.`, 'ok');
        await loadPendingPrs();
        return true;
      }
      if (!mj.pending) {
        showAlertWithLink(statusEl, mj.error || `Checks finished — please review PR #${prNumber}:`, prUrl, 'Open PR →', 'err');
        await loadPendingPrs();
        return false;
      }
      const st = mj.checks?.state || 'none';
      if (st === 'queued') {
        queuedPolls++;
        showAlertWithLink(
          statusEl,
          `PR #${prNumber} is waiting in GitHub's runner queue (${mj.checks?.summary || 'queued'}).`,
          prUrl,
          'Open PR →',
          'warn'
        );
        if (queuedPolls >= 3) {
          showAlertWithLink(
            statusEl,
            `GitHub's automated checker is delayed in queue for PR #${prNumber} — do NOT resubmit (it will make a duplicate). Use "Pending on GitHub" on the right to retry merge or close it:`,
            prUrl,
            'Open PR →',
            'warn'
          );
          await loadPendingPrs();
          return false;
        }
      } else if (mj.checks?.summary) {
        showAlertWithLink(statusEl, `PR #${prNumber} — ${mj.checks.summary}`, prUrl, 'Open PR →', 'warn');
      }
    } catch {
      // Keep polling briefly on transient network hiccup
    }
  }
  showAlertWithLink(
    statusEl,
    `PR #${prNumber} is still waiting on GitHub checks — do NOT resubmit. Use "Pending on GitHub" on the right to retry merge or close it:`,
    prUrl,
    'Open PR →',
    'warn'
  );
  await loadPendingPrs();
  return false;
}

function renderPendingPrGroup(container, scopePrs, statusEl, reloadMain) {
  if (!container) return;
  container.replaceChildren();
  if (!scopePrs.length) {
    container.hidden = true;
    return;
  }

  const head = document.createElement('div');
  head.className = 'ad-pending-head';
  const hTitle = document.createElement('strong');
  hTitle.textContent = `Pending on GitHub (${scopePrs.length})`;
  const hNote = document.createElement('span');
  hNote.className = 'ad-muted';
  hNote.textContent = 'Waiting for GitHub checks — avoid resubmitting duplicates.';
  head.append(hTitle, hNote);
  container.appendChild(head);

  for (const pr of scopePrs) {
    const row = document.createElement('div');
    row.className = 'ad-pending-item';

    const titleLine = document.createElement('div');
    titleLine.className = 'ad-pending-title';
    titleLine.textContent = `#${pr.number} · ${pr.title || pr.headRef}`;

    const meta = document.createElement('div');
    meta.className = 'ad-pending-meta';
    const badgeInfo = checkStateBadgeInfo(pr.checks);
    const pill = document.createElement('span');
    pill.className = badgeInfo.cls;
    pill.textContent = badgeInfo.text;
    meta.appendChild(pill);
    if (pr.scope !== 'notice') {
      const chPill = document.createElement('span');
      chPill.className = 'ad-pill is-cat';
      chPill.textContent = CHAPTER_LABELS[pr.scope] || pr.scope;
      meta.appendChild(chPill);
    }
    const age = formatAgeShort(pr.createdAt);
    if (age) {
      const ageEl = document.createElement('span');
      ageEl.textContent = age;
      meta.appendChild(ageEl);
    }

    if (pr.checks?.summary) {
      const detail = document.createElement('div');
      detail.className = 'ad-pending-detail';
      detail.textContent = pr.checks.summary;
      row.append(titleLine, meta, detail);
    } else {
      row.append(titleLine, meta);
    }

    const actions = document.createElement('div');
    actions.className = 'ad-pending-actions';

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'ad-btn ad-btn-sm';
    retryBtn.textContent = 'Retry Merge';
    retryBtn.addEventListener('click', async () => {
      retryBtn.disabled = true;
      retryBtn.textContent = 'Checking...';
      try {
        const mr = await apiFetch(`/merge-pr/${pr.number}`, { method: 'POST' });
        const mj = await mr.json().catch(() => ({}));
        if (mj.merged) {
          showAlert(statusEl, `PR #${pr.number} merged — live in ~30–60s.`, 'ok');
          await Promise.all([loadPendingPrs(), reloadMain()]);
        } else if (mj.checks?.state === 'failure') {
          showAlertWithLink(statusEl, mj.error || mj.checks.summary, pr.url, 'Open PR →', 'err');
          await loadPendingPrs();
        } else {
          showAlertWithLink(statusEl, mj.checks?.summary || mj.error || `PR #${pr.number} is still waiting on GitHub.`, pr.url, 'Open PR →', 'warn');
          await loadPendingPrs();
        }
      } catch {
        showAlert(statusEl, `Network error checking PR #${pr.number}.`, 'err');
      } finally {
        retryBtn.disabled = false;
        retryBtn.textContent = 'Retry Merge';
      }
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ad-btn ad-btn-sm ad-btn-danger';
    closeBtn.textContent = 'Close PR';
    closeBtn.addEventListener('click', async () => {
      if (!window.confirm(`Close pending PR #${pr.number} ("${pr.title}") and delete its temporary branch?`)) return;
      closeBtn.disabled = true;
      closeBtn.textContent = 'Closing...';
      try {
        const dr = await apiFetch(`/merge-pr/${pr.number}`, { method: 'DELETE' });
        const dj = await dr.json().catch(() => ({}));
        if (dr.ok && dj.closed) {
          showAlert(statusEl, `Closed PR #${pr.number}.`, 'ok');
          await loadPendingPrs();
        } else {
          showAlert(statusEl, dj.error || `Could not close PR #${pr.number}.`, 'err');
          closeBtn.disabled = false;
          closeBtn.textContent = 'Close PR';
        }
      } catch {
        showAlert(statusEl, `Network error closing PR #${pr.number}.`, 'err');
        closeBtn.disabled = false;
        closeBtn.textContent = 'Close PR';
      }
    });

    actions.append(retryBtn);
    const safeUrl = safeGithubUrl(pr.url);
    if (safeUrl) {
      const link = document.createElement('a');
      link.href = safeUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'ad-btn ad-btn-sm ad-btn-ghost';
      link.textContent = 'Open ↗';
      actions.append(link);
    }
    actions.append(closeBtn);
    row.appendChild(actions);
    container.appendChild(row);
  }

  container.hidden = false;
}

function renderPendingPrs() {
  const noticePrs = cachedPendingPrs.filter((p) => p.scope === 'notice');
  const chatQaPrs = cachedPendingPrs.filter((p) => p.scope === 'chat-qa');
  const eventPrs = cachedPendingPrs.filter((p) => p.scope !== 'notice' && p.scope !== 'chat-qa');
  renderPendingPrGroup(noticePendingWrap, noticePrs, formStatus, loadNotices);
  renderPendingPrGroup(eventPendingWrap, eventPrs, evFormStatus, loadEvents);
  if (sessionRoles.isMainAdmin) {
    renderPendingPrGroup(chatQaPendingWrap, chatQaPrs, qaStatus, loadChatQa);
  }
}

async function loadPendingPrs() {
  try {
    const resp = await apiFetch('/pending-prs');
    if (!resp.ok) return;
    const json = await resp.json().catch(() => ({}));
    cachedPendingPrs = Array.isArray(json.prs) ? json.prs : [];
    renderPendingPrs();
  } catch {
    // Non-fatal: keep UI responsive
  }
}

function handleWriteSuccess(json, titleLabel, statusEl, prUrl) {
  if (json.mode === 'direct-commit') {
    showAlert(statusEl, `${titleLabel} Saved straight to main — live in ~30–60s.`, 'ok');
    return 'done';
  }
  if (json.mode === 'auto-merged') {
    showAlert(statusEl, `${titleLabel} Merged automatically — live in ~30–60s.`, 'ok');
    return 'done';
  }
  if (json.prNumber) {
    return json.reused ? 'reused-pr' : 'pr';
  }
  showAlertWithLink(statusEl, 'Unexpected response while saving. Refresh to check the list before retrying.', prUrl, 'Open PR →', 'warn');
  return 'unknown';
}

function switchMode(mode) {
  if ((mode === 'chat-qa' || mode === 'all-q') && !sessionRoles.isMainAdmin) mode = 'notices';
  if (mode === 'notices' && !sessionRoles.canNotices) mode = 'events';
  if (mode === 'events' && sessionRoles.chapters.length === 0) mode = sessionRoles.canNotices ? 'notices' : 'chat-qa';
  panelNotices.hidden = mode !== 'notices';
  panelEvents.hidden = mode !== 'events';
  if (panelChatQa) panelChatQa.hidden = mode !== 'chat-qa';
  if (panelAllQ) panelAllQ.hidden = mode !== 'all-q';
  tabNotices.classList.toggle('is-active', mode === 'notices');
  tabNotices.setAttribute('aria-selected', String(mode === 'notices'));
  tabEvents.classList.toggle('is-active', mode === 'events');
  tabEvents.setAttribute('aria-selected', String(mode === 'events'));
  if (tabChatQa) {
    tabChatQa.classList.toggle('is-active', mode === 'chat-qa');
    tabChatQa.setAttribute('aria-selected', String(mode === 'chat-qa'));
  }
  if (tabAllQ) {
    tabAllQ.classList.toggle('is-active', mode === 'all-q');
    tabAllQ.setAttribute('aria-selected', String(mode === 'all-q'));
  }
}

function showSignedOut(errMsg) {
  clearToken();
  if (sessionTimer) { clearInterval(sessionTimer); sessionTimer = null; }
  idToken = '';
  editingNotice = null;
  editingEvent = null;
  activeQaCandidate = null;
  activeAllQItem = null;
  cachedNotices = [];
  cachedEvents = [];
  cachedPendingPrs = [];
  cachedQaPending = [];
  cachedQaApproved = [];
  cachedAllQuestions = [];
  preparedPoster = null;
  currentPosterLabel = '';
  noticesList?.replaceChildren();
  eventsList?.replaceChildren();
  qaPendingList?.replaceChildren();
  qaApprovedList?.replaceChildren();
  allQList?.replaceChildren();
  noticePendingWrap?.replaceChildren();
  eventPendingWrap?.replaceChildren();
  chatQaPendingWrap?.replaceChildren();
  if (noticePendingWrap) noticePendingWrap.hidden = true;
  if (eventPendingWrap) eventPendingWrap.hidden = true;
  if (chatQaPendingWrap) chatQaPendingWrap.hidden = true;
  if (tabChatQa) tabChatQa.hidden = true;
  if (tabAllQ) tabAllQ.hidden = true;
  if (panelChatQa) panelChatQa.hidden = true;
  if (panelAllQ) panelAllQ.hidden = true;
  hideAlert(qaStatus);
  hideAlert(allQStatus);
  resetQaForm();
  resetAllQForm();
  if (signedInUser) signedInUser.textContent = '';
  if (roleSummary) roleSummary.textContent = '';
  authGate.hidden = false;
  dashboard.hidden = true;
  signOutBtn.hidden = true;
  if (sessionWarn) sessionWarn.hidden = true;
  if (errMsg) showAlert(authError, errMsg, 'err');
  else hideAlert(authError);
}

// ==================== NOTICES ====================
function syncSummaryCount() {
  const len = fSummary.value.length;
  summaryCount.textContent = `${len} / 600`;
  summaryCount.classList.toggle('is-near', len >= 540);
}

function syncUrlValidation() {
  const val = fUrl.value.trim();
  if (!val) {
    fUrl.classList.remove('is-invalid');
    urlHint.hidden = true;
    return true;
  }
  const ok = isAllowedUrl(val, ALLOWED_NOTICE_DOMAINS);
  fUrl.classList.toggle('is-invalid', !ok);
  urlHint.hidden = ok;
  if (!ok) urlHint.textContent = 'Must start with https:// and use an approved domain (e.g., northsouth.edu, docs.google.com).';
  return ok;
}

function resetNoticeForm(skipRender = false) {
  editingNotice = null;
  form.reset();
  fPublished.value = todayDhaka();
  fSource.value = 'North South University';
  fEnd.min = '';
  fUrl.classList.remove('is-invalid');
  urlHint.hidden = true;
  formHeading.textContent = 'New Notice';
  publishBtn.textContent = 'Publish Notice';
  cancelEditBtn.hidden = true;
  syncSummaryCount();
  if (!skipRender) renderNoticesList();
}

function startEditNotice(item) {
  editingNotice = { filename: item.filename, sha: item.sha };
  fTitle.value = item.data.title || '';
  const cat = item.data.category || 'General Policy';
  fCategory.value = Array.from(fCategory.options).some((o) => o.value === cat) ? cat : 'General Policy';
  fPublished.value = String(item.data.publishedAt || todayDhaka()).slice(0, 10);
  fStart.value = item.data.startDate ? String(item.data.startDate).slice(0, 10) : '';
  fEnd.value = item.data.endDate ? String(item.data.endDate).slice(0, 10) : '';
  fEnd.min = fStart.value || '';
  fUrl.value = item.data.officialUrl || '';
  fSource.value = item.data.sourceLabel || 'North South University';
  fSummary.value = item.data.summary || '';
  fBody.value = item.body || '';
  fUrgent.checked = Boolean(item.data.urgent);
  fPinned.checked = Boolean(item.data.pinned);
  syncSummaryCount();
  syncUrlValidation();
  formHeading.textContent = 'Editing Notice';
  publishBtn.textContent = 'Save Changes';
  cancelEditBtn.hidden = false;
  hideAlert(formStatus);
  renderNoticesList();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  fTitle.focus();
}

function renderNoticesList() {
  noticesList.replaceChildren();
  const today = todayDhaka();
  const q = (listSearch.value || '').trim().toLowerCase();
  let activeCount = 0;
  let archivedCount = 0;

  const filtered = cachedNotices.filter((item) => {
    const end = String(item.data.endDate || item.data.startDate || '').slice(0, 10);
    const isArchived = Boolean(end && end < today);
    if (isArchived) archivedCount++; else activeCount++;
    if (activeNoticeFilter === 'active' && isArchived) return false;
    if (activeNoticeFilter === 'archived' && !isArchived) return false;
    if (q && !`${item.data.title || ''} ${item.data.category || ''} ${item.data.summary || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  tabNoticesCount.textContent = String(cachedNotices.length);
  listStatus.textContent = cachedNotices.length === 0 ? 'No notices published yet.' : `${activeCount} active · ${archivedCount} archived`;

  if (cachedNotices.length > 0 && filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ad-empty';
    empty.textContent = 'No notices match this filter or search.';
    noticesList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const end = String(item.data.endDate || item.data.startDate || '').slice(0, 10);
    const isArchived = Boolean(end && end < today);
    const isEditing = editingNotice?.filename === item.filename;

    const card = document.createElement('div');
    card.className = `ad-item${item.data.urgent && !isArchived ? ' is-urgent' : ''}${isArchived ? ' is-archived' : ''}${isEditing ? ' is-editing' : ''}`;

    const title = document.createElement('div');
    title.className = 'ad-item-title';
    title.textContent = item.data.title || item.filename;

    const meta = document.createElement('div');
    meta.className = 'ad-item-meta';
    const statePill = document.createElement('span');
    statePill.className = `ad-pill${item.data.urgent && !isArchived ? ' is-urgent' : !isArchived ? ' is-active' : ''}`;
    statePill.textContent = isArchived ? 'ARCHIVED' : (item.data.urgent ? 'IMPORTANT' : 'ACTIVE');
    meta.appendChild(statePill);
    if (item.data.category) {
      const catPill = document.createElement('span');
      catPill.className = 'ad-pill is-cat';
      catPill.textContent = item.data.category;
      meta.appendChild(catPill);
    }
    const dateSpan = document.createElement('span');
    const s = item.data.startDate ? String(item.data.startDate).slice(0, 10) : '';
    const e = item.data.endDate ? String(item.data.endDate).slice(0, 10) : '';
    dateSpan.textContent = s && e && s !== e ? `${s} → ${e}` : (s || e || String(item.data.publishedAt || '').slice(0, 10));
    meta.appendChild(dateSpan);

    const actions = document.createElement('div');
    actions.className = 'ad-item-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ad-btn ad-btn-sm';
    editBtn.textContent = isEditing ? 'Editing...' : 'Edit';
    editBtn.addEventListener('click', () => startEditNotice(item));

    const urgBtn = document.createElement('button');
    urgBtn.type = 'button';
    urgBtn.className = 'ad-btn ad-btn-sm';
    urgBtn.textContent = item.data.urgent ? 'Remove Important' : 'Mark Important';
    urgBtn.addEventListener('click', async () => {
      urgBtn.disabled = true;
      urgBtn.textContent = 'Updating...';
      try {
        const r = await apiFetch(`/notices/${encodeURIComponent(item.filename)}`, {
          method: 'PUT',
          body: JSON.stringify({
            sha: item.sha,
            fields: {
              ...item.data,
              publishedAt: String(item.data.publishedAt || todayDhaka()).slice(0, 10),
              startDate: item.data.startDate ? String(item.data.startDate).slice(0, 10) : '',
              endDate: item.data.endDate ? String(item.data.endDate).slice(0, 10) : '',
              urgent: !item.data.urgent,
              body: item.body
            }
          })
        });
        const rj = await r.json().catch(() => ({}));
        if (r.status === 401) {
          showAlert(formStatus, 'Your Google sign-in expired. Click Sign out and sign in again.', 'err');
          urgBtn.disabled = false;
          urgBtn.textContent = item.data.urgent ? 'Remove Important' : 'Mark Important';
        } else if (r.ok) {
          const outcome = handleWriteSuccess(rj, `Updated "${item.data.title}"!`, formStatus, rj.prUrl);
          if (outcome === 'pr') await finishAutoMerge(rj.prNumber, formStatus, `Updated "${item.data.title}"!`, rj.prUrl, rj.checks);
          else if (outcome === 'reused-pr') {
            showAlertWithLink(formStatus, `PR #${rj.prNumber} is already open for this notice — waiting on GitHub checks:`, rj.prUrl, 'Open PR →', 'warn');
            await loadPendingPrs();
          }
          await loadNotices();
        } else {
          showAlert(formStatus, rj.error || `Failed (HTTP ${r.status}).`, 'err');
          urgBtn.disabled = false;
          urgBtn.textContent = item.data.urgent ? 'Remove Important' : 'Mark Important';
        }
      } catch {
        showAlert(formStatus, 'Network error while updating notice. Check your connection and try again.', 'err');
        urgBtn.disabled = false;
        urgBtn.textContent = item.data.urgent ? 'Remove Important' : 'Mark Important';
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ad-btn ad-btn-sm ad-btn-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(`Delete "${item.data.title}" permanently?`)) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting...';
      try {
        const r = await apiFetch(`/notices/${encodeURIComponent(item.filename)}`, {
          method: 'DELETE',
          body: JSON.stringify({ sha: item.sha, title: item.data.title })
        });
        const rj = await r.json().catch(() => ({}));
        if (r.status === 401) {
          showAlert(formStatus, 'Your Google sign-in expired. Click Sign out and sign in again.', 'err');
          delBtn.disabled = false;
          delBtn.textContent = 'Delete';
        } else if (r.ok) {
          const outcome = handleWriteSuccess(rj, `Deleted "${item.data.title}"!`, formStatus, rj.prUrl);
          if (outcome === 'pr') await finishAutoMerge(rj.prNumber, formStatus, `Deleted "${item.data.title}"!`, rj.prUrl, rj.checks);
          else if (outcome === 'reused-pr') {
            showAlertWithLink(formStatus, `PR #${rj.prNumber} is already open for this notice — waiting on GitHub checks:`, rj.prUrl, 'Open PR →', 'warn');
            await loadPendingPrs();
          }
          if (editingNotice?.filename === item.filename && outcome === 'done') resetNoticeForm();
          await loadNotices();
        } else {
          showAlert(formStatus, rj.error || `Delete failed (HTTP ${r.status}).`, 'err');
          delBtn.disabled = false;
          delBtn.textContent = 'Delete';
        }
      } catch {
        showAlert(formStatus, 'Network error while deleting notice. Check your connection and try again.', 'err');
        delBtn.disabled = false;
        delBtn.textContent = 'Delete';
      }
    });

    actions.append(editBtn, urgBtn, delBtn);
    card.append(title, meta, actions);
    noticesList.appendChild(card);
  }
}

async function loadNotices() {
  if (!sessionRoles.canNotices) return;
  refreshBtn.disabled = true;
  listStatus.textContent = 'Loading notices...';
  try {
    const resp = await apiFetch('/notices');
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401) { showAlert(formStatus, json.error || 'Session expired — sign out and sign in again.', 'err'); return; }
    if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
    cachedNotices = (json.notices || []).sort((a, b) => {
      const aUrg = a.data.urgent ? 1 : 0;
      const bUrg = b.data.urgent ? 1 : 0;
      if (aUrg !== bUrg) return bUrg - aUrg;
      return String(b.data.startDate || b.data.publishedAt || '').localeCompare(String(a.data.startDate || a.data.publishedAt || ''));
    });
    if (editingNotice) {
      const updated = cachedNotices.find((n) => n.filename === editingNotice.filename);
      if (updated) editingNotice.sha = updated.sha;
    }
    renderNoticesList();
  } catch (err) {
    listStatus.textContent = `Could not load notices: ${err.message}`;
  } finally {
    refreshBtn.disabled = false;
  }
}

// ==================== EVENTS & WEBP POSTER COMPRESSION ====================
function syncEvSummaryCount() {
  const len = evSummary.value.length;
  evSummaryCount.textContent = `${len} / 500`;
  evSummaryCount.classList.toggle('is-near', len >= 450);
}

function syncEvUrlValidation() {
  const val = evRegUrl.value.trim();
  if (!val) {
    evRegUrl.classList.remove('is-invalid');
    evUrlHint.hidden = true;
    return true;
  }
  const ok = isAllowedUrl(val, ALLOWED_EVENT_DOMAINS);
  evRegUrl.classList.toggle('is-invalid', !ok);
  evUrlHint.hidden = ok;
  if (!ok) evUrlHint.textContent = 'Must start with https:// and use an approved domain (e.g., forms.gle, docs.google.com, facebook.com).';
  return ok;
}

async function compressToWebp(file) {
  const img = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Could not read that image file.'));
      img.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable in this browser.');

    for (const maxDim of [1600, 1280, 1080, 900]) {
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
      }
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      for (const q of [0.82, 0.72, 0.62, 0.5, 0.38]) {
        const dataUrl = canvas.toDataURL('image/webp', q);
        if (!dataUrl.startsWith('data:image/webp;base64,')) {
          throw new Error('Your browser cannot encode WebP images. Try Chrome, Edge, or Firefox.');
        }
        const b64 = dataUrl.slice('data:image/webp;base64,'.length);
        const bytes = Math.floor((b64.length * 3) / 4);
        if (bytes <= 295 * 1024) {
          return { base64: b64, dataUrl, sizeKb: Math.round(bytes / 1024), width: w, height: h };
        }
      }
    }
    throw new Error('Poster is still over 300 KB after compression — try a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function setDefaultDropText(isEditing = false) {
  evDropText.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = 'Click to upload';
  evDropText.append(strong, isEditing ? ' or drag & drop a new poster to replace (JPG, PNG, WebP)' : ' or drag & drop poster (JPG, PNG, WebP)');
}

function restorePosterPreviewState() {
  if (isSafePosterPath(editingEvent?.poster, editingEvent?.chapter)) {
    evPosterPreviewImg.hidden = false;
    evPosterPreviewImg.onerror = () => {
      evPosterPreviewImg.hidden = true;
      evPosterInfo.textContent = `Current poster: ${editingEvent.poster} (upload a new file to replace)`;
    };
    evPosterPreviewImg.src = editingEvent.poster;
    evPosterInfo.textContent = 'Current poster kept (upload a new file to replace)';
    evPosterPreviewWrap.hidden = false;
    evPosterClearBtn.hidden = true;
  } else {
    evPosterPreviewImg.onerror = null;
    evPosterPreviewWrap.hidden = true;
    evPosterClearBtn.hidden = true;
  }
  setDefaultDropText(Boolean(editingEvent));
}

async function handlePosterSelection(file) {
  hideAlert(evFormStatus);
  // Keep previous selection intact when user cancels the OS file dialog
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    preparedPoster = null;
    currentPosterLabel = '';
    evPosterFile.value = '';
    restorePosterPreviewState();
    showAlert(evFormStatus, 'Please pick a JPG, PNG, or WebP poster image.', 'err');
    return;
  }
  evPosterInfo.textContent = 'Compressing to WebP...';
  evPosterPreviewImg.hidden = true;
  evPosterPreviewWrap.hidden = false;
  try {
    preparedPoster = await compressToWebp(file);
    currentPosterLabel = file.name;
    evPosterPreviewImg.onerror = null;
    evPosterPreviewImg.src = preparedPoster.dataUrl;
    evPosterPreviewImg.hidden = false;
    evPosterInfo.textContent = `Ready: ${preparedPoster.sizeKb} KB WebP · ${preparedPoster.width}×${preparedPoster.height}px`;
    evDropText.textContent = `Selected: ${currentPosterLabel} (click to replace)`;
    evPosterClearBtn.hidden = false;
  } catch (err) {
    preparedPoster = null;
    currentPosterLabel = '';
    evPosterFile.value = '';
    restorePosterPreviewState();
    showAlert(evFormStatus, err.message, 'err');
  }
}

function resetEventForm(skipRender = false) {
  editingEvent = null;
  preparedPoster = null;
  currentPosterLabel = '';
  eventForm.reset();
  if (sessionRoles.chapters.length > 0) evChapter.value = sessionRoles.chapters[0];
  evChapter.disabled = sessionRoles.chapters.length <= 1;
  evSemester.value = defaultSemesterTag();
  evFee.value = 'Free';
  evEnd.min = '';
  evRegUrl.classList.remove('is-invalid');
  evUrlHint.hidden = true;
  evPosterPreviewImg.onerror = null;
  evPosterPreviewWrap.hidden = true;
  evPosterClearBtn.hidden = true;
  setDefaultDropText(false);
  evFormHeading.textContent = sessionRoles.chapters.length === 1
    ? `New ${CHAPTER_LABELS[sessionRoles.chapters[0]] || ''} Event`
    : 'New Chapter Event';
  evPublishBtn.textContent = 'Publish Event';
  evCancelEditBtn.hidden = true;
  syncEvSummaryCount();
  if (!skipRender) renderEventsList();
}

function startEditEvent(item) {
  editingEvent = { chapter: item.chapter, filename: item.filename, sha: item.sha, poster: item.data.poster || '' };
  preparedPoster = null;
  currentPosterLabel = '';
  evPosterFile.value = '';
  evChapter.value = item.chapter;
  evChapter.disabled = true;
  evSemester.value = item.data.semesterTag || defaultSemesterTag();
  evTitle.value = item.data.title || '';
  evStart.value = toDatetimeLocalValue(item.data.startAt);
  evEnd.value = toDatetimeLocalValue(item.data.endAt);
  evEnd.min = evStart.value || '';
  evVenue.value = item.data.venue || '';
  evFee.value = item.data.fee || 'Free';
  evAudience.value = item.data.audience || 'All NSU Students';
  evRegUrl.value = item.data.registrationUrl || '';
  evRegDeadline.value = toDatetimeLocalValue(item.data.registrationDeadline);
  evPosterAlt.value = item.data.posterAlt || '';
  evSummary.value = item.data.summary || '';
  evBody.value = item.body || '';
  restorePosterPreviewState();
  syncEvSummaryCount();
  syncEvUrlValidation();
  evFormHeading.textContent = `Editing ${CHAPTER_LABELS[item.chapter] || item.chapter} Event`;
  evPublishBtn.textContent = 'Save Changes';
  evCancelEditBtn.hidden = false;
  hideAlert(evFormStatus);
  renderEventsList();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  evTitle.focus();
}

function setupChapterControls() {
  evChapter.replaceChildren();
  for (const ch of sessionRoles.chapters) {
    const opt = document.createElement('option');
    opt.value = ch;
    opt.textContent = CHAPTER_LABELS[ch] || ch;
    evChapter.appendChild(opt);
  }
  evChapter.disabled = sessionRoles.chapters.length <= 1;

  evChapterTabs.replaceChildren();
  const tabList = sessionRoles.chapters.length > 1 ? ['all', ...sessionRoles.chapters] : [...sessionRoles.chapters];
  activeEventChapter = tabList[0];
  for (const ch of tabList) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ad-tab${ch === activeEventChapter ? ' is-active' : ''}`;
    btn.textContent = ch === 'all' ? 'All' : (CHAPTER_LABELS[ch] || ch);
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(ch === activeEventChapter));
    btn.addEventListener('click', () => {
      activeEventChapter = ch;
      evChapterTabs.querySelectorAll('.ad-tab').forEach((t) => {
        const active = t === btn;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      renderEventsList();
    });
    evChapterTabs.appendChild(btn);
  }
}

function renderEventsList() {
  eventsList.replaceChildren();
  const q = (evListSearch.value || '').trim().toLowerCase();
  const now = Date.now();

  const filtered = cachedEvents.filter((item) => {
    if (activeEventChapter !== 'all' && item.chapter !== activeEventChapter) return false;
    if (q && !`${item.data.title || ''} ${item.chapter} ${item.data.venue || ''} ${item.data.semesterTag || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  tabEventsCount.textContent = String(cachedEvents.length);
  evListStatus.textContent = cachedEvents.length === 0 ? 'No events published yet.' : `${filtered.length} event(s)`;

  if (cachedEvents.length > 0 && filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ad-empty';
    empty.textContent = 'No events match this chapter or search.';
    eventsList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const startMs = parseDhakaDateMs(item.data.startAt || '');
    const endMs = parseDhakaDateMs(item.data.endAt || '') || (startMs + 2 * 3600 * 1000);
    const status = Number.isNaN(startMs) ? 'UPCOMING' : (now < startMs ? 'UPCOMING' : now <= endMs ? 'ONGOING' : 'PAST');
    const isEditing = editingEvent?.filename === item.filename && editingEvent?.chapter === item.chapter;

    const card = document.createElement('div');
    card.className = `ad-item${status === 'PAST' ? ' is-archived' : ''}${isEditing ? ' is-editing' : ''}`;

    const title = document.createElement('div');
    title.className = 'ad-item-title';
    title.textContent = item.data.title || item.filename;

    const meta = document.createElement('div');
    meta.className = 'ad-item-meta';
    const chPill = document.createElement('span');
    chPill.className = 'ad-pill is-active';
    chPill.textContent = CHAPTER_LABELS[item.chapter] || item.chapter;
    const stPill = document.createElement('span');
    stPill.className = `ad-pill${status === 'ONGOING' ? ' is-ok' : ''}`;
    stPill.textContent = status;
    const dtSpan = document.createElement('span');
    dtSpan.textContent = String(item.data.startAt || '').slice(0, 10);
    meta.append(chPill, stPill, dtSpan);

    const actions = document.createElement('div');
    actions.className = 'ad-item-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ad-btn ad-btn-sm';
    editBtn.textContent = isEditing ? 'Editing...' : 'Edit';
    editBtn.addEventListener('click', () => startEditEvent(item));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ad-btn ad-btn-sm ad-btn-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm(`Delete "${item.data.title}" and its poster permanently?`)) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting...';
      try {
        const r = await apiFetch(`/events/${encodeURIComponent(item.chapter)}/${encodeURIComponent(item.filename)}`, {
          method: 'DELETE',
          body: JSON.stringify({ sha: item.sha, title: item.data.title, poster: item.data.poster })
        });
        const rj = await r.json().catch(() => ({}));
        if (r.status === 401) {
          showAlert(evFormStatus, 'Your Google sign-in expired. Click Sign out and sign in again.', 'err');
          delBtn.disabled = false;
          delBtn.textContent = 'Delete';
        } else if (r.ok) {
          const outcome = handleWriteSuccess(rj, `Deleted "${item.data.title}"!`, evFormStatus, rj.prUrl);
          if (outcome === 'pr') await finishAutoMerge(rj.prNumber, evFormStatus, `Deleted "${item.data.title}"!`, rj.prUrl, rj.checks);
          else if (outcome === 'reused-pr') {
            showAlertWithLink(evFormStatus, `PR #${rj.prNumber} is already open for this event — waiting on GitHub checks:`, rj.prUrl, 'Open PR →', 'warn');
            await loadPendingPrs();
          }
          if (editingEvent?.filename === item.filename && editingEvent?.chapter === item.chapter && outcome === 'done') resetEventForm();
          await loadEvents();
        } else {
          showAlert(evFormStatus, rj.error || `Delete failed (HTTP ${r.status}).`, 'err');
          delBtn.disabled = false;
          delBtn.textContent = 'Delete';
        }
      } catch {
        showAlert(evFormStatus, 'Network error while deleting event. Check your connection and try again.', 'err');
        delBtn.disabled = false;
        delBtn.textContent = 'Delete';
      }
    });

    actions.append(editBtn, delBtn);
    card.append(title, meta, actions);
    eventsList.appendChild(card);
  }
}

async function loadEvents() {
  if (sessionRoles.chapters.length === 0) return;
  evRefreshBtn.disabled = true;
  evListStatus.textContent = 'Loading events...';
  try {
    const resp = await apiFetch('/events');
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401) { showAlert(evFormStatus, json.error || 'Session expired — sign out and sign in again.', 'err'); return; }
    if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
    cachedEvents = (json.events || []).sort((a, b) => String(b.data.startAt || '').localeCompare(String(a.data.startAt || '')));
    if (editingEvent) {
      const updated = cachedEvents.find((ev) => ev.chapter === editingEvent.chapter && ev.filename === editingEvent.filename);
      if (updated) editingEvent.sha = updated.sha;
    }
    renderEventsList();
    if (json.partialError) showAlert(evFormStatus, json.partialError, 'warn');
  } catch (err) {
    evListStatus.textContent = `Could not load events: ${err.message}`;
  } finally {
    evRefreshBtn.disabled = false;
  }
}

// ==================== CHAT Q&A APPROVAL (strictly 4 main admins) ====================
function addDaysToTodayDhaka(days) {
  const base = Date.parse(`${todayDhaka()}T00:00:00Z`);
  return new Date(base + days * 86400000).toISOString().slice(0, 10);
}

function syncQaAnswerCount() {
  if (!qaAnswer || !qaAnswerCount) return;
  const len = qaAnswer.value.length;
  qaAnswerCount.textContent = `${len} / 1800`;
  qaAnswerCount.classList.toggle('is-near', len >= 1600);
}

function syncQaExpiryInput() {
  if (!qaExpiryMode || !qaExpiryDateWrap) return;
  qaExpiryDateWrap.hidden = qaExpiryMode.value !== 'custom';
}

function resetQaForm() {
  activeQaCandidate = null;
  qaForm?.reset();
  if (qaLang) qaLang.value = 'en';
  if (qaTopic) qaTopic.value = 'general';
  if (qaExpiryMode) qaExpiryMode.value = 'evergreen';
  if (qaExpiryDate) qaExpiryDate.value = '';
  if (qaSourceLabel) qaSourceLabel.value = 'NSU ECE Department';
  if (qaSourceUrl) qaSourceUrl.value = 'https://ece.northsouth.edu/';
  if (qaManualHeading) qaManualHeading.textContent = 'Add Custom Q&A Directly';
  if (qaApproveBtn) qaApproveBtn.textContent = 'Approve & Add to Bot';
  if (qaCancelCandidateBtn) qaCancelCandidateBtn.hidden = true;
  syncQaExpiryInput();
  syncQaAnswerCount();
}

function startReviewQaCandidate(item) {
  activeQaCandidate = item;
  qaQuestion.value = item.question || '';
  qaExtraVariants.value = '';
  qaAnswer.value = item.answer || '';
  qaLang.value = item.lang === 'bn' ? 'bn' : 'en';
  qaTopic.value = 'general';
  qaSourceLabel.value = 'NSU ECE Department';
  qaSourceUrl.value = 'https://ece.northsouth.edu/';
  qaExpiryMode.value = item.expiryKind === 'evergreen' ? 'evergreen' : '14';
  qaExpiryDate.value = item.expiresAt || '';
  qaManualHeading.textContent = 'Reviewing Auto-Saved Question';
  qaApproveBtn.textContent = 'Approve & Add to Bot';
  qaCancelCandidateBtn.hidden = false;
  syncQaExpiryInput();
  syncQaAnswerCount();
  hideAlert(qaStatus);
  qaForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  qaAnswer.focus();
}

function computeSelectedQaExpiry() {
  const mode = qaExpiryMode?.value || 'evergreen';
  if (mode === 'evergreen') return null;
  if (mode === '14') return addDaysToTodayDhaka(14);
  if (mode === '90') return addDaysToTodayDhaka(90);
  const custom = (qaExpiryDate?.value || '').trim();
  return custom || null;
}

function renderChatQaLists() {
  if (!qaPendingList || !qaApprovedList) return;
  qaPendingList.replaceChildren();
  qaApprovedList.replaceChildren();

  if (tabChatQaCount) tabChatQaCount.textContent = String(cachedQaPending.length);
  if (qaPendingCount) qaPendingCount.textContent = String(cachedQaPending.length);
  if (qaPendingStatus) {
    qaPendingStatus.textContent = cachedQaPending.length === 0
      ? 'No repeated student questions waiting right now.'
      : `${cachedQaPending.length} repeated question(s) ready to review.`;
  }

  for (const item of cachedQaPending) {
    const card = document.createElement('div');
    card.className = 'ad-item';

    const title = document.createElement('div');
    title.className = 'ad-item-title';
    title.textContent = item.question;

    const meta = document.createElement('div');
    meta.className = 'ad-item-meta';
    const langPill = document.createElement('span');
    langPill.className = 'ad-pill is-active';
    langPill.textContent = item.lang === 'bn' ? 'BANGLISH' : 'ENGLISH';
    const kindPill = document.createElement('span');
    kindPill.className = item.expiryKind === 'evergreen' ? 'ad-pill is-ok' : 'ad-pill is-warn';
    kindPill.textContent = item.expiryKind === 'evergreen' ? '90D EVERGREEN' : '14D EXPIRING';
    const countSpan = document.createElement('span');
    countSpan.textContent = `Asked ${item.count}×`;
    meta.append(langPill, kindPill, countSpan);
    if (item.expiresAt) {
      const expSpan = document.createElement('span');
      expSpan.textContent = `Auto-deletes ${item.expiresAt}`;
      meta.appendChild(expSpan);
    }

    const ans = document.createElement('div');
    ans.className = 'ad-qa-answer';
    ans.textContent = item.answer;

    const actions = document.createElement('div');
    actions.className = 'ad-item-actions';

    const reviewBtn = document.createElement('button');
    reviewBtn.type = 'button';
    reviewBtn.className = 'ad-btn ad-btn-sm ad-btn-primary';
    reviewBtn.textContent = 'Review & Approve';
    reviewBtn.addEventListener('click', () => startReviewQaCandidate(item));

    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.className = 'ad-btn ad-btn-sm ad-btn-danger';
    ignoreBtn.textContent = 'Ignore & Delete';
    ignoreBtn.addEventListener('click', async () => {
      if (!window.confirm('Remove this waiting question from the cache?')) return;
      ignoreBtn.disabled = true;
      ignoreBtn.textContent = 'Removing...';
      try {
        const r = await apiFetch('/chat-qa/pending', {
          method: 'DELETE',
          body: JSON.stringify({ key: item.key })
        });
        const rj = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(rj.error || `HTTP ${r.status}`);
        if (activeQaCandidate?.key === item.key) resetQaForm();
        showAlert(qaStatus, 'Removed from waiting list.', 'ok');
        await loadChatQa();
      } catch (err) {
        showAlert(qaStatus, `Could not remove: ${err.message}`, 'err');
        ignoreBtn.disabled = false;
        ignoreBtn.textContent = 'Ignore & Delete';
      }
    });

    actions.append(reviewBtn, ignoreBtn);
    card.append(title, meta, ans, actions);
    qaPendingList.appendChild(card);
  }

  const q = (qaApprovedSearch?.value || '').trim().toLowerCase();
  const today = todayDhaka();
  const filteredApproved = cachedQaApproved.filter((entry) => {
    if (!q) return true;
    const hay = `${entry.id || ''} ${entry.topic || ''} ${(entry.variants || []).join(' ')} ${entry.payload?.statementEn || ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (qaApprovedStatus) {
    qaApprovedStatus.textContent = cachedQaApproved.length === 0
      ? 'No dashboard-approved Q&A added yet.'
      : `${filteredApproved.length} of ${cachedQaApproved.length} approved Q&A(s)`;
  }

  if (cachedQaApproved.length > 0 && filteredApproved.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ad-empty';
    empty.textContent = 'No approved Q&A matches your search.';
    qaApprovedList.appendChild(empty);
    return;
  }

  for (const entry of filteredApproved) {
    const isExpired = Boolean(entry.expiry && today > entry.expiry);
    const card = document.createElement('div');
    card.className = `ad-item${isExpired ? ' is-archived' : ''}`;

    const title = document.createElement('div');
    title.className = 'ad-item-title';
    title.textContent = (entry.variants && entry.variants[0]) || entry.id;

    const meta = document.createElement('div');
    meta.className = 'ad-item-meta';
    const stPill = document.createElement('span');
    stPill.className = `ad-pill${isExpired ? '' : ' is-ok'}`;
    stPill.textContent = isExpired ? 'EXPIRED' : 'LIVE';
    const topicPill = document.createElement('span');
    topicPill.className = 'ad-pill is-cat';
    topicPill.textContent = (entry.topic || 'general').toUpperCase();
    const expSpan = document.createElement('span');
    expSpan.textContent = entry.expiry ? `Expires ${entry.expiry}` : 'Evergreen';
    meta.append(stPill, topicPill, expSpan);

    const ans = document.createElement('div');
    ans.className = 'ad-qa-answer';
    ans.textContent = entry.payload?.statementEn || entry.shortSummary || '';

    const actions = document.createElement('div');
    actions.className = 'ad-item-actions';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ad-btn ad-btn-sm ad-btn-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const label = (entry.variants && entry.variants[0]) || entry.id;
      if (!window.confirm(`Remove "${label}" from the chatbot database and GitHub?`)) return;
      delBtn.disabled = true;
      delBtn.textContent = 'Deleting...';
      try {
        const r = await apiFetch(`/chat-qa/approved/${encodeURIComponent(entry.id)}`, { method: 'DELETE' });
        const rj = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(rj.error || `HTTP ${r.status}`);
        const outcome = handleWriteSuccess(
          rj,
          rj.kvSynced === false
            ? `Removed "${label}" from GitHub (live bot sync failed — click Refresh later or check KV).`
            : `Removed "${label}"!`,
          qaStatus,
          rj.prUrl
        );
        if (outcome === 'done' && rj.kvSynced === false) {
          showAlert(qaStatus, `Removed "${label}" from GitHub, but live bot KV sync failed. Retry later if it still appears.`, 'warn');
        }
        if (outcome === 'pr') await finishAutoMerge(rj.prNumber, qaStatus, `Removed "${label}"!`, rj.prUrl, rj.checks);
        await loadChatQa();
      } catch (err) {
        showAlert(qaStatus, `Delete failed: ${err.message}`, 'err');
        delBtn.disabled = false;
        delBtn.textContent = 'Delete';
      }
    });

    actions.appendChild(delBtn);
    card.append(title, meta, ans, actions);
    qaApprovedList.appendChild(card);
  }
}

async function loadChatQa() {
  if (!sessionRoles.isMainAdmin) return;
  if (qaRefreshBtn) qaRefreshBtn.disabled = true;
  if (qaPendingStatus) qaPendingStatus.textContent = 'Loading waiting questions...';
  if (qaApprovedStatus) qaApprovedStatus.textContent = 'Loading approved Q&A...';
  try {
    const resp = await apiFetch('/chat-qa');
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401 || resp.status === 403) {
      showAlert(qaStatus, json.error || 'Only main admins can access Chat Q&A.', 'err');
      return;
    }
    if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
    cachedQaPending = Array.isArray(json.pending) ? json.pending : [];
    cachedQaApproved = Array.isArray(json.approved) ? json.approved : [];
    renderChatQaLists();
    if (json.partialError) showAlert(qaStatus, json.partialError, 'warn');
  } catch (err) {
    if (qaPendingStatus) qaPendingStatus.textContent = `Could not load Chat Q&A: ${err.message}`;
    if (qaApprovedStatus) qaApprovedStatus.textContent = `Could not load approved Q&A: ${err.message}`;
  } finally {
    if (qaRefreshBtn) qaRefreshBtn.disabled = false;
  }
}

// ==================== ALL QUESTIONS INBOX (strictly 4 main admins) ====================
const Q_REASON_META = {
  ai_failed: { label: 'AI FAILED', cls: 'ad-pill is-urgent' },
  no_info: { label: 'NO INFO', cls: 'ad-pill is-warn' },
  flagged_reply: { label: 'FLAGGED', cls: 'ad-pill is-warn' },
  clarify: { label: 'UNCLEAR', cls: 'ad-pill is-active' },
  new_question: { label: 'NEW QUESTION', cls: 'ad-pill is-cat' }
};

function syncAllQAnswerCount() {
  if (!allQAnswer || !allQAnswerCount) return;
  const len = allQAnswer.value.length;
  allQAnswerCount.textContent = `${len} / 1800`;
  allQAnswerCount.classList.toggle('is-near', len >= 1600);
}

function syncAllQExpiryInput() {
  if (!allQExpiryMode || !allQExpiryDateWrap) return;
  allQExpiryDateWrap.hidden = allQExpiryMode.value !== 'custom';
}

function computeSelectedAllQExpiry() {
  const mode = allQExpiryMode?.value || 'evergreen';
  if (mode === 'evergreen') return null;
  if (mode === '14') return addDaysToTodayDhaka(14);
  if (mode === '90') return addDaysToTodayDhaka(90);
  const custom = (allQExpiryDate?.value || '').trim();
  return custom || null;
}

function resetAllQForm() {
  activeAllQItem = null;
  allQForm?.reset();
  if (allQLang) allQLang.value = 'en';
  if (allQTopic) allQTopic.value = 'general';
  if (allQExpiryMode) allQExpiryMode.value = 'evergreen';
  if (allQExpiryDate) allQExpiryDate.value = '';
  if (allQSourceLabel) allQSourceLabel.value = 'NSU ECE Department';
  if (allQSourceUrl) allQSourceUrl.value = 'https://ece.northsouth.edu/';
  if (allQFormHeading) allQFormHeading.textContent = 'Edit & Publish to Bot';
  if (allQPublishBtn) allQPublishBtn.textContent = 'Publish & Add to Bot';
  if (allQCancelBtn) allQCancelBtn.hidden = true;
  syncAllQExpiryInput();
  syncAllQAnswerCount();
}

function startEditAllQItem(item) {
  activeAllQItem = item;
  allQQuestion.value = item.question || '';
  allQExtraVariants.value = '';
  allQAnswer.value = item.aiReply && item.reason !== 'clarify' ? item.aiReply : '';
  allQLang.value = item.lang === 'bn' ? 'bn' : 'en';
  allQTopic.value = 'general';
  allQSourceLabel.value = 'NSU ECE Department';
  allQSourceUrl.value = 'https://ece.northsouth.edu/';
  allQExpiryMode.value = 'evergreen';
  allQExpiryDate.value = '';
  allQFormHeading.textContent = 'Editing Logged Question';
  allQPublishBtn.textContent = 'Publish & Add to Bot';
  allQCancelBtn.hidden = false;
  syncAllQExpiryInput();
  syncAllQAnswerCount();
  hideAlert(allQStatus);
  allQForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  allQAnswer.focus();
}

function renderAllQuestionsList() {
  if (!allQList) return;
  allQList.replaceChildren();
  if (tabAllQCount) tabAllQCount.textContent = String(cachedAllQuestions.length);

  const q = (allQSearch?.value || '').trim().toLowerCase();
  const filtered = cachedAllQuestions.filter((item) => {
    if (activeAllQFilter !== 'all' && item.reason !== activeAllQFilter) return false;
    if (q && !`${item.question || ''} ${item.aiReply || ''} ${item.reason || ''}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  if (allQListStatus) {
    allQListStatus.textContent = cachedAllQuestions.length === 0
      ? 'No failed, unclear, or new questions waiting right now.'
      : `Showing ${filtered.length} of ${cachedAllQuestions.length} logged question(s)`;
  }

  if (cachedAllQuestions.length > 0 && filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ad-empty';
    empty.textContent = 'No logged questions match this filter or search.';
    allQList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const isEditing = activeAllQItem?.key === item.key;
    const card = document.createElement('div');
    card.className = `ad-item${item.reason === 'ai_failed' ? ' is-urgent' : ''}${isEditing ? ' is-editing' : ''}`;

    const title = document.createElement('div');
    title.className = 'ad-item-title';
    title.textContent = item.question;

    const meta = document.createElement('div');
    meta.className = 'ad-item-meta';
    const rMeta = Q_REASON_META[item.reason] || Q_REASON_META.new_question;
    const reasonPill = document.createElement('span');
    reasonPill.className = rMeta.cls;
    reasonPill.textContent = rMeta.label;
    const langPill = document.createElement('span');
    langPill.className = 'ad-pill is-cat';
    langPill.textContent = item.lang === 'bn' ? 'BANGLISH' : 'ENGLISH';
    const countSpan = document.createElement('span');
    countSpan.textContent = `Asked ${item.count}×`;
    meta.append(reasonPill, langPill, countSpan);
    if (item.hasHistory) {
      const histPill = document.createElement('span');
      histPill.className = 'ad-pill';
      histPill.textContent = 'FOLLOW-UP';
      meta.appendChild(histPill);
    }
    if (Array.isArray(item.flags) && item.flags.length > 0) {
      for (const fl of item.flags.slice(0, 3)) {
        const flPill = document.createElement('span');
        flPill.className = 'ad-pill is-warn';
        flPill.textContent = String(fl).replace(/_/g, ' ').toUpperCase();
        meta.appendChild(flPill);
      }
    }
    const age = formatAgeShort(item.lastSeenAt);
    if (age) {
      const ageSpan = document.createElement('span');
      ageSpan.textContent = age;
      meta.appendChild(ageSpan);
    }

    card.append(title, meta);

    if (item.aiReply) {
      const lbl = document.createElement('div');
      lbl.className = 'ad-qa-reply-label';
      lbl.textContent = item.reason === 'clarify' ? 'Bot clarification reply:' : 'AI reply preview:';
      const ans = document.createElement('div');
      ans.className = 'ad-qa-answer';
      ans.textContent = item.aiReply;
      card.append(lbl, ans);
    } else {
      const lbl = document.createElement('div');
      lbl.className = 'ad-qa-reply-label';
      lbl.textContent = 'No AI reply (failed / rate-limited / empty).';
      card.appendChild(lbl);
    }

    const actions = document.createElement('div');
    actions.className = 'ad-item-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ad-btn ad-btn-sm ad-btn-primary';
    editBtn.textContent = isEditing ? 'Editing...' : 'Edit & Publish';
    editBtn.addEventListener('click', () => startEditAllQItem(item));

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'ad-btn ad-btn-sm ad-btn-danger';
    dismissBtn.textContent = 'Dismiss';
    dismissBtn.addEventListener('click', async () => {
      if (!window.confirm('Dismiss this logged question from All Questions?')) return;
      dismissBtn.disabled = true;
      dismissBtn.textContent = 'Removing...';
      try {
        const r = await apiFetch('/all-questions', {
          method: 'DELETE',
          body: JSON.stringify({ key: item.key })
        });
        const rj = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(rj.error || `HTTP ${r.status}`);
        if (activeAllQItem?.key === item.key) resetAllQForm();
        showAlert(allQStatus, 'Dismissed from All Questions.', 'ok');
        await loadAllQuestions();
      } catch (err) {
        showAlert(allQStatus, `Could not dismiss: ${err.message}`, 'err');
        dismissBtn.disabled = false;
        dismissBtn.textContent = 'Dismiss';
      }
    });

    actions.append(editBtn, dismissBtn);
    card.appendChild(actions);
    allQList.appendChild(card);
  }
}

async function loadAllQuestions() {
  if (!sessionRoles.isMainAdmin) return;
  if (allQRefreshBtn) allQRefreshBtn.disabled = true;
  if (allQListStatus) allQListStatus.textContent = 'Loading logged questions...';
  try {
    const resp = await apiFetch('/all-questions');
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401 || resp.status === 403) {
      showAlert(allQStatus, json.error || 'Only main admins can access All Questions.', 'err');
      if (allQListStatus) allQListStatus.textContent = 'Access denied.';
      return;
    }
    if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
    cachedAllQuestions = Array.isArray(json.items) ? json.items : [];
    renderAllQuestionsList();
    if (json.partialError) showAlert(allQStatus, json.partialError, 'warn');
  } catch (err) {
    if (allQListStatus) allQListStatus.textContent = `Could not load All Questions: ${err.message}`;
  } finally {
    if (allQRefreshBtn) allQRefreshBtn.disabled = false;
  }
}

// ==================== AUTH & BOOT ====================
async function verifyAndEnter(token) {
  idToken = token;
  hideAlert(authError);
  try {
    const resp = await apiFetch('/me');
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401 || resp.status === 403) { showSignedOut(json.error || 'This Google account is not authorized.'); return; }
    if (!resp.ok) { showAlert(authError, json.error || 'Sign-in check failed. Please try again.', 'err'); return; }
    writeToken(idToken);
    sessionRoles = {
      canNotices: Boolean(json.canNotices),
      isMainAdmin: Boolean(json.isMainAdmin),
      chapters: Array.isArray(json.chapters) ? json.chapters : []
    };
    signedInUser.textContent = json.email;

    const parts = [];
    if (sessionRoles.canNotices) parts.push('Notices');
    if (sessionRoles.chapters.length) parts.push(sessionRoles.chapters.map((c) => CHAPTER_LABELS[c] || c).join(', '));
    if (sessionRoles.isMainAdmin) parts.push('Chat Q&A');
    roleSummary.textContent = `· ${parts.join(' + ')}`;

    tabNotices.hidden = !sessionRoles.canNotices;
    tabEvents.hidden = sessionRoles.chapters.length === 0;
    if (tabChatQa) tabChatQa.hidden = !sessionRoles.isMainAdmin;
    if (tabAllQ) tabAllQ.hidden = !sessionRoles.isMainAdmin;

    authGate.hidden = true;
    dashboard.hidden = false;
    signOutBtn.hidden = false;

    checkSessionExpiry();
    if (sessionTimer) clearInterval(sessionTimer);
    sessionTimer = setInterval(checkSessionExpiry, 30000);

    setupChapterControls();
    resetNoticeForm(true);
    resetEventForm(true);
    resetQaForm();
    resetAllQForm();

    if (sessionRoles.canNotices) {
      switchMode('notices');
      await Promise.all([
        loadNotices(),
        loadEvents(),
        loadPendingPrs(),
        ...(sessionRoles.isMainAdmin ? [loadChatQa(), loadAllQuestions()] : [])
      ]);
    } else {
      switchMode('events');
      await Promise.all([loadEvents(), loadPendingPrs()]);
    }
  } catch {
    showAlert(authError, 'Could not reach the sign-in worker. Check your connection and try again.', 'err');
  }
}

async function initGoogleSignIn() {
  try {
    const resp = await fetch(`${WORKER_URL}/config`);
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json.clientId) {
      authStatus.textContent = 'Sign-in worker is not configured yet.';
      return;
    }
    let tries = 0;
    const renderBtn = () => {
      if (!window.google?.accounts?.id) {
        if (++tries >= 40) {
          authStatus.textContent = 'Google Sign-In could not load. Check your connection or ad-blocker and refresh.';
          return;
        }
        setTimeout(renderBtn, 150);
        return;
      }
      window.google.accounts.id.initialize({
        client_id: json.clientId,
        callback: (res) => { if (res?.credential) verifyAndEnter(res.credential); }
      });
      authStatus.textContent = '';
      window.google.accounts.id.renderButton(googleBtnWrap, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill'
      });
    };
    renderBtn();
  } catch {
    authStatus.textContent = 'Sign-in worker is unreachable right now.';
  }
}

// Event listeners
tabNotices?.addEventListener('click', () => switchMode('notices'));
tabEvents?.addEventListener('click', () => switchMode('events'));
tabChatQa?.addEventListener('click', () => {
  switchMode('chat-qa');
  if (sessionRoles.isMainAdmin && cachedQaPending.length === 0 && cachedQaApproved.length === 0) {
    loadChatQa();
  }
});
tabAllQ?.addEventListener('click', () => {
  switchMode('all-q');
  if (sessionRoles.isMainAdmin && cachedAllQuestions.length === 0) {
    loadAllQuestions();
  }
});

allQRefreshBtn?.addEventListener('click', () => Promise.all([loadAllQuestions(), loadPendingPrs()]));
allQCancelBtn?.addEventListener('click', () => { resetAllQForm(); renderAllQuestionsList(); });
allQClearBtn?.addEventListener('click', () => { resetAllQForm(); renderAllQuestionsList(); });
allQAnswer?.addEventListener('input', syncAllQAnswerCount);
allQExpiryMode?.addEventListener('change', syncAllQExpiryInput);
allQSearch?.addEventListener('input', renderAllQuestionsList);
allQFilterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeAllQFilter = tab.dataset.qfilter || 'all';
    allQFilterTabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    renderAllQuestionsList();
  });
});
document.querySelectorAll('.allq-src-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (allQSourceUrl) allQSourceUrl.value = btn.dataset.allqUrl || '';
    if (allQSourceLabel) allQSourceLabel.value = btn.dataset.allqLabel || '';
  });
});

allQForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(allQStatus);
  const question = (allQQuestion?.value || '').trim();
  const answer = (allQAnswer?.value || '').trim();
  const sourceUrl = (allQSourceUrl?.value || '').trim();
  const sourceLabel = (allQSourceLabel?.value || '').trim();
  const expiry = computeSelectedAllQExpiry();
  const extraVariants = (allQExtraVariants?.value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (question.length < 5 || question.length > 260) {
    showAlert(allQStatus, 'Question must be 5–260 characters.', 'err');
    allQQuestion?.focus();
    return;
  }
  if (answer.length < 10 || answer.length > 1800) {
    showAlert(allQStatus, 'Answer must be 10–1800 characters.', 'err');
    allQAnswer?.focus();
    return;
  }
  if (allQExpiryMode?.value === 'custom' && !expiry) {
    showAlert(allQStatus, 'Pick a custom expiry date or switch Expiry mode.', 'err');
    allQExpiryDate?.focus();
    return;
  }
  if (extraVariants.length > 10) {
    showAlert(allQStatus, 'Please keep extra question wordings to at most 10 lines.', 'err');
    allQExtraVariants?.focus();
    return;
  }
  const contentIssue =
    findUnsafeContentIssue(question, 'Question', ALLOWED_CHAT_DOMAINS) ||
    findUnsafeContentIssue(sourceLabel, 'Source Label', ALLOWED_CHAT_DOMAINS) ||
    findUnsafeContentIssue(answer, 'Answer', ALLOWED_CHAT_DOMAINS) ||
    extraVariants.map((v) => findUnsafeContentIssue(v, 'Extra wording', ALLOWED_CHAT_DOMAINS)).find(Boolean) ||
    '';
  if (contentIssue) {
    showAlert(allQStatus, contentIssue, 'err');
    return;
  }
  if (!isAllowedUrl(sourceUrl, ALLOWED_CHAT_DOMAINS) || isBannedChatSourceUrl(sourceUrl)) {
    showAlert(allQStatus, 'Source URL must be an approved https:// page (not a generic login root or announcement listing).', 'err');
    allQSourceUrl?.focus();
    return;
  }

  allQPublishBtn.disabled = true;
  allQPublishBtn.textContent = 'Publishing...';
  try {
    const resp = await apiFetch('/chat-qa/approve', {
      method: 'POST',
      body: JSON.stringify({
        ...(activeAllQItem?.key ? { inboxKey: activeAllQItem.key } : {}),
        question,
        extraVariants,
        answer,
        lang: allQLang?.value === 'bn' ? 'bn' : 'en',
        topic: allQTopic?.value || 'general',
        sourceLabel,
        sourceUrl,
        expiry
      })
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401 || resp.status === 403) {
      showAlert(allQStatus, json.error || 'Only main admins can publish Q&A.', 'err');
      return;
    }
    if (!resp.ok) {
      showAlert(allQStatus, json.error || `Publish failed (HTTP ${resp.status}).`, 'err');
      return;
    }
    let done = false;
    const outcome = handleWriteSuccess(
      json,
      json.kvSynced
        ? 'Published! Added straight to GitHub database AND live bot (0 Gemini calls).'
        : 'Published to GitHub!',
      allQStatus,
      json.prUrl
    );
    if (outcome === 'done') {
      done = true;
      if (json.kvSynced === false) {
        showAlert(allQStatus, 'Published to GitHub, but live bot KV sync failed. Retry or check KV.', 'warn');
      }
    } else if (outcome === 'pr') {
      done = await finishAutoMerge(json.prNumber, allQStatus, 'Published & added to bot!', json.prUrl, json.checks);
    }
    if (done) {
      resetAllQForm();
      await Promise.all([loadAllQuestions(), loadChatQa(), loadPendingPrs()]);
    }
  } catch {
    showAlert(allQStatus, 'Network error while publishing Q&A. Your edits are still here — try again.', 'err');
  } finally {
    allQPublishBtn.disabled = false;
    allQPublishBtn.textContent = 'Publish & Add to Bot';
  }
});

qaRefreshBtn?.addEventListener('click', () => Promise.all([loadChatQa(), loadPendingPrs()]));
qaCancelCandidateBtn?.addEventListener('click', () => resetQaForm());
qaClearBtn?.addEventListener('click', () => resetQaForm());
qaAnswer?.addEventListener('input', syncQaAnswerCount);
qaExpiryMode?.addEventListener('change', syncQaExpiryInput);
qaApprovedSearch?.addEventListener('input', renderChatQaLists);
document.querySelectorAll('.qa-src-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (qaSourceUrl) qaSourceUrl.value = btn.dataset.qaUrl || '';
    if (qaSourceLabel) qaSourceLabel.value = btn.dataset.qaLabel || '';
  });
});

qaForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(qaStatus);
  const question = (qaQuestion?.value || '').trim();
  const answer = (qaAnswer?.value || '').trim();
  const sourceUrl = (qaSourceUrl?.value || '').trim();
  const sourceLabel = (qaSourceLabel?.value || '').trim();
  const expiry = computeSelectedQaExpiry();
  const extraVariants = (qaExtraVariants?.value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (question.length < 5 || question.length > 260) {
    showAlert(qaStatus, 'Question must be 5–260 characters.', 'err');
    qaQuestion?.focus();
    return;
  }
  if (answer.length < 10 || answer.length > 1800) {
    showAlert(qaStatus, 'Answer must be 10–1800 characters.', 'err');
    qaAnswer?.focus();
    return;
  }
  if (qaExpiryMode?.value === 'custom' && !expiry) {
    showAlert(qaStatus, 'Pick a custom expiry date or switch Expiry mode.', 'err');
    qaExpiryDate?.focus();
    return;
  }
  if (extraVariants.length > 10) {
    showAlert(qaStatus, 'Please keep extra question wordings to at most 10 lines.', 'err');
    qaExtraVariants?.focus();
    return;
  }
  const qaContentIssue =
    findUnsafeContentIssue(question, 'Question', ALLOWED_CHAT_DOMAINS) ||
    findUnsafeContentIssue(sourceLabel, 'Source Label', ALLOWED_CHAT_DOMAINS) ||
    findUnsafeContentIssue(answer, 'Answer', ALLOWED_CHAT_DOMAINS) ||
    extraVariants.map((v) => findUnsafeContentIssue(v, 'Extra wording', ALLOWED_CHAT_DOMAINS)).find(Boolean) ||
    '';
  if (qaContentIssue) {
    showAlert(qaStatus, qaContentIssue, 'err');
    return;
  }
  if (!isAllowedUrl(sourceUrl, ALLOWED_CHAT_DOMAINS) || isBannedChatSourceUrl(sourceUrl)) {
    showAlert(qaStatus, 'Source URL must be an approved https:// page (not a generic login root or announcement listing).', 'err');
    qaSourceUrl?.focus();
    return;
  }

  qaApproveBtn.disabled = true;
  qaApproveBtn.textContent = 'Saving...';
  try {
    const resp = await apiFetch('/chat-qa/approve', {
      method: 'POST',
      body: JSON.stringify({
        ...(activeQaCandidate?.key ? { candidateKey: activeQaCandidate.key } : {}),
        question,
        extraVariants,
        answer,
        lang: qaLang?.value === 'bn' ? 'bn' : 'en',
        topic: qaTopic?.value || 'general',
        sourceLabel,
        sourceUrl,
        expiry
      })
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401 || resp.status === 403) {
      showAlert(qaStatus, json.error || 'Only main admins can approve Chat Q&A.', 'err');
      return;
    }
    if (!resp.ok) {
      showAlert(qaStatus, json.error || `Approval failed (HTTP ${resp.status}).`, 'err');
      return;
    }
    let done = false;
    const outcome = handleWriteSuccess(
      json,
      json.kvSynced
        ? 'Approved! Added to GitHub database AND live bot (0 Gemini calls).'
        : 'Approved on GitHub!',
      qaStatus,
      json.prUrl
    );
    if (outcome === 'done') {
      done = true;
      if (json.kvSynced === false) {
        showAlert(
          qaStatus,
          'Saved permanently to GitHub, but live bot KV sync failed. The next approve/sync or preset rebuild will include it.',
          'warn'
        );
      }
    } else if (outcome === 'pr') {
      done = await finishAutoMerge(json.prNumber, qaStatus, 'Approved & added to bot!', json.prUrl, json.checks);
    }
    if (done) {
      resetQaForm();
      await Promise.all([loadChatQa(), loadAllQuestions(), loadPendingPrs()]);
    }
  } catch {
    showAlert(qaStatus, 'Network error while approving Q&A. Your edits are still here — try again.', 'err');
  } finally {
    qaApproveBtn.disabled = false;
    qaApproveBtn.textContent = 'Approve & Add to Bot';
  }
});

document.querySelectorAll('[data-url]').forEach((btn) => {
  btn.addEventListener('click', () => {
    fUrl.value = btn.dataset.url || '';
    fSource.value = btn.dataset.label || 'North South University';
    syncUrlValidation();
  });
});

filterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeNoticeFilter = tab.dataset.filter || 'all';
    filterTabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    renderNoticesList();
  });
});
listSearch?.addEventListener('input', renderNoticesList);
evListSearch?.addEventListener('input', renderEventsList);

fStart?.addEventListener('change', () => {
  fEnd.min = fStart.value || '';
  if (fEnd.value && fStart.value && fEnd.value < fStart.value) fEnd.value = fStart.value;
});
evStart?.addEventListener('change', () => {
  evEnd.min = evStart.value || '';
  if (evEnd.value && evStart.value && evEnd.value < evStart.value) evEnd.value = evStart.value;
});
fSummary?.addEventListener('input', syncSummaryCount);
evSummary?.addEventListener('input', syncEvSummaryCount);
fUrl?.addEventListener('input', syncUrlValidation);
evRegUrl?.addEventListener('input', syncEvUrlValidation);

// Drag & drop poster upload
evPosterFile?.addEventListener('change', () => handlePosterSelection(evPosterFile.files?.[0]));
evPosterClearBtn?.addEventListener('click', () => {
  preparedPoster = null;
  currentPosterLabel = '';
  evPosterFile.value = '';
  restorePosterPreviewState();
});
evDropzone?.addEventListener('dragover', (e) => { e.preventDefault(); evDropzone.classList.add('is-dragover'); });
evDropzone?.addEventListener('dragleave', () => evDropzone.classList.remove('is-dragover'));
evDropzone?.addEventListener('drop', (e) => {
  e.preventDefault();
  evDropzone.classList.remove('is-dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file) handlePosterSelection(file);
});

signOutBtn?.addEventListener('click', () => {
  showSignedOut();
  if (window.google?.accounts?.id) window.google.accounts.id.disableAutoSelect();
});
cancelEditBtn?.addEventListener('click', () => resetNoticeForm());
clearFormBtn?.addEventListener('click', () => resetNoticeForm());
refreshBtn?.addEventListener('click', () => Promise.all([loadNotices(), loadPendingPrs()]));
evCancelEditBtn?.addEventListener('click', () => resetEventForm());
evClearBtn?.addEventListener('click', () => resetEventForm());
evRefreshBtn?.addEventListener('click', () => Promise.all([loadEvents(), loadPendingPrs()]));

form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(formStatus);
  const fields = {
    title: fTitle.value.trim(),
    category: fCategory.value,
    publishedAt: fPublished.value || todayDhaka(),
    startDate: fStart.value,
    endDate: fEnd.value,
    officialUrl: fUrl.value.trim(),
    sourceLabel: fSource.value.trim() || 'North South University',
    summary: fSummary.value.trim(),
    body: fBody.value.trim(),
    urgent: fUrgent.checked,
    pinned: fPinned.checked
  };
  if (fields.title.length < 3 || fields.title.length > 180) { showAlert(formStatus, 'Notice Title must be 3–180 characters.', 'err'); fTitle.focus(); return; }
  if (fields.startDate && fields.endDate && fields.endDate < fields.startDate) { showAlert(formStatus, 'End Date cannot be earlier than Start Date.', 'err'); return; }
  if (!syncUrlValidation() || !fields.officialUrl) { showAlert(formStatus, 'Enter a valid HTTPS allowlisted URL.', 'err'); fUrl.focus(); return; }
  if (fields.sourceLabel.length < 1 || fields.sourceLabel.length > 120) { showAlert(formStatus, 'Source Label must be 1–120 characters.', 'err'); fSource.focus(); return; }
  if (fields.summary.length < 5 || fields.summary.length > 600) { showAlert(formStatus, 'Short Summary must be 5–600 characters.', 'err'); fSummary.focus(); return; }
  if (fields.body.length > 8000) { showAlert(formStatus, 'Extra Details must be under 8000 characters.', 'err'); fBody.focus(); return; }
  const contentIssue =
    findUnsafeContentIssue(fields.title, 'Title', ALLOWED_NOTICE_DOMAINS) ||
    findUnsafeContentIssue(fields.sourceLabel, 'Source Label', ALLOWED_NOTICE_DOMAINS) ||
    findUnsafeContentIssue(fields.summary, 'Summary', ALLOWED_NOTICE_DOMAINS) ||
    findUnsafeContentIssue(fields.body, 'Details', ALLOWED_NOTICE_DOMAINS);
  if (contentIssue) {
    showAlert(formStatus, contentIssue, 'err');
    return;
  }

  const filename = editingNotice ? editingNotice.filename : `${fields.startDate || fields.publishedAt}-${slugify(fields.title)}.md`;
  publishBtn.disabled = true;
  publishBtn.textContent = editingNotice ? 'Saving...' : 'Publishing...';
  try {
    const resp = await apiFetch(`/notices/${encodeURIComponent(filename)}`, {
      method: 'PUT',
      body: JSON.stringify({ fields, sha: editingNotice?.sha })
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401) {
      publishBtn.disabled = false;
      publishBtn.textContent = editingNotice ? 'Save Changes' : 'Publish Notice';
      showAlert(formStatus, 'Your Google sign-in expired. Click Sign out and sign in again (your text is safe).', 'err');
      return;
    }
    if (resp.ok) {
      let done = false;
      const outcome = handleWriteSuccess(json, `Published "${fields.title}"!`, formStatus, json.prUrl);
      if (outcome === 'done') {
        done = true;
      } else if (outcome === 'pr') {
        done = await finishAutoMerge(json.prNumber, formStatus, `Published "${fields.title}"!`, json.prUrl, json.checks);
      } else if (outcome === 'reused-pr') {
        showAlertWithLink(
          formStatus,
          `PR #${json.prNumber} is already open for this notice — do NOT resubmit. Check "Pending on GitHub" on the right:`,
          json.prUrl,
          'Open PR →',
          'warn'
        );
        await loadPendingPrs();
      }
      publishBtn.disabled = false;
      if (done) {
        resetNoticeForm();
        await Promise.all([loadNotices(), loadPendingPrs()]);
      } else {
        publishBtn.textContent = editingNotice ? 'Save Changes' : 'Publish Notice';
      }
    } else {
      publishBtn.disabled = false;
      publishBtn.textContent = editingNotice ? 'Save Changes' : 'Publish Notice';
      showAlert(formStatus, json.error || `Publish failed (HTTP ${resp.status}).`, 'err');
    }
  } catch {
    publishBtn.disabled = false;
    publishBtn.textContent = editingNotice ? 'Save Changes' : 'Publish Notice';
    showAlert(formStatus, 'Network error while publishing. Your text is safe — check your connection and try again.', 'err');
  }
});

eventForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert(evFormStatus);
  const chapter = editingEvent ? editingEvent.chapter : evChapter.value;
  const title = evTitle.value.trim();
  const startAt = evStart.value;
  const endAt = evEnd.value;
  const venue = evVenue.value.trim();
  const semesterTag = evSemester.value.trim();
  const posterAlt = evPosterAlt.value.trim();
  const summary = evSummary.value.trim();
  const body = evBody.value.trim();
  const regUrl = evRegUrl.value.trim();

  const fee = evFee.value.trim() || 'Free';
  const regDeadline = evRegDeadline.value.trim();

  if (!chapter) { showAlert(evFormStatus, 'Choose a chapter.', 'err'); return; }
  if (semesterTag.length < 4 || semesterTag.length > 32) { showAlert(evFormStatus, 'Semester Tag must be 4–32 characters (e.g., Spring 2027).', 'err'); evSemester.focus(); return; }
  if (title.length < 3 || title.length > 140) { showAlert(evFormStatus, 'Event Title must be 3–140 characters.', 'err'); evTitle.focus(); return; }
  if (!startAt) { showAlert(evFormStatus, 'Pick a Start Date & Time.', 'err'); evStart.focus(); return; }
  if (endAt && endAt < startAt) { showAlert(evFormStatus, 'End Date & Time cannot be earlier than Start Date & Time.', 'err'); evEnd.focus(); return; }
  if (regDeadline && Number.isNaN(parseDhakaDateMs(regDeadline))) { showAlert(evFormStatus, 'Enter a valid Registration Deadline date and time.', 'err'); evRegDeadline.focus(); return; }
  if (venue.length < 2 || venue.length > 160) { showAlert(evFormStatus, 'Venue must be 2–160 characters.', 'err'); evVenue.focus(); return; }
  if (fee.length > 60) { showAlert(evFormStatus, 'Registration Fee must be under 60 characters.', 'err'); evFee.focus(); return; }
  if (!syncEvUrlValidation()) { showAlert(evFormStatus, 'Registration URL must use https:// and an approved domain.', 'err'); evRegUrl.focus(); return; }
  if (!editingEvent && !preparedPoster) { showAlert(evFormStatus, 'Please upload an event poster image (JPG, PNG, or WebP).', 'err'); return; }
  if (posterAlt.length < 3 || posterAlt.length > 200) { showAlert(evFormStatus, 'Poster Alt Text must be 3–200 characters.', 'err'); evPosterAlt.focus(); return; }
  if (summary.length < 5 || summary.length > 500) { showAlert(evFormStatus, 'Short Summary must be 5–500 characters.', 'err'); evSummary.focus(); return; }
  if (body.length > 8000) { showAlert(evFormStatus, 'Full Details must be under 8000 characters.', 'err'); evBody.focus(); return; }
  const evContentIssue =
    findUnsafeContentIssue(title, 'Event Title', ALLOWED_EVENT_DOMAINS) ||
    findUnsafeContentIssue(venue, 'Venue', ALLOWED_EVENT_DOMAINS) ||
    findUnsafeContentIssue(fee, 'Fee', ALLOWED_EVENT_DOMAINS) ||
    findUnsafeContentIssue(semesterTag, 'Semester Tag', ALLOWED_EVENT_DOMAINS) ||
    findUnsafeContentIssue(posterAlt, 'Poster Alt Text', ALLOWED_EVENT_DOMAINS) ||
    findUnsafeContentIssue(summary, 'Summary', ALLOWED_EVENT_DOMAINS) ||
    findUnsafeContentIssue(body, 'Details', ALLOWED_EVENT_DOMAINS);
  if (evContentIssue) {
    showAlert(evFormStatus, evContentIssue, 'err');
    return;
  }

  const monthPrefix = startAt.slice(0, 7);
  const filename = editingEvent ? editingEvent.filename : `${monthPrefix}-${slugify(title)}.md`;
  const posterFilename = filename.replace(/\.md$/i, '.webp');

  const payload = {
    sha: editingEvent?.sha,
    fields: {
      title,
      startAt,
      endAt,
      venue,
      fee,
      audience: evAudience.value,
      semesterTag,
      registrationUrl: regUrl,
      registrationDeadline: regDeadline,
      poster: editingEvent?.poster || `/media/events/${chapter}/${posterFilename}`,
      posterAlt,
      summary,
      body
    },
    ...(preparedPoster ? { posterBase64: preparedPoster.base64, posterFilename } : {})
  };

  evPublishBtn.disabled = true;
  evPublishBtn.textContent = editingEvent ? 'Saving...' : 'Publishing...';
  try {
    const resp = await apiFetch(`/events/${encodeURIComponent(chapter)}/${encodeURIComponent(filename)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 401) {
      evPublishBtn.disabled = false;
      evPublishBtn.textContent = editingEvent ? 'Save Changes' : 'Publish Event';
      showAlert(evFormStatus, 'Your Google sign-in expired. Click Sign out and sign in again (your text is safe).', 'err');
      return;
    }
    if (resp.ok) {
      let done = false;
      const outcome = handleWriteSuccess(json, `Published "${title}" (${CHAPTER_LABELS[chapter]})!`, evFormStatus, json.prUrl);
      if (outcome === 'done') {
        done = true;
      } else if (outcome === 'pr') {
        done = await finishAutoMerge(json.prNumber, evFormStatus, `Published "${title}" (${CHAPTER_LABELS[chapter]})!`, json.prUrl, json.checks);
      } else if (outcome === 'reused-pr') {
        showAlertWithLink(
          evFormStatus,
          `PR #${json.prNumber} is already open for this event — do NOT resubmit. Check "Pending on GitHub" on the right:`,
          json.prUrl,
          'Open PR →',
          'warn'
        );
        await loadPendingPrs();
      }
      evPublishBtn.disabled = false;
      if (done) {
        resetEventForm();
        await Promise.all([loadEvents(), loadPendingPrs()]);
      } else {
        evPublishBtn.textContent = editingEvent ? 'Save Changes' : 'Publish Event';
      }
    } else {
      evPublishBtn.disabled = false;
      evPublishBtn.textContent = editingEvent ? 'Save Changes' : 'Publish Event';
      showAlert(evFormStatus, json.error || `Publish failed (HTTP ${resp.status}).`, 'err');
    }
  } catch {
    evPublishBtn.disabled = false;
    evPublishBtn.textContent = editingEvent ? 'Save Changes' : 'Publish Event';
    showAlert(evFormStatus, 'Network error while uploading event. Your text is safe — check your connection and try again.', 'err');
  }
});

initGoogleSignIn();
if (idToken) verifyAndEnter(idToken);
else { fPublished.value = todayDhaka(); evSemester.value = defaultSemesterTag(); syncSummaryCount(); syncEvSummaryCount(); }
