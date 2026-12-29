// Tabs with WAI-ARIA keyboard navigation & hash deep-linking
const tabs: Array<[string, string, string]> = [
  ['ntab-notices', 'npanel-notices', ''],
  ['ntab-grading', 'npanel-grading', '#grading'],
  ['ntab-conduct', 'npanel-conduct', '#conduct']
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
tabs.forEach(([tid], idx) => {
  const el = document.getElementById(tid);
  if (!el) return;
  el.addEventListener('click', () => activateTab(tid));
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
  if (h === '#grading') activateTab('ntab-grading');
  else if (h === '#conduct') activateTab('ntab-conduct');
  else activateTab('ntab-notices');
}
window.addEventListener('hashchange', syncHashTab);
syncHashTab();

// Notice category filter with empty state
const catBtns = document.querySelectorAll<HTMLButtonElement>('#noticeCats .chip');
const noticeItems = document.querySelectorAll<HTMLElement>('#noticesList [data-ncat]');
const noticeEmpty = document.getElementById('noticesEmptyFiltered');
catBtns.forEach((btn) => {
  btn.setAttribute('aria-pressed', String(btn.classList.contains('is-active')));
  btn.addEventListener('click', () => {
    catBtns.forEach((b) => {
      b.classList.remove('is-active');
      b.setAttribute('aria-pressed', 'false');
    });
    btn.classList.add('is-active');
    btn.setAttribute('aria-pressed', 'true');
    const target = btn.dataset.ncat || 'All';
    let shown = 0;
    noticeItems.forEach((el) => {
      const hide = target !== 'All' && el.dataset.ncat !== target;
      el.hidden = hide;
      if (!hide) shown++;
    });
    if (noticeEmpty) noticeEmpty.hidden = noticeItems.length === 0 || shown > 0;
  });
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
      if (hit) { inGroup++; matched++; }
    });
    grp.hidden = inGroup === 0;
  });
  if (cCount) {
    cCount.textContent = q
      ? `${matched} matching rule${matched === 1 ? '' : 's'}`
      : `${matched} total rules across ${cGroups.length} categories`;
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
