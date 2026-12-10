import type { ApplicationTable, TableRow } from "../../api/applications";
import type { ColumnDef } from "./model";

/**
 * 차량 column of 참가 현황 (DEC-113 §12): the vehicle of the latest ride publication, never the working copy. Filter keys
 * are ride ids and 차량 없음 (no key). Shown by default once vehicles are published; before that it stays in the
 * 열 menu with blank cells.
 */
export const RIDE = "ride";
const NONE = "__none";

export function rideColumn(table: ApplicationTable): ColumnDef {
  const published = table.ridePublishedAt !== null;
  const rides = new Map<string, string>();
  for (const row of table.rows) if (row.ride) rides.set(row.ride.rideId, row.ride.name);
  const options = [...rides.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "ko", { numeric: true }))
    .map(([key, label]) => ({ key, label }));
  return {
    id: RIDE,
    label: "차량",
    type: "ride",
    defaultVisible: published,
    countable: published,
    // Without a vehicle the cell stays blank: someone who drives there is not 미배정 (DEC-113 §4).
    options: [...options, { key: NONE, label: "차량 없음" }],
    text: (row) => row.ride?.name ?? "",
    buckets: (row) => (row.ride ? [row.ride.rideId] : []),
    sortValue: (row) => row.ride?.name ?? null,
  };
}

/** "배정 12 · 3대" over the filtered rows. */
export function summarizeRides(rows: readonly TableRow[]): string {
  const rides = new Set(rows.flatMap((row) => (row.ride ? [row.ride.rideId] : [])));
  return `배정 ${rows.filter((row) => row.ride).length} · ${rides.size}대`;
}
