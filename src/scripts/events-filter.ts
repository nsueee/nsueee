const chapterBtns = document.querySelectorAll<HTMLButtonElement>('#chapterFilters .chip');
const statusSel = document.getElementById('statusFilter') as HTMLSelectElement | null;
const semSel = document.getElementById('semesterFilter') as HTMLSelectElement | null;
const activeSection = document.getElementById('activeEventsSection');
const activeGrid = document.getElementById('activeEventsGrid');
const activeCount = document.getElementById('activeEventsCount');
const activeEmpty = document.getElementById('activeEventsEmpty');
const archiveBox = document.getElementById('archivedEventsSection') as HTMLDetailsElement | null;
const archiveGrid = document.getElementById('archivedEventsGrid');
const archiveCount = document.getElementById('archivedEventsCount');
const allCards = Array.from(document.querySelectorAll<HTMLElement>('.event-card'));
const emptyMsg = document.getElementById('eventsEmptyFiltered');
const cropBtn = document.getElementById('cropToggleBtn');
const posterDialog = document.getElementById('posterDialog') as HTMLDialogElement | null;
const posterDialogImg = document.getElementById('posterDialogImg') as HTMLImageElement | null;

let activeChapter = 'all';
let containMode = false;
let lastPosterTrigger: HTMLElement | null = null;
let archiveTouchedByUser = false;

archiveBox?.querySelector('summary')?.addEventListener('click', () => {
  archiveTouchedByUser = true;
});

function parseDhakaDate(raw: string): number {
  if (!raw) return NaN;
  const hasOffset = /[zZ]|[+-]\d{2}:\d{2}$/.test(raw);
  const normalized = hasOffset ? raw : (raw.length === 10 ? `${raw}T00:00:00+06:00` : `${raw}+06:00`);
  return Date.parse(normalized);
}

function computeStatus(startStr: string, endStr?: string): 'upcoming' | 'ongoing' | 'past' {
  const now = Date.now();
  const start = parseDhakaDate(startStr);
  if (Number.isNaN(start)) return 'upcoming';
  const parsedEnd = endStr ? parseDhakaDate(endStr) : NaN;
  const end = Number.isNaN(parsedEnd) ? start + 2 * 3600 * 1000 : parsedEnd;
  if (now < start) return 'upcoming';
  if (now <= end) return 'ongoing';
  return 'past';
}

const dhakaDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function toDhakaDayNumber(ms: number): number {
  const [y, m, d] = dhakaDateFmt.format(new Date(ms)).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function fmtRelativeDay(startStr: string): string {
  const startMs = parseDhakaDate(startStr);
  if (Number.isNaN(startMs)) return '';
  const diffDays = toDhakaDayNumber(startMs) - toDhakaDayNumber(Date.now());
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays > 1) return `In ${diffDays} days`;
  return '';
}

function fmtCountdown(targetStr: string): string {
  const target = parseDhakaDate(targetStr);
  if (Number.isNaN(target)) return '';
  const diff = target - Date.now();
  if (diff <= 0) return 'Registration closed';
  if (diff < 60000) return 'Reg closes in <1m';
  const mins = Math.floor(diff / 60000);
  const days = Math.floor(mins / 1440);
  const hrs = Math.floor((mins % 1440) / 60);
  if (days > 0) return `Reg closes in ${days}d ${hrs}h`;
  if (hrs > 0) return `Reg closes in ${hrs}h ${mins % 60}m`;
  return `Reg closes in ${mins}m`;
}

function applyFilters() {
  const stFilter = statusSel?.value || 'all';
  const smFilter = semSel?.value || 'all';
  const activeMatching: HTMLElement[] = [];
  const pastMatching: HTMLElement[] = [];
  const activeAll: HTMLElement[] = [];
  const pastAll: HTMLElement[] = [];

  for (const card of allCards) {
    const ch = card.dataset.chapter || '';
    const sem = card.dataset.semester || '';
    const startRaw = card.dataset.start || '';
    const status = computeStatus(startRaw, card.dataset.end || '');

    const badge = card.querySelector<HTMLElement>('[data-status-badge]');
    if (badge) {
      badge.textContent = status === 'upcoming' ? 'Upcoming' : status === 'ongoing' ? 'Ongoing' : 'Past';
      badge.className = status === 'ongoing' ? 'badge badge-ok' : status === 'upcoming' ? 'badge badge-warn' : 'badge';
    }
    const rel = card.querySelector<HTMLElement>('[data-event-relative]');
    if (rel) {
      const label = status === 'upcoming' ? fmtRelativeDay(startRaw) : '';
      rel.textContent = label;
      rel.hidden = !label;
    }
    const cd = card.querySelector<HTMLElement>('[data-countdown]');
    if (cd) {
      cd.textContent = (card.dataset.deadline && status !== 'past') ? fmtCountdown(card.dataset.deadline) : '';
    }
    card.classList.toggle('is-past', status === 'past');

    const matchesFilter =
      (activeChapter === 'all' || ch === activeChapter) &&
      (stFilter === 'all' || status === stFilter) &&
      (smFilter === 'all' || sem === smFilter);

    card.hidden = !matchesFilter;
    if (status === 'past') {
      pastAll.push(card);
      if (matchesFilter) pastMatching.push(card);
    } else {
      activeAll.push(card);
      if (matchesFilter) activeMatching.push(card);
    }
  }

  // Sort active: ongoing first, then soonest upcoming first
  const sortActive = (a: HTMLElement, b: HTMLElement) => {
    const aSt = computeStatus(a.dataset.start || '', a.dataset.end || '');
    const bSt = computeStatus(b.dataset.start || '', b.dataset.end || '');
    if (aSt !== bSt) return aSt === 'ongoing' ? -1 : 1;
    return (a.dataset.start || '').localeCompare(b.dataset.start || '');
  };
  // Sort archive: most recent past event first
  const sortPast = (a: HTMLElement, b: HTMLElement) =>
    (b.dataset.start || '').localeCompare(a.dataset.start || '');

  if (activeGrid) {
    activeAll.sort(sortActive);
    for (const card of activeAll) activeGrid.appendChild(card);
  }
  if (archiveGrid) {
    pastAll.sort(sortPast);
    for (const card of pastAll) archiveGrid.appendChild(card);
  }

  const totalVisible = activeMatching.length + pastMatching.length;
  const isFiltered = activeChapter !== 'all' || stFilter !== 'all' || smFilter !== 'all';

  if (activeCount) {
    activeCount.textContent = String(activeMatching.length);
    activeCount.hidden = activeMatching.length === 0;
  }
  if (archiveCount) {
    archiveCount.textContent = String(pastMatching.length);
  }

  if (activeSection) {
    if (stFilter === 'past') {
      activeSection.hidden = true;
    } else if (totalVisible === 0 && allCards.length > 0) {
      activeSection.hidden = true;
    } else {
      activeSection.hidden = false;
    }
  }
  if (activeEmpty) {
    activeEmpty.hidden = activeMatching.length > 0 || stFilter === 'past' || (isFiltered && totalVisible === 0);
  }

  if (archiveBox) {
    if (stFilter === 'upcoming' || stFilter === 'ongoing' || pastMatching.length === 0) {
      archiveBox.hidden = true;
    } else {
      archiveBox.hidden = false;
      if (stFilter === 'past') {
        archiveBox.open = true;
      } else if (!archiveTouchedByUser) {
        archiveBox.open = activeMatching.length === 0;
      }
    }
  }

  if (emptyMsg) emptyMsg.hidden = allCards.length === 0 || totalVisible > 0;
}

chapterBtns.forEach((b) => {
  b.setAttribute('aria-pressed', String(b.classList.contains('is-active')));
  b.addEventListener('click', () => {
    chapterBtns.forEach((x) => {
      x.classList.remove('is-active');
      x.setAttribute('aria-pressed', 'false');
    });
    b.classList.add('is-active');
    b.setAttribute('aria-pressed', 'true');
    activeChapter = b.dataset.chapter || 'all';
    applyFilters();
  });
});
statusSel?.addEventListener('change', applyFilters);
semSel?.addEventListener('change', applyFilters);

if (cropBtn) {
  if (allCards.length === 0) (cropBtn as HTMLButtonElement).disabled = true;
  cropBtn.setAttribute('aria-pressed', 'false');
  cropBtn.addEventListener('click', () => {
    containMode = !containMode;
    document.querySelectorAll('.poster-wrap').forEach((wrap) => wrap.classList.toggle('is-contain', containMode));
    cropBtn.textContent = containMode ? 'Crop to fill' : 'Show full poster';
    cropBtn.setAttribute('aria-pressed', String(containMode));
  });
}

document.querySelectorAll<HTMLElement>('[data-full-poster]').forEach((el) => {
  el.addEventListener('click', () => {
    if (!posterDialog || !posterDialogImg) return;
    const src = el.dataset.fullPoster || '';
    if (!/^\/media\/events\/(?:ieee-sb|ieee-pes|ieee-wie|ieee-ias|acm)\/[a-z0-9][a-z0-9-]*\.webp$/i.test(src)) return;
    lastPosterTrigger = el;
    posterDialogImg.src = src;
    posterDialogImg.alt = el.dataset.posterAlt || el.getAttribute('alt') || 'Event poster preview';
    posterDialog.showModal();
  });
});
document.getElementById('posterCloseBtn')?.addEventListener('click', () => posterDialog?.close());
posterDialog?.addEventListener('click', (e) => { if (e.target === posterDialog) posterDialog.close(); });
posterDialog?.addEventListener('close', () => {
  lastPosterTrigger?.focus();
  lastPosterTrigger = null;
});

// Safe RFC 5545 .ics export
function icsEscape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}
function icsUtcFromMs(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

document.querySelectorAll<HTMLButtonElement>('[data-ics]').forEach((btn) => {
  btn.addEventListener('click', () => {
    try {
      const ev = JSON.parse(btn.dataset.ics || '{}');
      const startMs = parseDhakaDate(ev.startAt);
      if (Number.isNaN(startMs)) throw new Error('Invalid start date');
      const parsedEnd = ev.endAt ? parseDhakaDate(ev.endAt) : NaN;
      const endMs = Number.isNaN(parsedEnd) ? startMs + 2 * 3600 * 1000 : parsedEnd;
      const slug = (ev.title || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
      const uid = `${slug}-${startMs}@nsueee.com`;
      const ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//NSUEEE//Events//EN',
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${icsUtcFromMs(Date.now())}`,
        `DTSTART:${icsUtcFromMs(startMs)}`,
        `DTEND:${icsUtcFromMs(endMs)}`,
        `SUMMARY:${icsEscape(ev.title || 'NSU EEE Event')}`,
        `LOCATION:${icsEscape(ev.venue || '')}`,
        `DESCRIPTION:${icsEscape(ev.summary || '')}`,
        'END:VEVENT',
        'END:VCALENDAR'
      ].join('\r\n');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.ics`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      btn.textContent = 'Invalid date';
      setTimeout(() => { btn.textContent = 'Add to Calendar (.ics)'; }, 2000);
    }
  });
});

applyFilters();
