interface NoticePayload {
  timezone: string;
  githubRepo: string;
  allowedDomains: string[];
  defaultVisible?: number;
}

const payloadEl = document.getElementById('noticesPayload');
let payload: NoticePayload = {
  timezone: 'Asia/Dhaka',
  githubRepo: 'nsueee/nsueee',
  allowedDomains: ['northsouth.edu'],
  defaultVisible: 10
};
if (payloadEl?.textContent) {
  try { payload = { ...payload, ...JSON.parse(payloadEl.textContent) }; } catch { /* defaults */ }
}

const DEFAULT_VISIBLE = payload.defaultVisible ?? 10;

const activeList = document.getElementById('activeNoticesList');
const archivedList = document.getElementById('archivedNoticesList');
const activeEmpty = document.getElementById('activeNoticesEmpty');
const archivedSection = document.getElementById('archivedNoticesSection');
const archivedCountBadge = document.getElementById('archivedCountBadge');
const liveTodayBadge = document.getElementById('liveTodayBadge');

const nextUpBanner = document.getElementById('nextUpBanner');
const nextUpText = document.getElementById('nextUpText');
const nextUpCountdown = document.getElementById('nextUpCountdown');

const showMoreWrap = document.getElementById('noticesShowMoreWrap');
const showMoreBtn = document.getElementById('noticesShowMoreBtn');
const calRailRemaining = document.getElementById('calRailRemaining');

const calendarModal = document.getElementById('calendarModal') as HTMLDialogElement | null;
const closeModalBtn = document.getElementById('closeCalendarModal');

let currentFilter = 'all';
let showAllActive = false;
let currentModalFilter = 'all';

function getTodayInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatReadableToday(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(new Date());
  } catch {
    return getTodayInTz(tz);
  }
}

function formatDateRange(start: string, end: string): string {
  const fmtDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'UTC' });
  const fmtDayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);

  if (start && end && start !== end) {
    const s = parse(start);
    const e = parse(end);
    if (s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth()) {
      return `${fmtDay.format(s)}–${fmtDayMonth.format(e)}`;
    }
    return `${fmtDayMonth.format(s)} – ${fmtDayMonth.format(e)}`;
  }
  if (start) return fmtDayMonth.format(parse(start));
  if (end) return fmtDayMonth.format(parse(end));
  return '';
}

function diffCalendarDays(fromIso: string, toIso: string): number {
  const ms = new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime();
  return Math.round(ms / 86400000);
}

function formatCountdown(daysLeft: number, isEnd: boolean): string {
  if (daysLeft <= 0) return isEnd ? 'LAST DAY' : 'TODAY';
  if (daysLeft === 1) return isEnd ? 'ENDS TOMORROW' : 'TOMORROW';
  return isEnd ? `ENDS IN ${daysLeft} DAYS` : `IN ${daysLeft} DAYS`;
}

function applyTimelineFilters(activeCards: HTMLDetailsElement[]) {
  const hashTarget = window.location.hash.startsWith('#notice-') ? window.location.hash.slice(1) : '';
  const matching = activeCards.filter((card) => {
    if (currentFilter === 'all') return true;
    return card.dataset.group === currentFilter;
  });

  const shouldCap = currentFilter === 'all' && !showAllActive && !hashTarget;
  let visibleCount = 0;

  for (const card of activeCards) {
    const matches = currentFilter === 'all' || card.dataset.group === currentFilter;
    if (!matches) {
      card.hidden = true;
      continue;
    }
    visibleCount++;
    card.hidden = shouldCap && visibleCount > DEFAULT_VISIBLE;
  }

  if (activeEmpty) activeEmpty.hidden = matching.length > 0;

  if (showMoreWrap && showMoreBtn) {
    const hasOverflow = currentFilter === 'all' && matching.length > DEFAULT_VISIBLE && !hashTarget;
    showMoreWrap.hidden = !hasOverflow;
    if (hasOverflow) {
      const remaining = matching.length - DEFAULT_VISIBLE;
      showMoreBtn.textContent = showAllActive
        ? `Show next ${DEFAULT_VISIBLE} only`
        : `Show all ${matching.length} upcoming dates (+${remaining} more)`;
    }
  }
}

function updateFilterCounts(activeCards: HTMLDetailsElement[]) {
  const counts: Record<string, number> = { all: activeCards.length };
  for (const card of activeCards) {
    const g = card.dataset.group || '';
    if (g) counts[g] = (counts[g] || 0) + 1;
  }
  const countEls = document.querySelectorAll<HTMLElement>('[data-filter-count]');
  for (const el of countEls) {
    const key = el.dataset.filterCount || '';
    const n = counts[key] || 0;
    el.textContent = String(n);
    const parentBtn = el.closest<HTMLButtonElement>('[data-filter-group]');
    if (parentBtn && key !== 'all') {
      parentBtn.hidden = n === 0;
    }
  }
}

let cachedActiveCards: HTMLDetailsElement[] = [];

function sortAndArchiveNotices() {
  if (!activeList || !archivedList) return;
  const today = getTodayInTz(payload.timezone);

  if (liveTodayBadge) {
    liveTodayBadge.textContent = `Today: ${formatReadableToday(payload.timezone)}`;
  }

  const cards = Array.from(document.querySelectorAll<HTMLDetailsElement>('.notice-dyn-card'));
  const active: HTMLDetailsElement[] = [];
  const archived: HTMLDetailsElement[] = [];

  for (const card of cards) {
    const start = card.dataset.start || '';
    const end = card.dataset.end || start;
    if (end && end < today) {
      archived.push(card);
    } else {
      active.push(card);
    }
  }

  // Sort active: urgent first -> closest date (chronological lineup) -> pinned tie-breaker -> newest publishedAt
  active.sort((a, b) => {
    const aUrg = a.dataset.urgent === 'true' ? 1 : 0;
    const bUrg = b.dataset.urgent === 'true' ? 1 : 0;
    if (aUrg !== bUrg) return bUrg - aUrg;

    const aKey = a.dataset.start || a.dataset.end || '';
    const bKey = b.dataset.start || b.dataset.end || '';
    if (aKey && bKey && aKey !== bKey) return aKey.localeCompare(bKey);
    if (aKey && !bKey) return -1;
    if (!aKey && bKey) return 1;

    const aPin = a.dataset.pinned === 'true' ? 1 : 0;
    const bPin = b.dataset.pinned === 'true' ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;

    return (b.dataset.published || '').localeCompare(a.dataset.published || '');
  });

  // Sort archived: most recently ended first
  archived.sort((a, b) => {
    const aEnd = a.dataset.end || a.dataset.start || a.dataset.published || '';
    const bEnd = b.dataset.end || b.dataset.start || b.dataset.published || '';
    return bEnd.localeCompare(aEnd);
  });

  let nextAssigned = false;
  let bannerCard: HTMLDetailsElement | null = null;
  let bannerCountdown = '';

  activeList.replaceChildren();
  for (const card of active) {
    const start = card.dataset.start || '';
    const end = card.dataset.end || start;
    const urgent = card.dataset.urgent === 'true';
    const isOngoing = Boolean(start && end && start <= today && end >= today);
    const isToday = Boolean(start && start === today && (!end || end === today));

    card.classList.remove('is-archived', 'is-next', 'is-ongoing', 'is-urgent');
    if (urgent) card.classList.add('is-urgent');

    const dateChip = card.querySelector<HTMLElement>('[data-date-label]');
    if (dateChip) {
      dateChip.textContent = formatDateRange(start, end) || card.dataset.published || '';
    }

    const statusEl = card.querySelector<HTMLElement>('[data-status-label]');
    if (statusEl) {
      statusEl.className = 'notice-status-chip';
      if (urgent) {
        let label = 'IMPORTANT';
        if (isOngoing && end) {
          label = `IMPORTANT · ${formatCountdown(diffCalendarDays(today, end), true)}`;
        } else if (start && start > today) {
          label = `IMPORTANT · ${formatCountdown(diffCalendarDays(today, start), false)}`;
        }
        statusEl.textContent = label;
        statusEl.classList.add('is-urgent');
      } else if (isToday) {
        statusEl.textContent = 'TODAY';
        statusEl.classList.add('is-ongoing');
        card.classList.add('is-ongoing');
        if (!bannerCard) {
          bannerCard = card;
          bannerCountdown = 'TODAY';
        }
      } else if (isOngoing) {
        const label = end ? formatCountdown(diffCalendarDays(today, end), true) : 'ONGOING';
        statusEl.textContent = label;
        statusEl.classList.add('is-ongoing');
        card.classList.add('is-ongoing');
        if (!bannerCard) {
          bannerCard = card;
          bannerCountdown = label;
        }
      } else if (start && start > today && !nextAssigned) {
        const d = diffCalendarDays(today, start);
        const label = d <= 30 ? `NEXT · ${formatCountdown(d, false)}` : 'NEXT';
        statusEl.textContent = label;
        statusEl.classList.add('is-next');
        card.classList.add('is-next');
        nextAssigned = true;
        if (!bannerCard) {
          bannerCard = card;
          bannerCountdown = formatCountdown(d, false);
        }
      } else if (start && start > today) {
        const d = diffCalendarDays(today, start);
        statusEl.textContent = d <= 45 ? formatCountdown(d, false) : 'UPCOMING';
        statusEl.classList.add('is-upcoming');
      } else {
        statusEl.textContent = 'NOTICE';
      }
    }

    if (urgent && !window.location.hash.startsWith('#notice-')) {
      card.open = true;
    }
    activeList.appendChild(card);
  }

  // Update "Next up" summary banner (shows the closest non-urgent item, or first urgent item if none)
  if (nextUpBanner && nextUpText && nextUpCountdown) {
    const pick = bannerCard || active[0] || null;
    if (pick) {
      const title = pick.dataset.title || '';
      const dateStr = formatDateRange(pick.dataset.start || '', pick.dataset.end || pick.dataset.start || '');
      nextUpText.textContent = dateStr ? `${dateStr} — ${title}` : title;
      nextUpCountdown.textContent =
        bannerCountdown ||
        (pick.dataset.start && pick.dataset.start > today
          ? formatCountdown(diffCalendarDays(today, pick.dataset.start), false)
          : 'ACTIVE');
      nextUpBanner.hidden = false;
    } else {
      nextUpBanner.hidden = true;
    }
  }

  archivedList.replaceChildren();
  for (const card of archived) {
    const start = card.dataset.start || '';
    const end = card.dataset.end || start;
    card.open = false;
    card.hidden = false;
    card.classList.remove('is-urgent', 'is-next', 'is-ongoing');
    card.classList.add('is-archived');

    const dateChip = card.querySelector<HTMLElement>('[data-date-label]');
    if (dateChip) {
      dateChip.textContent = formatDateRange(start, end) || card.dataset.published || '';
    }
    const statusEl = card.querySelector<HTMLElement>('[data-status-label]');
    if (statusEl) {
      statusEl.className = 'notice-status-chip is-done';
      statusEl.textContent = 'DONE';
    }
    archivedList.appendChild(card);
  }

  if (archivedSection) archivedSection.hidden = archived.length === 0;
  if (archivedCountBadge) archivedCountBadge.textContent = `${archived.length} completed`;

  cachedActiveCards = active;
  updateFilterCounts(active);
  applyTimelineFilters(active);
}

function updateCalendarModalRows() {
  const today = getTodayInTz(payload.timezone);
  const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('#calModalTbody .cal-row'));
  let nextMarked = false;
  let remainingCount = 0;

  for (const row of rows) {
    const start = row.dataset.start || '';
    const end = row.dataset.end || start;
    const group = row.dataset.group || '';
    const statusEl = row.querySelector<HTMLElement>('[data-cal-status]');

    row.classList.remove('is-done', 'is-ongoing', 'is-next');
    const isDone = Boolean(end && end < today);
    const isOngoing = Boolean(start && end && start <= today && end >= today);

    if (!isDone) remainingCount++;

    if (statusEl) {
      statusEl.className = 'notice-status-chip';
      if (isDone) {
        statusEl.textContent = 'DONE';
        statusEl.classList.add('is-done');
        row.classList.add('is-done');
      } else if (isOngoing) {
        statusEl.textContent = start === end ? 'TODAY' : 'ONGOING';
        statusEl.classList.add('is-ongoing');
        row.classList.add('is-ongoing');
      } else if (!nextMarked) {
        const d = diffCalendarDays(today, start);
        statusEl.textContent = d <= 30 ? `NEXT · ${formatCountdown(d, false)}` : 'NEXT';
        statusEl.classList.add('is-next');
        row.classList.add('is-next');
        nextMarked = true;
      } else {
        const d = diffCalendarDays(today, start);
        statusEl.textContent = d <= 45 ? formatCountdown(d, false) : 'UPCOMING';
        statusEl.classList.add('is-upcoming');
      }
    }

    let visible = true;
    if (currentModalFilter === 'upcoming') visible = !isDone;
    else if (currentModalFilter === 'done') visible = isDone;
    else if (currentModalFilter !== 'all') visible = group === currentModalFilter;
    row.hidden = !visible;
  }

  if (calRailRemaining) {
    calRailRemaining.textContent = remainingCount > 0 ? `${remainingCount} upcoming` : 'Completed';
  }
}

function wireControls() {
  // Timeline filter chips
  const filterBtns = document.querySelectorAll<HTMLButtonElement>('#noticesFilterBar [data-filter-group]');
  for (const btn of filterBtns) {
    btn.addEventListener('click', () => {
      currentFilter = btn.dataset.filterGroup || 'all';
      for (const b of filterBtns) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      }
      applyTimelineFilters(cachedActiveCards);
    });
  }

  // Show all / Show fewer button
  if (showMoreBtn) {
    showMoreBtn.addEventListener('click', () => {
      showAllActive = !showAllActive;
      applyTimelineFilters(cachedActiveCards);
    });
  }

  // Calendar modal open buttons
  const openBtns = document.querySelectorAll<HTMLElement>('[data-open-calendar-modal]');
  for (const btn of openBtns) {
    btn.addEventListener('click', () => {
      if (!calendarModal) return;
      updateCalendarModalRows();
      if (typeof calendarModal.showModal === 'function') {
        calendarModal.showModal();
      } else {
        calendarModal.setAttribute('open', '');
      }
    });
  }

  // Modal close button & backdrop click
  if (closeModalBtn && calendarModal) {
    closeModalBtn.addEventListener('click', () => calendarModal.close());
  }
  if (calendarModal) {
    calendarModal.addEventListener('click', (e) => {
      if (e.target === calendarModal) {
        calendarModal.close();
      }
    });
  }

  // Modal filter chips
  const modalBtns = document.querySelectorAll<HTMLButtonElement>('#calModalFilters [data-cal-filter]');
  for (const btn of modalBtns) {
    btn.addEventListener('click', () => {
      currentModalFilter = btn.dataset.calFilter || 'all';
      for (const b of modalBtns) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      }
      updateCalendarModalRows();
    });
  }
}

function handleHashRedirectOrOpen() {
  const h = window.location.hash;
  if (h === '#grading' || h === '#conduct') {
    window.location.replace(`/infos${h}`);
    return;
  }
  if (h === '#calendar') {
    if (calendarModal && typeof calendarModal.showModal === 'function') {
      updateCalendarModalRows();
      calendarModal.showModal();
    }
    return;
  }
  if (h.startsWith('#notice-')) {
    const target = document.getElementById(h.slice(1));
    if (target instanceof HTMLDetailsElement) {
      target.hidden = false;
      target.open = true;
      requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  }
}

sortAndArchiveNotices();
updateCalendarModalRows();
wireControls();
handleHashRedirectOrOpen();
window.addEventListener('hashchange', handleHashRedirectOrOpen);

export {};
