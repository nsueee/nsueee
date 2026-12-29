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
const tabNoticesCount = document.getElementById('tabNoticesCount');
const tabEventsCount = document.getElementById('tabEventsCount');
const panelNotices = document.getElementById('panelNotices');
const panelEvents = document.getElementById('panelEvents');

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
const eventsList = document.getElementById('eventsList');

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
let sessionRoles = { canNotices: false, chapters: [] };
let sessionTimer = null;

let editingNotice = null;
let cachedNotices = [];
let activeNoticeFilter = 'all';

let editingEvent = null;
let cachedEvents = [];
let activeEventChapter = 'all';
let preparedPoster = null;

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

function findUnsafeContentIssue(text, label) {
  if (!text) return '';
  if (/<[a-z/!]/i.test(text)) return `${label} cannot contain raw HTML tags.`;
  if (/\b(?:javascript|vbscript|data)\s*:/i.test(text)) return `${label} contains a disallowed link scheme.`;
  if (/\bhttp:\/\//i.test(text)) return `Remove plain http:// links from ${label} (use https:// only).`;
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

// Auto-finish squash-merge on the server when GitHub checks (like optimize-posters.yml) take > 20s
async function finishAutoMerge(prNumber, statusEl, successMsg, prUrl) {
  showAlert(statusEl, `PR #${prNumber} opened — waiting for GitHub checks to finish so it auto-merges...`, 'warn');
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const mr = await apiFetch(`/merge-pr/${prNumber}`, { method: 'POST' });
      const mj = await mr.json().catch(() => ({}));
      if (mr.status === 401 || mr.status === 403) {
        showAlertWithLink(statusEl, mj.error || `Session expired while merging PR #${prNumber}.`, prUrl, 'Open PR →', 'err');
        return false;
      }
      if (mj.merged) {
        showAlert(statusEl, `${successMsg} Merged automatically — live in ~30–60s.`, 'ok');
        return true;
      }
      if (!mj.pending) {
        showAlertWithLink(statusEl, mj.error || `Checks finished — please review PR #${prNumber}:`, prUrl, 'Open PR →', 'err');
        return false;
      }
    } catch {
      // Keep polling briefly on transient network hiccup
    }
  }
  showAlertWithLink(statusEl, `PR #${prNumber} is still running checks on GitHub:`, prUrl, 'Open PR →', 'warn');
  return false;
}

function switchMode(mode) {
  if (mode === 'notices' && !sessionRoles.canNotices) mode = 'events';
  if (mode === 'events' && sessionRoles.chapters.length === 0) mode = 'notices';
  panelNotices.hidden = mode !== 'notices';
  panelEvents.hidden = mode !== 'events';
  tabNotices.classList.toggle('is-active', mode === 'notices');
  tabNotices.setAttribute('aria-selected', String(mode === 'notices'));
  tabEvents.classList.toggle('is-active', mode === 'events');
  tabEvents.setAttribute('aria-selected', String(mode === 'events'));
}

function showSignedOut(errMsg) {
  clearToken();
  if (sessionTimer) { clearInterval(sessionTimer); sessionTimer = null; }
  idToken = '';
  editingNotice = null;
  editingEvent = null;
  cachedNotices = [];
  cachedEvents = [];
  preparedPoster = null;
  noticesList?.replaceChildren();
  eventsList?.replaceChildren();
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

function resetNoticeForm() {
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
  renderNoticesList();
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
          if (rj.mode === 'auto-merged') showAlert(formStatus, `Updated "${item.data.title}"! Merged automatically.`, 'ok');
          else if (rj.prNumber) await finishAutoMerge(rj.prNumber, formStatus, `Updated "${item.data.title}"!`, rj.prUrl);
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
          if (rj.mode === 'auto-merged') showAlert(formStatus, `Deleted "${item.data.title}"! Merged automatically.`, 'ok');
          else if (rj.prNumber) await finishAutoMerge(rj.prNumber, formStatus, `Deleted "${item.data.title}"!`, rj.prUrl);
          if (editingNotice?.filename === item.filename) resetNoticeForm();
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
    const maxDim = 1600;
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable in this browser.');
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
    throw new Error('Poster is still over 300 KB after compression — try a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function handlePosterSelection(file) {
  hideAlert(evFormStatus);
  if (!file) { preparedPoster = null; return; }
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    showAlert(evFormStatus, 'Please pick a JPG, PNG, or WebP poster image.', 'err');
    return;
  }
  evPosterInfo.textContent = 'Compressing to WebP...';
  evPosterPreviewImg.hidden = true;
  evPosterPreviewWrap.hidden = false;
  try {
    preparedPoster = await compressToWebp(file);
    evPosterPreviewImg.onerror = null;
    evPosterPreviewImg.src = preparedPoster.dataUrl;
    evPosterPreviewImg.hidden = false;
    evPosterInfo.textContent = `Ready: ${preparedPoster.sizeKb} KB WebP · ${preparedPoster.width}×${preparedPoster.height}px`;
    evDropText.textContent = `Selected: ${file.name} (click to replace)`;
    evPosterClearBtn.hidden = false;
  } catch (err) {
    preparedPoster = null;
    evPosterFile.value = '';
    evPosterPreviewWrap.hidden = true;
    showAlert(evFormStatus, err.message, 'err');
  }
}

function resetEventForm() {
  editingEvent = null;
  preparedPoster = null;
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
  evDropText.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = 'Click to upload';
  evDropText.append(strong, ' or drag & drop poster (JPG, PNG, WebP)');
  evFormHeading.textContent = sessionRoles.chapters.length === 1
    ? `New ${CHAPTER_LABELS[sessionRoles.chapters[0]] || ''} Event`
    : 'New Chapter Event';
  evPublishBtn.textContent = 'Publish Event';
  evCancelEditBtn.hidden = true;
  syncEvSummaryCount();
  renderEventsList();
}

function startEditEvent(item) {
  editingEvent = { chapter: item.chapter, filename: item.filename, sha: item.sha, poster: item.data.poster || '' };
  preparedPoster = null;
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
  if (isSafePosterPath(item.data.poster, item.chapter)) {
    evPosterPreviewImg.hidden = false;
    evPosterPreviewImg.onerror = () => {
      evPosterPreviewImg.hidden = true;
      evPosterInfo.textContent = `Current poster: ${item.data.poster} (upload a new file to replace)`;
    };
    evPosterPreviewImg.src = item.data.poster;
    evPosterInfo.textContent = 'Current poster kept (upload a new file to replace)';
    evPosterPreviewWrap.hidden = false;
    evPosterClearBtn.hidden = true;
  } else {
    evPosterPreviewWrap.hidden = true;
  }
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
          if (rj.mode === 'auto-merged') showAlert(evFormStatus, `Deleted "${item.data.title}"! Merged automatically.`, 'ok');
          else if (rj.prNumber) await finishAutoMerge(rj.prNumber, evFormStatus, `Deleted "${item.data.title}"!`, rj.prUrl);
          if (editingEvent?.filename === item.filename && editingEvent?.chapter === item.chapter) resetEventForm();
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
    sessionRoles = { canNotices: Boolean(json.canNotices), chapters: Array.isArray(json.chapters) ? json.chapters : [] };
    signedInUser.textContent = json.email;

    const parts = [];
    if (sessionRoles.canNotices) parts.push('Notices');
    if (sessionRoles.chapters.length) parts.push(sessionRoles.chapters.map((c) => CHAPTER_LABELS[c] || c).join(', '));
    roleSummary.textContent = `· ${parts.join(' + ')}`;

    tabNotices.hidden = !sessionRoles.canNotices;
    tabEvents.hidden = sessionRoles.chapters.length === 0;

    authGate.hidden = true;
    dashboard.hidden = false;
    signOutBtn.hidden = false;

    checkSessionExpiry();
    if (sessionTimer) clearInterval(sessionTimer);
    sessionTimer = setInterval(checkSessionExpiry, 30000);

    setupChapterControls();
    resetNoticeForm();
    resetEventForm();

    if (sessionRoles.canNotices) {
      switchMode('notices');
      await Promise.all([loadNotices(), loadEvents()]);
    } else {
      switchMode('events');
      await loadEvents();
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
  evPosterFile.value = '';
  evPosterClearBtn.hidden = true;
  if (isSafePosterPath(editingEvent?.poster, editingEvent?.chapter)) {
    evPosterPreviewImg.hidden = false;
    evPosterPreviewImg.onerror = () => {
      evPosterPreviewImg.hidden = true;
      evPosterInfo.textContent = `Current poster: ${editingEvent.poster} (upload a new file to replace)`;
    };
    evPosterPreviewImg.src = editingEvent.poster;
    evPosterInfo.textContent = 'Current poster kept (upload a new file to replace)';
    evPosterPreviewWrap.hidden = false;
  } else {
    evPosterPreviewImg.onerror = null;
    evPosterPreviewWrap.hidden = true;
  }
  evDropText.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = 'Click to upload';
  evDropText.append(strong, ' or drag & drop poster (JPG, PNG, WebP)');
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
cancelEditBtn?.addEventListener('click', resetNoticeForm);
clearFormBtn?.addEventListener('click', resetNoticeForm);
refreshBtn?.addEventListener('click', loadNotices);
evCancelEditBtn?.addEventListener('click', resetEventForm);
evClearBtn?.addEventListener('click', resetEventForm);
evRefreshBtn?.addEventListener('click', loadEvents);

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
  if (fields.title.length < 3) { showAlert(formStatus, 'Enter a Notice Title (min 3 characters).', 'err'); fTitle.focus(); return; }
  if (fields.startDate && fields.endDate && fields.endDate < fields.startDate) { showAlert(formStatus, 'End Date cannot be earlier than Start Date.', 'err'); return; }
  if (!syncUrlValidation() || !fields.officialUrl) { showAlert(formStatus, 'Enter a valid HTTPS allowlisted URL.', 'err'); fUrl.focus(); return; }
  if (fields.summary.length < 5) { showAlert(formStatus, 'Enter a Short Summary (min 5 characters).', 'err'); fSummary.focus(); return; }
  const contentIssue =
    findUnsafeContentIssue(fields.title, 'Title') ||
    findUnsafeContentIssue(fields.sourceLabel, 'Source Label') ||
    findUnsafeContentIssue(fields.summary, 'Summary') ||
    findUnsafeContentIssue(fields.body, 'Details');
  if (contentIssue) {
    showAlert(formStatus, contentIssue, 'err');
    return;
  }

  const filename = editingNotice ? editingNotice.filename : `${fields.startDate || fields.publishedAt}-${slugify(fields.title)}.md`;
  publishBtn.disabled = true;
  publishBtn.textContent = editingNotice ? 'Saving & merging...' : 'Publishing & merging...';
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
      let merged = false;
      if (json.mode === 'auto-merged') {
        merged = true;
        showAlert(formStatus, `Published "${fields.title}"! Merged automatically — live in ~30–60s.`, 'ok');
      } else if (json.prNumber) {
        merged = await finishAutoMerge(json.prNumber, formStatus, `Published "${fields.title}"!`, json.prUrl);
      } else {
        showAlert(formStatus, 'Unexpected response while publishing. Refresh to check the list before retrying.', 'warn');
      }
      publishBtn.disabled = false;
      if (merged) {
        resetNoticeForm();
        await loadNotices();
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

  if (!chapter) { showAlert(evFormStatus, 'Choose a chapter.', 'err'); return; }
  if (title.length < 3) { showAlert(evFormStatus, 'Enter an Event Title (min 3 characters).', 'err'); evTitle.focus(); return; }
  if (!startAt) { showAlert(evFormStatus, 'Pick a Start Date & Time.', 'err'); evStart.focus(); return; }
  if (endAt && endAt < startAt) { showAlert(evFormStatus, 'End Date & Time cannot be earlier than Start Date & Time.', 'err'); evEnd.focus(); return; }
  if (venue.length < 2) { showAlert(evFormStatus, 'Enter a Venue.', 'err'); evVenue.focus(); return; }
  if (!syncEvUrlValidation()) { showAlert(evFormStatus, 'Registration URL must use https:// and an approved domain.', 'err'); evRegUrl.focus(); return; }
  if (!editingEvent && !preparedPoster) { showAlert(evFormStatus, 'Please upload an event poster image (JPG, PNG, or WebP).', 'err'); return; }
  if (posterAlt.length < 3) { showAlert(evFormStatus, 'Enter Poster Alt Text (short description).', 'err'); evPosterAlt.focus(); return; }
  if (summary.length < 5) { showAlert(evFormStatus, 'Enter a Short Summary (min 5 characters).', 'err'); evSummary.focus(); return; }
  const evContentIssue =
    findUnsafeContentIssue(title, 'Event Title') ||
    findUnsafeContentIssue(venue, 'Venue') ||
    findUnsafeContentIssue(posterAlt, 'Poster Alt Text') ||
    findUnsafeContentIssue(summary, 'Summary') ||
    findUnsafeContentIssue(body, 'Details');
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
      fee: evFee.value.trim() || 'Free',
      audience: evAudience.value,
      semesterTag,
      registrationUrl: regUrl,
      registrationDeadline: evRegDeadline.value,
      poster: editingEvent?.poster || `/media/events/${chapter}/${posterFilename}`,
      posterAlt,
      summary,
      body
    },
    ...(preparedPoster ? { posterBase64: preparedPoster.base64, posterFilename } : {})
  };

  evPublishBtn.disabled = true;
  evPublishBtn.textContent = editingEvent ? 'Saving & merging...' : 'Uploading & merging...';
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
      let merged = false;
      if (json.mode === 'auto-merged') {
        merged = true;
        showAlert(evFormStatus, `Published "${title}" (${CHAPTER_LABELS[chapter]})! Merged automatically — live in ~30–60s.`, 'ok');
      } else if (json.prNumber) {
        merged = await finishAutoMerge(json.prNumber, evFormStatus, `Published "${title}" (${CHAPTER_LABELS[chapter]})!`, json.prUrl);
      } else {
        showAlert(evFormStatus, 'Unexpected response while uploading event. Refresh to check the list before retrying.', 'warn');
      }
      evPublishBtn.disabled = false;
      if (merged) {
        resetEventForm();
        await loadEvents();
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
