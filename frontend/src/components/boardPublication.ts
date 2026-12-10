import type { LifecycleStatus } from "../api/events";

/**
 * Whether the board head says "참가자에게 아직 공개하지 않은 변경이 있어요." An ended or archived event cannot
 * publish (the 공개 button is off), so the line would ask for something nobody can do; it is left out there.
 */
export function showsUnpublished(status: LifecycleStatus, publication: { hasUnpublishedChanges: boolean }): boolean {
  return publication.hasUnpublishedChanges && status !== "ENDED" && status !== "ARCHIVED";
}
