// Tabs
const tabs: Array<[string, string]> = [
  ['ntab-notices', 'npanel-notices'],
  ['ntab-grading', 'npanel-grading'],
  ['ntab-conduct', 'npanel-conduct']
];
function activateTab(id: string) {
  for (const [tid, pid] of tabs) {
    const active = tid === id;
    const tb = document.getElementById(tid);
    const pn = document.getElementById(pid);
    tb?.classList.toggle('is-active', active);
    tb?.setAttribute('aria-selected', String(active));
    if (pn) pn.hidden = !active;
  }
}
for (const [tid] of tabs) {
  document.getElementById(tid)?.addEventListener('click', () => activateTab(tid));
}

// Notice category filter
const catBtns = document.querySelectorAll<HTMLButtonElement>('#noticeCats .chip');
const noticeItems = document.querySelectorAll<HTMLElement>('#noticesList [data-ncat]');
catBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    catBtns.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    const target = btn.dataset.ncat || 'All';
    noticeItems.forEach((el) => {
      el.hidden = target !== 'All' && el.dataset.ncat !== target;
    });
  });
});

// Code of Conduct live search
const cSearch = document.getElementById('conductSearch') as HTMLInputElement | null;
const cCount = document.getElementById('conductCount');
const cGroups = document.querySelectorAll<HTMLElement>('#conductGroups [data-cgroup]');

function filterConduct() {
  const q = (cSearch?.value || '').trim().toLowerCase();
  let matched = 0;
  cGroups.forEach((grp) => {
    let inGroup = 0;
    grp.querySelectorAll<HTMLElement>('[data-crule]').forEach((rule) => {
      const hit = !q || (rule.textContent || '').toLowerCase().includes(q);
      rule.hidden = !hit;
      if (hit) { inGroup++; matched++; }
    });
    grp.hidden = inGroup === 0;
  });
  if (cCount) {
    cCount.textContent = q ? `${matched} matching rule(s)` : `${matched} total rules across 7 categories`;
  }
}

cSearch?.addEventListener('input', filterConduct);
document.querySelectorAll<HTMLButtonElement>('[data-cquick]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!cSearch) return;
    cSearch.value = btn.dataset.cquick || '';
    filterConduct();
  });
});
filterConduct();
