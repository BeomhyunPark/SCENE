import { describe, expect, it } from "vitest";
import type { ApplicationDetail, ApplicationRevision } from "../api/applications";
import { changesBetween, highlightRange } from "./changeHighlight";

function detail(revision: number, previousSeenRevision: number | null, status = "SUBMITTED"): ApplicationDetail {
  return {
    applicationId: `app-${revision}`,
    formId: "form",
    status,
    submittedAt: "2026-12-09T00:00:00Z",
    contactVisible: true,
    answers: [],
    operation: { memo: "", version: 0, updatedAt: null, updatedBy: null, updatedByDisplayName: null } as unknown as ApplicationDetail["operation"],
    participantId: "participant",
    withdrawal: null,
    revision,
    previousSeenRevision,
  };
}

function revision(number: number, fieldIds: string[]): ApplicationRevision {
  return {
    applicationId: `app-${number}`,
    revision: number,
    status: "SUPERSEDED",
    submittedAt: "2026-12-09T00:00:00Z",
    revisedBy: number === 1 ? null : "PARTICIPANT",
    revisedByDisplayName: null,
    changes: fieldIds.map((fieldId) => ({ key: "FIELD", fieldId, label: fieldId })),
  };
}

describe("highlightRange (#859, same rule as 수정됨 #844)", () => {
  it("highlights from the revision seen before, or from the first application when never opened", () => {
    expect(highlightRange(detail(3, 2))).toEqual({ from: 2, to: 3 });
    expect(highlightRange(detail(3, 0))).toEqual({ from: 1, to: 3 });
  });

  it("does not highlight a first application, a revision already seen, an older revision or an older server", () => {
    expect(highlightRange(detail(1, 0))).toBeNull();
    expect(highlightRange(detail(3, 3))).toBeNull();
    expect(highlightRange(detail(2, 0, "SUPERSEDED"))).toBeNull();
    expect(highlightRange(detail(3, null))).toBeNull();
  });
});

describe("changesBetween", () => {
  it("collects each question changed after the seen revision once", () => {
    const list = [revision(4, ["a"]), revision(3, ["a", "b"]), revision(2, ["c"]), revision(1, [])];
    expect(changesBetween(list, 2, 4).map((change) => change.fieldId)).toEqual(["a", "b"]);
    expect(changesBetween(list, 1, 4).map((change) => change.fieldId)).toEqual(["a", "b", "c"]);
  });
});
