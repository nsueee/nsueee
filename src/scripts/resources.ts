import {
  cleanFacultyDisplay,
  extractFileExtension,
  formatFileSize,
  formatShortDate,
  getFoldersForCourse,
  isNsuEmail,
  isSafeHttpUrl,
  isValidFacultyName,
  normalizeFacultyKey,
  type CourseResourceSummary,
  type EeeCourseInfo,
  type FacultyFolderItem,
  type MaterialFolderDef,
  type MaterialFolderId,
  type ResourceFileItem
} from '../utils/resources-schema';

interface ResourcesConfig {
  apiBaseUrl: string;
  allowedEmailDomain: string;
  maxFileSizeMB: number;
  maxFilesPerUpload: number;
}

interface BootstrapData {
  config: ResourcesConfig;
  courses: EeeCourseInfo[];
}

interface GoogleIdentityCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize(opts: {
    client_id: string;
    callback: (res: GoogleIdentityCredentialResponse) => void;
    hosted_domain?: string;
    auto_select?: boolean;
  }): void;
  renderButton(
    el: HTMLElement,
    opts: { theme?: string; size?: string; text?: string; shape?: string; width?: number }
  ): void;
  disableAutoSelect(): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

interface SessionState {
  idToken: string;
  email: string;
  name: string;
  exp: number;
}

interface RouteState {
  courseCode: string | null;
  facultyKey: string | null;
  folderId: MaterialFolderId | null;
}

const SESSION_KEY = 'nsueee-resources-session';
const SUMMARY_CACHE_KEY = 'nsueee-resources-summary-v1';
const SUMMARY_CACHE_TTL_MS = 5 * 60 * 1000;

const bootstrapEl = document.getElementById('resBootstrap');
const viewportEl = document.getElementById('resViewport');
const breadcrumbEl = document.getElementById('resBreadcrumb');
const statusBannerEl = document.getElementById('resStatusBanner');
const statusTextEl = document.getElementById('resStatusText');
const signInTriggerEl = document.getElementById('resSignInTrigger') as HTMLButtonElement | null;
const userPillEl = document.getElementById('resUserPill');
const userEmailEl = document.getElementById('resUserEmail');
const signOutBtnEl = document.getElementById('resSignOutBtn') as HTMLButtonElement | null;
const toastEl = document.getElementById('resToast');

// Sign-in modal
const signInModal = document.getElementById('resSignInModal');
const signInClose = document.getElementById('resSignInClose');
const googleBtnSlot = document.getElementById('resGoogleBtnSlot');
const signInNote = document.getElementById('resSignInNote');
const signInError = document.getElementById('resSignInError');

// Faculty modal
const facultyModal = document.getElementById('resFacultyModal');
const facultyClose = document.getElementById('resFacultyClose');
const facultyCancel = document.getElementById('resFacultyCancel');
const facultyForm = document.getElementById('resFacultyForm') as HTMLFormElement | null;
const facultyInput = document.getElementById('resFacultyInput') as HTMLInputElement | null;
const facultyError = document.getElementById('resFacultyError');
const facultySubmit = document.getElementById('resFacultySubmit') as HTMLButtonElement | null;

// Upload modal
const uploadModal = document.getElementById('resUploadModal');
const uploadClose = document.getElementById('resUploadClose');
const uploadCancel = document.getElementById('resUploadCancel');
const uploadTargetLabel = document.getElementById('resUploadTargetLabel');
const uploadLimitHint = document.getElementById('resUploadLimitHint');
const fileInput = document.getElementById('resFileInput') as HTMLInputElement | null;
const dropzone = document.getElementById('resDropzone');
const selectedList = document.getElementById('resSelectedList');
const progressWrap = document.getElementById('resProgressWrap');
const progressBar = document.getElementById('resProgressBar') as HTMLElement | null;
const progressText = document.getElementById('resProgressText');
const uploadError = document.getElementById('resUploadError');
const uploadSubmit = document.getElementById('resUploadSubmit') as HTMLButtonElement | null;

const bootstrap: BootstrapData = bootstrapEl?.textContent
  ? (JSON.parse(bootstrapEl.textContent) as BootstrapData)
  : {
      config: {
        apiBaseUrl: '',
        allowedEmailDomain: 'northsouth.edu',
        maxFileSizeMB: 25,
        maxFilesPerUpload: 10
      },
      courses: []
    };

const courseByCode = new Map<string, EeeCourseInfo>(
  bootstrap.courses.map((c) => [c.code.toLowerCase(), c])
);

let apiOnline = Boolean(bootstrap.config.apiBaseUrl);
let googleClientId: string | null = null;
let googleScriptLoaded = false;
let session: SessionState | null = loadSession();
let pendingActionAfterSignIn: (() => void) | null = null;

let courseSearch = '';
let courseFilter: 'all' | 'core' | 'elective' | 'lab' | 'capstone' = 'all';
let facultySearch = '';

const summariesCache = new Map<string, CourseResourceSummary>();
const facultyListCache = new Map<string, FacultyFolderItem[]>();
const filesCache = new Map<string, ResourceFileItem[]>();

function loadCachedSummaries() {
  try {
    const raw = sessionStorage.getItem(SUMMARY_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { savedAt?: number; courses?: CourseResourceSummary[] };
    if (!parsed.savedAt || !Array.isArray(parsed.courses)) return;
    if (Date.now() - parsed.savedAt > SUMMARY_CACHE_TTL_MS) return;
    for (const item of parsed.courses) {
      if (item && typeof item.courseCode === 'string') {
        summariesCache.set(item.courseCode.toLowerCase(), item);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function saveCachedSummaries(courses: CourseResourceSummary[]) {
  try {
    sessionStorage.setItem(
      SUMMARY_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), courses })
    );
  } catch {
    // ignore storage errors
  }
}

loadCachedSummaries();

let route: RouteState = readRouteFromUrl();
let activeUploadTarget: { course: EeeCourseInfo; faculty: FacultyFolderItem; folder: MaterialFolderDef } | null = null;
let selectedFiles: File[] = [];
let toastTimer: number | null = null;

function createSvgIcon(paths: string[], size = 18): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

const ICONS = {
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.3-4.3'],
  folder: ['M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z'],
  plus: ['M12 5v14', 'M5 12h14'],
  upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  external: ['M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', 'M15 3h6v6', 'M10 14L21 3'],
  back: ['m15 18-6-6 6-6'],
  file: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6'],
  slides: ['M2 3h20v14H2z', 'M8 21h8', 'M12 17v4'],
  quiz: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  lab: ['M10 2v7.31', 'M14 9.3V2', 'M8.5 2h7', 'M14 9.3a6.5 6.5 0 1 1-4 0'],
  sim: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
  research: ['M4 19.5A2.5 2.5 0 0 1 6.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z']
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showToast(message: string) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.hidden = false;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (toastEl) toastEl.hidden = true;
  }, 3200);
}

function setStatusBanner(message: string | null) {
  if (!statusBannerEl || !statusTextEl) return;
  if (!message) {
    statusBannerEl.hidden = true;
    statusTextEl.textContent = '';
    return;
  }
  statusTextEl.textContent = message;
  statusBannerEl.hidden = false;
}

function loadSession(): SessionState | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionState;
    if (!parsed.idToken || !parsed.email || !parsed.exp) return null;
    if (Date.now() / 1000 >= parsed.exp - 30) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveSession(next: SessionState | null) {
  session = next;
  try {
    if (next) sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
  syncAuthUi();
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isSignedIn(): boolean {
  return Boolean(session && Date.now() / 1000 < session.exp - 30);
}

function syncAuthUi() {
  const signedIn = isSignedIn();
  if (signInTriggerEl) signInTriggerEl.hidden = signedIn;
  if (userPillEl) userPillEl.hidden = !signedIn;
  if (userEmailEl && signedIn && session) {
    userEmailEl.textContent = session.email;
    userEmailEl.title = session.email;
  }
}

function readRouteFromUrl(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const rawCourse = params.get('course');
  const course = rawCourse ? courseByCode.get(rawCourse.trim().toLowerCase()) ?? null : null;
  const rawFaculty = params.get('faculty');
  const rawFolder = params.get('folder') as MaterialFolderId | null;
  const validFolderIds: MaterialFolderId[] = [
    'slides',
    'assignments',
    'questions-quiz',
    'questions-mid',
    'questions-final',
    'lab-reports',
    'simulation',
    'research-project'
  ];
  const folder = course && rawFaculty && rawFolder && validFolderIds.includes(rawFolder)
    ? (rawFolder === 'lab-reports' && !course.hasLab ? null : rawFolder)
    : null;
  return {
    courseCode: course?.code ?? null,
    facultyKey: course && rawFaculty ? normalizeFacultyKey(rawFaculty) : null,
    folderId: folder
  };
}

function pushRoute(next: RouteState, replace = false) {
  route = next;
  const params = new URLSearchParams();
  if (next.courseCode) params.set('course', next.courseCode);
  if (next.courseCode && next.facultyKey) params.set('faculty', next.facultyKey);
  if (next.courseCode && next.facultyKey && next.folderId) params.set('folder', next.folderId);
  const qs = params.toString();
  const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  if (replace) window.history.replaceState({}, '', url);
  else window.history.pushState({}, '', url);
  void renderCurrentView();
}

function apiUrl(path: string): string {
  return `${bootstrap.config.apiBaseUrl.replace(/\/$/, '')}${path}`;
}

async function fetchBackendConfig() {
  if (!bootstrap.config.apiBaseUrl) {
    apiOnline = false;
    setStatusBanner('Upload backend is not connected yet. You can browse all EEE course folders now; creating folders and uploading will work once the backend is connected.');
    return;
  }
  try {
    const res = await fetch(apiUrl('/api/config'), { method: 'GET' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { googleClientId?: string; online?: boolean };
    apiOnline = true;
    googleClientId = data.googleClientId || null;
    setStatusBanner(null);
  } catch {
    apiOnline = false;
    setStatusBanner('Upload service is not connected yet. You can explore every EEE course structure right now — uploads and live folders will activate once the Resources backend is deployed.');
  }
}

function formatCourseFootLeft(course: EeeCourseInfo): string {
  const summary = summariesCache.get(course.code.toLowerCase());
  if (summary && summary.facultyCount > 0) {
    return `${summary.facultyCount} faculty · ${summary.fileCount} ${summary.fileCount === 1 ? 'file' : 'files'}`;
  }
  if (typeof course.semester === 'number') {
    return `Sem ${course.semester} · ${course.credits} cr`;
  }
  return `${course.credits} cr`;
}

function patchCourseCardSummaries() {
  if (!viewportEl || route.courseCode) return;
  const footNodes = viewportEl.querySelectorAll<HTMLElement>('[data-res-foot-code]');
  for (const node of footNodes) {
    const code = node.dataset.resFootCode;
    if (!code) continue;
    const course = courseByCode.get(code.toLowerCase());
    if (course) node.textContent = formatCourseFootLeft(course);
  }
}

async function fetchSummaries(force = false) {
  if (!bootstrap.config.apiBaseUrl) return;
  try {
    const endpoint = force ? '/api/courses/summary?fresh=1' : '/api/courses/summary';
    const res = await fetch(apiUrl(endpoint), force ? { cache: 'no-store' } : undefined);
    if (!res.ok) return;
    const data = (await res.json()) as { courses?: CourseResourceSummary[] };
    const list = Array.isArray(data.courses) ? data.courses : [];
    summariesCache.clear();
    for (const item of list) {
      summariesCache.set(item.courseCode.toLowerCase(), item);
    }
    saveCachedSummaries(list);
    patchCourseCardSummaries();
  } catch {
    // ignore transient error
  }
}

async function fetchFacultyFolders(courseCode: string, force = false): Promise<FacultyFolderItem[]> {
  const key = courseCode.toLowerCase();
  if (!force && facultyListCache.has(key)) return facultyListCache.get(key) || [];
  if (!apiOnline) return facultyListCache.get(key) || [];
  try {
    const res = await fetch(apiUrl(`/api/courses/${encodeURIComponent(courseCode)}/faculties`));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { faculties?: FacultyFolderItem[] };
    const list = (data.faculties || []).sort((a, b) => a.name.localeCompare(b.name));
    facultyListCache.set(key, list);
    return list;
  } catch {
    return facultyListCache.get(key) || [];
  }
}

async function fetchFolderFiles(
  courseCode: string,
  facultyKey: string,
  folderId: MaterialFolderId,
  force = false
): Promise<ResourceFileItem[]> {
  const cacheKey = `${courseCode.toLowerCase()}::${facultyKey}::${folderId}`;
  if (!force && filesCache.has(cacheKey)) return filesCache.get(cacheKey) || [];
  if (!apiOnline) return filesCache.get(cacheKey) || [];
  try {
    const res = await fetch(
      apiUrl(
        `/api/courses/${encodeURIComponent(courseCode)}/faculties/${encodeURIComponent(facultyKey)}/folders/${encodeURIComponent(folderId)}/files`
      )
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { files?: ResourceFileItem[] };
    const list = data.files || [];
    filesCache.set(cacheKey, list);
    return list;
  } catch {
    return filesCache.get(cacheKey) || [];
  }
}

function loadGoogleScript(): Promise<void> {
  if (googleScriptLoaded && window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => {
        googleScriptLoaded = true;
        resolve();
      });
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In.')));
      if (window.google?.accounts?.id) {
        googleScriptLoaded = true;
        resolve();
      }
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      googleScriptLoaded = true;
      resolve();
    };
    script.onerror = () => reject(new Error('Could not load Google Sign-In.'));
    document.head.appendChild(script);
  });
}

function openSignInModal(afterSignIn?: () => void) {
  pendingActionAfterSignIn = afterSignIn ?? null;
  if (signInError) {
    signInError.hidden = true;
    signInError.textContent = '';
  }
  if (signInNote) {
    signInNote.textContent = apiOnline && googleClientId
      ? 'Only verified @northsouth.edu Google education accounts are accepted.'
      : 'Sign-in activates once the Resources backend and Google OAuth Client ID are connected.';
  }
  if (googleBtnSlot) {
    googleBtnSlot.replaceChildren();
    if (apiOnline && googleClientId) {
      void loadGoogleScript()
        .then(() => {
          const gsi = window.google?.accounts?.id;
          if (!gsi || !googleBtnSlot) return;
          gsi.initialize({
            client_id: googleClientId!,
            hosted_domain: bootstrap.config.allowedEmailDomain,
            callback: handleGoogleCredential
          });
          googleBtnSlot.replaceChildren();
          gsi.renderButton(googleBtnSlot, {
            theme: 'outline',
            size: 'large',
            text: 'signin_with',
            shape: 'pill',
            width: 300
          });
        })
        .catch(() => {
          if (signInError) {
            signInError.textContent = 'Could not load Google Sign-In. Please check your connection and try again.';
            signInError.hidden = false;
          }
        });
    } else {
      const msg = el('p', 'res-hint', 'Backend connection pending — see setup guide.');
      googleBtnSlot.appendChild(msg);
    }
  }
  if (signInModal) signInModal.hidden = false;
}

function closeSignInModal() {
  if (signInModal) signInModal.hidden = true;
}

function handleGoogleCredential(res: GoogleIdentityCredentialResponse) {
  const token = res.credential;
  if (!token) return;
  const payload = decodeJwtPayload(token);
  const email = typeof payload?.email === 'string' ? payload.email : '';
  const hd = typeof payload?.hd === 'string' ? payload.hd : undefined;
  const name = typeof payload?.name === 'string' ? payload.name : email;
  const exp = typeof payload?.exp === 'number' ? payload.exp : 0;
  const verified = payload?.email_verified === true;

  if (!verified || !isNsuEmail(email, hd)) {
    if (signInError) {
      signInError.textContent = 'Please sign in with an @northsouth.edu Google education account.';
      signInError.hidden = false;
    }
    return;
  }

  saveSession({ idToken: token, email, name, exp });
  closeSignInModal();
  showToast(`Signed in as ${email}`);
  const action = pendingActionAfterSignIn;
  pendingActionAfterSignIn = null;
  if (action) action();
  else void renderCurrentView();
}

function requireSignedIn(action: () => void) {
  if (session && Date.now() / 1000 < session.exp - 30) {
    action();
    return;
  }
  if (!apiOnline) {
    openSignInModal(action);
    return;
  }
  openSignInModal(action);
}

function renderBreadcrumb(course: EeeCourseInfo | null, faculty: FacultyFolderItem | null, folder: MaterialFolderDef | null) {
  if (!breadcrumbEl) return;
  breadcrumbEl.replaceChildren();

  const addSep = () => {
    breadcrumbEl.appendChild(el('span', 'res-crumb-sep', '›'));
  };

  if (!course) {
    breadcrumbEl.appendChild(el('span', 'res-crumb-current', 'Resources'));
    return;
  }

  const rootBtn = el('button', 'res-crumb-btn', 'Resources');
  rootBtn.type = 'button';
  rootBtn.addEventListener('click', () => pushRoute({ courseCode: null, facultyKey: null, folderId: null }));
  breadcrumbEl.appendChild(rootBtn);

  addSep();
  if (!faculty) {
    breadcrumbEl.appendChild(el('span', 'res-crumb-current', course.code));
    return;
  }

  const courseBtn = el('button', 'res-crumb-btn', course.code);
  courseBtn.type = 'button';
  courseBtn.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: null, folderId: null }));
  breadcrumbEl.appendChild(courseBtn);

  addSep();
  if (!folder) {
    breadcrumbEl.appendChild(el('span', 'res-crumb-current', faculty.name));
    return;
  }

  const facBtn = el('button', 'res-crumb-btn', faculty.name);
  facBtn.type = 'button';
  facBtn.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: faculty.key, folderId: null }));
  breadcrumbEl.appendChild(facBtn);

  addSep();
  if (folder.parent === 'questions') {
    breadcrumbEl.appendChild(el('span', 'res-crumb-current', `Questions / ${folder.shortLabel}`));
  } else {
    breadcrumbEl.appendChild(el('span', 'res-crumb-current', folder.label));
  }
}

function renderCourseList() {
  if (!viewportEl) return;
  renderBreadcrumb(null, null, null);
  viewportEl.replaceChildren();

  const toolbar = el('div', 'res-toolbar');
  const searchWrap = el('div', 'res-search-wrap');
  searchWrap.appendChild(createSvgIcon(ICONS.search, 16));
  const searchInput = el('input', 'res-search-input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Search EEE course code or title (e.g. EEE 141)';
  searchInput.value = courseSearch;
  searchInput.setAttribute('aria-label', 'Search EEE courses');
  searchWrap.appendChild(searchInput);
  toolbar.appendChild(searchWrap);

  const chips = el('div', 'res-chips');
  const filters: Array<{ id: typeof courseFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'core', label: 'Core' },
    { id: 'elective', label: 'Electives' },
    { id: 'lab', label: 'Has Lab' },
    { id: 'capstone', label: 'Capstone' }
  ];
  for (const f of filters) {
    const btn = el('button', 'res-chip', f.label);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(courseFilter === f.id));
    btn.addEventListener('click', () => {
      courseFilter = f.id;
      renderCourseList();
    });
    chips.appendChild(btn);
  }
  toolbar.appendChild(chips);
  viewportEl.appendChild(toolbar);

  const countLine = el('p', 'res-meta-line');
  const grid = el('div', 'res-course-grid');
  viewportEl.appendChild(countLine);
  viewportEl.appendChild(grid);

  const updateGrid = () => {
    const q = courseSearch.trim().toLowerCase();
    const filtered = bootstrap.courses.filter((c) => {
      if (courseFilter === 'core' && !c.category.toLowerCase().includes('core')) return false;
      if (courseFilter === 'elective' && !c.category.toLowerCase().includes('elective')) return false;
      if (courseFilter === 'lab' && !c.hasLab) return false;
      if (courseFilter === 'capstone' && !c.category.toLowerCase().includes('capstone') && !c.category.toLowerCase().includes('intern')) return false;
      if (q) {
        const hay = `${c.code} ${c.title} ${c.category} ${c.trail || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    countLine.textContent = `Showing ${filtered.length} of ${bootstrap.courses.length} EEE courses`;
    grid.replaceChildren();

    if (filtered.length === 0) {
      const empty = el('div', 'res-empty');
      empty.appendChild(el('h3', undefined, 'No matching EEE courses'));
      empty.appendChild(el('p', undefined, 'Try a different course code, keyword, or filter.'));
      const resetBtn = el('button', 'res-btn res-btn-sm', 'Clear search');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', () => {
        courseSearch = '';
        courseFilter = 'all';
        renderCourseList();
      });
      empty.appendChild(resetBtn);
      grid.appendChild(empty);
      return;
    }

    for (const course of filtered) {
      const card = el('button', 'res-course-card');
      card.type = 'button';
      card.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: null, folderId: null }));

      const top = el('div', 'res-course-top');
      top.appendChild(el('span', 'res-course-code', course.code));
      const pills = el('span', 'res-pill-row');
      if (course.hasLab) {
        pills.appendChild(el('span', 'res-badge res-badge-lab', 'Lab'));
      }
      const shortCat = course.category.includes('Elective')
        ? 'Elective'
        : course.category.includes('Capstone')
        ? 'Capstone'
        : course.category.includes('Intern')
        ? 'Research'
        : 'Core';
      pills.appendChild(el('span', 'res-badge', shortCat));
      top.appendChild(pills);
      card.appendChild(top);

      card.appendChild(el('div', 'res-course-title', course.title));

      const foot = el('div', 'res-course-foot');
      const leftSpan = el('span', undefined, formatCourseFootLeft(course));
      leftSpan.dataset.resFootCode = course.code;
      foot.appendChild(leftSpan);
      foot.appendChild(el('span', 'res-card-arrow', 'Open →'));
      card.appendChild(foot);

      grid.appendChild(card);
    }
  };

  searchInput.addEventListener('input', () => {
    courseSearch = searchInput.value;
    updateGrid();
  });

  updateGrid();
}

async function renderFacultyList(course: EeeCourseInfo) {
  if (!viewportEl) return;
  renderBreadcrumb(course, null, null);
  viewportEl.replaceChildren();

  const bar = el('div', 'res-context-bar');
  const copy = el('div', 'res-context-copy');
  copy.appendChild(el('h2', undefined, `${course.code} — ${course.title}`));
  const detailParts: string[] = [];
  if (typeof course.semester === 'number') detailParts.push(`Semester ${course.semester}`);
  detailParts.push(`${course.credits} credits`);
  detailParts.push(course.hasLab ? `Includes Lab Reports${course.labCode ? ` (${course.labCode})` : ''}` : 'Theory course (no Lab Reports folder)');
  copy.appendChild(el('p', undefined, detailParts.join(' · ')));
  bar.appendChild(copy);

  const actions = el('div', 'res-context-actions');
  const backBtn = el('button', 'res-btn', 'All courses');
  backBtn.type = 'button';
  backBtn.prepend(createSvgIcon(ICONS.back, 16));
  backBtn.addEventListener('click', () => pushRoute({ courseCode: null, facultyKey: null, folderId: null }));
  actions.appendChild(backBtn);

  if (isSignedIn()) {
    const addBtn = el('button', 'res-btn res-btn-primary', 'New Faculty Folder');
    addBtn.type = 'button';
    addBtn.prepend(createSvgIcon(ICONS.plus, 16));
    addBtn.addEventListener('click', () => requireSignedIn(() => openFacultyModal(course)));
    actions.appendChild(addBtn);
  }

  bar.appendChild(actions);
  viewportEl.appendChild(bar);

  const faculties = await fetchFacultyFolders(course.code);

  if (faculties.length === 0) {
    const empty = el('div', 'res-empty');
    const iconWrap = el('div', 'res-empty-icon');
    iconWrap.appendChild(createSvgIcon(ICONS.folder, 24));
    empty.appendChild(iconWrap);
    empty.appendChild(el('h3', undefined, `No faculty folders yet for ${course.code}`));
    if (isSignedIn()) {
      empty.appendChild(
        el('p', undefined, 'Be the first to create a faculty folder (like KMM or LIh) and organize slides, questions, or lab reports.')
      );
      const cta = el('button', 'res-btn res-btn-primary', 'Create Faculty Folder');
      cta.type = 'button';
      cta.prepend(createSvgIcon(ICONS.plus, 16));
      cta.addEventListener('click', () => requireSignedIn(() => openFacultyModal(course)));
      empty.appendChild(cta);
    } else {
      empty.appendChild(
        el('p', undefined, 'To create a faculty folder or upload materials, sign in with your @northsouth.edu Google account.')
      );
      const signInCta = el('button', 'res-btn', 'Sign in to upload');
      signInCta.type = 'button';
      signInCta.addEventListener('click', () => openSignInModal(() => void renderCurrentView()));
      empty.appendChild(signInCta);
    }
    viewportEl.appendChild(empty);
    return;
  }

  if (faculties.length >= 6) {
    const toolbar = el('div', 'res-toolbar');
    const sw = el('div', 'res-search-wrap');
    sw.appendChild(createSvgIcon(ICONS.search, 16));
    const input = el('input', 'res-search-input');
    input.type = 'search';
    input.placeholder = 'Filter faculty folder initials...';
    input.value = facultySearch;
    sw.appendChild(input);
    toolbar.appendChild(sw);
    viewportEl.appendChild(toolbar);

    const grid = el('div', 'res-faculty-grid');
    viewportEl.appendChild(grid);

    const paint = () => {
      const q = facultySearch.trim().toLowerCase();
      grid.replaceChildren();
      for (const fac of faculties.filter((f) => !q || f.name.toLowerCase().includes(q))) {
        grid.appendChild(buildFacultyCard(course, fac));
      }
    };
    input.addEventListener('input', () => {
      facultySearch = input.value;
      paint();
    });
    paint();
    return;
  }

  const grid = el('div', 'res-faculty-grid');
  for (const fac of faculties) {
    grid.appendChild(buildFacultyCard(course, fac));
  }
  viewportEl.appendChild(grid);
}

function buildFacultyCard(course: EeeCourseInfo, fac: FacultyFolderItem): HTMLButtonElement {
  const card = el('button', 'res-faculty-card');
  card.type = 'button';
  card.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: fac.key, folderId: null }));

  const icon = el('div', 'res-folder-icon');
  icon.appendChild(createSvgIcon(ICONS.folder, 20));
  card.appendChild(icon);

  const meta = el('div', 'res-faculty-meta');
  meta.appendChild(el('div', 'res-faculty-name', fac.name));
  const sub = fac.fileCount === 1 ? '1 file' : `${fac.fileCount} files`;
  meta.appendChild(el('div', 'res-faculty-sub', sub));
  card.appendChild(meta);

  card.appendChild(el('span', 'res-card-arrow', '→'));
  return card;
}

function folderIconPaths(id: MaterialFolderId): string[] {
  if (id === 'slides') return ICONS.slides;
  if (id === 'assignments') return ICONS.file;
  if (id === 'lab-reports') return ICONS.lab;
  if (id === 'simulation') return ICONS.sim;
  if (id === 'research-project') return ICONS.research;
  return ICONS.quiz;
}

function renderMaterialFolders(course: EeeCourseInfo, faculty: FacultyFolderItem) {
  if (!viewportEl) return;
  renderBreadcrumb(course, faculty, null);
  viewportEl.replaceChildren();

  const bar = el('div', 'res-context-bar');
  const copy = el('div', 'res-context-copy');
  copy.appendChild(el('h2', undefined, `${course.code} · ${faculty.name}`));
  copy.appendChild(
    el(
      'p',
      undefined,
      isSignedIn()
        ? `${course.title} — choose a material folder to view, download, or upload files.`
        : `${course.title} — choose a material folder to view or download files. Sign in with @northsouth.edu to upload.`
    )
  );
  bar.appendChild(copy);

  const actions = el('div', 'res-context-actions');
  const backBtn = el('button', 'res-btn', 'All faculty');
  backBtn.type = 'button';
  backBtn.prepend(createSvgIcon(ICONS.back, 16));
  backBtn.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: null, folderId: null }));
  actions.appendChild(backBtn);
  bar.appendChild(actions);
  viewportEl.appendChild(bar);

  const folders = getFoldersForCourse(course.hasLab);
  const grid = el('div', 'res-material-grid');

  const questionFolders = folders.filter((f) => f.parent === 'questions');
  const topFolders = folders.filter((f) => f.parent !== 'questions');

  for (const folder of topFolders) {
    grid.appendChild(buildMaterialCard(course, faculty, folder));
    if (folder.id === 'assignments' && questionFolders.length > 0) {
      grid.appendChild(buildQuestionsCard(course, faculty, questionFolders));
    }
  }

  viewportEl.appendChild(grid);
}

function buildMaterialCard(course: EeeCourseInfo, faculty: FacultyFolderItem, folder: MaterialFolderDef): HTMLElement {
  const card = el('div', 'res-material-card');
  const count = faculty.folderCounts[folder.id] ?? 0;

  const head = el('div', 'res-material-head');
  const titleRow = el('div', 'res-material-title-row');
  const icon = el('div', 'res-folder-icon');
  icon.appendChild(createSvgIcon(folderIconPaths(folder.id), 20));
  titleRow.appendChild(icon);

  const titleWrap = el('div');
  titleWrap.appendChild(el('div', 'res-material-title', folder.label));
  const subParts = [`${count} ${count === 1 ? 'file' : 'files'}`];
  if (folder.optionalNote) subParts.push(folder.optionalNote);
  titleWrap.appendChild(el('div', 'res-faculty-sub', subParts.join(' · ')));
  titleRow.appendChild(titleWrap);
  head.appendChild(titleRow);
  card.appendChild(head);

  card.appendChild(el('p', 'res-material-desc', folder.description));

  const foot = el('div', 'res-material-actions');
  const openBtn = el('button', 'res-btn res-btn-sm', 'Open folder');
  openBtn.type = 'button';
  openBtn.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: faculty.key, folderId: folder.id }));
  foot.appendChild(openBtn);

  if (isSignedIn()) {
    const upBtn = el('button', 'res-btn res-btn-primary res-btn-sm', 'Upload');
    upBtn.type = 'button';
    upBtn.prepend(createSvgIcon(ICONS.upload, 14));
    upBtn.addEventListener('click', () => requireSignedIn(() => openUploadModal(course, faculty, folder)));
    foot.appendChild(upBtn);
  }

  card.appendChild(foot);
  return card;
}

function buildQuestionsCard(course: EeeCourseInfo, faculty: FacultyFolderItem, qFolders: MaterialFolderDef[]): HTMLElement {
  const card = el('div', 'res-material-card res-material-card-wide');
  const totalCount = qFolders.reduce((sum, f) => sum + (faculty.folderCounts[f.id] ?? 0), 0);

  const head = el('div', 'res-material-head');
  const titleRow = el('div', 'res-material-title-row');
  const icon = el('div', 'res-folder-icon');
  icon.appendChild(createSvgIcon(ICONS.quiz, 20));
  titleRow.appendChild(icon);

  const titleWrap = el('div');
  titleWrap.appendChild(el('div', 'res-material-title', 'Questions'));
  titleWrap.appendChild(el('div', 'res-faculty-sub', `${totalCount} ${totalCount === 1 ? 'file' : 'files'} across Quiz, Mid & Final`));
  titleRow.appendChild(titleWrap);
  head.appendChild(titleRow);
  card.appendChild(head);

  card.appendChild(el('p', 'res-material-desc', 'Choose Quiz, Mid, or Final to open or upload past questions.'));

  const subRow = el('div', 'res-subfolders');
  for (const qf of qFolders) {
    const qBtn = el('button', 'res-subfolder-btn');
    qBtn.type = 'button';
    qBtn.appendChild(el('span', undefined, qf.shortLabel));
    const c = faculty.folderCounts[qf.id] ?? 0;
    qBtn.appendChild(el('span', 'res-subfolder-count', `${c} ${c === 1 ? 'file' : 'files'}`));
    qBtn.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: faculty.key, folderId: qf.id }));
    subRow.appendChild(qBtn);
  }
  card.appendChild(subRow);
  return card;
}

async function renderFilesView(course: EeeCourseInfo, faculty: FacultyFolderItem, folder: MaterialFolderDef) {
  if (!viewportEl) return;
  renderBreadcrumb(course, faculty, folder);
  viewportEl.replaceChildren();

  const bar = el('div', 'res-context-bar');
  const copy = el('div', 'res-context-copy');
  copy.appendChild(el('h2', undefined, folder.label));
  copy.appendChild(el('p', undefined, `${course.code} · ${faculty.name} — ${folder.description}`));
  bar.appendChild(copy);

  const actions = el('div', 'res-context-actions');
  const backBtn = el('button', 'res-btn', 'All folders');
  backBtn.type = 'button';
  backBtn.prepend(createSvgIcon(ICONS.back, 16));
  backBtn.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: faculty.key, folderId: null }));
  actions.appendChild(backBtn);

  if (isSignedIn()) {
    const upBtn = el('button', 'res-btn res-btn-primary', 'Upload Files');
    upBtn.type = 'button';
    upBtn.prepend(createSvgIcon(ICONS.upload, 16));
    upBtn.addEventListener('click', () => requireSignedIn(() => openUploadModal(course, faculty, folder)));
    actions.appendChild(upBtn);
  }

  bar.appendChild(actions);
  viewportEl.appendChild(bar);

  if (folder.parent === 'questions') {
    const qTabs = el('div', 'res-q-tabs');
    qTabs.setAttribute('role', 'tablist');
    qTabs.setAttribute('aria-label', 'Questions folder tabs');
    const qFolders = getFoldersForCourse(course.hasLab).filter((f) => f.parent === 'questions');
    for (const qf of qFolders) {
      const tab = el('button', 'res-q-tab', qf.shortLabel);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(qf.id === folder.id));
      tab.addEventListener('click', () => pushRoute({ courseCode: course.code, facultyKey: faculty.key, folderId: qf.id }));
      qTabs.appendChild(tab);
    }
    viewportEl.appendChild(qTabs);
  }

  const files = await fetchFolderFiles(course.code, faculty.key, folder.id);

  if (files.length === 0) {
    const empty = el('div', 'res-empty');
    const iconWrap = el('div', 'res-empty-icon');
    iconWrap.appendChild(createSvgIcon(ICONS.file, 24));
    empty.appendChild(iconWrap);
    empty.appendChild(el('h3', undefined, `No files in ${folder.shortLabel} yet`));
    if (isSignedIn()) {
      empty.appendChild(el('p', undefined, 'Upload one or multiple files to help other NSU EEE students.'));
      const cta = el('button', 'res-btn res-btn-primary', 'Upload Files');
      cta.type = 'button';
      cta.prepend(createSvgIcon(ICONS.upload, 16));
      cta.addEventListener('click', () => requireSignedIn(() => openUploadModal(course, faculty, folder)));
      empty.appendChild(cta);
    } else {
      empty.appendChild(el('p', undefined, 'To upload files into this folder, sign in with your @northsouth.edu Google account.'));
      const signInCta = el('button', 'res-btn', 'Sign in to upload');
      signInCta.type = 'button';
      signInCta.addEventListener('click', () => openSignInModal(() => void renderCurrentView()));
      empty.appendChild(signInCta);
    }
    viewportEl.appendChild(empty);
    return;
  }

  const list = el('div', 'res-file-list');
  for (const file of files) {
    const row = el('div', 'res-file-row');
    row.appendChild(el('div', 'res-file-ext', extractFileExtension(file.name)));

    const info = el('div', 'res-file-info');
    info.appendChild(el('div', 'res-file-name', file.name));
    const metaParts = [formatFileSize(file.size)];
    if (file.uploadedAt) metaParts.push(formatShortDate(file.uploadedAt));
    if (file.uploadedByLabel) metaParts.push(file.uploadedByLabel);
    info.appendChild(el('div', 'res-file-meta', metaParts.join(' · ')));
    row.appendChild(info);

    const fileActions = el('div', 'res-file-actions');
    if (file.viewUrl && isSafeHttpUrl(file.viewUrl)) {
      const viewLink = el('a', 'res-btn res-btn-sm', 'View');
      viewLink.href = file.viewUrl;
      viewLink.target = '_blank';
      viewLink.rel = 'noopener noreferrer';
      viewLink.prepend(createSvgIcon(ICONS.external, 14));
      fileActions.appendChild(viewLink);
    }
    if (file.downloadUrl && isSafeHttpUrl(file.downloadUrl)) {
      const dlLink = el('a', 'res-btn res-btn-primary res-btn-sm', 'Download');
      dlLink.href = file.downloadUrl;
      dlLink.target = '_blank';
      dlLink.rel = 'noopener noreferrer';
      dlLink.setAttribute('download', file.name);
      dlLink.prepend(createSvgIcon(ICONS.download, 14));
      fileActions.appendChild(dlLink);
    }
    row.appendChild(fileActions);
    list.appendChild(row);
  }
  viewportEl.appendChild(list);
}

async function renderCurrentView() {
  if (!route.courseCode) {
    renderCourseList();
    return;
  }
  const course = courseByCode.get(route.courseCode.toLowerCase());
  if (!course) {
    renderCourseList();
    return;
  }
  if (!route.facultyKey) {
    await renderFacultyList(course);
    return;
  }
  const faculties = await fetchFacultyFolders(course.code);
  const faculty = faculties.find((f) => f.key === route.facultyKey);
  if (!faculty) {
    await renderFacultyList(course);
    return;
  }
  if (!route.folderId) {
    renderMaterialFolders(course, faculty);
    return;
  }
  const folder = getFoldersForCourse(course.hasLab).find((f) => f.id === route.folderId);
  if (!folder) {
    renderMaterialFolders(course, faculty);
    return;
  }
  await renderFilesView(course, faculty, folder);
}

// Faculty modal logic with live case-insensitive duplicate guard
let activeFacultyCourse: EeeCourseInfo | null = null;

function openFacultyModal(course: EeeCourseInfo) {
  activeFacultyCourse = course;
  if (facultyInput) facultyInput.value = '';
  if (facultyError) {
    facultyError.hidden = true;
    facultyError.textContent = '';
  }
  if (facultySubmit) facultySubmit.disabled = false;
  if (facultyModal) facultyModal.hidden = false;
  facultyInput?.focus();
}

function closeFacultyModal() {
  if (facultyModal) facultyModal.hidden = true;
  activeFacultyCourse = null;
}

function validateFacultyDraft(): string | null {
  if (!activeFacultyCourse || !facultyInput) return null;
  const raw = facultyInput.value;
  if (!raw.trim()) return 'Please enter a faculty initial or name.';
  if (!isValidFacultyName(raw)) {
    return 'Use 2–24 characters (letters, numbers, spaces, dots, hyphens, or underscores).';
  }
  const candidateKey = normalizeFacultyKey(raw);
  const existing = facultyListCache.get(activeFacultyCourse.code.toLowerCase()) || [];
  const dup = existing.find((f) => f.key === candidateKey);
  if (dup) {
    return `"${dup.name}" already exists under ${activeFacultyCourse.code}. Duplicate names are blocked regardless of letter case.`;
  }
  return null;
}

facultyInput?.addEventListener('input', () => {
  if (!facultyInput?.value.trim()) {
    if (facultyError) facultyError.hidden = true;
    if (facultySubmit) facultySubmit.disabled = false;
    return;
  }
  const err = validateFacultyDraft();
  if (facultyError) {
    facultyError.textContent = err || '';
    facultyError.hidden = !err;
  }
  if (facultySubmit) facultySubmit.disabled = Boolean(err);
});

facultyForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activeFacultyCourse || !facultyInput) return;
  const err = validateFacultyDraft();
  if (err) {
    if (facultyError) {
      facultyError.textContent = err;
      facultyError.hidden = false;
    }
    return;
  }

  if (!apiOnline || !session) {
    if (facultyError) {
      facultyError.textContent = 'Connect the Resources backend Worker first to save new faculty folders.';
      facultyError.hidden = false;
    }
    return;
  }

  const displayName = cleanFacultyDisplay(facultyInput.value);
  if (facultySubmit) facultySubmit.disabled = true;

  try {
    const res = await fetch(
      apiUrl(`/api/courses/${encodeURIComponent(activeFacultyCourse.code)}/faculties`),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.idToken}`
        },
        body: JSON.stringify({ name: displayName })
      }
    );
    const data = (await res.json()) as { error?: string; faculty?: FacultyFolderItem };
    if (!res.ok || !data.faculty) {
      throw new Error(data.error || 'Could not create faculty folder.');
    }
    const courseCode = activeFacultyCourse.code;
    await fetchFacultyFolders(courseCode, true);
    await fetchSummaries(true);
    closeFacultyModal();
    showToast(`Created folder "${data.faculty.name}" under ${courseCode}`);
    pushRoute({ courseCode, facultyKey: data.faculty.key, folderId: null });
  } catch (error) {
    if (facultyError) {
      facultyError.textContent = error instanceof Error ? error.message : 'Could not create faculty folder.';
      facultyError.hidden = false;
    }
  } finally {
    if (facultySubmit) facultySubmit.disabled = false;
  }
});

// Upload modal logic
function openUploadModal(course: EeeCourseInfo, faculty: FacultyFolderItem, folder: MaterialFolderDef) {
  activeUploadTarget = { course, faculty, folder };
  selectedFiles = [];
  if (uploadTargetLabel) {
    uploadTargetLabel.textContent = `${course.code} › ${faculty.name} › ${folder.label}`;
  }
  if (uploadLimitHint) {
    uploadLimitHint.textContent = `Up to ${bootstrap.config.maxFilesPerUpload} files at once · ${bootstrap.config.maxFileSizeMB} MB max per file`;
  }
  if (uploadError) {
    uploadError.hidden = true;
    uploadError.textContent = '';
  }
  if (progressWrap) progressWrap.hidden = true;
  if (progressBar) progressBar.style.width = '0%';
  if (fileInput) fileInput.value = '';
  renderSelectedFiles();
  if (uploadModal) uploadModal.hidden = false;
}

function closeUploadModal() {
  if (uploadModal) uploadModal.hidden = true;
  activeUploadTarget = null;
  selectedFiles = [];
}

function addFilesToSelection(incoming: FileList | File[]) {
  const maxFiles = bootstrap.config.maxFilesPerUpload;
  const maxBytes = bootstrap.config.maxFileSizeMB * 1024 * 1024;
  let errorMsg = '';

  for (const file of Array.from(incoming)) {
    if (selectedFiles.length >= maxFiles) {
      errorMsg = `You can upload up to ${maxFiles} files at once.`;
      break;
    }
    if (file.size > maxBytes) {
      errorMsg = `"${file.name}" is larger than ${bootstrap.config.maxFileSizeMB} MB.`;
      continue;
    }
    if (file.size === 0) {
      errorMsg = `"${file.name}" is empty.`;
      continue;
    }
    const already = selectedFiles.some((f) => f.name === file.name && f.size === file.size);
    if (!already) selectedFiles.push(file);
  }

  if (uploadError) {
    uploadError.textContent = errorMsg;
    uploadError.hidden = !errorMsg;
  }
  renderSelectedFiles();
}

function renderSelectedFiles() {
  if (!selectedList || !uploadSubmit) return;
  selectedList.replaceChildren();
  selectedList.hidden = selectedFiles.length === 0;
  uploadSubmit.disabled = selectedFiles.length === 0;

  selectedFiles.forEach((file, idx) => {
    const item = el('div', 'res-selected-item');
    item.appendChild(el('span', 'res-selected-name', file.name));
    item.appendChild(el('span', 'res-selected-size', formatFileSize(file.size)));
    const rm = el('button', 'res-modal-close', '×');
    rm.type = 'button';
    rm.setAttribute('aria-label', `Remove ${file.name}`);
    rm.addEventListener('click', () => {
      selectedFiles.splice(idx, 1);
      renderSelectedFiles();
    });
    item.appendChild(rm);
    selectedList.appendChild(item);
  });
}

dropzone?.addEventListener('click', () => fileInput?.click());
dropzone?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput?.click();
  }
});
fileInput?.addEventListener('change', () => {
  if (fileInput.files) addFilesToSelection(fileInput.files);
});
dropzone?.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('is-dragover');
});
dropzone?.addEventListener('dragleave', () => {
  dropzone.classList.remove('is-dragover');
});
dropzone?.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-dragover');
  if (e.dataTransfer?.files) addFilesToSelection(e.dataTransfer.files);
});

uploadSubmit?.addEventListener('click', async () => {
  if (!activeUploadTarget || selectedFiles.length === 0) return;
  if (!apiOnline || !session) {
    if (uploadError) {
      uploadError.textContent = 'Connect the Resources backend Worker first to upload files.';
      uploadError.hidden = false;
    }
    return;
  }

  const { course, faculty, folder } = activeUploadTarget;
  uploadSubmit.disabled = true;
  if (uploadError) uploadError.hidden = true;
  if (progressWrap) progressWrap.hidden = false;

  let done = 0;
  const totalCount = selectedFiles.length;
  try {
    while (selectedFiles.length > 0) {
      const file = selectedFiles[0];
      if (progressText) {
        progressText.textContent = `Uploading ${done + 1} of ${totalCount}: ${file.name}`;
      }
      if (progressBar) {
        progressBar.style.width = `${Math.round((done / totalCount) * 100)}%`;
      }

      const form = new FormData();
      form.append('file', file, file.name);
      form.append('facultyName', faculty.name);

      const res = await fetch(
        apiUrl(
          `/api/courses/${encodeURIComponent(course.code)}/faculties/${encodeURIComponent(faculty.key)}/folders/${encodeURIComponent(folder.id)}/files`
        ),
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.idToken}` },
          body: form
        }
      );

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Failed to upload ${file.name}`);
      }
      selectedFiles.shift();
      done++;
    }

    if (progressBar) progressBar.style.width = '100%';
    await fetchFolderFiles(course.code, faculty.key, folder.id, true);
    await fetchFacultyFolders(course.code, true);
    await fetchSummaries(true);
    closeUploadModal();
    showToast(`Uploaded ${done === 1 ? '1 file' : `${done} files`} to ${folder.shortLabel}`);
    pushRoute({ courseCode: course.code, facultyKey: faculty.key, folderId: folder.id }, true);
  } catch (error) {
    renderSelectedFiles();
    if (done > 0) {
      await fetchFolderFiles(course.code, faculty.key, folder.id, true);
      await fetchFacultyFolders(course.code, true);
      await fetchSummaries(true);
    }
    if (uploadError) {
      uploadError.textContent = error instanceof Error ? error.message : 'Upload failed.';
      uploadError.hidden = false;
    }
    uploadSubmit.disabled = selectedFiles.length === 0;
  }
});

// Wire global modal & auth events
signInTriggerEl?.addEventListener('click', () => openSignInModal());
signOutBtnEl?.addEventListener('click', () => {
  window.google?.accounts?.id?.disableAutoSelect();
  saveSession(null);
  showToast('Signed out');
  void renderCurrentView();
});
signInClose?.addEventListener('click', closeSignInModal);
signInModal?.addEventListener('click', (e) => {
  if (e.target === signInModal) closeSignInModal();
});
facultyClose?.addEventListener('click', closeFacultyModal);
facultyCancel?.addEventListener('click', closeFacultyModal);
facultyModal?.addEventListener('click', (e) => {
  if (e.target === facultyModal) closeFacultyModal();
});
uploadClose?.addEventListener('click', closeUploadModal);
uploadCancel?.addEventListener('click', closeUploadModal);
uploadModal?.addEventListener('click', (e) => {
  if (e.target === uploadModal) closeUploadModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (signInModal && !signInModal.hidden) closeSignInModal();
  if (facultyModal && !facultyModal.hidden) closeFacultyModal();
  if (uploadModal && !uploadModal.hidden) closeUploadModal();
});

window.addEventListener('popstate', () => {
  route = readRouteFromUrl();
  void renderCurrentView();
});

// Boot: render immediately, then hydrate live config & summaries in parallel
syncAuthUi();
void renderCurrentView();
void Promise.all([fetchBackendConfig(), fetchSummaries()]);
