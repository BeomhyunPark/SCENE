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

/** Puts a STAFF in a team, or back in the 준비팀 with `teamId` null (event OWNER only). */
export function moveOperatorToTeam(eventId: string, userId: string, teamId: string | null) {
  return apiRequest<{ userId: string; displayName: string; role: string; teamId: string | null }>(
    `/api/v1/operator/events/${eventId}/operators/${userId}/team`,
    { method: "PUT", body: { teamId } },
  );
}
