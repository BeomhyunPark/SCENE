import type { ApplicationTable, TableRow } from "../../api/applications";
import type { ColumnDef } from "./model";

/**
 * 차량 column of 참가 현황 (DEC-118 §12): the vehicle of the latest ride publication, never the working copy. Filter keys
 * are ride ids and 차량 없음 (no key). The table adds it only once vehicles are published (DEC-118 §15), so an event
 * that does not use vehicles has no trace of them.
 */
export const RIDE = "ride";
const NONE = "__none";

export function rideColumn(table: ApplicationTable): ColumnDef {
  const rides = new Map<string, string>();
  // One filter key per ride: someone on a bus and two flights (DEC-134) is in each of the three.
  for (const row of table.rows) for (const segment of row.ride?.segments ?? []) rides.set(segment.rideId, segment.name);
  const options = [...rides.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "ko", { numeric: true }))
    .map(([key, label]) => ({ key, label }));
  return {
    id: RIDE,
    label: "차량",
    type: "ride",
    defaultVisible: true,
    countable: true,
    // Without a vehicle the cell stays blank: someone who drives there is not 미배정 (DEC-118 §4).
    options: [...options, { key: NONE, label: "차량 없음" }],
    text: (row) => row.ride?.name ?? "",
    buckets: (row) => (row.ride?.segments ?? []).map((segment) => segment.rideId),
    sortValue: (row) => row.ride?.name ?? null,
  };
}

/** "배정 12 · 3대" over the filtered rows. */
export function summarizeRides(rows: readonly TableRow[]): string {
  const rides = new Set(rows.flatMap((row) => (row.ride?.segments ?? []).map((segment) => segment.rideId)));
  return `배정 ${rows.filter((row) => row.ride).length} · ${rides.size}대`;
}
