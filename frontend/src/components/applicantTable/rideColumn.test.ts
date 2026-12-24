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
  rows: [row("가", ridePublishedAt ? { rideId: "v1", name: "1호차", segments: [{ rideId: "v1", name: "1호차" }] } : null), row("나", null)],
  slots: null,
  withdrawn: [],
    waiting: [],
  roomPublishedAt: null,
  ridePublishedAt,
});

describe("차량 column (DEC-118 §12, §15)", () => {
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

  it("files someone on a bus and two flights under each of them (DEC-134)", () => {
    const flights: ApplicationTable = {
      ...table("2027-01-20T09:00:00Z"),
      rows: [
        row("가", {
          rideId: "v1",
          name: "1호차 · KE689 · KE690",
          segments: [
            { rideId: "v1", name: "1호차" },
            { rideId: "f1", name: "KE689" },
            { rideId: "f2", name: "KE690" },
          ],
        }),
        row("나", { rideId: "f1", name: "KE689", segments: [{ rideId: "f1", name: "KE689" }] }),
      ],
    };
    const column = buildColumns(flights).find((item) => item.id === "ride")!;
    expect(flights.rows.map((item) => column.text(item))).toEqual(["1호차 · KE689 · KE690", "KE689"]);
    expect(column.buckets(flights.rows[0])).toEqual(["v1", "f1", "f2"]);
    expect(column.options!.map((option) => option.label)).toEqual(["1호차", "KE689", "KE690", "차량 없음"]);
  });
});
