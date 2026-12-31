interface NoticePayload {
  timezone: string;
  githubRepo: string;
  allowedDomains: string[];
}

const payloadEl = document.getElementById('noticesPayload');
let payload: NoticePayload = { timezone: 'Asia/Dhaka', githubRepo: 'nsueee/nsueee', allowedDomains: ['northsouth.edu'] };
if (payloadEl?.textContent) {
  try { payload = JSON.parse(payloadEl.textContent); } catch { /* fall back to defaults */ }
}

const activeList = document.getElementById('activeNoticesList');
const archivedList = document.getElementById('archivedNoticesList');
const activeEmpty = document.getElementById('activeNoticesEmpty');
const archivedSection = document.getElementById('archivedNoticesSection');

function getTodayInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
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

function sortAndArchiveNotices() {
  if (!activeList || !archivedList) return;
  const today = getTodayInTz(payload.timezone);

  const cards = Array.from(document.querySelectorAll<HTMLDetailsElement>('.notice-dyn-card'));
  const active: HTMLDetailsElement[] = [];
  const archived: HTMLDetailsElement[] = [];

  for (const card of cards) {
    const start = card.dataset.start || '';
    const end = card.dataset.end || start;
    const isExpired = Boolean(end && end < today);
    if (isExpired) {
      archived.push(card);
    } else {
      active.push(card);
    }
  }

  // Sort active: urgent first -> pinned next -> closest upcoming date -> dated before undated -> newest publishedAt
  active.sort((a, b) => {
    const aUrg = a.dataset.urgent === 'true' ? 1 : 0;
    const bUrg = b.dataset.urgent === 'true' ? 1 : 0;
    if (aUrg !== bUrg) return bUrg - aUrg;

    const aPin = a.dataset.pinned === 'true' ? 1 : 0;
    const bPin = b.dataset.pinned === 'true' ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;

    const aKey = a.dataset.start || a.dataset.end || '';
    const bKey = b.dataset.start || b.dataset.end || '';
    if (aKey && bKey && aKey !== bKey) return aKey.localeCompare(bKey);
    if (aKey && !bKey) return -1;
    if (!aKey && bKey) return 1;

    return (b.dataset.published || '').localeCompare(a.dataset.published || '');
  });

  // Sort archived: most recently ended first
  archived.sort((a, b) => {
    const aEnd = a.dataset.end || a.dataset.start || a.dataset.published || '';
    const bEnd = b.dataset.end || b.dataset.start || b.dataset.published || '';
    return bEnd.localeCompare(aEnd);
  });

  let nextAssigned = false;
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
        if (isOngoing && end) {
          statusEl.textContent = `IMPORTANT · ${formatCountdown(diffCalendarDays(today, end), true)}`;
        } else if (start && start > today) {
          statusEl.textContent = `IMPORTANT · ${formatCountdown(diffCalendarDays(today, start), false)}`;
        } else {
          statusEl.textContent = 'IMPORTANT';
        }
        statusEl.classList.add('is-urgent');
      } else if (isToday) {
        statusEl.textContent = 'TODAY';
        statusEl.classList.add('is-ongoing');
        card.classList.add('is-ongoing');
      } else if (isOngoing) {
        statusEl.textContent = end ? formatCountdown(diffCalendarDays(today, end), true) : 'ONGOING';
        statusEl.classList.add('is-ongoing');
        card.classList.add('is-ongoing');
      } else if (start && start > today && !nextAssigned) {
        const d = diffCalendarDays(today, start);
        statusEl.textContent = d <= 30 ? `NEXT · ${formatCountdown(d, false)}` : 'NEXT';
        statusEl.classList.add('is-next');
        card.classList.add('is-next');
        nextAssigned = true;
      } else if (start && start > today) {
        const d = diffCalendarDays(today, start);
        statusEl.textContent = d <= 30 ? formatCountdown(d, false) : 'UPCOMING';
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

  archivedList.replaceChildren();
  for (const card of archived) {
    const start = card.dataset.start || '';
    const end = card.dataset.end || start;
    card.open = false;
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

  if (activeEmpty) activeEmpty.hidden = active.length > 0;
  if (archivedSection) archivedSection.hidden = archived.length === 0;
}

function handleHashRedirectOrOpen() {
  const h = window.location.hash;
  if (h === '#grading' || h === '#conduct') {
    window.location.replace(`/infos${h}`);
    return;
  }
  if (h.startsWith('#notice-')) {
    const target = document.getElementById(h.slice(1));
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  }
}

sortAndArchiveNotices();
handleHashRedirectOrOpen();
window.addEventListener('hashchange', handleHashRedirectOrOpen);

export {};
