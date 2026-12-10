import { describe, expect, it } from "vitest";
import { EMPTY_OPERATION, type ApplicationTable, type TableRow } from "../../api/applications";
import { buildColumns, summarize } from "./model";

const row = (name: string, ride: TableRow["ride"]): TableRow => ({
  applicationId: `a-${name}`,
  participantId: `p-${name}`,
  submittedAt: "2026-12-15T03:00:00Z",
  answers: {},
  group: null,
  checkedInAt: null,
  slotIds: null,
  operation: EMPTY_OPERATION,
  revision: 1,
  revisedBy: null,
  seenRevision: 0,
  addedByOperator: false,
  room: null,
  lodging: null,
  arrival: null,
  ride,
});

const table = (ridePublishedAt: string | null | undefined): ApplicationTable => ({
  formId: "f",
  contactVisible: false,
  groupVisible: false,
  columns: [],
  rows: [row("가", ridePublishedAt ? { rideId: "v1", name: "1호차" } : null), row("나", null)],
  slots: null,
  withdrawn: [],
  roomPublishedAt: null,
  ridePublishedAt,
});

describe("차량 column (DEC-113 §12, §15)", () => {
  it("is not there at all before vehicles are published or from an older server", () => {
    expect(buildColumns(table(null)).some((column) => column.id === "ride")).toBe(false);
    expect(buildColumns(table(undefined)).some((column) => column.id === "ride")).toBe(false);
  });

  it("shows the published vehicle and leaves people without one blank", () => {
    const column = buildColumns(table("2027-01-20T09:00:00Z")).find((item) => item.id === "ride")!;
    expect(column.label).toBe("차량");
    expect(column.defaultVisible).toBe(true);
    const rows = table("2027-01-20T09:00:00Z").rows;
    expect(rows.map((item) => column.text(item))).toEqual(["1호차", ""]);
    expect(summarize(rows, column)).toBe("배정 1 · 1대");
  });
});
