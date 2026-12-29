export interface MovableNode {
  id: string;
  baseSemester: number;
  credits: number;
  labelCode: string;
  labelTitle: string;
  categoryKey: string;
  prereqs: string[][];
  creditsRequired: number | null;
  corequisites: string[];
  orderIndex: number;
}

export interface MoveEntry {
  nodeId: string;
  labelCode: string;
  title: string;
  fromSem: number;
  toSem: number;
  reason: 'requested' | 'linked' | 'dependent' | 'capacity' | 'milestone' | 'replaced-in';
}

export interface SemCreditDelta {
  sem: number;
  oldCr: number;
  newCr: number;
  isNew: boolean;
}

export interface MovePlanResult {
  simSem: Map<string, number>;
  moves: MoveEntry[];
  changedSemesters: SemCreditDelta[];
  newSems: number[];
  unresolvedOverCap: number[];
}

export interface MovePlanInput {
  nodes: MovableNode[];
  currentSem: Map<string, number>;
  hiddenIds: Set<string>;
  completedIds: Set<string>;
  codeToNodeId: Map<string, string>;
  canonicalizeCode: (code: string) => string;
  selectedIds: string[];
  targetSem: number;
  maxCredits?: number;
  eng102Waived?: boolean;
  extraPinnedIds?: Set<string>;
  prevMaxSem?: number;
  /** Optional map of nodeId -> current vertical order index within its column (higher = lower in column) */
  columnOrder?: Map<string, number>;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function getLinkedIds(
  nodeId: string,
  nodeById: Map<string, MovableNode>,
  codeToNodeId: Map<string, string>,
  canonicalizeCode: (code: string) => string
): string[] {
  const ids = new Set<string>([nodeId]);
  if (nodeId.endsWith('L') && nodeById.has(nodeId.slice(0, -1))) {
    ids.add(nodeId.slice(0, -1));
  }
  if (nodeById.has(`${nodeId}L`)) {
    ids.add(`${nodeId}L`);
  }
  const n = nodeById.get(nodeId);
  if (n?.corequisites?.length) {
    for (const crq of n.corequisites) {
      const cid = codeToNodeId.get(canonicalizeCode(crq));
      if (cid && nodeById.has(cid)) ids.add(cid);
    }
  }
  // Also catch reverse explicit corequisite references (e.g., lab -> theory)
  if (n) {
    for (const other of nodeById.values()) {
      if (other.id === nodeId || !other.corequisites?.length) continue;
      if (other.corequisites.some((crq) => codeToNodeId.get(canonicalizeCode(crq)) === nodeId)) {
        ids.add(other.id);
      }
    }
  }
  return [...ids];
}

/**
 * Exact semester-by-semester forward ripple move planner:
 * 1. Move selected course (+ its linked lab/co-req) from Sem N to targetSem (usually Sem N+1).
 * 2. Check semesters one by one starting at targetSem.
 * 3. Move prerequisite/credit-milestone violations forward just enough (never pulling earlier, never moving completed).
 * 4. If a semester exceeds 14 cr, evict the non-pinned, non-completed bundle with the shortest
 *    downstream dependent chain (tie-break: lowest in the column) to the next semester.
 * 5. Repeat until every semester is valid; create a new trailing semester only when needed.
 */
export function planMoveToSemester(input: MovePlanInput): MovePlanResult {
  const maxCredits = input.maxCredits ?? 14;
  const eng102Waived = input.eng102Waived ?? false;
  const nodeById = new Map<string, MovableNode>();
  for (const n of input.nodes) nodeById.set(n.id, n);

  const visibleNodes = input.nodes.filter((n) => !input.hiddenIds.has(n.id));
  const sim = new Map<string, number>();
  const orig = new Map<string, number>();
  for (const n of visibleNodes) {
    const s = input.currentSem.get(n.id) ?? n.baseSemester;
    sim.set(n.id, s);
    orig.set(n.id, s);
  }

  let initialMax = input.prevMaxSem ?? 12;
  for (const s of orig.values()) {
    if (s > initialMax) initialMax = s;
  }

  // Build parent/child adjacency for chain-length calculation (visible nodes only)
  const parentsOf = new Map<string, Set<string>>();
  const childrenOf = new Map<string, Set<string>>();
  for (const n of visibleNodes) {
    parentsOf.set(n.id, new Set());
    childrenOf.set(n.id, new Set());
  }
  for (const n of visibleNodes) {
    for (const grp of n.prereqs) {
      for (const req of grp) {
        const pid = input.codeToNodeId.get(input.canonicalizeCode(req));
        if (pid && pid !== n.id && !input.hiddenIds.has(pid) && nodeById.has(pid)) {
          parentsOf.get(n.id)!.add(pid);
          childrenOf.get(pid)!.add(n.id);
        }
      }
    }
  }

  // Longest chain of downstream courses depending on a node (0 = no dependents)
  const chainMemo = new Map<string, number>();
  const nodeChainLen = (id: string, visiting = new Set<string>()): number => {
    if (chainMemo.has(id)) return chainMemo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let maxChild = 0;
    for (const cid of childrenOf.get(id) || []) {
      maxChild = Math.max(maxChild, 1 + nodeChainLen(cid, visiting));
    }
    visiting.delete(id);
    chainMemo.set(id, maxChild);
    return maxChild;
  };

  // Determine the selected bundle (node + linked lab/co-requisites in same semester)
  const reasonMap = new Map<string, MoveEntry['reason']>();
  const selectedSet = new Set<string>();
  const pinnedIds = new Set<string>(input.extraPinnedIds ? [...input.extraPinnedIds] : []);

  for (const rawId of input.selectedIds) {
    const n = nodeById.get(rawId);
    if (!n || input.hiddenIds.has(rawId)) continue;
    const baseSem = orig.get(rawId) || 0;
    selectedSet.add(rawId);
    pinnedIds.add(rawId);
    if (!reasonMap.has(rawId)) reasonMap.set(rawId, 'requested');

    for (const pid of getLinkedIds(rawId, nodeById, input.codeToNodeId, input.canonicalizeCode)) {
      if (pid === rawId || input.hiddenIds.has(pid) || selectedSet.has(pid)) continue;
      if (input.extraPinnedIds?.has(pid)) continue;
      if (orig.get(pid) === baseSem) {
        selectedSet.add(pid);
        pinnedIds.add(pid);
        reasonMap.set(pid, 'linked');
      }
    }
  }

  // Step 1: Move selected bundle directly to targetSem (never moved back out during eviction)
  const startSem = Math.max(1, input.targetSem);
  let earliestChangedSem = startSem;
  for (const id of selectedSet) {
    const prev = orig.get(id) || startSem;
    if (prev < earliestChangedSem) earliestChangedSem = prev;
    sim.set(id, startSem);
  }

  const getSemCredits = (sem: number): number => {
    let total = 0;
    for (const n of visibleNodes) {
      if (sim.get(n.id) === sem) total += n.credits;
    }
    return round1(total);
  };

  const getPriorCredits = (sem: number): number => {
    let total = 0;
    for (const n of visibleNodes) {
      const s = sim.get(n.id) || 0;
      if (s >= 1 && s < sem) total += n.credits;
    }
    if (eng102Waived && sem > 1 && input.hiddenIds.has('ENG 102')) {
      total += nodeById.get('ENG 102')?.credits ?? 3;
    }
    return round1(total);
  };

  const getColumnPos = (n: MovableNode): number => {
    if (input.columnOrder?.has(n.id)) return input.columnOrder.get(n.id)!;
    return n.baseSemester * 1000 + n.orderIndex;
  };

  const getMovableBundleInSem = (nodeId: string, sem: number): string[] => {
    const out = new Set<string>([nodeId]);
    for (const pid of getLinkedIds(nodeId, nodeById, input.codeToNodeId, input.canonicalizeCode)) {
      if (input.hiddenIds.has(pid) || pinnedIds.has(pid) || input.completedIds.has(pid)) continue;
      if (sim.get(pid) === sem) out.add(pid);
    }
    return [...out];
  };

  // Compute earliest semester required by a node's prerequisites (0 if already satisfied before `sem`)
  const requiredSemFromPrereqs = (n: MovableNode, curSem: number): number => {
    let minNeeded = curSem;
    for (const grp of n.prereqs) {
      // OR group: satisfied if any option is waived, non-mapped/completed, or strictly < curSem
      let bestParentSem = Infinity;
      let satisfied = false;
      for (const req of grp) {
        const key = input.canonicalizeCode(req);
        if (eng102Waived && key === 'ENG 102') { satisfied = true; break; }
        const pid = input.codeToNodeId.get(key);
        if (!pid) { satisfied = true; break; }
        if (input.hiddenIds.has(pid)) { satisfied = true; break; }
        const ps = sim.get(pid);
        if (typeof ps !== 'number' || ps < 1) { satisfied = true; break; }
        if (ps < curSem) { satisfied = true; break; }
        if (ps + 1 < bestParentSem) bestParentSem = ps + 1;
      }
      if (!satisfied && Number.isFinite(bestParentSem) && bestParentSem > minNeeded) {
        minNeeded = bestParentSem;
      }
    }
    return minNeeded;
  };

  const unresolvedOverCap: number[] = [];

  // Step 2: Check semesters one by one starting after the earliest moved-from semester
  // so multi-semester jumps (e.g. Sem 1 -> Sem 5 or Sem 12) never skip intermediate prereqs/milestones.
  let s = Math.min(startSem, earliestChangedSem + 1);
  let safetyCounter = 0;
  while (safetyCounter < 60) {
    safetyCounter++;
    let highestSem = initialMax;
    for (const val of sim.values()) {
      if (val > highestSem) highestSem = val;
    }
    if (s > highestSem) break;

    let innerGuard = 0;
    while (innerGuard < 80) {
      innerGuard++;
      const inSem = visibleNodes.filter((n) => sim.get(n.id) === s);
      if (inSem.length === 0) break;

      // Step 3a: Prerequisite violations in semester s
      let movedSomething = false;
      for (const n of inSem) {
        if (pinnedIds.has(n.id) || input.completedIds.has(n.id)) continue;
        const need = requiredSemFromPrereqs(n, s);
        if (need > s) {
          const bundle = getMovableBundleInSem(n.id, s);
          for (const bid of bundle) {
            sim.set(bid, need);
            reasonMap.set(bid, bid === n.id ? 'dependent' : 'linked');
          }
          movedSomething = true;
          break;
        }
      }
      if (movedSomething) continue;

      // Step 3b: Credit milestone violations in semester s (e.g., 60+/80+/100+ cr)
      const priorCr = getPriorCredits(s);
      for (const n of inSem) {
        if (pinnedIds.has(n.id) || input.completedIds.has(n.id)) continue;
        if (n.creditsRequired && priorCr < n.creditsRequired) {
          const bundle = getMovableBundleInSem(n.id, s);
          for (const bid of bundle) {
            sim.set(bid, s + 1);
            reasonMap.set(bid, bid === n.id ? 'milestone' : 'linked');
          }
          movedSomething = true;
          break;
        }
      }
      if (movedSomething) continue;

      // Step 4: Credit cap check (> 14 cr) in semester s
      const curCr = getSemCredits(s);
      if (curCr > maxCredits + 1e-6) {
        // Build unique evictable bundles (non-pinned, non-completed)
        const seen = new Set<string>();
        const bundles: Array<{ ids: string[]; chainLen: number; maxColPos: number; isEmptyCredit: boolean }> = [];
        for (const n of inSem) {
          if (pinnedIds.has(n.id) || input.completedIds.has(n.id)) continue;
          const bIds = getMovableBundleInSem(n.id, s);
          // Skip if any linked member in this bundle is pinned or completed (cannot split real co-req)
          const rawLinks = getLinkedIds(n.id, nodeById, input.codeToNodeId, input.canonicalizeCode)
            .filter((pid) => !input.hiddenIds.has(pid) && sim.get(pid) === s);
          if (rawLinks.some((pid) => pinnedIds.has(pid) || input.completedIds.has(pid))) continue;

          const key = [...bIds].sort().join('+');
          if (seen.has(key)) continue;
          seen.add(key);

          const bNodes = bIds.map((id) => nodeById.get(id)!);
          const bCr = round1(bNodes.reduce((acc, x) => acc + x.credits, 0));
          const maxChain = Math.max(...bIds.map((id) => nodeChainLen(id)));
          const maxPos = Math.max(...bNodes.map(getColumnPos));
          bundles.push({ ids: bIds, chainLen: maxChain, maxColPos: maxPos, isEmptyCredit: bCr <= 0 });
        }

        // Prefer bundles with positive credits so a 0-credit standalone course isn't evicted pointlessly
        const pool = bundles.some((b) => !b.isEmptyCredit) ? bundles.filter((b) => !b.isEmptyCredit) : bundles;
        if (pool.length === 0) {
          unresolvedOverCap.push(s);
          break;
        }

        // Shortest dependent chain first; on tie, lowest in the column (largest colPos)
        pool.sort((a, b) => a.chainLen - b.chainLen || b.maxColPos - a.maxColPos);
        const pick = pool[0];
        for (const bid of pick.ids) {
          sim.set(bid, s + 1);
          reasonMap.set(bid, bid === pick.ids[0] ? 'capacity' : 'linked');
        }
        continue;
      }

      // Semester s is completely valid!
      break;
    }

    s++;
  }

  // Build final move diff list (never delete or duplicate)
  const moves: MoveEntry[] = [];
  const newSemSet = new Set<number>();
  let finalMax = initialMax;
  for (const val of sim.values()) {
    if (val > finalMax) finalMax = val;
  }

  for (const n of visibleNodes) {
    const from = orig.get(n.id) || 0;
    const to = sim.get(n.id) || 0;
    if (from !== to) {
      if (to > initialMax) newSemSet.add(to);
      moves.push({
        nodeId: n.id,
        labelCode: n.labelCode,
        title: n.labelTitle,
        fromSem: from,
        toSem: to,
        reason: reasonMap.get(n.id) || 'dependent'
      });
    }
  }

  moves.sort((a, b) => {
    const aReq = a.reason === 'requested' || a.reason === 'replaced-in' ? 0 : 1;
    const bReq = b.reason === 'requested' || b.reason === 'replaced-in' ? 0 : 1;
    if (aReq !== bReq) return aReq - bReq;
    return a.toSem - b.toSem || a.fromSem - b.fromSem || a.labelCode.localeCompare(b.labelCode);
  });

  // Semester credit deltas (old -> new for every affected semester)
  const touchedSems = new Set<number>();
  for (const m of moves) {
    if (m.fromSem >= 1) touchedSems.add(m.fromSem);
    if (m.toSem >= 1) touchedSems.add(m.toSem);
  }
  const changedSemesters: SemCreditDelta[] = [];
  for (const sem of [...touchedSems].sort((a, b) => a - b)) {
    let oldCr = 0;
    let newCr = 0;
    for (const n of visibleNodes) {
      if (orig.get(n.id) === sem) oldCr += n.credits;
      if (sim.get(n.id) === sem) newCr += n.credits;
    }
    changedSemesters.push({
      sem,
      oldCr: round1(oldCr),
      newCr: round1(newCr),
      isNew: sem > initialMax
    });
  }

  return {
    simSem: sim,
    moves,
    changedSemesters,
    newSems: [...newSemSet].sort((a, b) => a - b),
    unresolvedOverCap
  };
}
