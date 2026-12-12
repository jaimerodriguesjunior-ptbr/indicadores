import {
  Assignment,
  City,
  Group,
  Post,
  Proximity,
  Qualification,
  Shift,
  Volunteer,
} from "./types";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface SlotRef {
  shift_id: string;
  post_id: string;
}

export interface SwapCandidate {
  assignmentId: string;
  shift: Shift;
  group: Group;
  post: Post;
  volunteer: Volunteer;
  compatibilityNote: string;
}

export interface FreeCandidate {
  volunteer: Volunteer;
  shiftCount: number;
  proximity: Proximity;
  warnings: string[];
}

const QUAL_RANK: Record<Qualification, number> = {
  A: 0,
  SM: 1,
  PE: 2,
};

const PROXIMITY_RANK: Record<Proximity, number> = {
  local: 0,
  media: 1,
  distante: 2,
};

export function getVolunteerProximity(
  volunteer: Volunteer,
  cityMap: Map<string, City>,
  cityNameMap: Map<string, City>
): Proximity {
  if (volunteer.city_id) {
    const c = cityMap.get(volunteer.city_id);
    if (c) return c.proximity;
  }
  const byName = cityNameMap.get(volunteer.city_name.trim().toLowerCase());
  if (byName) return byName.proximity;
  return "media";
}

export function isAvailableInShift(
  volunteer: Volunteer,
  shift: Shift,
  sortedShifts: Shift[]
): boolean {
  if (volunteer.availability === "todos") return true;
  const idx = sortedShifts.findIndex((s) => s.id === shift.id);
  const nameLower = shift.name.toLowerCase();

  if (volunteer.availability === "manha") {
    return shift.is_early_morning || idx === 0 || nameLower.includes("matut");
  }
  if (volunteer.availability === "almoco_tarde") {
    return !shift.is_early_morning && idx !== 0 && !nameLower.includes("matut");
  }
  if (volunteer.availability === "tarde") {
    return (
      idx === sortedShifts.length - 1 ||
      nameLower.includes("vesp") ||
      nameLower.includes("tarde")
    );
  }
  return true;
}

export function areShiftsAdjacent(
  shiftAId: string,
  shiftBId: string,
  sortedShifts: Shift[]
): boolean {
  const idxA = sortedShifts.findIndex((s) => s.id === shiftAId);
  const idxB = sortedShifts.findIndex((s) => s.id === shiftBId);
  if (idxA === -1 || idxB === -1) return false;
  return Math.abs(idxA - idxB) === 1;
}

export function validateVolunteerForSlot(
  volunteer: Volunteer,
  post: Post,
  shift: Shift,
  allAssignments: Assignment[],
  sortedShifts: Shift[],
  ignoreAssignmentKeys?: Set<string>
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (post.is_captain && !volunteer.can_be_captain) {
    errors.push(`${volunteer.name} não está habilitado como capitão.`);
  }

  if (!isAvailableInShift(volunteer, shift, sortedShifts)) {
    errors.push(`${volunteer.name} tem restrição de horário (${volunteer.availability}).`);
  }

  const existingForVol = allAssignments.filter((a) => {
    if (a.volunteer_id !== volunteer.id) return false;
    const key = `${a.shift_id}:${a.post_id}`;
    if (ignoreAssignmentKeys?.has(key)) return false;
    return true;
  });

  if (existingForVol.some((a) => a.shift_id === shift.id)) {
    errors.push(`${volunteer.name} já está escalado em outro posto neste turno.`);
  }

  if (existingForVol.length >= 2) {
    warnings.push(`${volunteer.name} ficaria com ${existingForVol.length + 1} turnos no dia.`);
  } else if (
    existingForVol.some((a) => areShiftsAdjacent(a.shift_id, shift.id, sortedShifts))
  ) {
    warnings.push(`${volunteer.name} faria dois turnos seguidos sem descanso.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function autoAssignSchedule(params: {
  shifts: Shift[];
  groups: Group[];
  posts: Post[];
  volunteers: Volunteer[];
  cities: City[];
  existingAssignments: Assignment[];
}): {
  assignments: Array<{
    shift_id: string;
    post_id: string;
    volunteer_id: string | null;
    is_locked: boolean;
  }>;
  filledCount: number;
  totalSlots: number;
  warnings: string[];
} {
  const { shifts, groups, posts, volunteers, cities, existingAssignments } = params;
  const sortedShifts = [...shifts].sort((a, b) => a.sort_order - b.sort_order);
  const sortedGroups = [...groups].sort((a, b) => a.sort_order - b.sort_order);

  const cityMap = new Map(cities.map((c) => [c.id, c]));
  const cityNameMap = new Map(cities.map((c) => [c.name.trim().toLowerCase(), c]));
  const postById = new Map(posts.map((p) => [p.id, p]));
  const groupById = new Map(groups.map((g) => [g.id, g]));

  // Build ordered slots:
  // 1) Locked slots stay as-is
  // 2) Captain slots first (by shift order: early morning, afternoon, lunch so morning captains can repeat afternoon)
  // 3) Regular slots next
  const existingMap = new Map<string, Assignment>();
  for (const a of existingAssignments) {
    existingMap.set(`${a.shift_id}:${a.post_id}`, a);
  }

  const slotResults = new Map<
    string,
    {
      shift_id: string;
      post_id: string;
      volunteer_id: string | null;
      is_locked: boolean;
    }
  >();

  // Track volunteer assignments during generation
  const volShiftIds = new Map<string, Set<string>>();
  const volPosts = new Map<string, Array<{ shiftId: string; post: Post; groupId: string }>>();
  for (const v of volunteers) {
    volShiftIds.set(v.id, new Set());
    volPosts.set(v.id, []);
  }

  // First pass: preserve locked assignments
  for (const shift of sortedShifts) {
    for (const grp of sortedGroups) {
      const grpPosts = posts
        .filter((p) => p.group_id === grp.id)
        .sort((a, b) => a.sort_order - b.sort_order);
      for (const post of grpPosts) {
        const key = `${shift.id}:${post.id}`;
        const existing = existingMap.get(key);
        if (existing && existing.is_locked) {
          slotResults.set(key, {
            shift_id: shift.id,
            post_id: post.id,
            volunteer_id: existing.volunteer_id,
            is_locked: true,
          });
          if (existing.volunteer_id) {
            volShiftIds.get(existing.volunteer_id)?.add(shift.id);
            volPosts.get(existing.volunteer_id)?.push({
              shiftId: shift.id,
              post,
              groupId: grp.id,
            });
          }
        } else {
          slotResults.set(key, {
            shift_id: shift.id,
            post_id: post.id,
            volunteer_id: null,
            is_locked: false,
          });
        }
      }
    }
  }

  // Order shifts to mirror approved pattern:
  // 1) Early morning (07h30), 2) Last/Afternoon (13h), 3) Middle/Lunch (11h)
  const shiftProcessOrder: Shift[] = [];
  if (sortedShifts.length === 3) {
    shiftProcessOrder.push(sortedShifts[0], sortedShifts[2], sortedShifts[1]);
  } else {
    shiftProcessOrder.push(...sortedShifts);
  }

  // Helper to score a candidate for a slot
  function pickBestCandidate(
    shift: Shift,
    post: Post,
    allowDouble: boolean,
    allowAdjacent: boolean
  ): Volunteer | null {
    const candidates: Array<{ volunteer: Volunteer; score: number }> = [];

    for (const v of volunteers) {
      if (post.is_captain && !v.can_be_captain) continue;
      if (!isAvailableInShift(v, shift, sortedShifts)) continue;

      const assignedShifts = volShiftIds.get(v.id) ?? new Set();
      if (assignedShifts.has(shift.id)) continue;

      const count = assignedShifts.size;
      if (!allowDouble && count >= 1) continue;
      if (allowDouble && count >= 2) continue;

      const hasAdjacent = Array.from(assignedShifts).some((sid) =>
        areShiftsAdjacent(sid, shift.id, sortedShifts)
      );
      if (!allowAdjacent && hasAdjacent) continue;

      const prox = getVolunteerProximity(v, cityMap, cityNameMap);
      const assignedHistory = volPosts.get(v.id) ?? [];

      let score = 0;

      // Strongly prefer volunteers with 0 shifts first
      score += count * 1000;

      // Qualification priority:
      // For captains: A (0) before SM (1) before PE (2)
      // For non-captains: conserve A captains when possible if not doubling, slight preference
      if (post.is_captain) {
        score += QUAL_RANK[v.qualification] * 120;
      } else {
        // Prefer PE/SM slightly for regular posts when 0 shifts so A remains available
        score += count === 0 ? (2 - QUAL_RANK[v.qualification]) * 5 : 0;
      }

      // Proximity preference by shift type
      if (shift.is_early_morning) {
        // Early morning: local (0) >> media (80) >> distante (500)
        score += PROXIMITY_RANK[prox] === 0 ? 0 : PROXIMITY_RANK[prox] === 1 ? 80 : 500;
      } else {
        // Non-early shifts: prioritize distante/media first on 1st shift so locals are saved for early/doubles
        if (count === 0) {
          score += prox === "distante" ? 0 : prox === "media" ? 20 : 60;
        } else {
          // For double shifts, strongly prefer locals
          score += PROXIMITY_RANK[prox] * 250;
        }
      }

      // Continuity bonus when doubling in the exact same group/post!
      if (count === 1) {
        const prev = assignedHistory[0];
        if (prev) {
          if (post.is_captain && prev.post.is_captain && prev.groupId === post.group_id) {
            score -= 400; // Same captain stays captain of the same group!
          } else if (!post.is_captain && !prev.post.is_captain && prev.post.id === post.id) {
            score -= 250; // Same block morning & afternoon
          } else if (post.is_captain !== prev.post.is_captain) {
            score += 120; // Prefer keeping captain role consistent
          }
        }
      }

      // Penalize adjacent shift heavily if ever allowed as last resort
      if (hasAdjacent) {
        score += 3000;
      }

      // Slight tie-breaker on name for determinism
      candidates.push({ volunteer: v, score });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.volunteer.name.localeCompare(b.volunteer.name);
    });
    return candidates[0].volunteer;
  }

  // Pass A: Captains first across shiftProcessOrder (morning, afternoon, lunch)
  // Pass B: Regular posts across shiftProcessOrder
  const phases: Array<{ captainOnly: boolean }> = [
    { captainOnly: true },
    { captainOnly: false },
  ];

  for (const phase of phases) {
    // Sub-pass 1: Try without doubling first on non-early or early?
    // Wait: if we fill morning + lunch + afternoon with 1 shift each first, everyone gets 1 shift,
    // and THEN the remaining slots get filled by doubles (preferably matching morning captains to afternoon!).
    // Wait: to keep morning captains matching afternoon captains, let's assign:
    // 1) All captains with 0 shifts in morning & lunch, and for afternoon allow morning captains to double in same group!
    for (const shift of shiftProcessOrder) {
      for (const grp of sortedGroups) {
        const grpPosts = posts
          .filter((p) => p.group_id === grp.id && p.is_captain === phase.captainOnly)
          .sort((a, b) => a.sort_order - b.sort_order);

        for (const post of grpPosts) {
          const key = `${shift.id}:${post.id}`;
          const current = slotResults.get(key);
          if (!current || current.is_locked || current.volunteer_id) continue;

          let chosen: Volunteer | null = null;
          // Special rule for captains in the 2nd non-adjacent shift (e.g. Vespertino):
          // If the same group already has a local captain in Matutino, let's check if doubling is needed.
          // Actually, first try 0-shift candidates so everyone gets a chance if there are excess volunteers,
          // UNLESS total slots > total volunteers (like 105 > 94) AND we want morning captains to repeat afternoon.
          const totalSlots = sortedShifts.length * posts.length;
          const needsDoubles = totalSlots > volunteers.length;

          if (
            phase.captainOnly &&
            needsDoubles &&
            sortedShifts.length >= 3 &&
            shift.id === sortedShifts[sortedShifts.length - 1].id
          ) {
            // Check if morning captain of this group is local and has 1 shift
            const morningShift = sortedShifts[0];
            const morningCapSlot = slotResults.get(`${morningShift.id}:${post.id}`);
            if (morningCapSlot?.volunteer_id) {
              const morningCap = volunteers.find((v) => v.id === morningCapSlot.volunteer_id);
              if (
                morningCap &&
                morningCap.can_be_captain &&
                isAvailableInShift(morningCap, shift, sortedShifts) &&
                getVolunteerProximity(morningCap, cityMap, cityNameMap) === "local" &&
                (volShiftIds.get(morningCap.id)?.size ?? 0) === 1
              ) {
                chosen = morningCap;
              }
            }
          }

          if (!chosen) {
            chosen = pickBestCandidate(shift, post, false, false);
          }

          if (chosen) {
            current.volunteer_id = chosen.id;
            volShiftIds.get(chosen.id)?.add(shift.id);
            volPosts.get(chosen.id)?.push({
              shiftId: shift.id,
              post,
              groupId: grp.id,
            });
          }
        }
      }
    }

    // Sub-pass 2: Fill remaining empty slots in this phase allowing non-adjacent doubles (max 2 shifts)
    for (const shift of shiftProcessOrder) {
      for (const grp of sortedGroups) {
        const grpPosts = posts
          .filter((p) => p.group_id === grp.id && p.is_captain === phase.captainOnly)
          .sort((a, b) => a.sort_order - b.sort_order);

        for (const post of grpPosts) {
          const key = `${shift.id}:${post.id}`;
          const current = slotResults.get(key);
          if (!current || current.is_locked || current.volunteer_id) continue;

          const chosen =
            pickBestCandidate(shift, post, true, false) ??
            pickBestCandidate(shift, post, true, true);

          if (chosen) {
            current.volunteer_id = chosen.id;
            volShiftIds.get(chosen.id)?.add(shift.id);
            volPosts.get(chosen.id)?.push({
              shiftId: shift.id,
              post,
              groupId: grp.id,
            });
          }
        }
      }
    }
  }

  const resultList = Array.from(slotResults.values());
  const filledCount = resultList.filter((r) => r.volunteer_id !== null).length;
  const warnings: string[] = [];

  if (filledCount < resultList.length) {
    warnings.push(
      `Ficaram ${resultList.length - filledCount} posto(s) sem voluntário disponível respeitando o limite de 2 turnos.`
    );
  }

  // Check if any volunteer got 0 shifts
  const unallocated = volunteers.filter((v) => (volShiftIds.get(v.id)?.size ?? 0) === 0);
  if (unallocated.length > 0) {
    warnings.push(
      `${unallocated.length} voluntário(s) ficaram sem turno (ex.: ${unallocated
        .slice(0, 3)
        .map((u) => u.name)
        .join(", ")}).`
    );
  }

  // Check group/post references
  void postById;
  void groupById;

  return {
    assignments: resultList,
    filledCount,
    totalSlots: resultList.length,
    warnings,
  };
}

export function findCompatibleSwapCandidates(params: {
  targetSlot: SlotRef;
  targetVolunteer: Volunteer | null;
  shifts: Shift[];
  groups: Group[];
  posts: Post[];
  volunteers: Volunteer[];
  cities: City[];
  assignments: Assignment[];
}): {
  freeCandidates: FreeCandidate[];
  swapCandidates: SwapCandidate[];
} {
  const {
    targetSlot,
    targetVolunteer,
    shifts,
    groups,
    posts,
    volunteers,
    cities,
    assignments,
  } = params;

  const sortedShifts = [...shifts].sort((a, b) => a.sort_order - b.sort_order);
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const postMap = new Map(posts.map((p) => [p.id, p]));
  const volunteerMap = new Map(volunteers.map((v) => [v.id, v]));
  const cityMap = new Map(cities.map((c) => [c.id, c]));
  const cityNameMap = new Map(cities.map((c) => [c.name.trim().toLowerCase(), c]));

  const targetShift = shiftMap.get(targetSlot.shift_id);
  const targetPost = postMap.get(targetSlot.post_id);
  if (!targetShift || !targetPost) {
    return { freeCandidates: [], swapCandidates: [] };
  }

  const shiftCountMap = new Map<string, number>();
  for (const a of assignments) {
    if (a.volunteer_id) {
      shiftCountMap.set(a.volunteer_id, (shiftCountMap.get(a.volunteer_id) ?? 0) + 1);
    }
  }

  const targetKey = `${targetSlot.shift_id}:${targetSlot.post_id}`;

  // 1. Free candidates in targetShift
  const freeCandidates: FreeCandidate[] = [];
  for (const v of volunteers) {
    if (targetVolunteer && v.id === targetVolunteer.id) continue;
    const check = validateVolunteerForSlot(
      v,
      targetPost,
      targetShift,
      assignments,
      sortedShifts,
      new Set([targetKey])
    );
    if (!check.valid) continue;

    freeCandidates.push({
      volunteer: v,
      shiftCount: shiftCountMap.get(v.id) ?? 0,
      proximity: getVolunteerProximity(v, cityMap, cityNameMap),
      warnings: check.warnings,
    });
  }

  freeCandidates.sort((a, b) => {
    if (a.shiftCount !== b.shiftCount) return a.shiftCount - b.shiftCount;
    if (targetShift.is_early_morning) {
      const pDiff = PROXIMITY_RANK[a.proximity] - PROXIMITY_RANK[b.proximity];
      if (pDiff !== 0) return pDiff;
    }
    if (targetPost.is_captain) {
      const qDiff = QUAL_RANK[a.volunteer.qualification] - QUAL_RANK[b.volunteer.qualification];
      if (qDiff !== 0) return qDiff;
    }
    return a.volunteer.name.localeCompare(b.volunteer.name);
  });

  // 2. 1-for-1 Swap candidates (unlocked assignments only!)
  const swapCandidates: SwapCandidate[] = [];
  if (targetVolunteer) {
    for (const a of assignments) {
      if (a.is_locked) continue;
      if (!a.volunteer_id || a.volunteer_id === targetVolunteer.id) continue;
      if (a.shift_id === targetSlot.shift_id && a.post_id === targetSlot.post_id) continue;

      const otherVol = volunteerMap.get(a.volunteer_id);
      const otherShift = shiftMap.get(a.shift_id);
      const otherPost = postMap.get(a.post_id);
      if (!otherVol || !otherShift || !otherPost) continue;
      const otherGroup = groupMap.get(otherPost.group_id);
      if (!otherGroup) continue;

      const otherKey = `${a.shift_id}:${a.post_id}`;
      const ignored = new Set([targetKey, otherKey]);

      // Check both directions
      const moveTargetToOther = validateVolunteerForSlot(
        targetVolunteer,
        otherPost,
        otherShift,
        assignments,
        sortedShifts,
        ignored
      );
      if (!moveTargetToOther.valid) continue;

      const moveOtherToTarget = validateVolunteerForSlot(
        otherVol,
        targetPost,
        targetShift,
        assignments,
        sortedShifts,
        ignored
      );
      if (!moveOtherToTarget.valid) continue;

      const combinedWarnings = [
        ...moveTargetToOther.warnings,
        ...moveOtherToTarget.warnings,
      ];

      swapCandidates.push({
        assignmentId: a.id,
        shift: otherShift,
        group: otherGroup,
        post: otherPost,
        volunteer: otherVol,
        compatibilityNote:
          combinedWarnings.length > 0
            ? combinedWarnings[0]
            : a.shift_id === targetSlot.shift_id
              ? "Mesmo turno (sem alterar horário)"
              : "Troca entre turnos compatível",
      });
    }

    swapCandidates.sort((a, b) => {
      // Same shift first, then by shift order, then group order
      const aSame = a.shift.id === targetSlot.shift_id ? 0 : 1;
      const bSame = b.shift.id === targetSlot.shift_id ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      if (a.shift.sort_order !== b.shift.sort_order) {
        return a.shift.sort_order - b.shift.sort_order;
      }
      if (a.group.sort_order !== b.group.sort_order) {
        return a.group.sort_order - b.group.sort_order;
      }
      return a.volunteer.name.localeCompare(b.volunteer.name);
    });
  }

  return { freeCandidates, swapCandidates };
}
