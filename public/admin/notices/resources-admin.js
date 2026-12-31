// Dedicated Resources Admin Panel — strictly gated server-side by nsueee-resources Worker.
// Zero emails, zero secrets, zero innerHTML/eval.

const RES_API = 'https://nsueee-resources.nsueee2009.workers.dev';
const TOKEN_KEY = 'nsueee-notice-google-id-token';

const FOLDER_OPTIONS = [
  { id: 'slides', label: 'Course Slides' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'questions-quiz', label: 'Questions / Quiz' },
  { id: 'questions-mid', label: 'Questions / Mid' },
  { id: 'questions-final', label: 'Questions / Final' },
  { id: 'lab-reports', label: 'Lab Reports' },
  { id: 'simulation', label: 'Simulation' },
  { id: 'research-project', label: 'Research Project' }
];

const FOLDER_LABELS = Object.fromEntries(FOLDER_OPTIONS.map((f) => [f.id, f.label]));

const tabResources = document.getElementById('tabResources');
const tabResourcesCount = document.getElementById('tabResourcesCount');
const panelResources = document.getElementById('panelResources');
const resAdminRefreshBtn = document.getElementById('resAdminRefreshBtn');
const resAdminSearch = document.getElementById('resAdminSearch');
const resAdminStatus = document.getElementById('resAdminStatus');
const resAdminTree = document.getElementById('resAdminTree');
const dashboard = document.getElementById('dashboard');
const signOutBtn = document.getElementById('signOutBtn');

let cachedTree = [];
let checkedToken = '';
let isAuthorized = false;

function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function isSafeDriveUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return host === 'drive.google.com' || host === 'docs.google.com';
  } catch {
    return false;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setStatus(msg, kind = 'warn') {
  if (!resAdminStatus) return;
  if (!msg) {
    resAdminStatus.hidden = true;
    resAdminStatus.textContent = '';
    return;
  }
  resAdminStatus.className = `ad-alert ad-alert-${kind}`;
  resAdminStatus.textContent = msg;
  resAdminStatus.hidden = false;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function deactivateOtherTabs() {
  for (const id of ['tabNotices', 'tabEvents', 'tabChatQa', 'tabAllQ']) {
    const t = document.getElementById(id);
    if (t) {
      t.classList.remove('is-active');
      t.setAttribute('aria-selected', 'false');
    }
  }
  for (const id of ['panelNotices', 'panelEvents', 'panelChatQa', 'panelAllQ']) {
    const p = document.getElementById(id);
    if (p) p.hidden = true;
  }
}

function activateResourcesTab() {
  if (!isAuthorized || !tabResources || !panelResources) return;
  deactivateOtherTabs();
  tabResources.classList.add('is-active');
  tabResources.setAttribute('aria-selected', 'true');
  panelResources.hidden = false;
}

function hideResourcesPanel() {
  if (tabResources) {
    tabResources.classList.remove('is-active');
    tabResources.setAttribute('aria-selected', 'false');
  }
  if (panelResources) panelResources.hidden = true;
}

async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
  const res = await fetch(`${RES_API}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function checkAccessAndBoot() {
  const token = getToken();
  if (!token || token === checkedToken) return;
  checkedToken = token;

  try {
    const data = await apiFetch('/api/admin/me');
    isAuthorized = Boolean(data.isResourcesAdmin);
  } catch {
    isAuthorized = false;
  }

  if (tabResources) tabResources.hidden = !isAuthorized;
  if (isAuthorized) {
    await loadTree();
  }
}

async function loadTree() {
  if (!isAuthorized) return;
  setStatus('Loading EEE resources...', 'warn');
  try {
    const data = await apiFetch('/api/admin/tree');
    cachedTree = data.courses || [];
    const totalFiles = cachedTree.reduce(
      (sum, c) => sum + c.faculties.reduce((s2, f) => s2 + (f.fileCount || 0), 0),
      0
    );
    if (tabResourcesCount) tabResourcesCount.textContent = String(totalFiles);
    setStatus('', 'ok');
    renderTree();
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Could not load resources.', 'err');
  }
}

function renderTree() {
  if (!resAdminTree) return;
  resAdminTree.replaceChildren();
  const q = (resAdminSearch?.value || '').trim().toLowerCase();

  let shown = 0;
  for (const course of cachedTree) {
    const courseCard = el('div', 'ad-item');
    courseCard.style.marginBottom = '14px';
    courseCard.style.padding = '14px';
    courseCard.style.display = 'flex';
    courseCard.style.flexDirection = 'column';
    courseCard.style.gap = '10px';

    let courseMatched = !q || course.courseCode.toLowerCase().includes(q);
    const facBlocks = [];

    for (const fac of course.faculties) {
      let facMatched = courseMatched || fac.name.toLowerCase().includes(q);
      const fileBlocks = [];

      for (const [folderId, files] of Object.entries(fac.folders || {})) {
        for (const file of files) {
          const fileMatch =
            facMatched ||
            file.name.toLowerCase().includes(q) ||
            (FOLDER_LABELS[folderId] || folderId).toLowerCase().includes(q) ||
            (file.uploadedByEmail || '').toLowerCase().includes(q) ||
            (file.uploadedByName || '').toLowerCase().includes(q);
          if (!fileMatch) continue;
          fileBlocks.push({ folderId, file });
        }
      }

      if (!facMatched && fileBlocks.length === 0) continue;
      shown++;

      const facWrap = el('div');
      facWrap.style.border = '1px solid var(--ad-line, #d4deec)';
      facWrap.style.borderRadius = '10px';
      facWrap.style.padding = '10px 12px';
      facWrap.style.display = 'flex';
      facWrap.style.flexDirection = 'column';
      facWrap.style.gap = '8px';

      const facHead = el('div');
      facHead.style.display = 'flex';
      facHead.style.alignItems = 'center';
      facHead.style.justifyContent = 'space-between';
      facHead.style.gap = '8px';
      facHead.style.flexWrap = 'wrap';

      const facTitleWrap = el('div');
      facTitleWrap.style.display = 'flex';
      facTitleWrap.style.flexDirection = 'column';
      facTitleWrap.style.gap = '2px';
      facTitleWrap.appendChild(
        el('strong', undefined, `${fac.name} (${fac.fileCount} ${fac.fileCount === 1 ? 'file' : 'files'})`)
      );
      const createdByText = fac.createdByEmail
        ? `Created by ${fac.createdByName ? `${fac.createdByName} (${fac.createdByEmail})` : fac.createdByEmail}`
        : 'Created before uploader tracking was enabled';
      const createdByEl = el('span', 'ad-muted', createdByText);
      createdByEl.style.fontSize = '0.78rem';
      facTitleWrap.appendChild(createdByEl);
      facHead.appendChild(facTitleWrap);

      const facActions = el('div');
      facActions.style.display = 'flex';
      facActions.style.gap = '6px';

      const renameFacBtn = el('button', 'ad-btn ad-btn-sm', 'Rename folder');
      renameFacBtn.type = 'button';
      renameFacBtn.addEventListener('click', async () => {
        const nextName = window.prompt(`Rename faculty folder "${fac.name}" under ${course.courseCode}:`, fac.name);
        if (!nextName || nextName.trim() === fac.name) return;
        try {
          await apiFetch(`/api/admin/courses/${encodeURIComponent(course.courseCode)}/faculties/${encodeURIComponent(fac.key)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: nextName.trim() })
          });
          setStatus(`Renamed folder to "${nextName.trim()}".`, 'ok');
          await loadTree();
        } catch (err) {
          setStatus(err instanceof Error ? err.message : 'Rename failed.', 'err');
        }
      });
      facActions.appendChild(renameFacBtn);

      const delFacBtn = el('button', 'ad-btn ad-btn-sm', 'Delete folder');
      delFacBtn.type = 'button';
      delFacBtn.style.color = '#b42318';
      delFacBtn.addEventListener('click', async () => {
        const ok = window.confirm(
          `Delete folder "${fac.name}" under ${course.courseCode} AND permanently delete all ${fac.fileCount} file(s) inside it from Google Drive?`
        );
        if (!ok) return;
        try {
          await apiFetch(`/api/admin/courses/${encodeURIComponent(course.courseCode)}/faculties/${encodeURIComponent(fac.key)}`, {
            method: 'DELETE'
          });
          setStatus(`Deleted folder "${fac.name}" from ${course.courseCode}.`, 'ok');
          await loadTree();
        } catch (err) {
          setStatus(err instanceof Error ? err.message : 'Delete failed.', 'err');
        }
      });
      facActions.appendChild(delFacBtn);

      facHead.appendChild(facActions);
      facWrap.appendChild(facHead);

      if (fileBlocks.length === 0) {
        facWrap.appendChild(el('span', 'ad-muted', 'No files in this folder.'));
      } else {
        for (const { folderId, file } of fileBlocks) {
          const row = el('div');
          row.style.display = 'flex';
          row.style.alignItems = 'center';
          row.style.justifyContent = 'space-between';
          row.style.gap = '8px';
          row.style.flexWrap = 'wrap';
          row.style.padding = '7px 9px';
          row.style.borderRadius = '8px';
          row.style.background = 'rgba(9, 125, 178, 0.05)';

          const info = el('div');
          info.style.minWidth = '180px';
          info.style.flex = '1';
          const nameEl = el('div', 'ad-strong', file.name);
          nameEl.style.fontSize = '0.9rem';
          const uploaderPart = file.uploadedByEmail
            ? ` · Uploaded by ${file.uploadedByName ? `${file.uploadedByName} (${file.uploadedByEmail})` : file.uploadedByEmail}`
            : ' · Uploaded before email tracking';
          const metaEl = el('div', 'ad-muted', `${FOLDER_LABELS[folderId] || folderId} · ${formatBytes(file.size)}${uploaderPart}`);
          metaEl.style.fontSize = '0.78rem';
          info.appendChild(nameEl);
          info.appendChild(metaEl);
          row.appendChild(info);

          const btns = el('div');
          btns.style.display = 'flex';
          btns.style.alignItems = 'center';
          btns.style.gap = '6px';
          btns.style.flexWrap = 'wrap';

          if (file.viewUrl && isSafeDriveUrl(file.viewUrl)) {
            const viewA = el('a', 'ad-btn ad-btn-ghost ad-btn-sm', 'View ↗');
            viewA.href = file.viewUrl;
            viewA.target = '_blank';
            viewA.rel = 'noopener noreferrer';
            btns.appendChild(viewA);
          }

          const moveSel = el('select');
          moveSel.style.fontSize = '0.78rem';
          moveSel.style.padding = '4px 6px';
          moveSel.style.borderRadius = '6px';
          moveSel.setAttribute('aria-label', `Move ${file.name} to folder`);
          for (const opt of FOLDER_OPTIONS) {
            const o = el('option', undefined, opt.label);
            o.value = opt.id;
            if (opt.id === folderId) o.selected = true;
            moveSel.appendChild(o);
          }
          moveSel.addEventListener('change', async () => {
            const targetFolder = moveSel.value;
            if (targetFolder === folderId) return;
            try {
              await apiFetch(
                `/api/admin/courses/${encodeURIComponent(course.courseCode)}/faculties/${encodeURIComponent(fac.key)}/folders/${encodeURIComponent(folderId)}/files/${encodeURIComponent(file.id)}`,
                {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ targetFolder })
                }
              );
              setStatus(`Moved "${file.name}" to ${FOLDER_LABELS[targetFolder] || targetFolder}.`, 'ok');
              await loadTree();
            } catch (err) {
              setStatus(err instanceof Error ? err.message : 'Move failed.', 'err');
              moveSel.value = folderId;
            }
          });
          btns.appendChild(moveSel);

          const renameBtn = el('button', 'ad-btn ad-btn-sm', 'Rename');
          renameBtn.type = 'button';
          renameBtn.addEventListener('click', async () => {
            const nextName = window.prompt('Enter new file name:', file.name);
            if (!nextName || nextName.trim() === file.name) return;
            try {
              await apiFetch(
                `/api/admin/courses/${encodeURIComponent(course.courseCode)}/faculties/${encodeURIComponent(fac.key)}/folders/${encodeURIComponent(folderId)}/files/${encodeURIComponent(file.id)}`,
                {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ name: nextName.trim() })
                }
              );
              setStatus(`Renamed file to "${nextName.trim()}".`, 'ok');
              await loadTree();
            } catch (err) {
              setStatus(err instanceof Error ? err.message : 'Rename failed.', 'err');
            }
          });
          btns.appendChild(renameBtn);

          const delBtn = el('button', 'ad-btn ad-btn-sm', 'Delete');
          delBtn.type = 'button';
          delBtn.style.color = '#b42318';
          delBtn.addEventListener('click', async () => {
            const ok = window.confirm(`Permanently delete "${file.name}" from Google Drive and /resources?`);
            if (!ok) return;
            try {
              await apiFetch(
                `/api/admin/courses/${encodeURIComponent(course.courseCode)}/faculties/${encodeURIComponent(fac.key)}/folders/${encodeURIComponent(folderId)}/files/${encodeURIComponent(file.id)}`,
                { method: 'DELETE' }
              );
              setStatus(`Deleted "${file.name}".`, 'ok');
              await loadTree();
            } catch (err) {
              setStatus(err instanceof Error ? err.message : 'Delete failed.', 'err');
            }
          });
          btns.appendChild(delBtn);

          row.appendChild(btns);
          facWrap.appendChild(row);
        }
      }

      facBlocks.push(facWrap);
    }

    if (facBlocks.length === 0) continue;
    const heading = el('h3', undefined, course.courseCode);
    heading.style.margin = '0';
    courseCard.appendChild(heading);
    for (const b of facBlocks) courseCard.appendChild(b);
    resAdminTree.appendChild(courseCard);
  }

  if (shown === 0) {
    resAdminTree.appendChild(
      el('p', 'ad-muted', q ? 'No matching courses, folders, or files.' : 'No faculty folders or files uploaded yet.')
    );
  }
}

tabResources?.addEventListener('click', activateResourcesTab);
for (const id of ['tabNotices', 'tabEvents', 'tabChatQa', 'tabAllQ']) {
  document.getElementById(id)?.addEventListener('click', hideResourcesPanel);
}
resAdminRefreshBtn?.addEventListener('click', () => void loadTree());
resAdminSearch?.addEventListener('input', renderTree);
signOutBtn?.addEventListener('click', () => {
  checkedToken = '';
  isAuthorized = false;
  cachedTree = [];
  if (tabResources) tabResources.hidden = true;
  if (panelResources) panelResources.hidden = true;
  resAdminTree?.replaceChildren();
});

// Watch for dashboard becoming visible after Google Sign-In
if (dashboard) {
  const observer = new MutationObserver(() => {
    if (!dashboard.hidden) void checkAccessAndBoot();
  });
  observer.observe(dashboard, { attributes: true, attributeFilter: ['hidden'] });
  if (!dashboard.hidden) void checkAccessAndBoot();
}
