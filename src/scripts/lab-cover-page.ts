interface StudentRow {
  sl: string;
  name: string;
  id: string;
}

interface CoverState {
  semester: string;
  courseTitle: string;
  section: string;
  courseCode: string;
  facultyName: string;
  expNumber: string;
  expName: string;
  expDate: string;
  subDate: string;
  groupNumber: string;
  submittedTo: string;
  submittedBy: string;
  rowCount: number;
  students: StudentRow[];
}

const STORAGE_KEY = 'nsueee-lab-cover-v1';
const MIN_ROWS = 1;
const MAX_ROWS = 6;
const DEFAULT_ROWS = 5;

function makeDefaultStudents(): StudentRow[] {
  return Array.from({ length: MAX_ROWS }, (_, i) => ({
    sl: String(i + 1),
    name: '',
    id: ''
  }));
}

function defaultState(): CoverState {
  return {
    semester: '',
    courseTitle: '',
    section: '',
    courseCode: '',
    facultyName: '',
    expNumber: '',
    expName: '',
    expDate: '',
    subDate: '',
    groupNumber: '',
    submittedTo: '',
    submittedBy: '',
    rowCount: DEFAULT_ROWS,
    students: makeDefaultStudents()
  };
}

function loadState(): CoverState {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base;
    const rawCount = Math.round(Number(parsed.rowCount));
    const rowCount = Math.min(
      MAX_ROWS,
      Math.max(MIN_ROWS, Number.isFinite(rawCount) ? rawCount : DEFAULT_ROWS)
    );
    const students = makeDefaultStudents();
    if (Array.isArray(parsed.students)) {
      for (let i = 0; i < MAX_ROWS; i++) {
        const s = parsed.students[i];
        if (s && typeof s === 'object') {
          students[i] = {
            sl: typeof s.sl === 'string' ? s.sl : String(i + 1),
            name: typeof s.name === 'string' ? s.name : '',
            id: typeof s.id === 'string' ? s.id : ''
          };
        }
      }
    }
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    return {
      semester: str(parsed.semester),
      courseTitle: str(parsed.courseTitle),
      section: str(parsed.section),
      courseCode: str(parsed.courseCode),
      facultyName: str(parsed.facultyName),
      expNumber: str(parsed.expNumber),
      expName: str(parsed.expName),
      expDate: str(parsed.expDate),
      subDate: str(parsed.subDate),
      groupNumber: str(parsed.groupNumber),
      submittedTo: str(parsed.submittedTo),
      submittedBy: str(parsed.submittedBy),
      rowCount,
      students
    };
  } catch {
    return base;
  }
}

function saveState(state: CoverState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const TEXT_FIELDS: Array<keyof Omit<CoverState, 'rowCount' | 'students'>> = [
  'semester',
  'courseTitle',
  'section',
  'courseCode',
  'facultyName',
  'expNumber',
  'expName',
  'expDate',
  'subDate',
  'groupNumber',
  'submittedTo',
  'submittedBy'
];

function initCoverPage() {
  const paper = document.getElementById('cpPaper');
  if (!paper) return;

  const state = loadState();

  const scaleBox = document.getElementById('cpScaleBox');
  const scaler = document.getElementById('cpScaler');
  const rowCountEl = document.getElementById('cpRowCount');
  const remBtn = document.getElementById('cpRemRow') as HTMLButtonElement | null;
  const addBtn = document.getElementById('cpAddRow') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('cpClearBtn');
  const printBtn = document.getElementById('cpPrintBtn');
  const pngBtn = document.getElementById('cpPngBtn') as HTMLButtonElement | null;
  const statusEl = document.getElementById('cpStatus');
  const scoreSpanEl = document.getElementById('cpScoreSpan') as HTMLTableCellElement | null;
  const paperBody = document.getElementById('cpPaperStudents');
  const formBody = document.getElementById('cpFormStudents');

  const tabPreview = document.getElementById('cpTabPreview');
  const tabForm = document.getElementById('cpTabForm');
  const previewPanel = document.getElementById('cpPreviewPanel');
  const formPanel = document.getElementById('cpFormPanel');
  const jumpPreview = document.getElementById('cpJumpPreview');

  function setStatus(msg: string, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.toggle('is-error', isError);
  }

  function updateScale() {
    if (!scaleBox || !scaler) return;
    const avail = scaleBox.clientWidth;
    if (avail <= 0) return;
    const paperPxW = 793.7;
    const paperPxH = 1122.5;
    const scale = Math.min(1, avail / paperPxW);
    scaler.style.transform = `scale(${scale})`;
    scaleBox.style.height = `${Math.round(paperPxH * scale)}px`;
  }

  function setMode(mode: 'preview' | 'form') {
    const isForm = mode === 'form';
    if (previewPanel) previewPanel.hidden = isForm;
    if (formPanel) formPanel.hidden = !isForm;
    tabPreview?.classList.toggle('is-active', !isForm);
    tabPreview?.setAttribute('aria-selected', String(!isForm));
    tabForm?.classList.toggle('is-active', isForm);
    tabForm?.setAttribute('aria-selected', String(isForm));
    if (!isForm) {
      requestAnimationFrame(updateScale);
    }
  }

  function syncTextFields(skipEl?: HTMLElement) {
    for (const key of TEXT_FIELDS) {
      const value = state[key];
      const paperEl = document.querySelector(`[data-cp-paper="${key}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
      const formEl = document.querySelector(`[data-cp-input="${key}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
      if (paperEl && paperEl !== skipEl) paperEl.value = value;
      if (formEl && formEl !== skipEl) formEl.value = value;
    }
  }

  function updateEmptyRowClasses() {
    if (!paperBody) return;
    const rows = Array.from(paperBody.querySelectorAll('tr'));
    let anyFilled = false;
    for (let i = 0; i < state.rowCount; i++) {
      if (state.students[i].name.trim() || state.students[i].id.trim()) {
        anyFilled = true;
        break;
      }
    }
    rows.forEach((tr, i) => {
      const s = state.students[i];
      const isEmpty = !s.name.trim() && !s.id.trim();
      tr.classList.toggle('is-empty-row', anyFilled && isEmpty);
    });
  }

  function renderStudents() {
    if (rowCountEl) rowCountEl.textContent = String(state.rowCount);
    if (remBtn) remBtn.disabled = state.rowCount <= MIN_ROWS;
    if (addBtn) addBtn.disabled = state.rowCount >= MAX_ROWS;
    if (scoreSpanEl) scoreSpanEl.rowSpan = state.rowCount + 1;

    // 1. Paper table rows
    if (paperBody) {
      paperBody.textContent = '';
      for (let i = 0; i < state.rowCount; i++) {
        const s = state.students[i];
        const tr = document.createElement('tr');

        const tdSl = document.createElement('td');
        const inSl = document.createElement('input');
        inSl.type = 'text';
        inSl.className = 'cp-fld cp-cell-input cp-cell-sl';
        inSl.value = s.sl;
        inSl.placeholder = String(i + 1);
        inSl.setAttribute('aria-label', `Student ${i + 1} serial number`);
        inSl.addEventListener('input', () => {
          state.students[i].sl = inSl.value;
          saveState(state);
          const f = formBody?.querySelector(`[data-stu-sl="${i}"]`) as HTMLInputElement | null;
          if (f && f !== inSl) f.value = inSl.value;
        });
        tdSl.appendChild(inSl);

        const tdName = document.createElement('td');
        const inName = document.createElement('input');
        inName.type = 'text';
        inName.className = 'cp-fld cp-cell-input';
        inName.value = s.name;
        inName.placeholder = 'Student name';
        inName.setAttribute('aria-label', `Student ${i + 1} name`);
        inName.addEventListener('input', () => {
          state.students[i].name = inName.value;
          saveState(state);
          updateEmptyRowClasses();
          const f = formBody?.querySelector(`[data-stu-name="${i}"]`) as HTMLInputElement | null;
          if (f && f !== inName) f.value = inName.value;
        });
        tdName.appendChild(inName);

        const tdId = document.createElement('td');
        const inId = document.createElement('input');
        inId.type = 'text';
        inId.className = 'cp-fld cp-cell-input';
        inId.value = s.id;
        inId.placeholder = 'ID';
        inId.setAttribute('aria-label', `Student ${i + 1} ID`);
        inId.addEventListener('input', () => {
          state.students[i].id = inId.value;
          saveState(state);
          updateEmptyRowClasses();
          const f = formBody?.querySelector(`[data-stu-id="${i}"]`) as HTMLInputElement | null;
          if (f && f !== inId) f.value = inId.value;
        });
        tdId.appendChild(inId);

        tr.appendChild(tdSl);
        tr.appendChild(tdName);
        tr.appendChild(tdId);
        paperBody.appendChild(tr);
      }
    }

    // 2. Mobile Form student rows
    if (formBody) {
      formBody.textContent = '';
      for (let i = 0; i < state.rowCount; i++) {
        const s = state.students[i];
        const row = document.createElement('div');
        row.className = 'cp-student-form-row';

        const lSl = document.createElement('label');
        lSl.textContent = 'SL.';
        const iSl = document.createElement('input');
        iSl.type = 'text';
        iSl.className = 'input';
        iSl.value = s.sl;
        iSl.placeholder = String(i + 1);
        iSl.dataset.stuSl = String(i);
        iSl.addEventListener('input', () => {
          state.students[i].sl = iSl.value;
          saveState(state);
          const p = paperBody?.querySelectorAll('tr')[i]?.querySelectorAll('input')[0] as HTMLInputElement | undefined;
          if (p) p.value = iSl.value;
        });
        lSl.appendChild(iSl);

        const lName = document.createElement('label');
        lName.textContent = 'Student Name';
        const iName = document.createElement('input');
        iName.type = 'text';
        iName.className = 'input';
        iName.value = s.name;
        iName.placeholder = 'Full name';
        iName.dataset.stuName = String(i);
        iName.addEventListener('input', () => {
          state.students[i].name = iName.value;
          saveState(state);
          updateEmptyRowClasses();
          const p = paperBody?.querySelectorAll('tr')[i]?.querySelectorAll('input')[1] as HTMLInputElement | undefined;
          if (p) p.value = iName.value;
        });
        lName.appendChild(iName);

        const lId = document.createElement('label');
        lId.textContent = 'ID';
        const iId = document.createElement('input');
        iId.type = 'text';
        iId.className = 'input';
        iId.value = s.id;
        iId.placeholder = 'e.g. 2212345642';
        iId.dataset.stuId = String(i);
        iId.addEventListener('input', () => {
          state.students[i].id = iId.value;
          saveState(state);
          updateEmptyRowClasses();
          const p = paperBody?.querySelectorAll('tr')[i]?.querySelectorAll('input')[2] as HTMLInputElement | undefined;
          if (p) p.value = iId.value;
        });
        lId.appendChild(iId);

        row.appendChild(lSl);
        row.appendChild(lName);
        row.appendChild(lId);
        formBody.appendChild(row);
      }
    }
    updateEmptyRowClasses();
  }

  // Bind text fields for two-way sync
  for (const key of TEXT_FIELDS) {
    const paperEl = document.querySelector(`[data-cp-paper="${key}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
    const formEl = document.querySelector(`[data-cp-input="${key}"]`) as HTMLInputElement | HTMLTextAreaElement | null;

    if (paperEl) {
      paperEl.addEventListener('input', () => {
        state[key] = paperEl.value;
        saveState(state);
        syncTextFields(paperEl);
      });
    }
    if (formEl) {
      formEl.addEventListener('input', () => {
        state[key] = formEl.value;
        saveState(state);
        syncTextFields(formEl);
      });
    }
  }

  // Enter jumps to next editable field on the paper
  paper.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const target = e.target as HTMLElement | null;
    if (!target || target.tagName === 'TEXTAREA') return;
    e.preventDefault();
    const fields = Array.from(paper.querySelectorAll('.cp-fld')) as HTMLElement[];
    const idx = fields.indexOf(target);
    if (idx >= 0 && idx < fields.length - 1) {
      fields[idx + 1].focus();
    }
  });

  // Row controls
  remBtn?.addEventListener('click', () => {
    if (state.rowCount <= MIN_ROWS) return;
    state.rowCount -= 1;
    saveState(state);
    renderStudents();
  });

  addBtn?.addEventListener('click', () => {
    if (state.rowCount >= MAX_ROWS) return;
    state.rowCount += 1;
    saveState(state);
    renderStudents();
  });

  // Clear all (toolbar + side form button)
  const handleClearAll = () => {
    const ok = window.confirm('Clear all fields and reset SL. numbers to 1–5?');
    if (!ok) return;
    const fresh = defaultState();
    Object.assign(state, fresh);
    saveState(state);
    syncTextFields();
    renderStudents();
    setStatus('All fields cleared.');
  };
  clearBtn?.addEventListener('click', handleClearAll);
  document.getElementById('cpClearFormBtn')?.addEventListener('click', handleClearAll);

  // View mode toggle
  tabPreview?.addEventListener('click', () => setMode('preview'));
  tabForm?.addEventListener('click', () => setMode('form'));
  jumpPreview?.addEventListener('click', () => setMode('preview'));

  // Print / Save PDF
  printBtn?.addEventListener('click', () => {
    if (window.innerWidth <= 960) {
      setMode('preview');
    }
    // Temporarily match Score cell rowspan to visible (filled) rows for clean PDF border
    const visibleStudents = state.students.slice(0, state.rowCount);
    const filledCount = visibleStudents.filter((s) => s.name.trim() || s.id.trim()).length;
    if (scoreSpanEl && filledCount > 0) {
      scoreSpanEl.rowSpan = filledCount + 1;
    }
    setStatus('Opening print dialog — choose "Save as PDF" to download.');
    setTimeout(() => {
      window.print();
    }, 80);
  });

  // Restore rowspan if user triggers Ctrl+P directly and closes print preview
  window.addEventListener('beforeprint', () => {
    const visibleStudents = state.students.slice(0, state.rowCount);
    const filledCount = visibleStudents.filter((s) => s.name.trim() || s.id.trim()).length;
    if (scoreSpanEl && filledCount > 0) {
      scoreSpanEl.rowSpan = filledCount + 1;
    }
  });
  window.addEventListener('afterprint', () => {
    if (scoreSpanEl) scoreSpanEl.rowSpan = state.rowCount + 1;
  });

  // Download crisp PNG via Canvas (zero external dependencies, CSP-safe)
  pngBtn?.addEventListener('click', async () => {
    if (!pngBtn) return;
    pngBtn.disabled = true;
    setStatus('Generating high-resolution PNG...');
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      const W = 1588; // A4 @ ~192 DPI (2x 794)
      const H = 2245;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');

      // White paper
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      const s = W / 595.28; // scale from pt to canvas px
      const px = (pt: number) => pt * s;

      // Outer border frame
      const fx = px(46);
      const fy = px(38);
      const fw = W - fx * 2;
      const fh = H - px(38) - px(42);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = px(0.9);
      ctx.strokeRect(fx, fy, fw, fh);

      // Draw NSU Logo
      const logoImg = document.getElementById('cpLogoImg') as HTMLImageElement | null;
      if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
        const lw = px(106);
        const lh = lw * (logoImg.naturalHeight / logoImg.naturalWidth);
        ctx.drawImage(logoImg, (W - lw) / 2, fy + px(18), lw, lh);
      }

      const font = (sizePt: number, bold = false) =>
        `${bold ? '700' : '400'} ${px(sizePt)}px "Times New Roman", Georgia, serif`;

      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      let y = fy + px(158);
      ctx.font = font(16, true);
      ctx.fillText('North South University', W / 2, y);
      y += px(22);

      ctx.font = font(14, false);
      ctx.fillText('Department of Electrical & Computer Engineering', W / 2, y);
      y += px(22);

      if (state.semester.trim()) {
        ctx.font = font(13, false);
        ctx.fillText(state.semester.trim(), W / 2, y);
      }
      y += px(28);

      const leftX = fx + px(26);
      const drawKV = (
        label: string,
        value: string,
        x: number,
        rowY: number,
        maxRightX = fx + fw - px(24)
      ) => {
        ctx.textAlign = 'left';
        ctx.font = font(13, true);
        ctx.fillText(label, x, rowY);
        const labelW = ctx.measureText(label).width;
        const valX = x + labelW + px(6);
        const maxW = Math.max(20, maxRightX - valX);
        ctx.font = font(13, false);
        ctx.fillText(value, valX, rowY, maxW);
      };

      const lineGap = px(25);
      const sectionX = fx + fw - px(145);
      drawKV('Course Title:', state.courseTitle, leftX, y, sectionX - px(14));
      drawKV('Section:', state.section, sectionX, y);
      y += lineGap;

      drawKV('Course Code:', state.courseCode, leftX, y);
      y += lineGap;

      drawKV('Faculty Name:', state.facultyName, leftX, y);
      y += lineGap;

      drawKV('Experiment Number:', state.expNumber, leftX, y);
      y += lineGap;

      ctx.textAlign = 'left';
      ctx.font = font(13, true);
      ctx.fillText('Experiment Name:', leftX, y);
      y += px(22);

      // Experiment name box
      const boxW = fw - px(52);
      const boxH = px(56);
      ctx.strokeRect(leftX, y, boxW, boxH);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = font(15, false);
      const expText = state.expName.trim();
      if (expText) {
        const words = expText.split(/\s+/);
        const lines: string[] = [];
        let cur = '';
        for (const w of words) {
          const test = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(test).width > boxW - px(20) && cur) {
            lines.push(cur);
            cur = w;
          } else {
            cur = test;
          }
        }
        if (cur) lines.push(cur);
        const shown = lines.slice(0, 2);
        const lh = px(20);
        const startY = y + boxH / 2 - ((shown.length - 1) * lh) / 2;
        shown.forEach((line, idx) => ctx.fillText(line, leftX + boxW / 2, startY + idx * lh));
      }
      ctx.textBaseline = 'top';
      y += boxH + px(14);

      drawKV('Experiment Date:', state.expDate, leftX, y);
      y += lineGap;
      drawKV('Date of Submission:', state.subDate, leftX, y);
      y += lineGap;
      drawKV('Group Number:', state.groupNumber, leftX, y);
      y += lineGap;
      drawKV('Submitted To:', state.submittedTo, leftX, y);
      y += px(34);

      // Student table
      const tx = fx + px(18);
      const tw = fw - px(36);
      const colSl = tw * 0.10;
      const colName = tw * 0.51;
      const colId = tw * 0.24;
      const colScore = tw * 0.15;
      const rowH = px(26);

      // Header row 1: Submitted By | Score
      ctx.strokeRect(tx, y, colSl + colName + colId, rowH);
      ctx.strokeRect(tx + colSl + colName + colId, y, colScore, rowH);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = font(12, false);
      ctx.fillText(`Submitted By: ${state.submittedBy}`, tx + px(8), y + rowH / 2);
      ctx.textAlign = 'center';
      ctx.fillText('Score', tx + colSl + colName + colId + colScore / 2, y + rowH / 2);
      y += rowH;

      // Only include filled rows on PNG export (unless all rows are blank)
      const visibleStudents = state.students.slice(0, state.rowCount);
      const filledStudents = visibleStudents.filter((s) => s.name.trim() || s.id.trim());
      const rowsToDraw = filledStudents.length > 0 ? filledStudents : visibleStudents;

      // Header row 2: SL. | Student Name | ID | Score area
      ctx.strokeRect(tx, y, colSl, rowH);
      ctx.strokeRect(tx + colSl, y, colName, rowH);
      ctx.strokeRect(tx + colSl + colName, y, colId, rowH);
      ctx.strokeRect(tx + colSl + colName + colId, y, colScore, rowH * (rowsToDraw.length + 1));

      ctx.fillText('SL.', tx + colSl / 2, y + rowH / 2);
      ctx.fillText('Student Name', tx + colSl + colName / 2, y + rowH / 2);
      ctx.fillText('ID', tx + colSl + colName + colId / 2, y + rowH / 2);
      y += rowH;

      // Student rows
      ctx.font = font(11.5, false);
      for (const stu of rowsToDraw) {
        ctx.strokeRect(tx, y, colSl, rowH);
        ctx.strokeRect(tx + colSl, y, colName, rowH);
        ctx.strokeRect(tx + colSl + colName, y, colId, rowH);

        ctx.textAlign = 'center';
        ctx.fillText(stu.sl, tx + colSl / 2, y + rowH / 2, colSl - px(8));
        ctx.fillText(stu.name, tx + colSl + colName / 2, y + rowH / 2, colName - px(12));
        ctx.fillText(stu.id, tx + colSl + colName + colId / 2, y + rowH / 2, colId - px(10));
        y += rowH;
      }

      const link = document.createElement('a');
      const codeSlug = (state.courseCode || 'lab').trim().replace(/[^a-zA-Z0-9_-]+/g, '-');
      link.download = `${codeSlug}-cover-page.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setStatus('PNG downloaded!');
    } catch {
      setStatus('Could not generate PNG. Please use "Print / Save PDF" instead.', true);
    } finally {
      pngBtn.disabled = false;
    }
  });

  // Initial render
  syncTextFields();
  renderStudents();

  // Default to Quick Edit Form on narrow mobile screens for best UX
  if (window.innerWidth <= 640) {
    setMode('form');
  } else {
    updateScale();
  }

  window.addEventListener('resize', () => {
    if (window.innerWidth > 960 || (previewPanel && !previewPanel.hidden)) {
      updateScale();
    }
  });
}

initCoverPage();

export {};
