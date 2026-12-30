import type { CheckState } from "../api/attendanceCheck";
import { currentApplicationRevision, tableApplications } from "./participantStore";

/** 참석 확인 (DEC-180) in the mock: who pressed what, and the revision each person had when it began. */
type Check = { closesOn: string; pressed: Map<string, boolean>; revisions: Map<string, number> };

const checks = new Map<string, Check>();

export function resetAttendanceCheckStore(): void {
  checks.clear();
}

export function startCheck(eventId: string, closesOn: string): void {
  const before = checks.get(eventId);
  if (before) {
    before.closesOn = closesOn;
    return;
  }
  checks.set(eventId, {
    closesOn,
    pressed: new Map(),
    revisions: new Map(tableApplications(eventId).map((row) => [row.participantId, row.revision])),
  });
}

/** Until the end of the last day, when changing the application is open too. */
export function checkOpen(eventId: string): boolean {
  const check = checks.get(eventId);
  return Boolean(check) && new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10) <= check!.closesOn;
}

export function pressCheck(eventId: string, participantId: string, changed: boolean): void {
  checks.get(eventId)?.pressed.set(participantId, changed);
}

export function checkClosesOn(eventId: string): string | null {
  return checks.get(eventId)?.closesOn ?? null;
}

/** Like the server: null for someone not asked (waiting, or applied after it began). */
export function checkStateOf(eventId: string, participantId: string): CheckState | null {
  const check = checks.get(eventId);
  if (!check?.revisions.has(participantId)) return null;
  if ((currentApplicationRevision(participantId) ?? 1) > (check.revisions.get(participantId) ?? 1)) return "EDITED";
  const pressed = check.pressed.get(participantId);
  return pressed === undefined ? "NONE" : pressed ? "CHANGING" : "SAME";
}

/** Mock-click seam (`window.sceneMock.attendanceCheck.seedCheck(eventId, "2027-02-21")`): most people have answered. */
export function seedCheck(eventId: string, closesOn: string): void {
  startCheck(eventId, closesOn);
  const check = checks.get(eventId)!;
  tableApplications(eventId).forEach((row, index) => {
    if (index % 5 === 0) return;
    if (index % 17 === 3) check.revisions.set(row.participantId, row.revision - 1);
    else check.pressed.set(row.participantId, index % 61 === 7);
  });
}
