import { apiRequest } from "./client";

/**
 * 팀 (#1273). `myTeamId` is null for the 준비팀, who read every team; a team STAFF reads their own team
 * only. `done`/`total` count the team's tasks that are not cancelled; `overdueSince` is the earliest
 * due date of an open task that is past due, or null.
 */
export type Team = {
  teamId: string;
  name: string;
  members: number;
  done: number;
  total: number;
  overdueSince: string | null;
};

export type TeamBoard = { myTeamId: string | null; items: Team[] };

export function listTeams(eventId: string, signal?: AbortSignal): Promise<TeamBoard> {
  return apiRequest(`/api/v1/operator/events/${eventId}/teams`, { signal });
}

/** Event OWNER only. 409 CONFLICT on `name` when the event already has that name. */
export function createTeam(eventId: string, name: string): Promise<Team> {
  return apiRequest(`/api/v1/operator/events/${eventId}/teams`, { method: "POST", body: { name } });
}

export function renameTeam(eventId: string, teamId: string, name: string): Promise<Team> {
  return apiRequest(`/api/v1/operator/events/${eventId}/teams/${teamId}`, { method: "PATCH", body: { name } });
}

/** 409 CONFLICT while anyone is in the team. Its tasks become 준비팀 tasks. */
export function deleteTeam(eventId: string, teamId: string): Promise<void> {
  return apiRequest(`/api/v1/operator/events/${eventId}/teams/${teamId}`, { method: "DELETE" });
}

/**
 * Where an operator goes (#1273), as one select value: 미배정, the 준비팀 as a Staff or a Manager, or
 * a team's id.
 */
export type Placement = string;
export const UNASSIGNED: Placement = "unassigned";

export function placementOf(operator: { role: string; teamId?: string | null; unassigned?: boolean }): Placement {
  if (operator.unassigned) return UNASSIGNED;
  if (operator.teamId) return operator.teamId;
  return operator.role === "MANAGER" ? "MANAGER" : "STAFF";
}

/** The body fields for a placement, on adding, inviting and moving. */
export function placementBody(
  placement: Placement,
): { unassigned: true } | { role: "STAFF" | "MANAGER"; unassigned: false } | { teamId: string } {
  if (placement === UNASSIGNED) return { unassigned: true };
  if (placement === "STAFF" || placement === "MANAGER") return { role: placement, unassigned: false };
  return { teamId: placement };
}

/** Puts an operator in 미배정, the 준비팀 with a role, or a team (event OWNER only). */
export function moveOperatorToTeam(eventId: string, userId: string, placement: Placement) {
  return apiRequest<{ userId: string; displayName: string; role: string; teamId: string | null; unassigned?: boolean }>(
    `/api/v1/operator/events/${eventId}/operators/${userId}/team`,
    { method: "PUT", body: placementBody(placement) },
  );
}
