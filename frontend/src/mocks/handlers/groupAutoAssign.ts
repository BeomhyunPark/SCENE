import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { mayManageSeparations, separationPairs } from "../groupSeparationStore";
import { togetherPairs } from "../groupTogetherStore";
import { cohortYear } from "../../components/cohort";
import type { AutoOptions } from "../../api/groups";
import { assign, autoOptionsOf, readBoard, saveAutoOptions } from "../groupStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like GroupAutoAssignController (DEC-103). The mock calls no AI: it spreads the unassigned
 * people by gender, then cohort, to the smallest group, like the server's rule distribution, and
 * answers `method: "AI"` so the screen can be seen as it will be with a key. Pairs kept apart (DEC-125) come
 * first, and `apartTogether` is sent only to a holder of GROUP_SEPARATION_MANAGE. Options (DEC-126) are hard
 * rules like the server's: whoever no group allows stays unassigned and is counted in `conditionLeft`.
 */
export const groupAutoAssignHandlers = [
  http.post("/api/v1/operator/events/:eventId/groups/auto-assign", async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const board = readBoard(eventId, operator.userId) as ReturnType<typeof readBoard> & { status?: number; code?: string };
    if ("code" in board && typeof board.status === "number") return problem(board.status, String(board.code));
    const input = (await request.json().catch(() => null)) as { expectedBoardVersion?: unknown; options?: AutoOptions } | null;
    if (typeof input?.expectedBoardVersion !== "number") return problem(400, "VALIDATION_FAILED");
    const read = board as Extract<ReturnType<typeof readBoard>, { boardVersion: number }>;
    if (read.boardVersion !== input.expectedBoardVersion) {
      return problem(409, "CONCURRENT_MODIFICATION", { boardVersion: read.boardVersion });
    }
    const led = new Set(read.participants.filter((person) => person.leader).map((person) => person.groupId));
    if (read.groups.length === 0 || read.groups.some((group) => !led.has(group.groupId))) {
      return problem(409, "INVALID_STATE_TRANSITION", { reason: "GROUP_LEADER_MISSING" });
    }
    if (input.options) saveAutoOptions(eventId, input.options);
    const options = autoOptionsOf(eventId);
    const conditional = options.gender === "SEPARATE" || options.leaderAge !== "OFF" || options.ageSpanYears !== null;
    const members = read.groups.map((group) => read.participants.filter((person) => person.groupId === group.groupId));
    const waiting = read.participants
      .filter((person) => person.groupId === null)
      .sort((a, b) => (a.gender?.optionId ?? "").localeCompare(b.gender?.optionId ?? "") || (a.cohort ?? "").localeCompare(b.cohort ?? ""));
    const told = mayManageSeparations(eventId, operator.userId);
    const links = togetherPairs(eventId).filter(([a, b]) => read.participants.some((p) => p.participantId === a) && read.participants.some((p) => p.participantId === b));
    const conditionTold = conditional ? { conditionLeft: 0 } : {};
    if (waiting.length === 0) {
      return HttpResponse.json({
        placed: 0,
        method: "NONE",
        boardVersion: read.boardVersion,
        ...(told ? { apartTogether: 0, apartLeft: 0 } : {}),
        ...conditionTold,
        ...(links.length > 0 ? { togetherLeft: 0, togetherExceptions: 0 } : {}),
      });
    }
    type Person = (typeof waiting)[number];
    const year = (person: Person) => (person.cohort ? cohortYear(person.cohort) : null);
    const leaders = members.map((list) => list.find((person) => person.leader)!);
    /** DEC-126 rules, never broken. */
    const allows = (person: Person, index: number) => {
      const leader = leaders[index]!;
      if (options.gender === "SEPARATE" && leader.gender && person.gender?.optionId !== leader.gender.optionId) return false;
      const born = year(person);
      if (born === null) return true;
      const leaderBorn = year(leader);
      if (leaderBorn !== null && options.leaderAge === "YOUNGER" && born <= leaderBorn) return false;
      if (leaderBorn !== null && options.leaderAge === "UP_TO" && born < leaderBorn - (options.leaderAgeYears ?? 0)) return false;
      if (options.ageSpanYears === null) return true;
      const years = members[index]!.map(year).filter((value): value is number => value !== null);
      return Math.max(born, ...years) - Math.min(born, ...years) <= options.ageSpanYears;
    };
    let conditionLeft = 0;
    const pairs = separationPairs(eventId);
    const partners = (id: string) => pairs.filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a));
    // DEC-125 §2-1: never into a group whose leader or deputy is the person's pair; nowhere open means unassigned.
    const closed = (person: (typeof waiting)[number], index: number) =>
      members[index]!.some((other) => (other.leader || other.deputy) && partners(person.participantId).includes(other.participantId));
    // DEC-126 §11 꼭 같은 조: bundles first, above options and size; a pair kept apart wins (apartLeft, holders only).
    const bundleChanges: { participantId: string; fromGroupId: null; toGroupId: string }[] = [];
    let togetherLeft = 0;
    let togetherExceptions = 0;
    let bundleApartLeft = 0;
    if (links.length > 0) {
      const root = new Map<string, string>();
      const find = (id: string): string => {
        if (!root.has(id)) root.set(id, id);
        let at = id;
        while (root.get(at) !== at) at = root.get(at)!;
        return at;
      };
      for (const [a, b] of links) root.set(find(a), find(b));
      const bundles = new Map<string, string[]>();
      for (const id of root.keys()) bundles.set(find(id), [...(bundles.get(find(id)) ?? []), id]);
      const target = Math.ceil(read.participants.length / members.length);
      const byId = new Map(read.participants.map((p) => [p.participantId, p]));
      for (const bundle of [...bundles.values()].sort((a, b) => b.length - a.length)) {
        const waitingHere = waiting.filter((p) => bundle.includes(p.participantId));
        if (waitingHere.length === 0) continue;
        for (const person of waitingHere) waiting.splice(waiting.indexOf(person), 1);
        const apartInside = pairs.some(([a, b]) => bundle.includes(a) && bundle.includes(b));
        const fixed = new Set(bundle.map((id) => byId.get(id)!.groupId).filter((id): id is string => id !== null));
        if (apartInside) {
          bundleApartLeft += waitingHere.length;
          continue;
        }
        if (fixed.size > 1 || (fixed.size === 0 && waitingHere.length > target)) {
          togetherLeft += waitingHere.length;
          continue;
        }
        let best = -1;
        let bestScore = Infinity;
        let bestBroken = 0;
        members.forEach((list, index) => {
          if (fixed.size > 0 && !fixed.has(read.groups[index]!.groupId)) return;
          if (waitingHere.some((person) => closed(person, index))) return;
          const broken = waitingHere.filter((person) => !allows(person, index)).length;
          const score = broken * 1000 + list.length;
          if (score < bestScore) [best, bestScore, bestBroken] = [index, score, broken];
        });
        if (best < 0) {
          bundleApartLeft += waitingHere.length;
          continue;
        }
        for (const person of waitingHere) {
          members[best]!.push(person);
          bundleChanges.push({ participantId: person.participantId, fromGroupId: null, toGroupId: read.groups[best]!.groupId });
        }
        if (bestBroken > 0) togetherExceptions += links.filter(([a]) => bundle.includes(a)).length;
      }
    }
    const ruled = waiting.filter((person) => !members.some((_, index) => allows(person, index)));
    conditionLeft += ruled.length;
    for (const person of ruled) waiting.splice(waiting.indexOf(person), 1);
    const left = waiting.filter((person) => members.every((_, index) => !allows(person, index) || closed(person, index)));
    for (const person of left) waiting.splice(waiting.indexOf(person), 1);
    const clashes = (list: typeof waiting, person: (typeof waiting)[number]) =>
      list.filter((other) => partners(person.participantId).includes(other.participantId)).length;
    const changes: { participantId: string; fromGroupId: null; toGroupId: string }[] = [...bundleChanges];
    for (const person of waiting) {
      const same = (list: typeof waiting, key: (p: (typeof waiting)[number]) => unknown) =>
        list.filter((other) => key(other) !== null && key(other) === key(person)).length;
      let best = -1;
      for (let index = 0; index < members.length; index += 1) {
        if (!allows(person, index) || closed(person, index)) continue;
        if (best < 0) {
          best = index;
          continue;
        }
        const a = members[index]!;
        const b = members[best]!;
        const score = (list: typeof waiting) => [members.indexOf(list) >= 0 && closed(person, members.indexOf(list)) ? 1 : 0, clashes(list, person), list.length, same(list, (p) => p.gender?.optionId ?? null), same(list, (p) => p.cohort)];
        const [sa, sb] = [score(a), score(b)];
        const first = sa.findIndex((value, at) => value !== sb[at]);
        if (first >= 0 && sa[first]! < sb[first]!) best = index;
      }
      if (best < 0) {
        conditionLeft += 1;
        continue;
      }
      members[best]!.push(person);
      changes.push({ participantId: person.participantId, fromGroupId: null, toGroupId: read.groups[best]!.groupId });
    }
    let boardVersion = read.boardVersion;
    for (let start = 0; start < changes.length; start += 200) {
      const result = assign(eventId, operator.userId, { changes: changes.slice(start, start + 200) }) as { boardVersion?: number };
      if (typeof result.boardVersion === "number") boardVersion = result.boardVersion;
    }
    const together = pairs.filter(([a, b]) => {
      const group = (id: string) => members.findIndex((list) => list.some((person) => person.participantId === id));
      const placed = changes.some((change) => change.participantId === a || change.participantId === b);
      return placed && group(a) >= 0 && group(a) === group(b);
    }).length;
    return HttpResponse.json({
      placed: changes.length,
      method: "AI",
      boardVersion,
      ...(told ? { apartTogether: together, apartLeft: left.length + bundleApartLeft } : {}),
      ...(conditional ? { conditionLeft } : {}),
      ...(links.length > 0 ? { togetherLeft, togetherExceptions } : {}),
    });
  }),
];
