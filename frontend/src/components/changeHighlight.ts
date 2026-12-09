import type { ApplicationDetail, ApplicationRevision, RevisionChange } from "../api/applications";
import { revisionDiff, type DiffLine } from "./revisionDiff";

/**
 * What the 신청 상세 highlights on an operator's first look after an edit (#859): the revision they
 * had seen before this read → the one they opened. Same rule as 참가 현황 "수정됨" (#844): a first
 * application (revision 1) is not an edit, an operator's own edit counts like a participant's, and
 * a revision already seen is not highlighted again. Only the latest revision of the participant is
 * highlighted; an older one opened from 변경 이력 reads as usual.
 */
export function highlightRange(detail: ApplicationDetail): { from: number; to: number } | null {
  if (detail.previousSeenRevision === null || detail.status === "SUPERSEDED") return null;
  const from = Math.max(detail.previousSeenRevision, 1);
  return detail.revision > from ? { from, to: detail.revision } : null;
}

/** Every question changed by the revisions after `from` up to `to`, once each (DEC-078 §4 `changes`). */
export function changesBetween(revisions: ApplicationRevision[], from: number, to: number): RevisionChange[] {
  const seen = new Map<string, RevisionChange>();
  for (const item of revisions) {
    if (item.revision <= from || item.revision > to) continue;
    for (const change of item.changes) {
      if (!seen.has(change.fieldId)) seen.set(change.fieldId, change);
    }
  }
  return [...seen.values()];
}

/**
 * Before → after of the changed questions, by field id. A question changed and changed back reads
 * the same on both sides and is left out. A contact answer this reader may not see stays out
 * altogether (#332): neither its values nor that it changed are shown here.
 */
export function highlightLines(
  changes: RevisionChange[],
  before: ApplicationDetail,
  after: ApplicationDetail,
): Map<string, DiffLine> {
  const withheld = (detail: ApplicationDetail, fieldId: string) =>
    detail.answers.some((answer) => answer.fieldId === fieldId && answer.withheld);
  const lines = new Map<string, DiffLine>();
  for (const line of revisionDiff(changes, before, after)) {
    if (withheld(before, line.fieldId) || withheld(after, line.fieldId)) continue;
    if (line.before === line.after) continue;
    lines.set(line.fieldId, line);
  }
  return lines;
}
