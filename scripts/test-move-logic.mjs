import fs from 'node:fs';
import assert from 'node:assert/strict';
import { planMoveToSemester, getLinkedIds } from '../src/utils/course-mover.ts';

const courses = JSON.parse(fs.readFileSync('src/data/courses.json', 'utf8'));

function buildGraph() {
  const byCode = new Map();
  const aliasToCode = new Map();
  for (const c of courses) {
    byCode.set(c.code, c);
    for (const a of c.aliases || []) aliasToCode.set(a, c.code);
  }
  const canon = (code) => aliasToCode.get(code) || code;

  const semCourses = courses.filter((c) => typeof c.semester === 'number' && c.semester >= 1 && c.semester <= 12);
  const grouped = new Map();
  const nodeList = [];
  const nodeById = new Map();
  const codeToNodeId = new Map();

  let idx = 0;
  for (const c of semCourses) {
    if (c.choiceGroup) {
      if (grouped.has(c.choiceGroup)) {
        const g = grouped.get(c.choiceGroup);
        g.members.push(c);
        g.labelCode = g.members.map((m) => m.code).join(' / ');
        codeToNodeId.set(c.code, g.id);
        continue;
      }
      const id = `GROUP:${c.choiceGroup}`;
      const node = {
        id,
        baseSemester: c.semester,
        credits: c.choiceGroupCreditsCountedOnce ?? (typeof c.credits === 'number' ? c.credits : 3),
        labelCode: c.code,
        labelTitle: c.title,
        categoryKey: 'ged',
        prereqs: c.prerequisites || [],
        creditsRequired: typeof c.creditsRequired === 'number' ? c.creditsRequired : null,
        corequisites: c.corequisites || [],
        members: [c],
        orderIndex: idx++
      };
      grouped.set(c.choiceGroup, node);
      nodeList.push(node);
      nodeById.set(id, node);
      codeToNodeId.set(c.code, id);
    } else {
      const cat = (c.category || '').toLowerCase();
      const categoryKey = cat.includes('elective') ? 'elective' : cat.includes('capstone') ? 'capstone' : 'core';
      const node = {
        id: c.code,
        baseSemester: c.semester,
        credits: typeof c.credits === 'number' ? c.credits : 0,
        labelCode: c.code,
        labelTitle: c.title,
        categoryKey,
        prereqs: c.prerequisites || [],
        creditsRequired: typeof c.creditsRequired === 'number' ? c.creditsRequired : null,
        corequisites: c.corequisites || [],
        members: [c],
        orderIndex: idx++
      };
      nodeList.push(node);
      nodeById.set(c.code, node);
      codeToNodeId.set(c.code, c.code);
    }
  }

  const currentSem = new Map();
  for (const n of nodeList) currentSem.set(n.id, n.baseSemester);

  return { nodeList, nodeById, codeToNodeId, canon, currentSem };
}

function assertInvariants(label, graph, simSem, hiddenIds = new Set()) {
  const { nodeList, codeToNodeId, canon, nodeById } = graph;
  const visible = nodeList.filter((n) => !hiddenIds.has(n.id));

  // 1. No missing or duplicated courses
  assert.equal(simSem.size, visible.length, `${label}: expected ${visible.length} scheduled nodes, got ${simSem.size}`);
  const seen = new Set();
  for (const n of visible) {
    assert.ok(!seen.has(n.id), `${label}: duplicate node ${n.id}`);
    seen.add(n.id);
    const s = simSem.get(n.id);
    assert.ok(Number.isInteger(s) && s >= 1, `${label}: invalid semester ${s} for ${n.id}`);
  }

  // 2. Prerequisites strictly earlier (parent.sem < child.sem)
  for (const n of visible) {
    const s = simSem.get(n.id);
    for (const grp of n.prereqs) {
      const ok = grp.some((req) => {
        const pid = codeToNodeId.get(canon(req));
        if (!pid || hiddenIds.has(pid)) return true;
        return simSem.get(pid) < s;
      });
      assert.ok(ok, `${label}: prereq violation for ${n.labelCode} (Sem ${s}), needs one of ${grp.join(' / ')}`);
    }
  }

  // 3. Semester credits <= 14
  const semTotals = new Map();
  for (const n of visible) {
    const s = simSem.get(n.id);
    semTotals.set(s, Math.round(((semTotals.get(s) || 0) + n.credits) * 10) / 10);
  }
  for (const [s, cr] of semTotals) {
    assert.ok(cr <= 14.0001, `${label}: Sem ${s} exceeds 14 credits (${cr} cr)`);
  }

  // 4. Credit milestones (60+/80+/100+ cr)
  for (const n of visible) {
    if (!n.creditsRequired) continue;
    const s = simSem.get(n.id);
    let prior = 0;
    for (const [sem, cr] of semTotals) {
      if (sem < s) prior += cr;
    }
    prior = Math.round(prior * 10) / 10;
    assert.ok(prior >= n.creditsRequired, `${label}: ${n.labelCode} in Sem ${s} needs ${n.creditsRequired}+ cr, has ${prior}`);
  }

  // 5. Real co-requisites stay together
  for (const n of visible) {
    for (const crq of n.corequisites || []) {
      const pid = codeToNodeId.get(canon(crq));
      if (!pid || hiddenIds.has(pid)) continue;
      assert.equal(simSem.get(n.id), simSem.get(pid), `${label}: coreq ${n.labelCode} & ${crq} split across semesters`);
    }
  }

  return semTotals;
}

function summarize(name, res) {
  const mv = res.moves.map((m) => `${m.labelCode}: S${m.fromSem}→S${m.toSem} (${m.reason})`).join(', ');
  const cr = res.changedSemesters.map((d) => `S${d.sem}: ${d.oldCr}→${d.newCr}cr${d.isNew ? ' [NEW]' : ''}`).join(' | ');
  console.log(`\nPASS: ${name}`);
  console.log(`  Moves (${res.moves.length}): ${mv}`);
  console.log(`  Credits: ${cr}`);
  if (res.newSems.length) console.log(`  New semesters: ${res.newSems.join(', ')}`);
}

// Test 1: Moving EEE 141 from Sem 1 -> Sem 2
{
  const g = buildGraph();
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 141'],
    targetSem: 2
  });
  assert.equal(res.simSem.get('EEE 141'), 2, 'EEE 141 must land in Sem 2');
  assert.equal(res.simSem.get('EEE 141L'), 2, 'EEE 141L must move with EEE 141 to Sem 2');
  assert.equal(res.simSem.get('EEE 241'), 3, 'EEE 241 must shift to Sem 3');
  assert.equal(res.simSem.get('EEE 241L'), 3, 'EEE 241L must shift with EEE 241 to Sem 3');
  assert.equal(res.unresolvedOverCap.length, 0, 'No unresolved over-cap semesters');
  assertInvariants('Test 1 (EEE 141 S1->S2)', g, res.simSem);
  summarize('Test 1: Move EEE 141 (Sem 1 → Sem 2)', res);
}

// Test 2: Course with no dependents (EEE 154, formerly CEE 110, Sem 1 -> Sem 2)
{
  const g = buildGraph();
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 154'],
    targetSem: 2
  });
  assert.equal(res.simSem.get('EEE 154'), 2, 'EEE 154 must land in Sem 2');
  assert.equal(res.moves.length, 1, 'Only EEE 154 should move (13 + 1 = 14 cr)');
  assertInvariants('Test 2 (EEE 154 S1->S2)', g, res.simSem);
  summarize('Test 2: Move EEE 154 (no dependents, Sem 1 → Sem 2)', res);
}

// Test 3: Moving a lab (EEE 141L Sem 1 -> Sem 2, and CSE 115L Sem 3 -> Sem 4)
{
  const g = buildGraph();
  const resA = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 141L'],
    targetSem: 2
  });
  assert.equal(resA.simSem.get('EEE 141L'), 2, 'EEE 141L must land in Sem 2');
  assert.equal(resA.simSem.get('EEE 141'), 2, 'EEE 141 must stay paired with EEE 141L in Sem 2');
  assertInvariants('Test 3a (EEE 141L S1->S2)', g, resA.simSem);
  summarize('Test 3a: Move lab EEE 141L (Sem 1 → Sem 2)', resA);

  const resB = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['CSE 115L'],
    targetSem: 4
  });
  assert.equal(resB.simSem.get('CSE 115L'), 4, 'CSE 115L must land in Sem 4');
  assert.equal(resB.simSem.get('CSE 115'), 4, 'CSE 115 must stay paired with CSE 115L in Sem 4');
  assertInvariants('Test 3b (CSE 115L S3->S4)', g, resB.simSem);
  summarize('Test 3b: Move lab CSE 115L (Sem 3 → Sem 4)', resB);
}

// Test 4: Completed course rules
// 4a: Moving EEE 141 when ENG 103, MAT 120, MAT 125 are completed -> NEVER moves completed courses!
// 4b: Moving a selected completed course (after unmarking it for the move) works cleanly!
{
  const g = buildGraph();
  const completedSet = new Set(['ENG 103', 'MAT 120', 'MAT 125', 'ENG 111']);
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: completedSet,
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 141'],
    targetSem: 2
  });
  for (const cid of completedSet) {
    assert.equal(res.simSem.get(cid), g.currentSem.get(cid), `Completed course ${cid} must NEVER be moved`);
  }
  assert.equal(res.simSem.get('EEE 141'), 2);
  assertInvariants('Test 4a (Completed protected during ripple)', g, res.simSem);
  summarize('Test 4a: Protected completed courses during EEE 141 move', res);

  // 4b: Selected completed course (caller unmarks it before applying)
  const completed2 = new Set(['ENG 102', 'EEE 154']);
  const activeCompleted = new Set([...completed2].filter((id) => id !== 'EEE 154'));
  const resB = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: activeCompleted,
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 154'],
    targetSem: 2
  });
  assert.equal(resB.simSem.get('ENG 102'), 1, 'Other completed course ENG 102 stays in Sem 1');
  assert.equal(resB.simSem.get('EEE 154'), 2, 'Selected EEE 154 moves to Sem 2');
  assertInvariants('Test 4b (Selected completed course moved)', g, resB.simSem);
  summarize('Test 4b: Move selected completed course EEE 154 (Sem 1 → Sem 2)', resB);
}

// Test 5: Moving a course in the last semester (EEE 499B Sem 12 -> Sem 13)
{
  const g = buildGraph();
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 499B'],
    targetSem: 13
  });
  assert.equal(res.simSem.get('EEE 499B'), 13, 'EEE 499B must land in new Sem 13');
  assert.deepEqual(res.newSems, [13], 'Must report Sem 13 as newly created');
  assert.equal(res.moves.length, 1, 'Only EEE 499B should move');
  assertInvariants('Test 5 (EEE 499B S12->S13)', g, res.simSem);
  summarize('Test 5: Move EEE 499B (last sem, Sem 12 → Sem 13)', res);
}

// Test 6: Multi-semester forward jumps (EEE 141 S1 -> S5 and S1 -> S12)
for (const target of [5, 12]) {
  const g = buildGraph();
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['EEE 141'],
    targetSem: target
  });
  assert.equal(res.simSem.get('EEE 141'), target, `EEE 141 must land in Sem ${target}`);
  assert.equal(res.simSem.get('EEE 141L'), target, `EEE 141L must stay with EEE 141 in Sem ${target}`);
  assert.equal(res.unresolvedOverCap.length, 0, `No unresolved over-cap for S1->S${target}`);
  assertInvariants(`Test 6 (EEE 141 S1->S${target})`, g, res.simSem);
  summarize(`Test 6: Multi-semester jump EEE 141 (Sem 1 → Sem ${target})`, res);
}

// Test 7: Moving a completed course whose downstream dependent is also completed
{
  const g = buildGraph();
  // Caller unmarks transitive completed dependents (MAT 116 + MAT 120) before planning
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: g.currentSem,
    hiddenIds: new Set(),
    completedIds: new Set(['ENG 102']),
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['MAT 116'],
    targetSem: 2
  });
  assert.equal(res.simSem.get('MAT 116'), 2, 'MAT 116 must land in Sem 2');
  assert.ok(res.simSem.get('MAT 120') > 2, 'MAT 120 must shift strictly after MAT 116');
  assert.equal(res.simSem.get('ENG 102'), 1, 'Unrelated completed ENG 102 must stay in Sem 1');
  assertInvariants('Test 7 (Completed cascade MAT 116 S1->S2)', g, res.simSem);
  summarize('Test 7: Completed MAT 116 with completed dependent MAT 120', res);
}

// Test 8: Replace unresolvedOverCap detection when Sem 8 is locked by completed courses
{
  const g = buildGraph();
  const baseSim = new Map(g.currentSem);
  baseSim.set('BIO 103', 7);
  const completedSet = new Set(['EEE 342', 'EEE 342L', 'EEE 363', 'EEE 363L', 'GROUP:POL_101_OR_POL_104']);
  const res = planMoveToSemester({
    nodes: g.nodeList,
    currentSem: baseSim,
    hiddenIds: new Set(),
    completedIds: completedSet,
    codeToNodeId: g.codeToNodeId,
    canonicalizeCode: g.canon,
    selectedIds: ['CHE 101'],
    targetSem: 8,
    extraPinnedIds: new Set(['BIO 103'])
  });
  assert.ok(res.unresolvedOverCap.includes(8), 'Must report Sem 8 as unresolvedOverCap when all remaining courses are completed');
  console.log(`\nPASS: Test 8: unresolvedOverCap detected honestly (${res.unresolvedOverCap.join(', ')})`);
}

console.log('\nALL AUTOMATED MOVE LOGIC TESTS PASSED!');
