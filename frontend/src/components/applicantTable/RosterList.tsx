import { Link } from "react-router";
import type { TableRow } from "../../api/applications";
import { editedText, isAdded, isEdited, type ColumnDef } from "./model";
import "./RosterList.css";

/**
 * 목록으로 보기 (#842): the same filtered, sorted people and the same shown columns as the sheet, one
 * line per person. Read only; a line opens the application.
 */
export function RosterList({
  eventId,
  columns,
  rows,
  onOpen,
}: {
  eventId: string;
  /** The sheet's shown columns, in its order. */
  columns: readonly ColumnDef[];
  rows: readonly TableRow[];
  onOpen: (row: TableRow) => void;
}) {
  const person = columns.find((column) => column.type === "person");
  const status = columns.find((column) => column.type === "status");
  const fields = columns.filter((column) => column.type !== "person" && column.type !== "status");
  return (
    <ul className="roster-list" aria-label="신청자 목록">
      {rows.map((row) => {
        const name = person?.text(row) ?? "";
        return (
          <li
            key={row.applicationId}
            className="roster-list__item"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) return;
              onOpen(row);
            }}
          >
            <div className="roster-list__who">
              <span className="roster__avatar" aria-hidden="true">
                {[...name.replace(/^\d+\s+/, "")][0] ?? "?"}
              </span>
              <Link className="roster-list__name" to={`/events/${eventId}/participants/${row.applicationId}`}>
                {name}
              </Link>
              {isEdited(row) ? (
                <span className="roster__tag roster__tag--edited" title={editedText(row)}>
                  수정됨
                </span>
              ) : null}
              {isAdded(row) ? (
                <span className="roster__tag roster__tag--edited" title="운영자가 직접 추가한 참가자">
                  직접 추가
                </span>
              ) : null}
            </div>
            <dl className="roster-list__fields">
              {fields.map((column) => {
                const text = column.text(row).trim();
                if (!text) return null;
                return (
                  <div key={column.id} className="roster-list__field" title={`${column.label}: ${text}`}>
                    <dt>{column.label}</dt>
                    <dd>{text}</dd>
                  </div>
                );
              })}
            </dl>
            {status ? (
              <span className={row.checkedInAt ? "roster__tag roster__tag--done roster-list__status" : "roster__tag roster-list__status"}>
                {status.text(row)}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
