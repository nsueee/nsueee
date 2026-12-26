// Faithful port of user's nsu.html calculator formulas & nsu-grading.html marks checker.
// Runs 100% locally in memory (nothing saved to localStorage).
const G = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F'];
const GP = [4, 3.7, 3.3, 3, 2.7, 2.3, 2, 1.7, 1.3, 1, 0];
const CR = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4];

const totEl = document.getElementById('cgTot') as HTMLInputElement | null;
if (totEl) {
  const passEl = document.getElementById('cgPass') as HTMLInputElement;
  const curEl = document.getElementById('cgCur') as HTMLInputElement;
  const tgtEl = document.getElementById('cgTgt') as HTMLInputElement;
  const cList = document.getElementById('cgCourseList')!;
  const rList = document.getElementById('cgRetakeList')!;
  const cEmpty = document.getElementById('cgCourseEmpty')!;
  const rEmpty = document.getElementById('cgRetakeEmpty')!;
  const resSemGpa = document.getElementById('resSemGpa')!;
  const resSemCr = document.getElementById('resSemCr')!;
  const resCgpa = document.getElementById('resCgpa')!;
  const resTotCr = document.getElementById('resTotCr')!;
  const resStanding = document.getElementById('resStanding')!;
  const toggleStanding = document.getElementById('toggleStanding') as HTMLInputElement;
  const resMaxRow = document.getElementById('resMaxRow')!;
  const resMax = document.getElementById('resMax')!;
  const resNeedRow = document.getElementById('resNeedRow')!;
  const resNeedLbl = document.getElementById('resNeedLbl')!;
  const resNeed = document.getElementById('resNeed')!;
  const resErr = document.getElementById('resErr')!;

  interface CRow { n: string; c: number; g: string; }
  interface RRow { n: string; c: number; o: string; w: string; }

  const makeDefault = () => ({
    tot: '130',
    pass: '',
    cg: '',
    tg: '',
    c: [0, 1, 2].map(() => ({ n: '', c: 3, g: '0' })) as CRow[],
    r: [] as RRow[]
  });

  let state = makeDefault();
  const num = (v: string) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
  const f2 = (v: number) => (Number.isFinite(v) ? v : 0).toFixed(2);

  function buildGradeSelect(val: string, includeWI: boolean, minIdx = 0): HTMLSelectElement {
    const sel = document.createElement('select');
    sel.className = 'select';
    G.forEach((g, i) => {
      if (i < minIdx) return;
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = g;
      if (val === String(i)) opt.selected = true;
      sel.appendChild(opt);
    });
    if (includeWI) {
      const opt = document.createElement('option');
      opt.value = 'x';
      opt.textContent = 'W / I';
      if (val === 'x') opt.selected = true;
      sel.appendChild(opt);
    }
    return sel;
  }

  function buildCreditSelect(val: number): HTMLSelectElement {
    const sel = document.createElement('select');
    sel.className = 'select';
    for (const c of CR) {
      const opt = document.createElement('option');
      opt.value = String(c);
      opt.textContent = String(c);
      if (val === c) opt.selected = true;
      sel.appendChild(opt);
    }
    return sel;
  }

  function calc() {
    const tot = num(state.tot);
    const pass = num(state.pass);
    const cg = num(state.cg);
    const tg = num(state.tg);

    let e = 0, t = 0, n = 0;
    for (const c of state.c) {
      if (c.g === 'x') continue;
      e += c.c;
      t += c.c * GP[Number(c.g)];
    }
    let semPts = t;
    let passedRetakeCr = 0;
    let passedRetakeOldPts = 0;
    let failedRetakeCr = 0;
    for (const k of state.r) {
      const oldIdx = Number(k.o);
      const newIdx = Number(k.w);
      const oldGp = GP[oldIdx];
      const newGp = GP[newIdx];
      t += k.c * Math.max(newGp - oldGp, 0);
      n += k.c;
      semPts += k.c * newGp;
      // Failed courses (F, index 10) are not in "Credits passed", so add their credits only when now passed (F -> non-F)
      if (oldIdx === 10) {
        if (newIdx !== 10) failedRetakeCr += k.c;
      } else {
        passedRetakeCr += k.c;
        passedRetakeOldPts += k.c * oldGp;
      }
    }

    const errs: string[] = [];
    [totEl, passEl, curEl, tgtEl].forEach((el) => el?.classList.remove('is-invalid'));
    if (tot < 0) { errs.push('Degree credits cannot be negative.'); totEl?.classList.add('is-invalid'); }
    if (pass < 0) { errs.push('Credits passed cannot be negative.'); passEl.classList.add('is-invalid'); }
    else if (pass < passedRetakeCr) { errs.push(`Credits passed (${pass}) must be at least your non-F retake credits (${passedRetakeCr}).`); passEl.classList.add('is-invalid'); }
    else if (tot > 0 && pass > tot) { errs.push(`Credits passed cannot exceed total degree credits (${tot}).`); passEl.classList.add('is-invalid'); }
    if (cg > 4 || cg < 0) { errs.push('Current CGPA must be between 0.00 and 4.00.'); curEl.classList.add('is-invalid'); }
    else if (passedRetakeOldPts > 0 && pass >= passedRetakeCr && pass * cg + 1e-6 < passedRetakeOldPts) {
      errs.push(`Current CGPA (${f2(cg)}) over ${pass} cr is too low to contain those previous retake grade(s).`);
      curEl.classList.add('is-invalid');
    }
    if (tg > 4 || tg < 0) { errs.push('Target CGPA must be between 0.00 and 4.00.'); tgtEl.classList.add('is-invalid'); }

    resErr.textContent = errs.join(' ');
    resErr.hidden = errs.length === 0;

    if (errs.length > 0) {
      resSemGpa.textContent = '—';
      resSemCr.textContent = 'Fix input error above';
      resCgpa.textContent = '—';
      resTotCr.textContent = '—';
      resStanding.hidden = true;
      resMaxRow.hidden = true;
      resNeedRow.hidden = true;
      return;
    }

    const sCr = e + n;
    const cr = pass + e + failedRetakeCr;
    const base = pass * cg + t;
    const cgpa = cr ? base / cr : 0;
    const left = Math.max(0, tot - cr);
    const hi = tot ? (cr * cgpa + left * 4) / Math.max(tot, cr) : 0;
    const need = left ? (tg * tot - base) / left : 0;
    const ok = tot > pass;

    resSemGpa.textContent = sCr ? f2(semPts / sCr) : (state.c.some((c) => c.g === 'x') ? '—' : '0.00');
    resSemCr.textContent = `${sCr} credits`;
    resCgpa.textContent = f2(cgpa);
    resTotCr.textContent = `${cr} credits`;

    if (toggleStanding.checked && cr > 0) {
      // Match displayed 2-decimal rounded value so 1.996 -> "2.00" never warns falsely
      const good = Number(f2(cgpa)) >= 2;
      resStanding.textContent = good ? 'Good academic standing' : 'Below 2.00 · Probation warning';
      resStanding.className = good ? 'badge badge-ok' : 'badge badge-danger';
      resStanding.hidden = false;
    } else {
      resStanding.hidden = true;
    }

    resMaxRow.hidden = !ok;
    resMax.textContent = f2(hi);
    resNeedRow.hidden = !(tg > 0 && ok);
    if (tg > 0 && ok) {
      resNeedLbl.textContent = `Needed avg GPA (${left} cr left)`;
      resNeed.textContent = left <= 0 ? 'No credits left' : hi < tg - 1e-9 ? 'Not reachable' : need <= 0 ? 'Already reached' : f2(need);
    }
  }

  function draw() {
    if (totEl) totEl.value = state.tot;
    passEl.value = state.pass;
    curEl.value = state.cg;
    tgtEl.value = state.tg;

    cList.replaceChildren();
    cEmpty.hidden = state.c.length > 0;
    state.c.forEach((row, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'calc-row';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-sm';
      del.textContent = '×';
      del.setAttribute('aria-label', 'Remove course');
      del.addEventListener('click', () => { state.c.splice(idx, 1); draw(); calc(); });

      const name = document.createElement('input');
      name.className = 'input';
      name.maxLength = 24;
      name.placeholder = 'Course (optional)';
      name.setAttribute('aria-label', `Course ${idx + 1} name`);
      name.value = row.n;
      name.addEventListener('input', () => { row.n = name.value; });

      const crSel = buildCreditSelect(row.c);
      crSel.setAttribute('aria-label', `Course ${idx + 1} credits`);
      crSel.addEventListener('change', () => { row.c = Number(crSel.value); calc(); });

      const grSel = buildGradeSelect(row.g, true);
      grSel.setAttribute('aria-label', `Course ${idx + 1} grade`);
      grSel.addEventListener('change', () => { row.g = grSel.value; calc(); });

      wrap.append(del, name, crSel, grSel);
      cList.appendChild(wrap);
    });

    rList.replaceChildren();
    rEmpty.hidden = state.r.length > 0;
    state.r.forEach((row, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'calc-row retake';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-sm';
      del.textContent = '×';
      del.setAttribute('aria-label', 'Remove retake');
      del.addEventListener('click', () => { state.r.splice(idx, 1); draw(); calc(); });

      const name = document.createElement('input');
      name.className = 'input';
      name.maxLength = 24;
      name.placeholder = 'Course';
      name.setAttribute('aria-label', `Retake ${idx + 1} name`);
      name.value = row.n;
      name.addEventListener('input', () => { row.n = name.value; });

      const crSel = buildCreditSelect(row.c);
      crSel.setAttribute('aria-label', `Retake ${idx + 1} credits`);
      crSel.addEventListener('change', () => { row.c = Number(crSel.value); calc(); });

      const oldSel = buildGradeSelect(row.o, false, 3); // B or lower only (index >= 3)
      oldSel.setAttribute('aria-label', `Retake ${idx + 1} previous grade`);
      oldSel.addEventListener('change', () => { row.o = oldSel.value; calc(); });

      const newSel = buildGradeSelect(row.w, false, 0);
      newSel.setAttribute('aria-label', `Retake ${idx + 1} new grade`);
      newSel.addEventListener('change', () => { row.w = newSel.value; calc(); });

      wrap.append(del, name, crSel, oldSel, newSel);
      rList.appendChild(wrap);
    });
  }

  totEl.addEventListener('input', () => { state.tot = totEl.value; calc(); });
  passEl.addEventListener('input', () => { state.pass = passEl.value; calc(); });
  curEl.addEventListener('input', () => { state.cg = curEl.value; calc(); });
  tgtEl.addEventListener('input', () => { state.tg = tgtEl.value; calc(); });
  toggleStanding.addEventListener('change', calc);

  document.getElementById('cgAddCourse')?.addEventListener('click', () => {
    state.c.push({ n: '', c: 3, g: '0' });
    draw();
    calc();
  });
  document.getElementById('cgAddRetake')?.addEventListener('click', () => {
    state.r.push({ n: '', c: 3, o: '3', w: '0' });
    draw();
    calc();
  });
  document.getElementById('cgReset')?.addEventListener('click', () => {
    state = makeDefault();
    toggleStanding.checked = true;
    if (marksInput) marksInput.value = '';
    if (marksResult) marksResult.textContent = 'Enter 0–100 marks';
    scaleRows.forEach((r) => r.classList.remove('is-hit'));
    draw();
    calc();
  });

  // Live marks checker from nsu-grading.html
  const marksInput = document.getElementById('marksInput') as HTMLInputElement | null;
  const marksResult = document.getElementById('marksResult');
  const scaleRows = document.querySelectorAll<HTMLTableRowElement>('#gradeScaleTbl tbody tr');

  marksInput?.addEventListener('input', () => {
    scaleRows.forEach((r) => r.classList.remove('is-hit'));
    if (!marksResult) return;
    if (marksInput.value === '') {
      marksResult.textContent = 'Enter 0–100 marks';
      return;
    }
    const v = parseFloat(marksInput.value);
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      marksResult.textContent = 'Marks must be 0 to 100';
      return;
    }
    for (const r of scaleRows) {
      const min = Number(r.dataset.min || 0);
      if (v >= min) {
        r.classList.add('is-hit');
        const cells = r.querySelectorAll('td');
        marksResult.textContent = `${cells[1]?.textContent} (${cells[2]?.textContent} pts)`;
        break;
      }
    }
  });

  draw();
  calc();
}
