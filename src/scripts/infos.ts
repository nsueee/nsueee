// Tabs with WAI-ARIA keyboard navigation & hash deep-linking
const tabs: Array<[string, string, string]> = [
  ['itab-labs', 'ipanel-labs', '#labs'],
  ['itab-grading', 'ipanel-grading', '#grading'],
  ['itab-conduct', 'ipanel-conduct', '#conduct']
];

function activateTab(id: string, focusTab = false) {
  for (const [tid, pid] of tabs) {
    const active = tid === id;
    const tb = document.getElementById(tid);
    const pn = document.getElementById(pid);
    tb?.classList.toggle('is-active', active);
    tb?.setAttribute('aria-selected', String(active));
    tb?.setAttribute('tabindex', active ? '0' : '-1');
    if (pn) pn.hidden = !active;
    if (active && focusTab) tb?.focus();
  }
}

tabs.forEach(([tid, , hash], idx) => {
  const el = document.getElementById(tid);
  if (!el) return;
  el.addEventListener('click', () => {
    activateTab(tid);
    if (window.history?.replaceState) {
      window.history.replaceState(null, '', hash === '#labs' ? window.location.pathname : hash);
    }
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      activateTab(tabs[next][0], true);
    }
  });
});

function syncHashTab() {
  const h = window.location.hash;
  if (h === '#grading') activateTab('itab-grading');
  else if (h === '#conduct') activateTab('itab-conduct');
  else activateTab('itab-labs');
}
window.addEventListener('hashchange', syncHashTab);
syncHashTab();

// Labs search & category filter
const labSearch = document.getElementById('labSearch') as HTMLInputElement | null;
const labCatBtns = document.querySelectorAll<HTMLButtonElement>('#labCats [data-labcat]');
const labCards = document.querySelectorAll<HTMLButtonElement>('#labsGrid [data-lab-card]');
const labEmpty = document.getElementById('labsEmptyFiltered');
const labCount = document.getElementById('labsCount');
let activeLabCat = 'All';

// Press '/' to quickly focus the lab search when Labs tab is active
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const labsPanel = document.getElementById('ipanel-labs');
  if (labsPanel && !labsPanel.hidden && labSearch) {
    e.preventDefault();
    labSearch.focus();
  }
});

function filterLabs() {
  const q = (labSearch?.value || '').trim().toLowerCase();
  let shown = 0;
  labCards.forEach((card) => {
    const catOk = activeLabCat === 'All' || card.dataset.labCat === activeLabCat;
    const textOk = !q || (card.dataset.labSearch || '').includes(q);
    const hide = !(catOk && textOk);
    card.hidden = hide;
    if (!hide) shown++;
  });
  if (labCount) {
    labCount.textContent = `${shown} of ${labCards.length} lab${labCards.length === 1 ? '' : 's'}`;
  }
  if (labEmpty) labEmpty.hidden = shown > 0;
}

labCatBtns.forEach((btn) => {
  btn.setAttribute('aria-pressed', String(btn.classList.contains('is-active')));
  btn.addEventListener('click', () => {
    labCatBtns.forEach((b) => {
      b.classList.remove('is-active');
      b.setAttribute('aria-pressed', 'false');
    });
    btn.classList.add('is-active');
    btn.setAttribute('aria-pressed', 'true');
    activeLabCat = btn.dataset.labcat || 'All';
    filterLabs();
  });
});
labSearch?.addEventListener('input', filterLabs);
filterLabs();

// Lab detail native <dialog> (safe DOM APIs only, zero innerHTML)
interface LabSection {
  label: string;
  items: string[];
}
interface LabEntry {
  id: string;
  name: string;
  category: string;
  summary: string;
  sections: LabSection[];
}

const labDataEl = document.getElementById('labsData');
let labsById = new Map<string, LabEntry>();
if (labDataEl?.textContent) {
  try {
    const parsed: LabEntry[] = JSON.parse(labDataEl.textContent);
    labsById = new Map(parsed.map((l) => [l.id, l]));
  } catch {
    labsById = new Map();
  }
}

const dialog = document.getElementById('labDialog') as HTMLDialogElement | null;
const dCat = document.getElementById('labDialogCat');
const dTitle = document.getElementById('labDialogTitle');
const dSummary = document.getElementById('labDialogSummary');
const dBody = document.getElementById('labDialogBody');
const dClose = document.getElementById('labDialogClose');
let lastOpener: HTMLElement | null = null;

function openLab(id: string, opener: HTMLElement) {
  const lab = labsById.get(id);
  if (!lab || !dialog || !dBody) return;
  lastOpener = opener;
  if (dCat) dCat.textContent = lab.category;
  if (dTitle) dTitle.textContent = lab.name;
  if (dSummary) dSummary.textContent = lab.summary;

  dBody.textContent = '';
  for (const sec of lab.sections) {
    const block = document.createElement('div');
    block.className = 'lab-detail-block';
    const heading = document.createElement('h3');
    heading.textContent = sec.label;
    block.appendChild(heading);

    const list = document.createElement('ul');
    for (const item of sec.items) {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    }
    block.appendChild(list);
    dBody.appendChild(block);
  }

  dialog.showModal();
  dClose?.focus();
}

labCards.forEach((card) => {
  card.addEventListener('click', () => {
    const id = card.dataset.labId;
    if (id) openLab(id, card);
  });
});

dClose?.addEventListener('click', () => dialog?.close());
dialog?.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
});
dialog?.addEventListener('close', () => {
  lastOpener?.focus();
});

// Grading FAQ filter
const policySearch = document.getElementById('policySearch') as HTMLInputElement | null;
const policyItems = document.querySelectorAll<HTMLElement>('#policyList [data-pitem]');
const policyEmpty = document.getElementById('policyEmptyFiltered');

policySearch?.addEventListener('input', () => {
  const q = policySearch.value.trim().toLowerCase();
  let shown = 0;
  policyItems.forEach((item) => {
    const hit = !q || (item.textContent || '').toLowerCase().includes(q);
    item.hidden = !hit;
    if (hit) shown++;
  });
  if (policyEmpty) policyEmpty.hidden = !q || shown > 0;
});

// Code of Conduct live search (word-boundary safe for short terms like "ID")
const cSearch = document.getElementById('conductSearch') as HTMLInputElement | null;
const cCount = document.getElementById('conductCount');
const cGroups = document.querySelectorAll<HTMLElement>('#conductGroups [data-cgroup]');
const cEmpty = document.getElementById('conductEmptyFiltered');
const cQuickBtns = document.querySelectorAll<HTMLButtonElement>('[data-cquick]');

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function syncQuickChips(q: string) {
  cQuickBtns.forEach((b) => {
    const active = Boolean(q) && (b.dataset.cquick || '').toLowerCase() === q;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  });
}

function filterConduct() {
  const q = (cSearch?.value || '').trim().toLowerCase();
  syncQuickChips(q);
  const matcher = q && q.length <= 3 ? new RegExp(`\\b${escapeRe(q)}\\b`, 'i') : null;
  let matched = 0;
  cGroups.forEach((grp) => {
    let inGroup = 0;
    grp.querySelectorAll<HTMLElement>('[data-crule]').forEach((rule) => {
      const txt = rule.textContent || '';
      const hit = !q || (matcher ? matcher.test(txt) : txt.toLowerCase().includes(q));
      rule.hidden = !hit;
      if (hit) {
        inGroup++;
        matched++;
      }
    });
    grp.hidden = inGroup === 0;
  });
  if (cCount) {
    cCount.textContent = q
      ? `${matched} matching rule${matched === 1 ? '' : 's'}`
      : `${matched} rules across ${cGroups.length} categories`;
  }
  if (cEmpty) cEmpty.hidden = !q || matched > 0;
}

cSearch?.addEventListener('input', filterConduct);
cQuickBtns.forEach((btn) => {
  btn.setAttribute('aria-pressed', 'false');
  btn.addEventListener('click', () => {
    if (!cSearch) return;
    const term = btn.dataset.cquick || '';
    cSearch.value = cSearch.value.trim().toLowerCase() === term.toLowerCase() ? '' : term;
    filterConduct();
  });
});
filterConduct();

export {};
