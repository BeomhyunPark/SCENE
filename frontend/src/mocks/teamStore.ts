import type { Team } from "../api/teams";
import { releaseTeamTasks, setOperatorTeam, teamOfOperator, teamTaskSummary } from "./taskStore";

/** 팀 (#1273) for the mock server: the teams of each event, in the order they were made. */
type TeamRow = { eventId: string; teamId: string; name: string };

let teams: TeamRow[] = [];

export function resetTeamStore(): void {
  teams = [];
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function view(row: TeamRow): Team {
  return { teamId: row.teamId, name: row.name, ...teamTaskSummary(row.eventId, row.teamId, today()) };
}

export function teamBoard(eventId: string, actorId: string): { myTeamId: string | null; items: Team[] } {
  const mine = teamOfOperator(eventId, actorId);
  return {
    myTeamId: mine,
    items: teams.filter((row) => row.eventId === eventId && (mine === null || row.teamId === mine)).map(view),
  };
}

export function teamExists(eventId: string, teamId: string): boolean {
  return teams.some((row) => row.eventId === eventId && row.teamId === teamId);
}

export function addTeam(eventId: string, name: string): Team | "CONFLICT" | "INVALID" {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 30) return "INVALID";
  if (teams.some((row) => row.eventId === eventId && row.name === trimmed)) return "CONFLICT";
  const row = { eventId, teamId: crypto.randomUUID(), name: trimmed };
  teams.push(row);
  return view(row);
}

export function renameTeam(eventId: string, teamId: string, name: string): Team | "CONFLICT" | "INVALID" | "MISSING" {
  const row = teams.find((one) => one.eventId === eventId && one.teamId === teamId);
  if (!row) return "MISSING";
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 30) return "INVALID";
  if (teams.some((one) => one.eventId === eventId && one.teamId !== teamId && one.name === trimmed)) return "CONFLICT";
  row.name = trimmed;
  return view(row);
}

export function removeTeam(eventId: string, teamId: string): "OK" | "MISSING" | "MEMBERS" {
  const row = teams.find((one) => one.eventId === eventId && one.teamId === teamId);
  if (!row) return "MISSING";
  if (view(row).members > 0) return "MEMBERS";
  releaseTeamTasks(eventId, teamId);
  teams = teams.filter((one) => one !== row);
  return "OK";
}

export { setOperatorTeam };
