// NSU CGPA & Retake Calculator — runs 100% in memory (nothing saved to localStorage).
const G = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F'];
const GP = [4, 3.7, 3.3, 3, 2.7, 2.3, 2, 1.7, 1.3, 1, 0];
const CR = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4];
const TOTAL_DEGREE_CREDITS = 130;

// Clear, concise retake dropdown options (no repetitive wording)
const RETAKE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'none', label: 'No (first time)' },
  { value: '10', label: 'F (0.0)' },
  { value: '3', label: 'B (3.0)' },
  { value: '4', label: 'B- (2.7)' },
  { value: '5', label: 'C+ (2.3)' },
  { value: '6', label: 'C (2.0)' },
  { value: '7', label: 'C- (1.7)' },
  { value: '8', label: 'D+ (1.3)' },
  { value: '9', label: 'D (1.0)' },
];

const curEl = document.getElementById('cgCur') as HTMLInputElement | null;
if (curEl) {
  const cgInput = curEl;
  const passEl = document.getElementById('cgPass') as HTMLInputElement;
  const tgtEl = document.getElementById('cgTgt') as HTMLInputElement;
  const cList = document.getElementById('cgCourseList')!;
  const resSemCr = document.getElementById('resSemCr')!;
  const resSemGpa = document.getElementById('resSemGpa')!;
  const resTotCr = document.getElementById('resTotCr')!;
  const resCgpa = document.getElementById('resCgpa')!;
  const resTargetRow = document.getElementById('resTargetRow')!;
  const resTargetLabel = document.getElementById('resTargetLabel')!;
  const resTargetMsg = document.getElementById('resTargetMsg')!;
  const resTargetSub = document.getElementById('resTargetSub')!;
  const resBestRow = document.getElementById('resBestRow')!;
  const resBestMsg = document.getElementById('resBestMsg')!;
  const resErr = document.getElementById('resErr')!;

  interface CourseRow {
    name: string;
    c: number;
    g: number;       // index into G / GP (0 = A .. 10 = F)
    retake: string;  // 'none' or previous grade index ('10' = F, '3'..'9' = B..D)
  }

  const makeDefault = () => ({
    pass: '60',
    cg: '3.00',
    tg: '3.30',
    courses: [
      { name: '', c: 3, g: 0, retake: 'none' }, // A
      { name: '', c: 3, g: 2, retake: 'none' }, // B+
      { name: '', c: 3, g: 1, retake: 'none' }, // A-
    ] as CourseRow[],
  });

  let state = makeDefault();
  const num = (v: string) => {
    const x = parseFloat(v);
    return Number.isFinite(x) ? x : 0;
  };
  const f2 = (v: number) => (Number.isFinite(v) ? v : 0).toFixed(2);
  const fCr = (v: number) => {
    const r = Math.round(v * 100) / 100;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  };

  function calc() {
    const tot = TOTAL_DEGREE_CREDITS;
    const pass = num(state.pass);
    const cg = num(state.cg);
    const tg = num(state.tg);

    let newCr = 0;          // credits from non-retake courses
    let deltaPts = 0;       // net quality points added to existing record
    let semCr = 0;          // total credits taken this semester
    let semPts = 0;         // total quality points earned this semester
    let retakeCr = 0;       // credits from all retake courses (already in pass)
    let retakeOldPts = 0;   // old quality points of retaken courses

    for (const row of state.courses) {
      const newGp = GP[row.g];
      semCr += row.c;
      semPts += row.c * newGp;

      if (row.retake === 'none') {
        newCr += row.c;
        deltaPts += row.c * newGp;
      } else {
        const oldIdx = Number(row.retake);
        const oldGp = GP[oldIdx];
        // Retake credits (including F) are already part of the starting credit
        // total used for Current CGPA, so only the net grade gain is added.
        deltaPts += row.c * Math.max(newGp - oldGp, 0);
        retakeCr += row.c;
        retakeOldPts += row.c * oldGp;
      }
    }

    const errs: string[] = [];
    [curEl, passEl, tgtEl].forEach((el) => el?.classList.remove('is-invalid'));

    if (pass < 0) {
      errs.push('Credits passed cannot be negative.');
      passEl.classList.add('is-invalid');
    } else if (pass < retakeCr) {
      errs.push(`Credits passed (${fCr(pass)}) must be at least your retake credits (${fCr(retakeCr)}).`);
      passEl.classList.add('is-invalid');
    } else if (tot > 0 && pass > tot) {
      errs.push(`Credits passed cannot exceed total degree credits (${tot}).`);
      passEl.classList.add('is-invalid');
    }

    if (cg > 4 || cg < 0) {
      errs.push('Current CGPA must be between 0.00 and 4.00.');
      cgInput.classList.add('is-invalid');
    } else if (retakeOldPts > 0 && pass >= retakeCr && pass * cg + 1e-6 < retakeOldPts) {
      errs.push(`Current CGPA (${f2(cg)}) over ${fCr(pass)} cr is too low to contain those previous retake grade(s).`);
      cgInput.classList.add('is-invalid');
    }

    if (tg > 4 || tg < 0) {
      errs.push('Target CGPA must be between 0.00 and 4.00.');
      tgtEl.classList.add('is-invalid');
    }

    resErr.textContent = errs.join(' ');
    resErr.hidden = errs.length === 0;

    if (errs.length > 0) {
      resSemCr.textContent = '—';
      resSemGpa.textContent = '—';
      resTotCr.textContent = '—';
      resCgpa.textContent = '—';
      resTargetRow.hidden = true;
      resTargetLabel.textContent = '';
      resTargetMsg.textContent = '';
      resTargetSub.textContent = '';
      resBestRow.hidden = true;
      resBestMsg.textContent = '';
      return;
    }

    const cr = pass + newCr;
    const base = pass * cg + deltaPts;
    const cgpa = cr ? base / cr : 0;
    const left = Math.max(0, tot - cr);
    const hi = tot ? (base + left * 4) / Math.max(tot, cr) : 0;
    const need = left ? (tg * tot - base) / left : 0;

    resSemCr.textContent = fCr(semCr);
    resSemGpa.textContent = semCr ? f2(semPts / semCr) : '0.00';
    resTotCr.textContent = fCr(cr);
    resCgpa.textContent = f2(cgpa);

    if (tg > 0 && tot > pass) {
      resTargetRow.hidden = false;
      resTargetLabel.textContent = `To reach ${f2(tg)}`;
      if (left <= 0) {
        resTargetMsg.textContent = 'No credits left';
        resTargetSub.textContent = '';
      } else if (hi < tg - 1e-9) {
        resTargetMsg.textContent = 'Not reachable';
        resTargetSub.textContent = `max possible is ${f2(hi)}`;
      } else if (need <= 0) {
        resTargetMsg.textContent = 'Reached ✓';
        resTargetSub.textContent = '';
      } else {
        resTargetMsg.textContent = `${f2(need)} GPA avg`;
        resTargetSub.textContent = `over next ${fCr(left)} credits`;
      }
    } else {
      resTargetRow.hidden = true;
      resTargetLabel.textContent = '';
      resTargetMsg.textContent = '';
      resTargetSub.textContent = '';
    }

    if (cr > 0) {
      resBestRow.hidden = false;
      resBestMsg.textContent = f2(hi);
    } else {
      resBestRow.hidden = true;
      resBestMsg.textContent = '';
    }
  }

  function draw() {
    if (curEl) curEl.value = state.cg;
    passEl.value = state.pass;
    tgtEl.value = state.tg;

    cList.replaceChildren();
    state.courses.forEach((row, idx) => {
      const card = document.createElement('section');
      card.className = 'gc-card';
      card.setAttribute('aria-label', `Course ${idx + 1}`);

      const head = document.createElement('div');
      head.className = 'gc-course-head';

      // Left: editable course name · credits dropdown
      const titleWrap = document.createElement('div');
      titleWrap.className = 'gc-course-title-wrap';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'gc-name-input';
      nameInput.maxLength = 24;
      nameInput.placeholder = `Course ${idx + 1}`;
      nameInput.value = row.name;
      nameInput.setAttribute('aria-label', `Course ${idx + 1} name`);
      nameInput.addEventListener('input', () => {
        row.name = nameInput.value;
      });
      const dot = document.createElement('span');
      dot.textContent = '·';

      const crSel = document.createElement('select');
      crSel.className = 'gc-cr-select';
      crSel.setAttribute('aria-label', `Course ${idx + 1} credits`);
      for (const c of CR) {
        const opt = document.createElement('option');
        opt.value = String(c);
        opt.textContent = `${c} cr`;
        if (row.c === c) opt.selected = true;
        crSel.appendChild(opt);
      }
      crSel.addEventListener('change', () => {
        row.c = Number(crSel.value);
        calc();
      });
      titleWrap.append(nameInput, dot, crSel);

      // Right: clear Retaking? dropdown + remove button
      const actions = document.createElement('div');
      actions.className = 'gc-course-actions';

      const retakeWrap = document.createElement('label');
      retakeWrap.className = 'gc-retake-wrap';
      const retakeLbl = document.createElement('span');
      retakeLbl.textContent = 'Retaking?';

      const retakeSel = document.createElement('select');
      retakeSel.className = 'gc-retake-select';
      if (row.retake !== 'none') retakeSel.classList.add('is-retake');
      retakeSel.setAttribute('aria-label', `Course ${idx + 1} retake previous grade`);

      for (const item of RETAKE_OPTIONS) {
        const opt = document.createElement('option');
        opt.value = item.value;
        opt.textContent = item.label;
        if (row.retake === item.value) opt.selected = true;
        retakeSel.appendChild(opt);
      }
      retakeSel.addEventListener('change', () => {
        row.retake = retakeSel.value;
        retakeSel.classList.toggle('is-retake', row.retake !== 'none');
        calc();
      });

      retakeWrap.append(retakeLbl, retakeSel);
      actions.appendChild(retakeWrap);

      if (state.courses.length > 1) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'gc-del-btn';
        del.textContent = '×';
        del.setAttribute('aria-label', `Remove course ${idx + 1}`);
        del.addEventListener('click', () => {
          state.courses.splice(idx, 1);
          draw();
          calc();
        });
        actions.appendChild(del);
      }

      head.append(titleWrap, actions);

      // Grade pills row
      const pills = document.createElement('div');
      pills.className = 'gc-pills';
      pills.setAttribute('role', 'group');
      pills.setAttribute('aria-label', `Course ${idx + 1} grade`);

      G.forEach((gradeLabel, gradeIdx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gc-pill' + (row.g === gradeIdx ? ' is-active' : '');
        btn.textContent = gradeLabel;
        btn.setAttribute('aria-pressed', row.g === gradeIdx ? 'true' : 'false');
        btn.addEventListener('click', () => {
          row.g = gradeIdx;
          pills.querySelectorAll('.gc-pill').forEach((el, i) => {
            const active = i === gradeIdx;
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          calc();
        });
        pills.appendChild(btn);
      });

      card.append(head, pills);
      cList.appendChild(card);
    });
  }

  curEl.addEventListener('input', () => { state.cg = curEl.value; calc(); });
  passEl.addEventListener('input', () => { state.pass = passEl.value; calc(); });
  tgtEl.addEventListener('input', () => { state.tg = tgtEl.value; calc(); });

  document.getElementById('cgAddCourse')?.addEventListener('click', () => {
    state.courses.push({ name: '', c: 3, g: 0, retake: 'none' });
    draw();
    calc();
  });

  document.getElementById('cgReset')?.addEventListener('click', () => {
    state = makeDefault();
    draw();
    calc();
  });

  draw();
  calc();
}
