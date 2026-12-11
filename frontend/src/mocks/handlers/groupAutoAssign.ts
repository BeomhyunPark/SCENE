import { http, HttpResponse } from "msw";
import { csrfMatches } from "../csrf";
import { mayManageSeparations, separationPairs } from "../groupSeparationStore";
import { assign, readBoard } from "../groupStore";
import { problem } from "../problem";
import { currentOperator } from "./session";

/**
 * Shaped like GroupAutoAssignController (DEC-103). The mock calls no AI: it spreads the unassigned
 * people by gender, then cohort, to the smallest group, like the server's rule distribution, and
 * answers `method: "AI"` so the screen can be seen as it will be with a key. Pairs kept apart (DEC-124) come
 * first, and `apartTogether` is sent only to a holder of GROUP_SEPARATION_MANAGE.
 */
export const groupAutoAssignHandlers = [
  http.post("/api/v1/operator/events/:eventId/groups/auto-assign", async ({ params, request, cookies }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const board = readBoard(eventId, operator.userId) as ReturnType<typeof readBoard> & { status?: number; code?: string };
    if ("code" in board && typeof board.status === "number") return problem(board.status, String(board.code));
    const input = (await request.json().catch(() => null)) as { expectedBoardVersion?: unknown } | null;
    if (typeof input?.expectedBoardVersion !== "number") return problem(400, "VALIDATION_FAILED");
    const read = board as Extract<ReturnType<typeof readBoard>, { boardVersion: number }>;
    if (read.boardVersion !== input.expectedBoardVersion) {
      return problem(409, "CONCURRENT_MODIFICATION", { boardVersion: read.boardVersion });
    }
    const led = new Set(read.participants.filter((person) => person.leader).map((person) => person.groupId));
    if (read.groups.length === 0 || read.groups.some((group) => !led.has(group.groupId))) {
      return problem(409, "INVALID_STATE_TRANSITION", { reason: "GROUP_LEADER_MISSING" });
    }
    const members = read.groups.map((group) => read.participants.filter((person) => person.groupId === group.groupId));
    const waiting = read.participants
      .filter((person) => person.groupId === null)
      .sort((a, b) => (a.gender?.optionId ?? "").localeCompare(b.gender?.optionId ?? "") || (a.cohort ?? "").localeCompare(b.cohort ?? ""));
    const told = mayManageSeparations(eventId, operator.userId);
    if (waiting.length === 0) {
      return HttpResponse.json({ placed: 0, method: "NONE", boardVersion: read.boardVersion, ...(told ? { apartTogether: 0 } : {}) });
    }
    const pairs = separationPairs(eventId);
    const partners = (id: string) => pairs.filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a));
    // DEC-124 §2-1: never into a group whose leader or deputy is the person's pair; nowhere open means unassigned.
    const closed = (person: (typeof waiting)[number], index: number) =>
      members[index]!.some((other) => (other.leader || other.deputy) && partners(person.participantId).includes(other.participantId));
    const left = waiting.filter((person) => members.every((_, index) => closed(person, index)));
    for (const person of left) waiting.splice(waiting.indexOf(person), 1);
    const clashes = (list: typeof waiting, person: (typeof waiting)[number]) =>
      list.filter((other) => partners(person.participantId).includes(other.participantId)).length;
    const changes: { participantId: string; fromGroupId: null; toGroupId: string }[] = [];
    for (const person of waiting) {
      const same = (list: typeof waiting, key: (p: (typeof waiting)[number]) => unknown) =>
        list.filter((other) => key(other) !== null && key(other) === key(person)).length;
      let best = 0;
      for (let index = 1; index < members.length; index += 1) {
        const a = members[index]!;
        const b = members[best]!;
        const score = (list: typeof waiting) => [members.indexOf(list) >= 0 && closed(person, members.indexOf(list)) ? 1 : 0, clashes(list, person), list.length, same(list, (p) => p.gender?.optionId ?? null), same(list, (p) => p.cohort)];
        const [sa, sb] = [score(a), score(b)];
        const first = sa.findIndex((value, at) => value !== sb[at]);
        if (first >= 0 && sa[first]! < sb[first]!) best = index;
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
      ...(told ? { apartTogether: together, apartLeft: left.length } : {}),
    });
  }),
];
