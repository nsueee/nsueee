const chapterBtns = document.querySelectorAll<HTMLButtonElement>('#chapterFilters .chip');
const statusSel = document.getElementById('statusFilter') as HTMLSelectElement | null;
const semSel = document.getElementById('semesterFilter') as HTMLSelectElement | null;
const cards = document.querySelectorAll<HTMLElement>('#eventsGrid .event-card');
const emptyMsg = document.getElementById('eventsEmptyFiltered');
const cropBtn = document.getElementById('cropToggleBtn');
const posterDialog = document.getElementById('posterDialog') as HTMLDialogElement | null;
const posterDialogImg = document.getElementById('posterDialogImg') as HTMLImageElement | null;

let activeChapter = 'all';
let containMode = false;

function computeStatus(startStr: string, endStr?: string): 'upcoming' | 'ongoing' | 'past' {
  const now = Date.now();
  const start = Date.parse(startStr);
  const end = endStr ? Date.parse(endStr) : start + 2 * 3600 * 1000;
  if (Number.isNaN(start)) return 'upcoming';
  if (now < start) return 'upcoming';
  if (now <= end) return 'ongoing';
  return 'past';
}

function fmtCountdown(targetStr: string): string {
  const diff = Date.parse(targetStr) - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return '';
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
  let visible = 0;

  cards.forEach((card) => {
    const ch = card.dataset.chapter || '';
    const sem = card.dataset.semester || '';
    const status = computeStatus(card.dataset.start || '', card.dataset.end || '');

    const badge = card.querySelector<HTMLElement>('[data-status-badge]');
    if (badge) {
      badge.textContent = status === 'upcoming' ? 'Upcoming' : status === 'ongoing' ? 'Ongoing' : 'Past';
      badge.className = status === 'ongoing' ? 'badge badge-ok' : status === 'upcoming' ? 'badge badge-warn' : 'badge';
    }
    const cd = card.querySelector<HTMLElement>('[data-countdown]');
    if (cd) {
      cd.textContent = (card.dataset.deadline && status !== 'past') ? fmtCountdown(card.dataset.deadline) : '';
    }

    const show =
      (activeChapter === 'all' || ch === activeChapter) &&
      (stFilter === 'all' || status === stFilter) &&
      (smFilter === 'all' || sem === smFilter);

    card.hidden = !show;
    if (show) visible++;
  });

  if (emptyMsg) emptyMsg.hidden = cards.length === 0 || visible > 0;
}

chapterBtns.forEach((b) => {
  b.addEventListener('click', () => {
    chapterBtns.forEach((x) => x.classList.remove('is-active'));
    b.classList.add('is-active');
    activeChapter = b.dataset.chapter || 'all';
    applyFilters();
  });
});
statusSel?.addEventListener('change', applyFilters);
semSel?.addEventListener('change', applyFilters);

cropBtn?.addEventListener('click', () => {
  containMode = !containMode;
  document.querySelectorAll('.poster-wrap').forEach((wrap) => wrap.classList.toggle('is-contain', containMode));
  cropBtn.textContent = containMode ? 'Crop to fill' : 'Show full poster';
});

document.querySelectorAll<HTMLImageElement>('[data-full-poster]').forEach((img) => {
  img.addEventListener('click', () => {
    if (!posterDialog || !posterDialogImg) return;
    posterDialogImg.src = img.dataset.fullPoster || '';
    posterDialogImg.alt = img.alt;
    posterDialog.showModal();
  });
});
document.getElementById('posterCloseBtn')?.addEventListener('click', () => posterDialog?.close());
posterDialog?.addEventListener('click', (e) => { if (e.target === posterDialog) posterDialog.close(); });

// Safe RFC 5545 .ics export
function icsEscape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}
function icsUtc(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

document.querySelectorAll<HTMLButtonElement>('[data-ics]').forEach((btn) => {
  btn.addEventListener('click', () => {
    try {
      const ev = JSON.parse(btn.dataset.ics || '{}');
      const start = icsUtc(ev.startAt);
      const end = icsUtc(ev.endAt || new Date(Date.parse(ev.startAt) + 2 * 3600 * 1000).toISOString());
      const ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//NSUEEE//Events//EN',
        'BEGIN:VEVENT',
        `DTSTART:${start}`,
        `DTEND:${end}`,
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
      a.download = `${(ev.title || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { /* ignore malformed metadata */ }
  });
});

applyFilters();
