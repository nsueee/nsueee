interface Course {
  code: string;
  title: string;
  credits: number | string;
  lab: string;
  semester: number | string | null;
  category: string;
  prerequisites: string[][];
  prerequisiteRule: string;
  corequisites: string[];
  creditsRequired: number | null;
  trail: string | null;
  curriculumVersion?: string;
  source?: string;
  choiceGroup: string | null;
  choiceGroupCreditsCountedOnce?: number;
  aliases: string[];
  pdfWebDiscrepancy?: string;
  notes?: string;
}

interface RenderNode {
  id: string;
  baseSemester: number;
  semester: number;
  labelCode: string;
  labelTitle: string;
  credits: number;
  isChoice: boolean;
  members: Course[];
  primary: Course;
  hasLab: boolean;
  categoryKey: string;
  prereqs: string[][];
  creditsRequired: number | null;
}

const STORAGE_KEY = 'nsueee-completed-v1';
const PLAN_STORAGE_KEY = 'nsueee-sem-plan-v2';
const LEGACY_SEM1_KEY = 'nsueee-sem1-plan-v1';
const ENG102_WAIVED_KEY = 'nsueee-waived-eng102-v1';
const MAX_CREDITS_PER_SEM = 14;
const SVG_NS = 'http://www.w3.org/2000/svg';
const payloadEl = document.getElementById('coursesPayload');

if (payloadEl) {
  const payload = JSON.parse(payloadEl.textContent || '{}');
  const courses: Course[] = payload.courses || [];
  const reportOutdatedUrl: string = payload.reportOutdatedUrl || '';

  // Map aliases & codes
  const byCode = new Map<string, Course>();
  const aliasToCode = new Map<string, string>();
  for (const c of courses) {
    byCode.set(c.code, c);
    for (const a of c.aliases || []) aliasToCode.set(a, c.code);
  }
  const canon = (code: string) => aliasToCode.get(code) || code;

  // Completion & admission-test waiver state (browser-only localStorage)
  let completed = new Set<string>();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(saved)) completed = new Set(saved.filter((x) => typeof x === 'string'));
  } catch { /* ignore */ }

  let eng102Waived = false;
  try {
    eng102Waived = localStorage.getItem(ENG102_WAIVED_KEY) === '1';
  } catch { /* ignore */ }

  function saveEng102Waived() {
    try {
      if (eng102Waived) localStorage.setItem(ENG102_WAIVED_KEY, '1');
      else localStorage.removeItem(ENG102_WAIVED_KEY);
    } catch { /* ignore */ }
  }

  function saveCompleted() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...completed])); } catch { /* ignore */ }
  }

  function catKey(c: Course): string {
    if (c.category === 'EEE Major Capstone Design') return 'capstone';
    if (c.category === 'EEE Major Core' || c.category === 'Intern/Co-op/Directed Research') return 'eee-core';
    if (c.category === 'SEPS Core') return 'seps';
    if (c.category === 'University Core') return 'ged';
    if (c.category.includes('Elective')) return 'elective';
    return 'other';
  }

  // Group Semester 1..12 nodes (combining choiceGroup into ONE node per lane)
  const nodesBySem = new Map<number, RenderNode[]>();
  const nodeById = new Map<string, RenderNode>();
  const codeToNodeId = new Map<string, string>();

  for (let s = 1; s <= 12; s++) nodesBySem.set(s, []);

  const semCourses = courses.filter((c) => typeof c.semester === 'number' && c.semester >= 1 && c.semester <= 12);
  const seenGroups = new Set<string>();
  const baseOrder = new Map<string, number>();
  let orderCounter = 0;

  for (const c of semCourses) {
    const sem = c.semester as number;
    if (c.choiceGroup) {
      if (seenGroups.has(c.choiceGroup)) continue;
      seenGroups.add(c.choiceGroup);
      const members = semCourses.filter((m) => m.choiceGroup === c.choiceGroup);
      const shortCodes = members.map((m) => m.code.split('/')[0].trim()).join(' / ');
      const cr = c.choiceGroupCreditsCountedOnce ?? (typeof c.credits === 'number' ? c.credits : 0);
      const node: RenderNode = {
        id: `grp:${c.choiceGroup}`,
        baseSemester: sem,
        semester: sem,
        labelCode: shortCodes,
        labelTitle: `Choose 1 of ${members.length} courses`,
        credits: cr,
        isChoice: true,
        members,
        primary: c,
        hasLab: members.some((m) => m.lab === 'yes'),
        categoryKey: catKey(c),
        prereqs: c.prerequisites || [],
        creditsRequired: c.creditsRequired
      };
      nodeById.set(node.id, node);
      baseOrder.set(node.id, orderCounter++);
      for (const m of members) codeToNodeId.set(m.code, node.id);
    } else {
      const node: RenderNode = {
        id: c.code,
        baseSemester: sem,
        semester: sem,
        labelCode: c.code,
        labelTitle: c.title,
        credits: typeof c.credits === 'number' ? c.credits : 0,
        isChoice: false,
        members: [c],
        primary: c,
        hasLab: c.lab === 'yes',
        categoryKey: catKey(c),
        prereqs: c.prerequisites || [],
        creditsRequired: c.creditsRequired
      };
      nodeById.set(node.id, node);
      baseOrder.set(node.id, orderCounter++);
      codeToNodeId.set(c.code, node.id);
    }
  }

  // Adjacency for arrows & BFS
  const parentsOf = new Map<string, Set<string>>();
  const childrenOf = new Map<string, Set<string>>();
  for (const [id] of nodeById) {
    parentsOf.set(id, new Set());
    childrenOf.set(id, new Set());
  }
  for (const [, node] of nodeById) {
    for (const grp of node.prereqs) {
      for (const req of grp) {
        const pid = codeToNodeId.get(canon(req));
        if (pid && pid !== node.id) {
          parentsOf.get(node.id)!.add(pid);
          childrenOf.get(pid)!.add(node.id);
        }
      }
    }
  }

  // Open-Credit Dynamic Semester Plan (all semesters 1..12)
  let customSemOf: Record<string, number> = {};
  try {
    const rawV2 = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) || 'null');
    if (rawV2 && typeof rawV2 === 'object' && !Array.isArray(rawV2)) {
      for (const [id, sem] of Object.entries(rawV2)) {
        if (nodeById.has(id) && typeof sem === 'number' && Number.isInteger(sem) && sem >= 0 && sem <= 12) {
          customSemOf[id] = sem;
        }
      }
    } else {
      // Smoothly migrate any saved v1 Sem 1 plan
      const legacy = JSON.parse(localStorage.getItem(LEGACY_SEM1_KEY) || 'null');
      if (Array.isArray(legacy)) {
        const legacySet = new Set(legacy.filter((x) => typeof x === 'string' && nodeById.has(x)));
        for (const n of nodeById.values()) {
          if (legacySet.has(n.id)) customSemOf[n.id] = 1;
          else if (n.baseSemester === 1) customSemOf[n.id] = 2;
        }
      }
    }
  } catch { /* ignore */ }

  function savePlan() {
    try {
      const compact: Record<string, number> = {};
      for (const [id, sem] of Object.entries(customSemOf)) {
        const n = nodeById.get(id);
        if (n && sem !== n.baseSemester) compact[id] = sem;
      }
      customSemOf = compact;
      if (Object.keys(compact).length === 0) localStorage.removeItem(PLAN_STORAGE_KEY);
      else localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(compact));
    } catch { /* ignore */ }
  }

  function isCustomPlan(): boolean {
    if (eng102Waived) return true;
    return Object.keys(customSemOf).length > 0;
  }

  function isNodeHidden(node: RenderNode): boolean {
    return eng102Waived && node.id === 'ENG 102';
  }

  function isNodeCompleted(node: RenderNode): boolean {
    if (node.isChoice) return node.members.some((m) => completed.has(m.code));
    return completed.has(node.primary.code);
  }

  function isCourseDone(code: string): boolean {
    const key = canon(code);
    if (eng102Waived && key === 'ENG 102') return true;
    const target = byCode.get(key);
    if (!target) return false;
    if (target.choiceGroup) {
      return courses.some((m) => m.choiceGroup === target.choiceGroup && completed.has(m.code));
    }
    return completed.has(target.code);
  }

  function recomputeEffectiveSemesters() {
    for (const n of nodeById.values()) {
      n.semester = customSemOf[n.id] ?? n.baseSemester;
    }

    // Ensure prerequisite order stays strictly valid (parent.semester < child.semester)
    // Skip unscheduled courses (semester === 0)
    for (let pass = 0; pass < 14; pass++) {
      let changed = false;
      for (const [toId, pIds] of parentsOf) {
        const child = nodeById.get(toId);
        if (!child || isNodeHidden(child) || child.semester === 0) continue;
        let maxParentSem = 0;
        for (const pid of pIds) {
          const parent = nodeById.get(pid);
          if (!parent || isNodeHidden(parent) || parent.semester === 0) continue;
          if (parent.semester > maxParentSem) maxParentSem = parent.semester;
        }
        if (maxParentSem > 0 && child.semester <= maxParentSem) {
          const nextSem = Math.min(12, maxParentSem + 1);
          if (nextSem > child.semester) {
            child.semester = nextSem;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }

    for (let s = 1; s <= 12; s++) nodesBySem.set(s, []);
    for (const n of nodeById.values()) {
      if (isNodeHidden(n) || n.semester === 0) continue;
      nodesBySem.get(n.semester)?.push(n);
    }
    for (let s = 1; s <= 12; s++) {
      nodesBySem.get(s)!.sort((a, b) => a.baseSemester - b.baseSemester || (baseOrder.get(a.id) || 0) - (baseOrder.get(b.id) || 0));
    }
  }

  function semCredits(sem: number, excludeNodeId?: string): number {
    let total = 0;
    for (const n of nodesBySem.get(sem) || []) {
      if (excludeNodeId && n.id === excludeNodeId) continue;
      if (isNodeHidden(n)) continue;
      total += n.credits;
    }
    return Math.round(total * 10) / 10;
  }

  function priorScheduledCredits(targetSem: number, excludeNodeId?: string): number {
    let total = 0;
    for (let s = 1; s < targetSem; s++) {
      total += semCredits(s, excludeNodeId);
    }
    return Math.round(total * 10) / 10;
  }

  // Longest downstream chain depth from a node (prevents placing parent & child in Sem 12 simultaneously)
  const downstreamDepthMemo = new Map<string, number>();
  function longestDownstreamDepth(nodeId: string, visiting = new Set<string>()): number {
    if (downstreamDepthMemo.has(nodeId)) return downstreamDepthMemo.get(nodeId)!;
    if (visiting.has(nodeId)) return 0;
    visiting.add(nodeId);
    let maxChild = 0;
    for (const cid of childrenOf.get(nodeId) || []) {
      const child = nodeById.get(cid);
      if (!child || isNodeHidden(child)) continue;
      maxChild = Math.max(maxChild, 1 + longestDownstreamDepth(cid, visiting));
    }
    visiting.delete(nodeId);
    downstreamDepthMemo.set(nodeId, maxChild);
    return maxChild;
  }

  function checkPlacement(node: RenderNode, targetSem: number): { ok: boolean; reason?: string; type?: 'prereq' | 'credit' | 'cap' } {
    if (isNodeHidden(node)) return { ok: false, reason: 'ENG 102 is waived', type: 'prereq' };
    if (targetSem === 0) return { ok: true }; // Always allowed to unschedule / take later
    if (node.semester === targetSem) return { ok: true };

    // Keep senior major elective slots (ELECT1-3) in later semesters (Sem 7-12)
    if (node.categoryKey === 'elective' && targetSem < 7) {
      return {
        ok: false,
        reason: 'Major elective slot (recommended Sem 11–12 after core courses)',
        type: 'prereq'
      };
    }

    // Ensure room remains after targetSem for downstream dependents (prevents EEE 499A + EEE 499B both in Sem 12)
    downstreamDepthMemo.clear();
    const maxSem = 12 - longestDownstreamDepth(node.id);
    if (targetSem > maxSem) {
      return {
        ok: false,
        reason: `Needs room for dependent course(s) after it (latest: Sem ${maxSem})`,
        type: 'prereq'
      };
    }

    // 1. Prerequisite check: each prerequisite group must be waived/done OR scheduled strictly before targetSem
    for (const grp of node.prereqs) {
      const satisfied = grp.some((req) => {
        const key = canon(req);
        if (eng102Waived && key === 'ENG 102') return true;
        const pid = codeToNodeId.get(key);
        if (!pid) return isCourseDone(req);
        const parent = nodeById.get(pid);
        if (!parent || isNodeHidden(parent)) return true;
        if (parent.semester === 0) return isNodeCompleted(parent);
        return parent.semester < targetSem;
      });
      if (!satisfied) {
        const label = grp.length > 1 ? grp.join(' or ') : grp[0];
        const firstPid = codeToNodeId.get(canon(grp[0]));
        const firstParent = firstPid ? nodeById.get(firstPid) : null;
        const extra = firstParent?.semester === 0 ? ' (currently removed)' : ' in an earlier semester';
        return {
          ok: false,
          reason: `Needs ${label}${extra}`,
          type: 'prereq'
        };
      }
    }

    // 2. Credit milestone check (e.g., EEE 299 needs 60+ cr, EEE 498R 80+, EEE 499A 100+)
    if (node.creditsRequired) {
      const priorCr = priorScheduledCredits(targetSem, node.id);
      if (priorCr < node.creditsRequired) {
        return {
          ok: false,
          reason: `Needs ${node.creditsRequired}+ cr before Sem ${targetSem} (${priorCr} cr scheduled before it)`,
          type: 'credit'
        };
      }
    }

    // 3. Semester 14-credit cap
    const nextTotal = Math.round((semCredits(targetSem, node.id) + node.credits) * 10) / 10;
    if (nextTotal > MAX_CREDITS_PER_SEM + 1e-6) {
      return {
        ok: false,
        reason: `Sem ${targetSem} would be ${nextTotal} cr (max ${MAX_CREDITS_PER_SEM} cr)`,
        type: 'cap'
      };
    }

    return { ok: true };
  }

  function unscheduleNode(nodeId: string): boolean {
    const node = nodeById.get(nodeId);
    if (!node || node.semester === 0) return false;
    const prevSem = node.semester;
    customSemOf[nodeId] = 0;
    savePlan();
    recomputeEffectiveSemesters();
    const depCount = [...(childrenOf.get(nodeId) || [])].filter((id) => {
      const n = nodeById.get(id);
      return n && !isNodeHidden(n) && n.semester > 0;
    }).length;
    const depNote = depCount > 0 ? ` — re-add before its ${depCount} dependent course(s)` : '';
    showToast(`Removed ${node.labelCode} from Sem ${prevSem}${depNote}`, depCount > 0 ? 'warn' : 'ok');
    renderMap();
    return true;
  }

  function moveNodeToSemester(nodeId: string, targetSem: number): boolean {
    const node = nodeById.get(nodeId);
    if (!node || targetSem < 0 || targetSem > 12) return false;
    if (targetSem === 0) return unscheduleNode(nodeId);
    if (node.semester === targetSem) return true;

    const check = checkPlacement(node, targetSem);
    if (!check.ok) {
      showToast(`Cannot move ${node.labelCode} to Sem ${targetSem}: ${check.reason}.`, 'warn');
      return false;
    }

    const prevSem = node.semester;
    const before = new Map<string, number>();
    for (const n of nodeById.values()) before.set(n.id, n.semester);

    customSemOf[nodeId] = targetSem;
    recomputeEffectiveSemesters();

    let cascaded = 0;
    for (const n of nodeById.values()) {
      if (n.id === nodeId || isNodeHidden(n) || n.semester === 0) continue;
      if (n.semester !== before.get(n.id)) {
        customSemOf[n.id] = n.semester;
        cascaded++;
      }
    }
    savePlan();

    let coreqNote = '';
    if (node.primary.corequisites?.length) {
      for (const crq of node.primary.corequisites) {
        const cid = codeToNodeId.get(canon(crq));
        const cn = cid ? nodeById.get(cid) : null;
        if (cn && cn.semester !== 0 && cn.semester !== node.semester) {
          coreqNote = ` (Note: coreq ${crq} is in Sem ${cn.semester})`;
          break;
        }
      }
    }

    const overCapSems: number[] = [];
    for (let s = 1; s <= 12; s++) {
      if (semCredits(s) > MAX_CREDITS_PER_SEM + 1e-6) overCapSems.push(s);
    }

    const extra = cascaded > 0 ? ` · shifted ${cascaded} dependent course${cascaded === 1 ? '' : 's'} forward` : '';
    const capWarn = overCapSems.length ? ` (check ${overCapSems.map((s) => `S${s}`).join(', ')} >14 cr)` : '';
    const fromLabel = prevSem === 0 ? 'Removed' : `Sem ${prevSem}`;
    showToast(`Moved ${node.labelCode}: ${fromLabel} → Sem ${targetSem} (${semCredits(targetSem)}/${MAX_CREDITS_PER_SEM} cr)${extra}${coreqNote}${capWarn}`, (coreqNote || capWarn) ? 'warn' : 'ok');

    // Refresh open drawer for BOTH single courses and choice groups
    if (!drawer.hidden && selectedNodeId === nodeId) {
      renderMap();
      if (node.isChoice) openDrawer(node);
      else openCourseDetail(node.primary, node.id);
    } else {
      renderMap();
    }
    return true;
  }

  function earnedCredits(excludeCode?: string): number {
    let total = 0;
    const countedGroups = new Set<string>();
    for (const code of completed) {
      if (excludeCode && code === excludeCode) continue;
      const c = byCode.get(code);
      if (!c) continue;
      if (c.choiceGroup) {
        if (countedGroups.has(c.choiceGroup)) continue;
        countedGroups.add(c.choiceGroup);
        total += c.choiceGroupCreditsCountedOnce ?? (typeof c.credits === 'number' ? c.credits : 0);
      } else if (typeof c.credits === 'number') {
        total += c.credits;
      }
    }
    return Math.round(total * 10) / 10;
  }

  function getMissingRequirements(c: Course): { ok: boolean; missing: string[]; summary: string } {
    const missing: string[] = [];
    if (eng102Waived && c.code === 'ENG 102') {
      return { ok: false, missing: ['Waived via admission test'], summary: 'Waived via admission test' };
    }
    for (const grp of c.prerequisites || []) {
      if (!grp.some((req) => isCourseDone(req))) {
        missing.push(grp.length > 1 ? `one of ${grp.join(' or ')}` : grp[0]);
      }
    }
    if (c.creditsRequired) {
      const crWithoutSelf = earnedCredits(c.code);
      if (crWithoutSelf < c.creditsRequired) {
        missing.push(`${c.creditsRequired}+ completed credits (have ${crWithoutSelf} cr)`);
      }
    }
    return {
      ok: missing.length === 0,
      missing,
      summary: missing.join(' and ')
    };
  }

  // Ensures no impossible completion state can ever persist (single selection per choiceGroup + prereqs + credit milestones)
  function pruneInvalidCompletions(): string[] {
    const removed: string[] = [];

    // 1. Keep at most one course per choiceGroup
    const seenGroup = new Set<string>();
    for (const code of [...completed]) {
      const c = byCode.get(code);
      if (!c || (eng102Waived && c.code === 'ENG 102')) {
        completed.delete(code);
        removed.push(code);
        continue;
      }
      if (c.choiceGroup) {
        if (seenGroup.has(c.choiceGroup)) {
          completed.delete(code);
          removed.push(code);
        } else {
          seenGroup.add(c.choiceGroup);
        }
      }
    }

    // 2. Repeatedly remove any completed course missing prerequisites or credit milestones
    for (let pass = 0; pass < 20; pass++) {
      let changed = false;
      for (const code of [...completed]) {
        const c = byCode.get(code);
        if (!c) continue;
        if (!getMissingRequirements(c).ok) {
          completed.delete(code);
          removed.push(code);
          changed = true;
        }
      }
      if (!changed) break;
    }

    if (removed.length) saveCompleted();
    return removed;
  }

  function tryMarkCourseComplete(c: Course, quiet = false): boolean {
    if (completed.has(c.code)) return true;
    const req = getMissingRequirements(c);
    if (!req.ok) {
      if (!quiet) showToast(`Cannot complete ${c.code} yet — need ${req.summary} first.`, 'warn');
      return false;
    }
    // Enforce single option per choiceGroup
    if (c.choiceGroup) {
      for (const other of [...completed]) {
        const oc = byCode.get(other);
        if (oc?.choiceGroup === c.choiceGroup && other !== c.code) {
          completed.delete(other);
        }
      }
    }
    completed.add(c.code);
    saveCompleted();
    if (!quiet) showToast(`✓ ${c.code} marked completed!`, 'ok');
    return true;
  }

  function unmarkCourseWithCascade(c: Course, quiet = false): string[] {
    if (!completed.has(c.code)) return [];
    completed.delete(c.code);
    const cascaded = pruneInvalidCompletions();
    saveCompleted();
    if (!quiet) {
      if (cascaded.length) {
        showToast(`Unmarked ${c.code} (also unmarked ${cascaded.join(', ')} because prerequisites/credits no longer met)`, 'warn');
      } else {
        showToast(`${c.code} marked not completed`);
      }
    }
    return cascaded;
  }

  function isNodeEligible(node: RenderNode, crDone: number): boolean {
    if (isNodeCompleted(node) || isNodeHidden(node)) return false;
    if (node.creditsRequired && crDone < node.creditsRequired) return false;
    for (const grp of node.prereqs) {
      if (!grp.some((req) => isCourseDone(req))) return false;
    }
    return true;
  }

  function downstreamImpact(startNodeId: string): string[] {
    const seen = new Set<string>();
    const queue = [...(childrenOf.get(startNodeId) || [])];
    while (queue.length) {
      const cur = queue.shift()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const nxt of childrenOf.get(cur) || []) {
        if (!seen.has(nxt)) queue.push(nxt);
      }
    }
    return [...seen];
  }

  function computeDownstreamLayers(startNodeId: string): RenderNode[][] {
    // Find all reachable downstream nodes (skip hidden/unscheduled nodes so Step-by-Step never shows "Sem 0")
    const reachable = new Set<string>();
    const stack = [startNodeId];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const nxt of childrenOf.get(cur) || []) {
        const n = nodeById.get(nxt);
        if (!n || isNodeHidden(n) || n.semester === 0 || reachable.has(nxt)) continue;
        reachable.add(nxt);
        stack.push(nxt);
      }
    }

    // Longest-path relaxation so every prerequisite sits strictly left of its dependents
    const dist = new Map<string, number>();
    dist.set(startNodeId, 0);
    for (const id of reachable) dist.set(id, 1);

    for (let pass = 0; pass < reachable.size + 2; pass++) {
      let changed = false;
      for (const fromId of [startNodeId, ...reachable]) {
        const baseD = dist.get(fromId) || 0;
        for (const toId of childrenOf.get(fromId) || []) {
          if (!reachable.has(toId)) continue;
          if ((dist.get(toId) || 0) < baseD + 1) {
            dist.set(toId, baseD + 1);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }

    const layers: RenderNode[][] = [];
    for (const id of reachable) {
      const d = dist.get(id) || 1;
      const n = nodeById.get(id);
      if (!n) continue;
      while (layers.length < d) layers.push([]);
      layers[d - 1].push(n);
    }
    for (const layer of layers) {
      layer.sort((a, b) => a.semester - b.semester || a.labelCode.localeCompare(b.labelCode));
    }
    return layers;
  }

  function appendArrowMarkers(svgEl: SVGSVGElement, prefix: string) {
    const cs = getComputedStyle(document.documentElement);
    const idleColor = cs.getPropertyValue('--arrow-idle').trim() || '#7E93B4';
    const upColor = cs.getPropertyValue('--arrow-upstream').trim() || '#B42318';
    const downColor = cs.getPropertyValue('--arrow-active').trim() || '#0D7A52';
    const doneColor = cs.getPropertyValue('--arrow-done').trim() || '#109464';

    const defs = document.createElementNS(SVG_NS, 'defs');
    const makeMarker = (id: string, color: string, size: number) => {
      const m = document.createElementNS(SVG_NS, 'marker');
      m.setAttribute('id', `${prefix}-${id}`);
      m.setAttribute('viewBox', '0 0 10 10');
      m.setAttribute('refX', '8.5');
      m.setAttribute('refY', '5');
      m.setAttribute('markerWidth', String(size));
      m.setAttribute('markerHeight', String(size));
      m.setAttribute('orient', 'auto');
      m.setAttribute('markerUnits', 'userSpaceOnUse');
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', 'M 0 1.2 L 9.5 5 L 0 8.8 L 2.2 5 Z');
      p.setAttribute('fill', color);
      m.appendChild(p);
      return m;
    };

    defs.append(
      makeMarker('idle', idleColor, 7),
      makeMarker('up', upColor, 9),
      makeMarker('down', downColor, 9),
      makeMarker('done', doneColor, 8.5)
    );
    svgEl.appendChild(defs);
  }

  // DOM refs
  const stage = document.getElementById('flowchartStage')!;
  const svg = document.getElementById('flowSvg') as unknown as SVGSVGElement;
  const flowchartShell = document.getElementById('flowchartShell')!;
  const accordion = document.getElementById('semesterAccordion')!;
  const trailsGrid = document.getElementById('trailsGrid')!;
  const unverifiedList = document.getElementById('unverifiedList')!;
  const searchInput = document.getElementById('courseSearch') as HTMLInputElement;
  const filterChips = document.querySelectorAll<HTMLButtonElement>('#filterChips .chip[data-filter]');
  const viewToggleBtn = document.getElementById('viewToggleBtn')!;
  const resetProgressBtn = document.getElementById('resetProgressBtn')!;
  const zoomControls = document.getElementById('zoomControls')!;
  const zoomRange = document.getElementById('zoomRange') as HTMLInputElement;
  const fitZoomBtn = document.getElementById('fitZoomBtn')!;
  const resetZoomBtn = document.getElementById('resetZoomBtn')!;
  const progressText = document.getElementById('progressText')!;
  const progressFill = document.getElementById('progressFill')!;
  const milestoneBadges = document.getElementById('milestoneBadges')!;

  const modeFullBtn = document.getElementById('modeFullBtn')!;
  const modeStepBtn = document.getElementById('modeStepBtn')!;
  const stepExplorer = document.getElementById('stepExplorer')!;
  const stepHeading = document.getElementById('stepHeading')!;
  const stepSub = document.getElementById('stepSub')!;
  const stepPrevBtn = document.getElementById('stepPrevBtn')!;
  const stepNextBtn = document.getElementById('stepNextBtn')!;
  const stepAllBtn = document.getElementById('stepAllBtn')!;
  const stepBackFullBtn = document.getElementById('stepBackFullBtn')!;
  const stepCrumbs = document.getElementById('stepCrumbs')!;
  const stepStarter = document.getElementById('stepStarter')!;
  const stepCanvas = document.getElementById('stepCanvas')!;
  const stepHint = document.getElementById('stepHint')!;

  const drawer = document.getElementById('courseDrawer')!;
  const drawerCode = document.getElementById('drawerCode')!;
  const drawerTitle = document.getElementById('drawerTitle')!;
  const drawerContent = document.getElementById('drawerContent')!;
  const drawerClose = document.getElementById('drawerClose')!;

  const semPlanSummaryTitle = document.getElementById('semPlanSummaryTitle')!;
  const semPlanCustomTag = document.getElementById('semPlanCustomTag')!;
  const semPlanToggleBtn = document.getElementById('semPlanToggleBtn')!;
  const semPlanMarkDoneBtn = document.getElementById('semPlanMarkDoneBtn')!;
  const semPlanResetBtn = document.getElementById('semPlanResetBtn')!;
  const semPlanPanel = document.getElementById('semPlanPanel')!;
  const semPickerRow = document.getElementById('semPickerRow')!;
  const semPlanMeterLabel = document.getElementById('semPlanMeterLabel')!;
  const semPlanRemaining = document.getElementById('semPlanRemaining')!;
  const semPlanMeterFill = document.getElementById('semPlanMeterFill')!;
  const semPlanLimitMsg = document.getElementById('semPlanLimitMsg')!;
  const semPlanChosenLabel = document.getElementById('semPlanChosenLabel')!;
  const semPlanChosenGrid = document.getElementById('semPlanChosenGrid')!;
  const semPlanPoolLabel = document.getElementById('semPlanPoolLabel')!;
  const semPlanPoolGrid = document.getElementById('semPlanPoolGrid')!;
  const semPlanLockedWrap = document.getElementById('semPlanLockedWrap') as HTMLDetailsElement;
  const semPlanLockedSummary = document.getElementById('semPlanLockedSummary')!;
  const semPlanLockedGrid = document.getElementById('semPlanLockedGrid')!;
  const semPlanImpactNote = document.getElementById('semPlanImpactNote')!;
  const semPlanDoneBtn = document.getElementById('semPlanDoneBtn')!;
  const unscheduledBar = document.getElementById('unscheduledBar')!;
  const unscheduledChips = document.getElementById('unscheduledChips')!;
  const waiveEng102Chk = document.getElementById('waiveEng102Chk') as HTMLInputElement;
  const waiveEng102QuickBtn = document.getElementById('waiveEng102QuickBtn') as HTMLButtonElement | null;
  const moreToolsBtn = document.getElementById('moreToolsBtn');
  const moreToolsPanel = document.getElementById('moreToolsPanel');
  const quickFitBtn = document.getElementById('quickFitBtn');
  const toastEl = document.getElementById('mapToast')!;

  function syncWaiverControls() {
    waiveEng102Chk.checked = eng102Waived;
    if (waiveEng102QuickBtn) {
      waiveEng102QuickBtn.classList.toggle('is-active', eng102Waived);
      waiveEng102QuickBtn.setAttribute('aria-pressed', String(eng102Waived));
      waiveEng102QuickBtn.textContent = eng102Waived ? '✓ ENG 102 Waived' : 'ENG 102 Waived?';
    }
  }
  syncWaiverControls();

  moreToolsBtn?.addEventListener('click', () => {
    if (!moreToolsPanel) return;
    const open = moreToolsPanel.hidden;
    moreToolsPanel.hidden = !open;
    moreToolsBtn.setAttribute('aria-expanded', String(open));
    moreToolsBtn.textContent = open ? 'Less ▴' : 'More ▾';
  });

  let activeFilter = 'all';
  let searchQuery = '';
  let selectedNodeId: string | null = null;
  let hoveredNodeId: string | null = null;
  let draggingNodeId: string | null = null;
  let forceListView = window.innerWidth < 900;
  let viewMode: 'full' | 'step' = 'full';
  let activePlanSem = 1;

  // Step-by-step state
  let stepFocusId: string | null = null;
  let stepDepth = 1;
  let stepTrail: string[] = [];
  let lastRevealedDepth = 0;

  let toastTimer: number | null = null;
  function showToast(msg: string, tone: 'neutral' | 'ok' | 'warn' = 'neutral') {
    toastEl.textContent = msg;
    toastEl.className = 'map-toast' + (tone === 'ok' ? ' is-ok' : tone === 'warn' ? ' is-warn' : '');
    toastEl.hidden = false;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.hidden = true;
      toastTimer = null;
    }, 2800);
  }

  // Double-click helper (debounces single click so drawer doesn't flash open on double-click)
  let clickTimer: number | null = null;
  function wireCardClicks(el: HTMLElement, onSingle: () => void, onDouble: () => void) {
    el.addEventListener('click', () => {
      if (clickTimer !== null) window.clearTimeout(clickTimer);
      clickTimer = window.setTimeout(() => {
        clickTimer = null;
        onSingle();
      }, 210);
    });
    el.addEventListener('dblclick', (e) => {
      e.preventDefault();
      if (clickTimer !== null) {
        window.clearTimeout(clickTimer);
        clickTimer = null;
      }
      onDouble();
    });
  }

  function toggleCourseCompleteDirect(c: Course) {
    if (eng102Waived && c.code === 'ENG 102') {
      showToast('ENG 102 is waived via admission test.', 'warn');
      return;
    }
    if (completed.has(c.code)) {
      unmarkCourseWithCascade(c);
    } else {
      if (!tryMarkCourseComplete(c)) return;
    }
    renderMap();
    renderTrailsAndUnverified();
  }

  function toggleNodeCompleteDirect(node: RenderNode) {
    if (node.isChoice) {
      openDrawer(node);
      showToast(`Pick which option you took in ${node.labelCode}`, 'neutral');
      return;
    }
    toggleCourseCompleteDirect(node.primary);
  }

  // Apply URL query (?q=EEE+141)
  const urlQ = new URLSearchParams(window.location.search).get('q');
  if (urlQ) {
    searchQuery = urlQ.trim().toLowerCase();
    searchInput.value = urlQ;
  }

  function matchesFilter(node: RenderNode, crDone: number): boolean {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'eligible') return isNodeEligible(node, crDone);
    if (activeFilter === 'done') return isNodeCompleted(node);
    if (activeFilter === 'lab') return node.hasLab;
    return node.categoryKey === activeFilter;
  }

  function matchesSearch(node: RenderNode): boolean {
    if (!searchQuery) return true;
    return node.members.some((m) =>
      m.code.toLowerCase().includes(searchQuery) ||
      m.title.toLowerCase().includes(searchQuery) ||
      (m.aliases || []).some((a) => a.toLowerCase().includes(searchQuery))
    );
  }

  function activeSpotlightId(): string | null {
    return hoveredNodeId || selectedNodeId;
  }

  function applySpotlightClasses() {
    const focusId = activeSpotlightId();
    const downSet = focusId ? new Set(downstreamImpact(focusId)) : null;
    const upSet = focusId ? parentsOf.get(focusId) : null;

    stage.querySelectorAll<HTMLElement>('.c-node').forEach((el) => {
      const id = el.dataset.nodeId!;
      el.classList.remove('is-rel-up', 'is-rel-down');
      if (!focusId) {
        el.style.opacity = '';
        return;
      }
      if (id === focusId) {
        el.style.opacity = '';
        return;
      }
      if (upSet?.has(id)) {
        el.classList.add('is-rel-up');
        el.style.opacity = '';
      } else if (downSet?.has(id)) {
        el.classList.add('is-rel-down');
        el.style.opacity = '';
      } else {
        el.style.opacity = '0.32';
      }
    });
  }

  function makeMoveSelect(node: RenderNode, compact = false): HTMLSelectElement {
    const sel = document.createElement('select');
    sel.className = compact ? 'sem-move-select' : 'select';
    sel.setAttribute('aria-label', `Move ${node.labelCode} to semester`);

    const unschedOpt = document.createElement('option');
    unschedOpt.value = '0';
    unschedOpt.textContent = compact ? 'Remove (later)' : 'Removed / Take Later';
    if (node.semester === 0) unschedOpt.selected = true;
    sel.appendChild(unschedOpt);

    for (let s = 1; s <= 12; s++) {
      const opt = document.createElement('option');
      opt.value = String(s);
      if (s === node.semester) {
        opt.textContent = compact ? `Sem ${s}` : `Semester ${s} (current)`;
        opt.selected = true;
      } else {
        const chk = checkPlacement(node, s);
        if (chk.ok) {
          opt.textContent = compact ? `→ Sem ${s}` : `Semester ${s} (${semCredits(s) + node.credits}/${MAX_CREDITS_PER_SEM} cr)`;
        } else {
          opt.textContent = compact ? `Sem ${s} (locked)` : `Semester ${s} — ${chk.reason}`;
          opt.disabled = true;
        }
      }
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
      const next = parseInt(sel.value, 10);
      if (next >= 0 && next <= 12 && next !== node.semester) {
        moveNodeToSemester(node.id, next);
      }
    });
    return sel;
  }

  function makeNodeCard(node: RenderNode, crDone: number, enableDrag = false): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-node';
    btn.dataset.nodeId = node.id;
    btn.title = 'Click for details · Double-click to mark completed' + (enableDrag ? ' · Drag to move semester' : '');

    const done = isNodeCompleted(node);
    const elig = isNodeEligible(node, crDone);
    if (node.isChoice) btn.classList.add('is-choice');
    if (done) btn.classList.add('is-done');
    else if (elig) btn.classList.add('is-eligible');
    else btn.classList.add('is-locked');

    if (selectedNodeId === node.id) btn.classList.add('is-selected');
    const matchF = matchesFilter(node, crDone);
    const matchS = matchesSearch(node);
    if (!matchF || !matchS) btn.classList.add('is-dim');
    else if (searchQuery) btn.classList.add('is-match');

    const top = document.createElement('div');
    top.className = 'c-code-row';
    const codeEl = document.createElement('span');
    codeEl.className = 'c-code';
    codeEl.textContent = (done ? '✓ ' : '') + node.labelCode;
    const crEl = document.createElement('span');
    crEl.className = 'c-cr';
    crEl.textContent = `${node.credits} cr`;
    top.append(codeEl, crEl);

    const titleEl = document.createElement('span');
    titleEl.className = 'c-title';
    titleEl.textContent = node.labelTitle;

    const meta = document.createElement('div');
    meta.className = 'c-meta';
    if (node.hasLab) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = 'LAB';
      meta.appendChild(t);
    }
    if (node.creditsRequired) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = `${node.creditsRequired}+ cr`;
      meta.appendChild(t);
    }
    if (node.isChoice) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = 'CHOICE';
      meta.appendChild(t);
    }
    const nextCount = [...(childrenOf.get(node.id) || [])].filter((id) => {
      const n = nodeById.get(id);
      return n && !isNodeHidden(n);
    }).length;
    if (nextCount > 0) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = `→ ${nextCount}`;
      meta.appendChild(t);
    }

    btn.append(top, titleEl);
    if (meta.children.length) btn.appendChild(meta);

    wireCardClicks(
      btn,
      () => openDrawer(node),
      () => toggleNodeCompleteDirect(node)
    );

    if (enableDrag) {
      btn.draggable = true;
      btn.addEventListener('dragstart', (e) => {
        hoveredNodeId = null;
        applySpotlightClasses();
        drawArrows();
        draggingNodeId = node.id;
        btn.classList.add('is-dragging');
        e.dataTransfer?.setData('text/plain', node.id);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        stage.querySelectorAll<HTMLElement>('.sem-lane').forEach((lane) => {
          const targetSem = parseInt(lane.dataset.sem || '0', 10);
          if (!targetSem || targetSem === node.semester) return;
          const res = checkPlacement(node, targetSem);
          lane.classList.toggle('is-drop-valid', res.ok);
          lane.classList.toggle('is-drop-blocked', !res.ok);
        });
      });
      btn.addEventListener('dragend', () => {
        draggingNodeId = null;
        hoveredNodeId = null;
        btn.classList.remove('is-dragging');
        stage.querySelectorAll<HTMLElement>('.sem-lane').forEach((lane) => {
          lane.classList.remove('is-drop-valid', 'is-drop-blocked', 'is-drop-over');
        });
      });
    }

    btn.addEventListener('mouseenter', () => {
      if (viewMode !== 'full' || forceListView || draggingNodeId) return;
      hoveredNodeId = node.id;
      applySpotlightClasses();
      drawArrows();
    });
    btn.addEventListener('mouseleave', () => {
      if (viewMode !== 'full' || forceListView) return;
      if (hoveredNodeId === node.id) {
        hoveredNodeId = null;
        applySpotlightClasses();
        drawArrows();
      }
    });
    return btn;
  }

  function renderProgress() {
    const cr = earnedCredits();
    const pct = Math.min(100, (cr / 130) * 100);
    progressText.textContent = `${cr} / 130 cr completed`;
    progressFill.style.width = `${pct}%`;

    milestoneBadges.replaceChildren();
    for (const ms of [60, 80, 100]) {
      const b = document.createElement('span');
      b.className = cr >= ms ? 'badge badge-ok' : 'badge';
      b.textContent = cr >= ms ? `${ms} cr unlocked` : `${ms} cr`;
      milestoneBadges.appendChild(b);
    }
  }

  function getOffsetBox(el: HTMLElement, ancestor: HTMLElement) {
    let x = 0;
    let y = 0;
    let cur: HTMLElement | null = el;
    while (cur && cur !== ancestor) {
      x += cur.offsetLeft;
      y += cur.offsetTop;
      cur = cur.offsetParent as HTMLElement | null;
    }
    return { xL: x, xR: x + el.offsetWidth, yM: y + el.offsetHeight / 2 };
  }

  function buildEdgePath(
    a: { xL: number; xR: number; yM: number },
    b: { xL: number; xR: number; yM: number },
    semSpan: number,
    edgeIdx: number
  ): string {
    const startX = a.xR;
    const endX = b.xL - 1;
    const dist = endX - startX;
    if (semSpan <= 1 || dist < 240) {
      const dx = Math.max(22, dist * 0.5);
      return `M ${startX} ${a.yM} C ${startX + dx} ${a.yM}, ${endX - dx} ${b.yM}, ${endX} ${b.yM}`;
    }
    const arcOffset = ((edgeIdx % 5) - 2) * 14;
    const midX = startX + dist * 0.5;
    const c1y = a.yM + arcOffset * 0.4;
    const c2y = b.yM + arcOffset * 0.4;
    return `M ${startX} ${a.yM} C ${startX + 46} ${c1y}, ${midX - 50} ${c2y}, ${midX} ${(a.yM + b.yM) / 2 + arcOffset * 0.35} S ${endX - 46} ${b.yM}, ${endX} ${b.yM}`;
  }

  function drawArrows() {
    if (flowchartShell.hidden || viewMode !== 'full') return;
    const w = stage.scrollWidth;
    const h = stage.scrollHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.replaceChildren();
    appendArrowMarkers(svg, 'ft');

    const pos = new Map<string, { xL: number; xR: number; yM: number; sem: number }>();
    stage.querySelectorAll<HTMLElement>('.c-node').forEach((el) => {
      const id = el.dataset.nodeId!;
      const node = nodeById.get(id);
      pos.set(id, { ...getOffsetBox(el, stage), sem: node?.semester || 1 });
    });

    const focusId = activeSpotlightId();
    const downSet = focusId ? new Set(downstreamImpact(focusId)) : null;
    const upSet = focusId ? parentsOf.get(focusId) : null;

    const idleEdges: SVGPathElement[] = [];
    const doneEdges: SVGPathElement[] = [];
    const activeEdges: SVGPathElement[] = [];
    let idx = 0;

    for (const [toId, pIds] of parentsOf) {
      const b = pos.get(toId);
      if (!b) continue;
      for (const fromId of pIds) {
        const a = pos.get(fromId);
        if (!a) continue;
        const fromNode = nodeById.get(fromId);
        const fromDone = Boolean(fromNode && (isNodeCompleted(fromNode) || isNodeHidden(fromNode)));
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', buildEdgePath(a, b, Math.abs(b.sem - a.sem), idx++));
        path.classList.add('flow-edge');

        if (focusId) {
          if (toId === focusId && upSet?.has(fromId)) {
            // Already-completed prerequisite arrow stays accomplishing green; missing prerequisite shows red
            if (fromDone) {
              path.classList.add('is-done-edge');
              path.setAttribute('marker-end', 'url(#ft-done)');
            } else {
              path.classList.add('is-upstream');
              path.setAttribute('marker-end', 'url(#ft-up)');
            }
            activeEdges.push(path);
          } else if ((fromId === focusId || downSet?.has(fromId)) && downSet?.has(toId)) {
            path.classList.add(fromDone ? 'is-done-edge' : 'is-downstream');
            path.setAttribute('marker-end', fromDone ? 'url(#ft-done)' : 'url(#ft-down)');
            activeEdges.push(path);
          } else {
            path.classList.add('is-dim');
            path.setAttribute('marker-end', 'url(#ft-idle)');
            idleEdges.push(path);
          }
        } else if (fromDone) {
          path.classList.add('is-done-edge');
          path.setAttribute('marker-end', 'url(#ft-done)');
          doneEdges.push(path);
        } else {
          path.setAttribute('marker-end', 'url(#ft-idle)');
          idleEdges.push(path);
        }
      }
    }

    for (const p of idleEdges) svg.appendChild(p);
    for (const p of doneEdges) svg.appendChild(p);
    for (const p of activeEdges) svg.appendChild(p);
  }

  // ---------- OPEN-CREDIT ALL-SEMESTER PLANNER ----------
  function renderSemesterPlanner() {
    const activeNodes = nodesBySem.get(activePlanSem) || [];
    const cr = semCredits(activePlanSem);
    const rem = Math.round((MAX_CREDITS_PER_SEM - cr) * 10) / 10;
    const custom = isCustomPlan();

    semPlanSummaryTitle.textContent = `Semester ${activePlanSem}: ${activeNodes.length} course${activeNodes.length === 1 ? '' : 's'} · ${cr} / ${MAX_CREDITS_PER_SEM} cr` + (eng102Waived ? ' (ENG 102 waived)' : '');
    semPlanMarkDoneBtn.textContent = `Mark Sem ${activePlanSem} Done`;
    semPlanCustomTag.hidden = !custom;
    semPlanResetBtn.hidden = !custom;
    syncWaiverControls();

    // Semester selector pills (1..12)
    semPickerRow.replaceChildren();
    for (let s = 1; s <= 12; s++) {
      const sCr = semCredits(s);
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'sem-pick-btn'
        + (s === activePlanSem ? ' is-active' : '')
        + (sCr > MAX_CREDITS_PER_SEM + 1e-6 ? ' is-over' : '');
      pill.setAttribute('role', 'tab');
      pill.setAttribute('aria-selected', String(s === activePlanSem));
      pill.textContent = `S${s} · ${sCr} cr`;
      pill.addEventListener('click', () => {
        activePlanSem = s;
        renderSemesterPlanner();
      });
      semPickerRow.appendChild(pill);
    }

    semPlanMeterLabel.textContent = `Semester ${activePlanSem}: ${cr} / ${MAX_CREDITS_PER_SEM} cr used`;
    semPlanRemaining.textContent = rem > 0 ? `${rem} cr remaining` : (rem === 0 ? 'Full (14 cr max reached)' : `Over 14 cr max by ${Math.abs(rem)} cr`);
    semPlanMeterFill.style.width = `${Math.min(100, (cr / MAX_CREDITS_PER_SEM) * 100)}%`;

    if (rem < 0) {
      semPlanLimitMsg.textContent = `Semester ${activePlanSem} currently has ${cr} credits (over the ${MAX_CREDITS_PER_SEM}-credit limit). Move a course to another semester.`;
      semPlanLimitMsg.hidden = false;
    } else if (rem === 0) {
      semPlanLimitMsg.textContent = `Semester ${activePlanSem} is full at 14 credits (max allowed per semester). Move or remove a course first to add another.`;
      semPlanLimitMsg.hidden = false;
    } else {
      semPlanLimitMsg.hidden = true;
    }

    // Left column: courses currently in activePlanSem
    semPlanChosenLabel.textContent = activePlanSem === 1
      ? 'Recommended Courses in Semester 1 (click × to remove)'
      : `Courses in Semester ${activePlanSem} (click × to remove)`;
    semPlanChosenGrid.replaceChildren();
    if (!activeNodes.length) {
      const emp = document.createElement('div');
      emp.className = 'step-empty';
      emp.textContent = `No courses scheduled in Semester ${activePlanSem}. Add eligible courses from the right list.`;
      semPlanChosenGrid.appendChild(emp);
    } else {
      for (const n of activeNodes) {
        const row = document.createElement('div');
        row.className = 'sem1-chosen-row';
        const left = document.createElement('div');
        left.className = 'sem1-item-left';
        const code = document.createElement('span');
        code.className = 'sem1-item-code';
        code.textContent = (isNodeCompleted(n) ? '✓ ' : '') + n.labelCode + ` (${n.credits} cr)`;
        const title = document.createElement('span');
        title.className = 'sem1-item-title';
        title.textContent = n.labelTitle;
        left.append(code, title);

        // Warn inline if a credit milestone is no longer satisfied by earlier semesters
        if (n.creditsRequired) {
          const priorCr = priorScheduledCredits(activePlanSem, n.id);
          if (priorCr < n.creditsRequired) {
            const cw = document.createElement('span');
            cw.style.cssText = 'font-size:0.7rem; color:var(--warn); font-weight:600;';
            cw.textContent = `⚠ Needs ${n.creditsRequired}+ cr before Sem ${activePlanSem} (${priorCr} cr scheduled)`;
            left.appendChild(cw);
          }
        }

        // Warn inline if a prerequisite is removed/unscheduled or later than activePlanSem
        for (const grp of n.prereqs) {
          const okGrp = grp.some((req) => {
            const key = canon(req);
            if (eng102Waived && key === 'ENG 102') return true;
            const pid = codeToNodeId.get(key);
            if (!pid) return isCourseDone(req);
            const p = nodeById.get(pid);
            if (!p || isNodeHidden(p)) return true;
            if (p.semester === 0) return isNodeCompleted(p);
            return p.semester < activePlanSem;
          });
          if (!okGrp) {
            const w = document.createElement('span');
            w.style.cssText = 'font-size:0.7rem; color:var(--warn); font-weight:600;';
            const pLabel = grp.length > 1 ? grp.join(' or ') : grp[0];
            w.textContent = `⚠ Needs ${pLabel} in an earlier sem`;
            left.appendChild(w);
            break;
          }
        }

        const ctrls = document.createElement('div');
        ctrls.className = 'sem-move-controls';
        ctrls.appendChild(makeMoveSelect(n, true));
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'sem-remove-btn';
        rmBtn.textContent = '×';
        rmBtn.title = `Remove ${n.labelCode} from Semester ${activePlanSem} (take later)`;
        rmBtn.setAttribute('aria-label', `Remove ${n.labelCode} from Semester ${activePlanSem}`);
        rmBtn.addEventListener('click', () => unscheduleNode(n.id));
        ctrls.appendChild(rmBtn);
        row.append(left, ctrls);
        semPlanChosenGrid.appendChild(row);
      }
    }

    // Right column: courses NOT in activePlanSem, split into addable vs locked
    semPlanPoolLabel.textContent = `Available to Add to Semester ${activePlanSem}`;
    semPlanPoolGrid.replaceChildren();
    semPlanLockedGrid.replaceChildren();

    const addable: Array<{ node: RenderNode; ok: boolean; reason?: string; type?: string }> = [];
    const locked: Array<{ node: RenderNode; reason: string }> = [];

    for (const n of nodeById.values()) {
      if (isNodeHidden(n) || n.semester === activePlanSem) continue;
      const chk = checkPlacement(n, activePlanSem);
      if (chk.ok || chk.type === 'cap') addable.push({ node: n, ...chk });
      else locked.push({ node: n, reason: chk.reason || 'Prerequisite not met' });
    }

    // Show removed/unscheduled courses FIRST so users can immediately add them back to any valid semester
    addable.sort((a, b) =>
      Number(b.node.semester === 0) - Number(a.node.semester === 0) ||
      Number(b.ok) - Number(a.ok) ||
      a.node.semester - b.node.semester ||
      a.node.labelCode.localeCompare(b.node.labelCode)
    );
    locked.sort((a, b) =>
      Number(b.node.semester === 0) - Number(a.node.semester === 0) ||
      a.node.semester - b.node.semester ||
      a.node.labelCode.localeCompare(b.node.labelCode)
    );

    if (!addable.length) {
      const emp = document.createElement('div');
      emp.className = 'step-empty';
      emp.textContent = `No other courses currently qualify for Semester ${activePlanSem}. Check locked courses below to see why.`;
      semPlanPoolGrid.appendChild(emp);
    } else {
      for (const item of addable) {
        const n = item.node;
        const isUnsched = n.semester === 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sem1-item' + (isUnsched ? ' is-unscheduled' : '');
        btn.disabled = !item.ok;
        const left = document.createElement('span');
        left.className = 'sem1-item-left';
        const code = document.createElement('span');
        code.className = 'sem1-item-code';
        code.textContent = isUnsched ? `${n.labelCode} (Removed — add back)` : `${n.labelCode} (from Sem ${n.semester})`;
        const title = document.createElement('span');
        title.className = 'sem1-item-title';
        title.textContent = n.labelTitle;
        left.append(code, title);

        const right = document.createElement('span');
        right.className = 'sem1-item-right';
        right.textContent = item.ok ? `+ ${n.credits} cr` : `${n.credits} cr (>14)`;
        btn.append(left, right);
        btn.addEventListener('click', () => moveNodeToSemester(n.id, activePlanSem));
        semPlanPoolGrid.appendChild(btn);
      }
    }

    if (locked.length) {
      semPlanLockedWrap.hidden = false;
      semPlanLockedSummary.textContent = `Show ${locked.length} locked course${locked.length === 1 ? '' : 's'} for Semester ${activePlanSem} (and why)`;
      for (const item of locked) {
        const div = document.createElement('div');
        div.className = 'sem1-item';
        div.style.cursor = 'default';
        div.style.opacity = '0.72';
        const left = document.createElement('span');
        left.className = 'sem1-item-left';
        const code = document.createElement('span');
        code.className = 'sem1-item-code';
        code.textContent = item.node.semester === 0
          ? `${item.node.labelCode} (Removed)`
          : `${item.node.labelCode} (Sem ${item.node.semester})`;
        const reason = document.createElement('span');
        reason.className = 'sem1-item-title';
        reason.textContent = item.reason;
        left.append(code, reason);
        div.appendChild(left);
        semPlanLockedGrid.appendChild(div);
      }
    } else {
      semPlanLockedWrap.hidden = true;
    }

    // Show Removed / Take Later tray whenever any course is unscheduled
    const unschedNodes = [...nodeById.values()].filter((n) => !isNodeHidden(n) && n.semester === 0);
    unscheduledChips.replaceChildren();
    if (unschedNodes.length) {
      unscheduledBar.hidden = false;
      for (const n of unschedNodes) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.textContent = `${n.labelCode} (${n.credits} cr) + Add`;
        chip.title = `Add ${n.labelCode} to Semester ${activePlanSem}`;
        chip.addEventListener('click', () => moveNodeToSemester(n.id, activePlanSem));
        unscheduledChips.appendChild(chip);
      }
    } else {
      unscheduledBar.hidden = true;
    }

    const movedCount = Object.keys(customSemOf).length;
    semPlanImpactNote.textContent = movedCount > 0 || eng102Waived
      ? `Custom plan active (${movedCount} moved/removed${eng102Waived ? ', ENG 102 waived' : ''}) — prerequisite order automatically enforced.`
      : 'Recommended courses are pre-loaded. Click × to remove any course you want to take later, or add courses from the right.';
  }

  // ---------- STEP-BY-STEP EXPLORER ----------
  function startStepCourse(nodeId: string, resetTrail = false) {
    const n = nodeById.get(nodeId);
    if (!n || isNodeHidden(n)) return;
    viewMode = 'step';
    stepFocusId = nodeId;
    stepDepth = 1;
    lastRevealedDepth = 1;
    if (resetTrail) {
      stepTrail = [nodeId];
    } else {
      const existing = stepTrail.indexOf(nodeId);
      if (existing >= 0) stepTrail = stepTrail.slice(0, existing + 1);
      else stepTrail.push(nodeId);
    }
    syncModeUI();
    renderStepExplorer();
  }

  function makeStepCard(node: RenderNode, role: 'up' | 'focus' | 'next', crDone: number): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'step-card';
    if (node.isChoice) card.classList.add('is-choice');
    const done = isNodeCompleted(node);
    const elig = isNodeEligible(node, crDone);
    if (done) card.classList.add('is-done');
    else if (role === 'focus') card.classList.add('is-focus');
    else if (role === 'up') card.classList.add('is-up');
    else if (elig) card.classList.add('is-eligible');
    card.dataset.stepNodeId = node.id;
    card.title = 'Click to trace · Double-click to mark completed';

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'step-card-main';
    wireCardClicks(
      mainBtn,
      () => {
        if (node.id === stepFocusId) openDrawer(node);
        else startStepCourse(node.id, false);
      },
      () => toggleNodeCompleteDirect(node)
    );

    const top = document.createElement('div');
    top.className = 'c-code-row';
    const codeEl = document.createElement('span');
    codeEl.className = 'c-code';
    codeEl.textContent = (done ? '✓ ' : '') + node.labelCode;
    const crEl = document.createElement('span');
    crEl.className = 'c-cr';
    crEl.textContent = `Sem ${node.semester} · ${node.credits} cr`;
    top.append(codeEl, crEl);

    const titleEl = document.createElement('span');
    titleEl.className = 'c-title';
    titleEl.textContent = node.labelTitle;

    const meta = document.createElement('div');
    meta.className = 'c-meta';
    if (node.hasLab) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = 'LAB';
      meta.appendChild(t);
    }
    if (node.creditsRequired) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = `${node.creditsRequired}+ cr`;
      meta.appendChild(t);
    }
    if (node.isChoice) {
      const t = document.createElement('span');
      t.className = 'mini-tag';
      t.textContent = 'CHOICE';
      meta.appendChild(t);
    }

    mainBtn.append(top, titleEl);
    if (meta.children.length) mainBtn.appendChild(meta);
    card.appendChild(mainBtn);

    const foot = document.createElement('div');
    foot.className = 'step-card-foot';
    const unlocks = childrenOf.get(node.id)?.size || 0;
    const count = document.createElement('span');
    count.className = 'step-count-tag';
    count.textContent = role === 'focus'
      ? (unlocks ? `${unlocks} direct next` : 'End of chain')
      : (unlocks ? `Trace → ${unlocks}` : 'End of chain');

    const detBtn = document.createElement('button');
    detBtn.type = 'button';
    detBtn.className = 'step-mini-btn';
    detBtn.textContent = 'Details';
    detBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDrawer(node);
    });

    foot.append(count, detBtn);
    card.appendChild(foot);
    return card;
  }

  function renderStepStarter(crDone: number) {
    stepStarter.replaceChildren();
    const sem1 = nodesBySem.get(1) || [];
    const allNodes = [...nodeById.values()].filter((n) => !isNodeHidden(n));

    if (searchQuery) {
      const hits = allNodes.filter(matchesSearch).slice(0, 12);
      const grp = document.createElement('div');
      grp.className = 'step-starter-group';
      const lbl = document.createElement('div');
      lbl.className = 'step-starter-label';
      lbl.textContent = `Search matches (${hits.length})`;
      grp.appendChild(lbl);
      if (!hits.length) {
        const empty = document.createElement('div');
        empty.className = 'step-empty';
        empty.textContent = 'No mapped Semester 1–12 courses matched that search.';
        grp.appendChild(empty);
      } else {
        const grid = document.createElement('div');
        grid.className = 'step-starter-grid';
        for (const n of hits) grid.appendChild(makeStepCard(n, 'next', crDone));
        grp.appendChild(grid);
      }
      stepStarter.appendChild(grp);
      return;
    }

    const groups: Array<{ label: string; nodes: RenderNode[] }> = [
      { label: 'Your Semester 1 Courses', nodes: sem1 },
      {
        label: 'Popular Chain Starters',
        nodes: ['EEE 141', 'EEE 241', 'EEE 221', 'MAT 120', 'PHY 107', 'CSE 115', 'EEE 211', 'EEE 311']
          .map((id) => nodeById.get(id))
          .filter((n): n is RenderNode => Boolean(n && !isNodeHidden(n)))
      }
    ];

    for (const g of groups) {
      if (!g.nodes.length) continue;
      const grp = document.createElement('div');
      grp.className = 'step-starter-group';
      const lbl = document.createElement('div');
      lbl.className = 'step-starter-label';
      lbl.textContent = g.label;
      const grid = document.createElement('div');
      grid.className = 'step-starter-grid';
      for (const n of g.nodes) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'c-node' + (isNodeCompleted(n) ? ' is-done' : isNodeEligible(n, crDone) ? ' is-eligible' : '');
        const top = document.createElement('div');
        top.className = 'c-code-row';
        const c = document.createElement('span');
        c.className = 'c-code';
        c.textContent = (isNodeCompleted(n) ? '✓ ' : '') + n.labelCode;
        const unlocks = childrenOf.get(n.id)?.size || 0;
        const tag = document.createElement('span');
        tag.className = 'c-cr';
        tag.textContent = unlocks ? `${unlocks} next →` : `${n.credits} cr`;
        top.append(c, tag);
        const t = document.createElement('span');
        t.className = 'c-title';
        t.textContent = n.labelTitle;
        b.append(top, t);
        wireCardClicks(
          b,
          () => startStepCourse(n.id, true),
          () => toggleNodeCompleteDirect(n)
        );
        grid.appendChild(b);
      }
      grp.append(lbl, grid);
      stepStarter.appendChild(grp);
    }
  }

  function drawStepArrows(stageEl: HTMLElement, svgEl: SVGSVGElement, focusId: string, upSet: Set<string>) {
    const w = stageEl.scrollWidth;
    const h = stageEl.scrollHeight;
    svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svgEl.setAttribute('width', String(w));
    svgEl.setAttribute('height', String(h));
    svgEl.replaceChildren();
    appendArrowMarkers(svgEl, 'st');

    const cardRects = new Map<string, { xL: number; xR: number; yM: number }>();
    stageEl.querySelectorAll<HTMLElement>('[data-step-node-id]').forEach((el) => {
      cardRects.set(el.dataset.stepNodeId!, getOffsetBox(el, stageEl));
    });

    for (const [toId, pIds] of parentsOf) {
      const b = cardRects.get(toId);
      if (!b) continue;
      for (const fromId of pIds) {
        const a = cardRects.get(fromId);
        if (!a || b.xL <= a.xR - 4) continue;
        const path = document.createElementNS(SVG_NS, 'path');
        const dx = Math.max(20, (b.xL - a.xR) * 0.5);
        path.setAttribute('d', `M ${a.xR} ${a.yM} C ${a.xR + dx} ${a.yM}, ${b.xL - dx} ${b.yM}, ${b.xL - 1} ${b.yM}`);
        path.classList.add('flow-edge');
        const fromNode = nodeById.get(fromId);
        const fromDone = Boolean(fromNode && (isNodeCompleted(fromNode) || isNodeHidden(fromNode)));
        if (toId === focusId && upSet.has(fromId)) {
          if (fromDone) {
            path.classList.add('is-done-edge');
            path.setAttribute('marker-end', 'url(#st-done)');
          } else {
            path.classList.add('is-upstream');
            path.setAttribute('marker-end', 'url(#st-up)');
          }
        } else if (fromDone) {
          path.classList.add('is-done-edge');
          path.setAttribute('marker-end', 'url(#st-done)');
        } else {
          path.classList.add('is-downstream');
          path.setAttribute('marker-end', 'url(#st-down)');
        }
        svgEl.appendChild(path);
      }
    }
  }

  function renderStepExplorer() {
    const crDone = earnedCredits();

    if (!stepFocusId || isNodeHidden(nodeById.get(stepFocusId)!)) {
      stepFocusId = null;
      stepHeading.textContent = 'Pick a starting course to trace what comes next';
      stepSub.textContent = 'Click any course below (or search above) to see its prerequisites and reveal unlocked courses step by step.';
      stepPrevBtn.hidden = true;
      stepNextBtn.hidden = true;
      stepAllBtn.hidden = true;
      stepCrumbs.hidden = true;
      stepCanvas.hidden = true;
      stepHint.hidden = true;
      stepStarter.hidden = false;
      renderStepStarter(crDone);
      return;
    }

    const focusNode = nodeById.get(stepFocusId);
    if (!focusNode) return;

    const layers = computeDownstreamLayers(focusNode.id);
    const maxDepth = layers.length;
    if (maxDepth > 0 && stepDepth > maxDepth) stepDepth = maxDepth;
    if (maxDepth === 0) stepDepth = 0;

    const upIds = parentsOf.get(focusNode.id) || new Set<string>();
    const upNodes = [...upIds]
      .filter((id) => !(eng102Waived && id === 'ENG 102'))
      .map((id) => nodeById.get(id))
      .filter((n): n is RenderNode => Boolean(n))
      .sort((a, b) => a.semester - b.semester || a.labelCode.localeCompare(b.labelCode));

    stepHeading.textContent = `${focusNode.labelCode}: ${focusNode.labelTitle}`;
    if (maxDepth === 0) {
      stepSub.textContent = 'No mapped downstream courses depend on this course. Click a prerequisite or another starter course to explore.';
    } else {
      stepSub.textContent = `Showing step ${stepDepth} of ${maxDepth} (${layers.flat().length} total unlocked course(s) ahead).`;
    }

    stepPrevBtn.hidden = maxDepth === 0 || stepDepth <= 1;
    stepNextBtn.hidden = maxDepth === 0 || stepDepth >= maxDepth;
    stepNextBtn.textContent = stepDepth < maxDepth ? `Next Step (${stepDepth + 1}/${maxDepth}) →` : 'Next Step →';
    stepAllBtn.hidden = maxDepth <= 1 || stepDepth >= maxDepth;

    stepCrumbs.replaceChildren();
    const homeCrumb = document.createElement('button');
    homeCrumb.type = 'button';
    homeCrumb.className = 'crumb-btn';
    homeCrumb.textContent = 'All Starters';
    homeCrumb.addEventListener('click', () => {
      stepFocusId = null;
      stepTrail = [];
      renderStepExplorer();
    });
    stepCrumbs.appendChild(homeCrumb);

    stepTrail.forEach((id, i) => {
      const n = nodeById.get(id);
      if (!n || isNodeHidden(n)) return;
      const sep = document.createElement('span');
      sep.className = 'crumb-sep';
      sep.textContent = '→';
      const cb = document.createElement('button');
      cb.type = 'button';
      cb.className = 'crumb-btn' + (i === stepTrail.length - 1 ? ' is-current' : '');
      cb.textContent = n.labelCode;
      cb.addEventListener('click', () => startStepCourse(id, false));
      stepCrumbs.append(sep, cb);
    });
    stepCrumbs.hidden = false;

    if (searchQuery) {
      stepStarter.hidden = false;
      renderStepStarter(crDone);
    } else {
      stepStarter.hidden = true;
    }

    stepCanvas.hidden = false;
    stepHint.hidden = false;
    stepCanvas.replaceChildren();

    const stageEl = document.createElement('div');
    stageEl.className = 'step-stage';
    const svgEl = document.createElementNS(SVG_NS, 'svg');
    svgEl.classList.add('step-svg');
    svgEl.setAttribute('aria-hidden', 'true');
    stageEl.appendChild(svgEl);

    const upCol = document.createElement('div');
    upCol.className = 'step-col';
    const upHead = document.createElement('div');
    upHead.className = 'step-col-head is-up';
    const upTitle = document.createElement('span');
    upTitle.textContent = '← Take First';
    const upBadge = document.createElement('span');
    upBadge.className = 'badge';
    upBadge.textContent = `${upNodes.length}`;
    upHead.append(upTitle, upBadge);
    upCol.appendChild(upHead);
    if (!upNodes.length) {
      const emp = document.createElement('div');
      emp.className = 'step-empty';
      emp.textContent = focusNode.creditsRequired
        ? `Requires ${focusNode.creditsRequired}+ completed credits.`
        : 'No remaining prerequisite courses — you can take this right away!';
      upCol.appendChild(emp);
    } else {
      for (const n of upNodes) upCol.appendChild(makeStepCard(n, 'up', crDone));
    }
    stageEl.appendChild(upCol);

    const focusCol = document.createElement('div');
    focusCol.className = 'step-col';
    const fHead = document.createElement('div');
    fHead.className = 'step-col-head is-focus';
    const fTitle = document.createElement('span');
    fTitle.textContent = '● Selected Course';
    const fBadge = document.createElement('span');
    fBadge.className = 'badge badge-accent';
    fBadge.textContent = `Sem ${focusNode.semester}`;
    fHead.append(fTitle, fBadge);
    focusCol.appendChild(fHead);
    focusCol.appendChild(makeStepCard(focusNode, 'focus', crDone));
    stageEl.appendChild(focusCol);

    for (let d = 1; d <= stepDepth; d++) {
      const layer = layers[d - 1];
      if (!layer) break;
      const col = document.createElement('div');
      col.className = 'step-col' + (d > lastRevealedDepth ? ' is-entering' : '');
      const head = document.createElement('div');
      head.className = 'step-col-head is-next';
      const title = document.createElement('span');
      title.textContent = d === 1 ? 'Next Step (+1) →' : `Step +${d} →`;
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = `${layer.length}`;
      head.append(title, badge);
      col.appendChild(head);
      for (const n of layer) col.appendChild(makeStepCard(n, 'next', crDone));
      stageEl.appendChild(col);
    }

    lastRevealedDepth = stepDepth;
    stepCanvas.appendChild(stageEl);

    requestAnimationFrame(() => drawStepArrows(stageEl, svgEl, focusNode.id, upIds));
  }

  function syncModeUI() {
    const isStep = viewMode === 'step';
    modeFullBtn.classList.toggle('is-active', !isStep);
    modeStepBtn.classList.toggle('is-active', isStep);
    modeFullBtn.setAttribute('aria-pressed', String(!isStep));
    modeStepBtn.setAttribute('aria-pressed', String(isStep));

    stepExplorer.hidden = !isStep;
    zoomControls.hidden = isStep || forceListView;
    if (quickFitBtn) quickFitBtn.hidden = isStep || forceListView;
    viewToggleBtn.hidden = isStep;

    if (isStep) {
      flowchartShell.hidden = true;
      accordion.hidden = true;
    } else {
      flowchartShell.hidden = forceListView;
      accordion.hidden = !forceListView;
      viewToggleBtn.textContent = forceListView ? 'Flowchart View' : 'List View';
    }
  }

  function renderMap() {
    recomputeEffectiveSemesters();
    const cr = earnedCredits();
    renderProgress();
    renderSemesterPlanner();
    syncModeUI();

    if (viewMode === 'step') {
      renderStepExplorer();
      return;
    }

    // Desktop stage with Drag & Drop lanes
    stage.querySelectorAll('.sem-lane').forEach((el) => el.remove());
    for (let s = 1; s <= 12; s++) {
      const lane = document.createElement('div');
      lane.className = 'sem-lane';
      lane.dataset.sem = String(s);

      lane.addEventListener('dragover', (e) => {
        if (!draggingNodeId || lane.classList.contains('is-drop-blocked')) return;
        e.preventDefault();
        lane.classList.add('is-drop-over');
      });
      lane.addEventListener('dragleave', (e) => {
        if (!lane.contains(e.relatedTarget as Node | null)) {
          lane.classList.remove('is-drop-over');
        }
      });
      lane.addEventListener('drop', (e) => {
        e.preventDefault();
        lane.classList.remove('is-drop-over');
        const id = e.dataTransfer?.getData('text/plain') || draggingNodeId;
        draggingNodeId = null;
        hoveredNodeId = null;
        if (id) moveNodeToSemester(id, s);
      });

      const nodes = nodesBySem.get(s) || [];
      const semCr = semCredits(s);
      const overCap = semCr > MAX_CREDITS_PER_SEM + 1e-6;

      const head = document.createElement('div');
      head.className = 'sem-head' + (overCap ? ' is-over-cap' : '');
      head.style.cursor = 'pointer';
      head.title = `Click to edit Semester ${s}` + (overCap ? ` (over ${MAX_CREDITS_PER_SEM} cr max)` : '');
      head.addEventListener('click', () => {
        activePlanSem = s;
        setPlanPanelOpen(true);
        renderSemesterPlanner();
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        semPlanPanel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      });

      const hTxt = document.createElement('span');
      hTxt.textContent = `Sem ${s}`;
      const crTxt = document.createElement('span');
      crTxt.className = 'cr';
      crTxt.textContent = overCap ? `${semCr} cr!` : `${semCr}/${MAX_CREDITS_PER_SEM} cr`;
      head.append(hTxt, crTxt);
      lane.appendChild(head);

      for (const node of nodes) lane.appendChild(makeNodeCard(node, cr, true));
      stage.appendChild(lane);
    }

    // Mobile list accordion
    accordion.replaceChildren();
    for (let s = 1; s <= 12; s++) {
      const det = document.createElement('details');
      if (s <= 2 || (searchQuery && (nodesBySem.get(s) || []).some(matchesSearch))) det.open = true;
      const nodes = nodesBySem.get(s) || [];
      const semCr = semCredits(s);
      const overCap = semCr > MAX_CREDITS_PER_SEM + 1e-6;
      const sumEl = document.createElement('summary');
      const left = document.createElement('span');
      left.textContent = `Semester ${s}`;
      const right = document.createElement('span');
      right.className = overCap ? 'badge badge-warn' : 'badge';
      right.textContent = overCap ? `${semCr} cr (over 14)` : `${semCr}/${MAX_CREDITS_PER_SEM} cr`;
      sumEl.append(left, right);
      det.appendChild(sumEl);

      const body = document.createElement('div');
      body.className = 'sem-list-body';
      for (const node of nodes) body.appendChild(makeNodeCard(node, cr, false));
      det.appendChild(body);
      accordion.appendChild(det);
    }

    applySpotlightClasses();
    requestAnimationFrame(drawArrows);
  }

  function renderTrailsAndUnverified() {
    const trailGroups = new Map<string, Course[]>();
    for (const c of courses) {
      if (c.category === 'EEE Major Elective' && c.trail) {
        if (!trailGroups.has(c.trail)) trailGroups.set(c.trail, []);
        trailGroups.get(c.trail)!.push(c);
      }
    }
    trailsGrid.replaceChildren();
    for (const [trailName, list] of trailGroups) {
      const card = document.createElement('div');
      card.className = 'card';
      const h = document.createElement('h3');
      h.style.fontSize = '1.02rem';
      h.style.marginBottom = '0.6rem';
      h.textContent = trailName;
      card.appendChild(h);

      const wrap = document.createElement('div');
      wrap.style.display = 'grid';
      wrap.style.gap = '0.45rem';
      for (const c of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'c-node';
        btn.title = 'Click for details · Double-click to mark completed';
        if (completed.has(c.code)) btn.classList.add('is-done');
        const row = document.createElement('div');
        row.className = 'c-code-row';
        const ce = document.createElement('span');
        ce.className = 'c-code';
        ce.textContent = (completed.has(c.code) ? '✓ ' : '') + `${c.code} — ${c.title}`;
        const cr = document.createElement('span');
        cr.className = 'c-cr';
        cr.textContent = `${c.credits} cr`;
        row.append(ce, cr);
        btn.appendChild(row);
        wireCardClicks(
          btn,
          () => openCourseDetail(c, null),
          () => toggleCourseCompleteDirect(c)
        );
        wrap.appendChild(btn);
      }
      card.appendChild(wrap);
      trailsGrid.appendChild(card);
    }

    const unv = courses.filter((c) => c.semester === 'UNVERIFIED');
    unverifiedList.replaceChildren();
    for (const c of unv) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'c-node is-choice';
      if (completed.has(c.code)) btn.classList.add('is-done');
      const top = document.createElement('div');
      top.className = 'c-code-row';
      const code = document.createElement('span');
      code.className = 'c-code';
      code.textContent = (completed.has(c.code) ? '✓ ' : '') + c.code;
      const cr = document.createElement('span');
      cr.className = 'c-cr';
      cr.textContent = typeof c.credits === 'number' ? `${c.credits} cr` : 'UNVERIFIED';
      top.append(code, cr);
      const t = document.createElement('span');
      t.className = 'c-title';
      t.textContent = c.title;
      btn.append(top, t);
      wireCardClicks(
        btn,
        () => openCourseDetail(c, null),
        () => toggleCourseCompleteDirect(c)
      );
      unverifiedList.appendChild(btn);
    }
  }

  function appendMetaRow(parent: HTMLElement, label: string, value: string) {
    const row = document.createElement('div');
    row.className = 'kv-line';
    const l = document.createElement('span');
    l.style.color = 'var(--text-muted)';
    l.textContent = label;
    const v = document.createElement('strong');
    v.style.textAlign = 'right';
    v.textContent = value;
    row.append(l, v);
    parent.appendChild(row);
  }

  function cleanCourseTitle(c: Course): string {
    return /^UNVERIFIED\b/i.test(c.title) ? '' : c.title;
  }

  function appendCourseFlags(_container: HTMLElement, _c: Course) {
    // Discrepancy and UNVERIFIED verbose notices intentionally kept out of the minimal course side panel.
  }

  function formatPrereqShort(c: Course): string {
    const groups = c.prerequisites || [];
    if (!groups.length && !c.creditsRequired) return 'None';
    const parts = groups.map((g) => (g.length > 1 ? `(${g.join(' or ')})` : g[0]));
    if (c.creditsRequired) parts.push(`${c.creditsRequired}+ cr`);
    return parts.join(' & ');
  }

  function appendDrawerQuickActions(container: HTMLElement, nodeId: string | null) {
    if (!nodeId) return;
    const node = nodeById.get(nodeId);
    if (!node || isNodeHidden(node)) return;

    const moveSec = document.createElement('div');
    moveSec.className = 'drawer-section';
    const h = document.createElement('h4');
    h.textContent = 'Semester';
    moveSec.append(h, makeMoveSelect(node, false));
    container.appendChild(moveSec);
  }

  function appendDrawerFooter(container: HTMLElement, nodeId: string | null) {
    const foot = document.createElement('div');
    foot.style.cssText = 'display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem; margin-top:auto; padding-top:0.85rem; border-top:1px solid var(--border);';

    const left = document.createElement('div');
    left.style.cssText = 'display:flex; flex-wrap:wrap; gap:0.45rem;';
    if (nodeId) {
      const stepBtn = document.createElement('button');
      stepBtn.type = 'button';
      stepBtn.className = 'btn btn-primary btn-sm';
      stepBtn.textContent = 'Step-by-Step →';
      stepBtn.addEventListener('click', () => {
        drawer.hidden = true;
        selectedNodeId = null;
        startStepCourse(nodeId, true);
      });
      left.appendChild(stepBtn);

      if (viewMode === 'step') {
        const fullBtn = document.createElement('button');
        fullBtn.type = 'button';
        fullBtn.className = 'btn btn-sm';
        fullBtn.textContent = 'Full Tree';
        fullBtn.addEventListener('click', () => {
          drawer.hidden = true;
          viewMode = 'full';
          forceListView = false;
          selectedNodeId = nodeId;
          renderMap();
        });
        left.appendChild(fullBtn);
      }
    }
    foot.appendChild(left);

    if (reportOutdatedUrl) {
      const a = document.createElement('a');
      a.href = reportOutdatedUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.style.cssText = 'font-size:0.78rem; color:var(--text-muted);';
      a.textContent = 'Report issue';
      foot.appendChild(a);
    }

    if (foot.children.length) container.appendChild(foot);
  }

  function openCourseDetail(c: Course, nodeId: string | null) {
    selectedNodeId = nodeId;
    drawerCode.textContent = c.category + (c.trail ? ` · ${c.trail}` : '');
    const tClean = cleanCourseTitle(c);
    drawerTitle.textContent = tClean ? `${c.code}: ${tClean}` : c.code;
    drawerContent.replaceChildren();

    // Compact stat pills (only show relevant ones)
    const pills = document.createElement('div');
    pills.className = 'chip-row';
    const addPill = (txt: string, cls = 'badge') => {
      const b = document.createElement('span');
      b.className = cls;
      b.textContent = txt;
      pills.appendChild(b);
    };
    addPill(`${c.credits} cr`, 'badge badge-accent');
    if (c.lab === 'yes') addPill('Lab');
    if (c.creditsRequired) addPill(`${c.creditsRequired}+ cr req`);
    if (c.corequisites?.length) addPill(`Coreq: ${c.corequisites.join(', ')}`);
    if (!nodeId && c.semester === null) addPill('Elective');
    drawerContent.appendChild(pills);

    // Completion toggle (enforces prereqs & credit milestones)
    const isDone = completed.has(c.code);
    const reqCheck = getMissingRequirements(c);
    const chkLabel = document.createElement('label');
    chkLabel.className = 'card';
    chkLabel.style.cssText = 'display:flex; align-items:center; gap:0.65rem; padding:0.7rem 0.9rem;' + (!isDone && !reqCheck.ok ? ' opacity:0.7; cursor:not-allowed;' : ' cursor:pointer;');
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = isDone;
    chk.disabled = !isDone && !reqCheck.ok;
    chk.addEventListener('change', () => {
      if (chk.checked) {
        if (!tryMarkCourseComplete(c)) {
          chk.checked = false;
          return;
        }
      } else {
        unmarkCourseWithCascade(c);
      }
      renderMap();
      renderTrailsAndUnverified();
      openCourseDetail(c, nodeId);
    });
    const chkTxt = document.createElement('strong');
    chkTxt.style.fontSize = '0.9rem';
    chkTxt.textContent = !isDone && !reqCheck.ok
      ? `Locked — need ${reqCheck.summary} first`
      : (isDone ? 'Completed' : 'Mark as completed');
    chkLabel.append(chk, chkTxt);
    drawerContent.appendChild(chkLabel);

    // Clean Semester move dropdown
    appendDrawerQuickActions(drawerContent, nodeId);

    // Essential prereqs (red = required before taking) / unlocks (green = opens next)
    const prereqShort = formatPrereqShort(c);
    if (prereqShort !== 'None') {
      const reqBox = document.createElement('div');
      reqBox.className = 'impact-box';
      const lead = document.createElement('strong');
      lead.textContent = 'Requires: ';
      reqBox.append(lead, prereqShort);
      drawerContent.appendChild(reqBox);
    } else {
      const metaBox = document.createElement('div');
      appendMetaRow(metaBox, 'Requires', 'None');
      drawerContent.appendChild(metaBox);
    }

    if (c.aliases?.length) {
      const aliasBox = document.createElement('div');
      appendMetaRow(aliasBox, 'Also listed as', c.aliases.join(', '));
      drawerContent.appendChild(aliasBox);
    }

    if (nodeId) {
      const impactIds = downstreamImpact(nodeId);
      if (impactIds.length > 0) {
        const box = document.createElement('div');
        box.className = 'unlock-box';
        const lead = document.createElement('strong');
        lead.textContent = `Unlocks ${impactIds.length}: `;
        box.append(lead, impactIds.map((id) => nodeById.get(id)?.labelCode || id).join(', '));
        drawerContent.appendChild(box);
      }
    }

    // Discrepancy & UNVERIFIED flags stay strictly inside the drawer (per AGENTS.md)
    appendCourseFlags(drawerContent, c);

    // Footer actions
    appendDrawerFooter(drawerContent, nodeId);

    drawer.hidden = false;
    renderMap();
    openDrawerFocus();
  }

  function openDrawer(node: RenderNode) {
    if (!node.isChoice) {
      openCourseDetail(node.primary, node.id);
      return;
    }
    selectedNodeId = node.id;
    drawerCode.textContent = `Choice Group · ${node.credits} cr (pick 1)`;
    drawerTitle.textContent = node.labelCode;
    drawerContent.replaceChildren();

    appendDrawerQuickActions(drawerContent, node.id);

    for (const m of node.members) {
      const box = document.createElement('div');
      box.className = 'card';
      box.style.cssText = 'display:grid; gap:0.4rem; padding:0.75rem 0.9rem;';

      const isMemberDone = completed.has(m.code);
      const mReq = getMissingRequirements(m);
      const lbl = document.createElement('label');
      lbl.style.cssText = 'display:flex; align-items:center; gap:0.55rem;' + (!isMemberDone && !mReq.ok ? ' opacity:0.65; cursor:not-allowed;' : ' cursor:pointer;');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = isMemberDone;
      chk.disabled = !isMemberDone && !mReq.ok;
      chk.addEventListener('change', () => {
        if (chk.checked) {
          if (!tryMarkCourseComplete(m)) {
            chk.checked = false;
            return;
          }
        } else {
          unmarkCourseWithCascade(m);
        }
        renderMap();
        renderTrailsAndUnverified();
        openDrawer(node);
      });
      const st = document.createElement('strong');
      st.style.fontSize = '0.9rem';
      const mClean = cleanCourseTitle(m);
      st.textContent = mClean ? `${m.code}: ${mClean}` : m.code;
      lbl.append(chk, st);
      box.appendChild(lbl);

      if (!isMemberDone && !mReq.ok) {
        const lockNote = document.createElement('span');
        lockNote.style.cssText = 'font-size:0.78rem; color:var(--warn); font-weight:600;';
        lockNote.textContent = `Locked — need ${mReq.summary} first`;
        box.appendChild(lockNote);
      }

      const prereqTxt = formatPrereqShort(m);
      if (prereqTxt !== 'None' || m.aliases?.length) {
        const meta = document.createElement('span');
        meta.style.cssText = 'font-size:0.78rem; color:var(--text-muted);';
        const bits: string[] = [];
        if (prereqTxt !== 'None') bits.push(`Requires: ${prereqTxt}`);
        if (m.aliases?.length) bits.push(`Also: ${m.aliases.join(', ')}`);
        meta.textContent = bits.join(' · ');
        box.appendChild(meta);
      }

      appendCourseFlags(box, m);
      drawerContent.appendChild(box);
    }

    const impactIds = downstreamImpact(node.id);
    if (impactIds.length) {
      const box = document.createElement('div');
      box.className = 'unlock-box';
      const lead = document.createElement('strong');
      lead.textContent = `Unlocks ${impactIds.length}: `;
      box.append(lead, impactIds.map((id) => nodeById.get(id)?.labelCode || id).join(', '));
      drawerContent.appendChild(box);
    }

    appendDrawerFooter(drawerContent, node.id);

    drawer.hidden = false;
    renderMap();
    openDrawerFocus();
  }

  let lastDrawerTriggerId: string | null = null;
  function openDrawerFocus() {
    if (selectedNodeId) lastDrawerTriggerId = selectedNodeId;
    drawerClose.focus();
  }

  function closeDrawer() {
    const restoreId = lastDrawerTriggerId;
    drawer.hidden = true;
    selectedNodeId = null;
    lastDrawerTriggerId = null;
    renderMap();
    if (restoreId) {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(restoreId)}"], [data-step-node-id="${CSS.escape(restoreId)}"] button`)?.focus();
      });
    }
  }

  drawerClose.addEventListener('click', closeDrawer);
  drawer.addEventListener('click', (e) => { if (e.target === drawer) closeDrawer(); });
  document.addEventListener('keydown', (e) => {
    if (drawer.hidden) return;
    if (e.key === 'Escape') {
      closeDrawer();
      return;
    }
    if (e.key === 'Tab') {
      const focusable = [...drawer.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Open-Credit Semester Planner controls
  function setPlanPanelOpen(open: boolean) {
    semPlanPanel.hidden = !open;
    semPlanToggleBtn.setAttribute('aria-expanded', String(open));
    semPlanToggleBtn.textContent = open ? 'Hide Planner' : 'Plan Semesters';
  }
  semPlanToggleBtn.addEventListener('click', () => setPlanPanelOpen(semPlanPanel.hidden));
  semPlanDoneBtn.addEventListener('click', () => {
    setPlanPanelOpen(false);
    requestAnimationFrame(drawArrows);
  });

  function setEng102Waived(next: boolean) {
    eng102Waived = next;
    let msg = '';
    let tone: 'neutral' | 'ok' | 'warn' = 'neutral';

    if (eng102Waived) {
      delete customSemOf['ENG 102'];
      completed.delete('ENG 102');
      saveEng102Waived();
      recomputeEffectiveSemesters();

      // Auto-place ENG 103 right into Sem 1 (taking ENG 102's 3-cr slot) if Sem 1 has room under 14 cr
      let placedEng103 = false;
      const eng103 = nodeById.get('ENG 103');
      if (eng103 && eng103.semester !== 1 && semCredits(1, eng103.id) + eng103.credits <= MAX_CREDITS_PER_SEM + 1e-6) {
        customSemOf['ENG 103'] = 1;
        placedEng103 = true;
      }

      const pruned = pruneInvalidCompletions();
      saveCompleted();
      savePlan();
      recomputeEffectiveSemesters();

      if (pruned.length) {
        msg = `ENG 102 waived${placedEng103 ? ' · ENG 103 moved to Sem 1' : ''} (unmarked ${pruned.join(', ')} — credit requirement dropped)`;
        tone = 'warn';
      } else if (placedEng103) {
        msg = `ENG 102 waived — ENG 103 moved into Sem 1 (${semCredits(1)}/${MAX_CREDITS_PER_SEM} cr)`;
        tone = 'ok';
      } else {
        msg = `ENG 102 waived — ENG 103 is unlocked (Sem 1 full at ${semCredits(1)}/${MAX_CREDITS_PER_SEM} cr)`;
        tone = 'ok';
      }
    } else {
      delete customSemOf['ENG 102'];
      // If ENG 103 was moved into Sem 1, restore it cleanly to Sem 2
      if (customSemOf['ENG 103'] === 1) delete customSemOf['ENG 103'];
      saveEng102Waived();
      const pruned = pruneInvalidCompletions();
      savePlan();
      recomputeEffectiveSemesters();

      if (pruned.length) {
        msg = `ENG 102 restored to Sem 1 & ENG 103 to Sem 2 (unmarked ${pruned.join(', ')})`;
        tone = 'warn';
      } else {
        msg = 'ENG 102 waiver removed — ENG 102 restored to Sem 1, ENG 103 to Sem 2';
      }
    }

    syncWaiverControls();
    if (!drawer.hidden) { drawer.hidden = true; selectedNodeId = null; }
    showToast(msg, tone);
    renderMap();
    renderTrailsAndUnverified();
  }

  waiveEng102Chk.addEventListener('change', () => setEng102Waived(waiveEng102Chk.checked));
  waiveEng102QuickBtn?.addEventListener('click', () => setEng102Waived(!eng102Waived));

  semPlanResetBtn.addEventListener('click', () => {
    eng102Waived = false;
    saveEng102Waived();
    customSemOf = {};
    if (!drawer.hidden) { drawer.hidden = true; selectedNodeId = null; }
    try {
      localStorage.removeItem(PLAN_STORAGE_KEY);
      localStorage.removeItem(LEGACY_SEM1_KEY);
    } catch { /* ignore */ }
    const pruned = pruneInvalidCompletions();
    if (pruned.length) {
      showToast(`Restored defaults (unmarked ${pruned.join(', ')} — missing prerequisites)`, 'warn');
    } else {
      showToast('Restored official Semester 1–12 defaults');
    }
    renderMap();
    renderTrailsAndUnverified();
  });

  semPlanMarkDoneBtn.addEventListener('click', () => {
    const semNodes = nodesBySem.get(activePlanSem) || [];
    let added = 0;
    let choicePending = 0;
    const skipped: string[] = [];

    // Repeated passes handle credit milestones unlocked within the same semester
    for (let pass = 0; pass < 4; pass++) {
      let progress = false;
      for (const n of semNodes) {
        if (n.isChoice || isNodeCompleted(n)) continue;
        if (tryMarkCourseComplete(n.primary, true)) {
          added++;
          progress = true;
        }
      }
      if (!progress) break;
    }

    for (const n of semNodes) {
      if (n.isChoice) {
        if (!isNodeCompleted(n)) choicePending++;
      } else if (!completed.has(n.primary.code)) {
        const req = getMissingRequirements(n.primary);
        skipped.push(`${n.primary.code} (needs ${req.summary})`);
      }
    }

    renderMap();
    renderTrailsAndUnverified();

    if (skipped.length) {
      showToast(
        `Marked ${added} Sem ${activePlanSem} course(s); skipped locked: ${skipped.slice(0, 2).join(', ')}${skipped.length > 2 ? ` +${skipped.length - 2} more` : ''}`,
        'warn'
      );
    } else if (choicePending > 0) {
      showToast(`✓ Marked ${added} Sem ${activePlanSem} course(s) done — click choice group(s) to pick your option!`, 'ok');
    } else {
      showToast(`✓ Marked ${added} Sem ${activePlanSem} course(s) completed!`, 'ok');
    }
  });

  // Mode toggle buttons
  modeFullBtn.addEventListener('click', () => {
    viewMode = 'full';
    renderMap();
  });
  modeStepBtn.addEventListener('click', () => {
    viewMode = 'step';
    if (!stepFocusId && selectedNodeId) {
      stepFocusId = selectedNodeId;
      stepTrail = [selectedNodeId];
      stepDepth = 1;
    }
    renderMap();
  });
  stepBackFullBtn.addEventListener('click', () => {
    viewMode = 'full';
    forceListView = false;
    selectedNodeId = stepFocusId;
    renderMap();
  });
  stepPrevBtn.addEventListener('click', () => {
    if (stepDepth > 1) {
      stepDepth--;
      lastRevealedDepth = stepDepth;
      renderStepExplorer();
    }
  });
  stepNextBtn.addEventListener('click', () => {
    if (!stepFocusId) return;
    const maxD = computeDownstreamLayers(stepFocusId).length;
    if (stepDepth < maxD) {
      stepDepth++;
      renderStepExplorer();
    }
  });
  stepAllBtn.addEventListener('click', () => {
    if (!stepFocusId) return;
    const maxD = computeDownstreamLayers(stepFocusId).length;
    stepDepth = maxD;
    lastRevealedDepth = 0;
    renderStepExplorer();
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    renderMap();
  });

  filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      filterChips.forEach((c) => c.classList.remove('is-active'));
      chip.classList.add('is-active');
      activeFilter = chip.dataset.filter || 'all';
      if (viewMode === 'step' && activeFilter !== 'all') viewMode = 'full';
      renderMap();
    });
  });

  viewToggleBtn.addEventListener('click', () => {
    forceListView = !forceListView;
    renderMap();
  });

  resetProgressBtn.addEventListener('click', () => {
    completed.clear();
    saveCompleted();
    if (!drawer.hidden) { drawer.hidden = true; selectedNodeId = null; }
    showToast('Cleared all completed courses');
    renderMap();
    renderTrailsAndUnverified();
  });

  function setZoom(z: number) {
    const clamped = Math.min(1.2, Math.max(0.45, Math.round(z * 100) / 100));
    zoomRange.value = String(clamped);
    stage.style.transform = `scale(${clamped})`;
    if (clamped < 1) {
      stage.style.marginBottom = `-${Math.round(stage.scrollHeight * (1 - clamped))}px`;
    } else {
      stage.style.marginBottom = '';
    }
    if (quickFitBtn) quickFitBtn.textContent = clamped < 0.8 ? '100%' : 'Fit';
    requestAnimationFrame(drawArrows);
  }

  zoomRange.addEventListener('input', () => setZoom(parseFloat(zoomRange.value) || 1));

  fitZoomBtn.addEventListener('click', () => {
    if (forceListView || viewMode !== 'full') return;
    const avail = flowchartShell.clientWidth - 36;
    const fullW = stage.scrollWidth;
    if (fullW > 0) setZoom(avail / fullW);
  });
  quickFitBtn?.addEventListener('click', () => {
    if (forceListView || viewMode !== 'full') return;
    const cur = parseFloat(zoomRange.value) || 1;
    if (cur < 0.8) {
      setZoom(1);
      quickFitBtn.textContent = 'Fit';
    } else {
      const avail = flowchartShell.clientWidth - 36;
      const fullW = stage.scrollWidth;
      if (fullW > 0) {
        setZoom(avail / fullW);
        quickFitBtn.textContent = '100%';
      }
    }
  });

  resetZoomBtn.addEventListener('click', () => setZoom(1));

  window.addEventListener('resize', () => {
    if (viewMode === 'step') renderStepExplorer();
    else requestAnimationFrame(drawArrows);
  });

  const themeObserver = new MutationObserver(() => {
    if (viewMode === 'step') renderStepExplorer();
    else requestAnimationFrame(drawArrows);
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Tab switching (Course Map vs CGPA Calculator)
  const tabMap = document.getElementById('tabMap')!;
  const tabCalc = document.getElementById('tabCalc')!;
  const panelMap = document.getElementById('panel-map')!;
  const panelCalc = document.getElementById('panel-calc')!;

  function showTab(which: 'map' | 'calc') {
    const isMap = which === 'map';
    tabMap.classList.toggle('is-active', isMap);
    tabCalc.classList.toggle('is-active', !isMap);
    tabMap.setAttribute('aria-selected', String(isMap));
    tabCalc.setAttribute('aria-selected', String(!isMap));
    panelMap.hidden = !isMap;
    panelCalc.hidden = isMap;
    if (isMap) {
      if (viewMode === 'step') renderStepExplorer();
      else requestAnimationFrame(drawArrows);
    }
  }
  tabMap.addEventListener('click', () => showTab('map'));
  tabCalc.addEventListener('click', () => showTab('calc'));
  [tabMap, tabCalc].forEach((tb, idx, list) => {
    tb.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        const nextIdx = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (idx + 1) % list.length;
        showTab(nextIdx === 0 ? 'map' : 'calc');
        list[nextIdx].focus();
      }
    });
  });
  function syncCourseHash() {
    if (window.location.hash === '#calculator') showTab('calc');
    else showTab('map');
  }
  window.addEventListener('hashchange', syncCourseHash);
  if (window.location.hash === '#calculator') showTab('calc');

  // Export PDF
  document.getElementById('exportPdfBtn')?.addEventListener('click', () => {
    viewMode = 'full';
    forceListView = false;
    showTab('map');
    renderMap();
    window.print();
  });

  // Export PNG (100% client-side Canvas 2D, CSP-safe)
  document.getElementById('exportPngBtn')?.addEventListener('click', () => {
    recomputeEffectiveSemesters();
    const cols = 4;
    const colW = 300;
    const pad = 28;
    const rowGap = 16;
    const boxH = 54;
    const crDone = earnedCredits();

    const rowHeights: number[] = [];
    for (let r = 0; r < 3; r++) {
      let maxItems = 1;
      for (let c = 0; c < cols; c++) {
        maxItems = Math.max(maxItems, (nodesBySem.get(r * 4 + c + 1) || []).length);
      }
      rowHeights.push(44 + maxItems * (boxH + 8) + 12);
    }
    const width = pad * 2 + cols * colW + (cols - 1) * 18;
    const height = 100 + rowHeights.reduce((a, b) => a + b, 0) + rowGap * 2 + pad;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    ctx.fillStyle = isDark ? '#0C0D1F' : '#F6F8FC';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = isDark ? '#F2F6FC' : '#1A1D5C';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('NSU BS-EEE Course Roadmap', pad, 46);
    ctx.fillStyle = isDark ? '#29B0E7' : '#097DB2';
    ctx.font = '600 15px monospace';
    ctx.fillText(`Completed: ${crDone} / 130 cr  ·  nsueee.com`, pad, 74);

    let y = 96;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < cols; c++) {
        const sem = r * 4 + c + 1;
        const x = pad + c * (colW + 18);
        const nodes = nodesBySem.get(sem) || [];
        const semCr = semCredits(sem);

        ctx.fillStyle = isDark ? '#1A1E3E' : '#EEF3FA';
        ctx.fillRect(x, y, colW, 34);
        ctx.fillStyle = isDark ? '#F2F6FC' : '#1A1D5C';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillText(`Semester ${sem}  (${semCr} cr)`, x + 12, y + 22);

        let cy = y + 42;
        for (const n of nodes) {
          const done = isNodeCompleted(n);
          const elig = isNodeEligible(n, crDone);
          ctx.fillStyle = done
            ? (isDark ? '#113A2F' : '#E6F6EF')
            : elig
              ? (isDark ? '#132C45' : '#E7F4FA')
              : (isDark ? '#131630' : '#FFFFFF');
          ctx.strokeStyle = done
            ? '#0D7A52'
            : elig
              ? (isDark ? '#29B0E7' : '#097DB2')
              : (isDark ? '#262D56' : '#D4DEEC');
          ctx.lineWidth = 1.5;
          ctx.fillRect(x, cy, colW, boxH);
          ctx.strokeRect(x, cy, colW, boxH);

          ctx.fillStyle = isDark ? '#F2F6FC' : '#1A1D5C';
          ctx.font = 'bold 13px monospace';
          ctx.fillText((done ? '✓ ' : '') + n.labelCode, x + 10, cy + 21, colW - 68);
          ctx.fillStyle = isDark ? '#9AA6C4' : '#52607E';
          ctx.font = '12px monospace';
          ctx.fillText(`${n.credits} cr`, x + colW - 48, cy + 21, 42);
          ctx.font = '12px system-ui, sans-serif';
          const shortTitle = n.labelTitle.length > 36 ? n.labelTitle.slice(0, 35) + '…' : n.labelTitle;
          ctx.fillText(shortTitle, x + 10, cy + 41, colW - 20);
          cy += boxH + 8;
        }
      }
      y += rowHeights[r] + rowGap;
    }

    const link = document.createElement('a');
    link.download = 'nsueee-roadmap.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  const healedOnLoad = pruneInvalidCompletions();
  renderMap();
  renderTrailsAndUnverified();
  if (healedOnLoad.length) {
    showToast(`Cleaned up ${healedOnLoad.length} saved course(s) missing prerequisites: ${healedOnLoad.slice(0, 4).join(', ')}`, 'warn');
  }
}
