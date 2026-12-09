import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router";
import type { TableRow } from "../../api/applications";
import { PhoneIcon, SortableIcon, SortDirectionIcon } from "../Icon";
import { Status, type StatusTone } from "../Status";
import { Tag } from "../Tag";
import { rowState, editedText, isAdded, isEdited, type ColumnDef, type Sort } from "./model";
import { LeaderMark } from "./SheetGrid";
import "./RosterList.css";

/**
 * 목록으로 보기 (#842): the sheet's filtered, sorted people and its shown columns as a table of boxed lines,
 * after the Figma Venture Contacts List (머리행 상자, 줄 사이 12px, 칸 10/12px, 고정 열 너비) drawn with SCENE
 * DS parts (Status, Tag). Read only; a header sorts with the sheet's sort, a line opens the application.
 */
export function RosterList({
  eventId,
  columns,
  rows,
  sorts,
  onSort,
  onOpen,
}: {
  eventId: string;
  /** The sheet's shown columns, in its order. */
  columns: readonly ColumnDef[];
  rows: readonly TableRow[];
  /** The sheet's sort, shared so both views show the same order. */
  sorts: readonly Sort[];
  onSort: (id: string) => void;
  onOpen: (row: TableRow) => void;
}) {
  // Every line and the header share one template, so each column sits at the same x on every line.
  const template = columns.map((column, index) => (index === columns.length - 1 ? `minmax(${listWidth(column)}px, 1fr)` : `${listWidth(column)}px`)).join(" ");
  const style = { "--roster-list-columns": template } as CSSProperties;
  return (
    <div className="roster-list" role="table" aria-label="신청자 목록" aria-rowcount={rows.length + 1} style={style}>
      <div className="roster-list__head" role="row">
        {columns.map((column) => {
          const sort = sorts.find((item) => item.id === column.id);
          return (
            <div
              key={column.id}
              className="roster-list__th"
              role="columnheader"
              aria-sort={sort ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
            >
              <button type="button" className="roster-list__sort" onClick={() => onSort(column.id)}>
                <span className="roster-list__label">{column.label}</span>
                {sort ? <SortDirectionIcon dir={sort.dir} /> : <SortableIcon />}
              </button>
            </div>
          );
        })}
      </div>
      {rows.map((row) => (
        <div
          key={row.applicationId}
          className="roster-list__row"
          role="row"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) return;
            onOpen(row);
          }}
        >
          {columns.map((column) => (
            <div key={column.id} className="roster-list__cell" role="cell">
              {cell(column, row, eventId)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Fixed list widths: wide enough for one line of the usual value, the rest ends in "…". */
function listWidth(column: ColumnDef): number {
  if (column.type === "person") return 240;
  if (column.phone) return 168;
  if (column.affiliation) return 128;
  if (column.type === "status") return 128;
  if (column.type === "group") return 112;
  if (column.type === "room") return 160;
  if (column.type === "choice") return 140;
  if (column.type === "multi" || column.type === "memo") return 220;
  if (column.type === "date") return 200;
  return 160;
}

/** 현장 운영과 같은 tone (DEC-091): 도착은 성공, 미도착은 중립, 도착 예정은 아직 늦지 않아 지시 아이콘 없이 중립. */
const STATE_TONE: Record<string, { tone: StatusTone; indicator: boolean }> = {
  arrived: { tone: "success", indicator: true },
  absent: { tone: "neutral", indicator: true },
  expected: { tone: "neutral", indicator: false },
};

function cell(column: ColumnDef, row: TableRow, eventId: string): ReactNode {
  const text = column.text(row).trim();
  if (column.type === "person") {
    const leader = Boolean(row.group?.leader);
    return (
      <span className="roster-list__who">
        <span className="roster__avatar roster-list__avatar" aria-hidden="true">
          {[...text.replace(/^\d+\s+/, "")][0] ?? "?"}
        </span>
        <Link
          className={leader ? "roster-list__name roster__name--leader" : "roster-list__name"}
          to={`/events/${eventId}/participants/${row.applicationId}`}
        >
          {text}
        </Link>
        {leader ? <LeaderMark /> : null}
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
      </span>
    );
  }
  if (column.type === "status") {
    const { tone, indicator } = STATE_TONE[rowState(row)];
    return <Status tone={tone} indicator={indicator} label={text} />;
  }
  if (column.type === "group") {
    return row.group ? (
      <span className="roster-list__inline">
        <span className="roster__tag roster__tag--group">{row.group.name}</span>
        {row.group.leader ? <LeaderMark /> : null}
      </span>
    ) : (
      <span className="roster-list__text roster-list__text--muted">미배정</span>
    );
  }
  if (!text) return <span className="roster-list__text roster-list__text--muted">–</span>;
  if (column.affiliation || column.type === "choice") return <Tag label={text} title={text} />;
  if (column.phone) {
    return (
      <span className="roster-list__inline">
        <span className="roster-list__icon">
          <PhoneIcon />
        </span>
        <span className="roster-list__text">{text}</span>
      </span>
    );
  }
  return (
    <span className="roster-list__text" title={text}>
      {text}
    </span>
  );
}
