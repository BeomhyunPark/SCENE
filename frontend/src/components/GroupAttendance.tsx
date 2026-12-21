import type { AttendanceSlot, BoardParticipant } from "../api/groups";
import {
  slotDays,
  slotFullLabel,
  slotHeadcount,
  slotRuns,
  slotRunsText,
  slotShortLabel,
} from "./groupBoardView";
import { useSay } from "./eventWordsContext";

/**
 * 참석 막대 (#318) on the 조 편성 board. Columns are the form setup's day-by-day meal·worship slots (#315),
 * not morning/afternoon/evening. Each person's row draws the continuous runs of slots they attend, as the
 * retreat app did, on a thin track as in Figma 136:9047: attended cells are coloured, absent cells are a light
 * grey fill. There is no half cell: a slot is attended or not. Coloured cells are green for 전체 참석 and amber
 * otherwise, and the attendance tag and the bar's label carry the same meaning without colour. With no
 * `slots` nothing renders and the screen keeps only the tag; with `slotIds: null` the row says "참석 칸 모름".
 */
export function SlotLegend({ slots }: { slots: AttendanceSlot[] | null }) {
  const t = useSay();
  if (!slots || slots.length === 0) return null;
  return (
    <p className="event-groups__slot-legend">
      <span className="event-groups__legend-item">
        <span className="event-groups__slot-cell event-groups__slot-cell--on event-groups__slot-cell--full" aria-hidden="true" />
        전체 참석
      </span>
      <span className="event-groups__legend-item">
        <span className="event-groups__slot-cell event-groups__slot-cell--on event-groups__slot-cell--partial" aria-hidden="true" />
        부분 참석
      </span>
      <span className="event-groups__legend-item">
        <span className="event-groups__slot-cell" aria-hidden="true" />
        미참석
      </span>
      <span className="event-groups__legend-note">{t`칸: 아침·점심·저녁·집회`}</span>
    </p>
  );
}

/**
 * Day boundaries over a card's bars, on the bars' columns. With `lead` it is the 조 카드 date axis (Figma
 * 143:9357): the lead word over the name column and each date centred over its own days' cells. Without it
 * (크게 보기) narrow heads show only the ticks and the dates appear when there is room.
 */
export function SlotHeader({
  slots,
  lead,
  axis = false,
}: {
  slots: AttendanceSlot[] | null;
  /** 조 카드: the word over the name column (the axis shares the card's two-column grid). */
  lead?: string;
  /** 숙소 방 카드: the same '22일' axis over full-width bars, without a name column. */
  axis?: boolean;
}) {
  if (!slots || slots.length === 0) return null;
  const head = (
    <div className="event-groups__slot-head" aria-hidden="true" style={{ ["--slot-count" as string]: slots.length }}>
      {slotDays(slots).map((day) => (
        <span key={day.day} className="event-groups__slot-day" style={{ gridColumn: `span ${day.count}` }} title={day.label}>
          <span className="event-groups__slot-day-wide">{day.short}</span>
        </span>
      ))}
    </div>
  );
  if (lead === undefined && !axis) return head;
  // 조 카드 축은 Figma처럼 짧게 '22일'. 날짜가 없는 칸 설정은 '1일차' 그대로.
  return (
    <div className={`event-groups__slot-axis${lead === undefined ? " event-groups__slot-axis--full" : ""}`} aria-hidden="true">
      {lead !== undefined ? <span className="event-groups__slot-axis-lead">{lead}</span> : null}
      <div className="event-groups__slot-head" style={{ ["--slot-count" as string]: slots.length }}>
        {slotDays(slots).map((day) => (
          <span key={day.day} className="event-groups__slot-day" style={{ gridColumn: `span ${day.count}` }} title={day.label}>
            {dayOfMonth(day.short)}
          </span>
        ))}
      </div>
    </div>
  );
}

function dayOfMonth(short: string): string {
  const match = /^\d+\/(\d+)$/.exec(short);
  return match ? `${match[1]}일` : short;
}

export function AttendanceBar({ slots, person }: { slots: AttendanceSlot[] | null; person: Pick<BoardParticipant, "attendance" | "slotIds"> }) {
  if (!slots || slots.length === 0) return null;
  if (person.slotIds === null) return <span className="event-groups__slot-unknown">참석 칸 모름</span>;
  const runs = slotRuns(slots, person.slotIds);
  const tone = person.attendance === "FULL" ? "full" : "partial";
  const label = slotRunsText(slots, person.slotIds);
  return (
    <span className="event-groups__slot-bar" role="img" aria-label={label} title={label} style={{ ["--slot-count" as string]: slots.length }}>
      {slots.map((slot, index) => {
        const run = runs.find((item) => index >= item.start && index <= item.end);
        const classes = ["event-groups__slot-cell"];
        if (run) {
          classes.push("event-groups__slot-cell--on", `event-groups__slot-cell--${tone}`);
        }
        return <span key={slot.slotId} className={classes.join(" ")} />;
      })}
    </span>
  );
}

/**
 * 시간대별 인원 at the bottom of a card (#343): a small table across the whole card width — dates, slot
 * names, then the members attending each slot, so two-digit counts read across. A slot with fewer people
 * than the group is marked (bold, accent, and "n명 빠짐" in words); "모름" people are counted apart.
 */
export function SlotHeadcount({
  slots,
  members,
  compact = false,
}: {
  slots: AttendanceSlot[] | null;
  members: Pick<BoardParticipant, "slotIds">[];
  /** 조 카드(Figma 143:9363): one row of counts under the bars' own columns; dates and slot names stay in the table for screen readers. */
  compact?: boolean;
}) {
  if (!slots || slots.length === 0) return null;
  const { counts, unknown } = slotHeadcount(slots, members);
  const known = members.length - unknown;
  const classes = ["event-groups__headcount"];
  if (compact) classes.push("event-groups__headcount--compact");
  if (compact && Math.max(...counts) >= 10) classes.push("event-groups__headcount--tight");
  return (
    <div className={classes.join(" ")} style={compact ? { ["--slot-count" as string]: slots.length } : undefined}>
      <p className="event-groups__headcount-title">
        시간대별 인원
        {unknown > 0 ? <span className="event-groups__headcount-unknown"> · 모름 {unknown}</span> : null}
      </p>
      <table className="event-groups__headcount-table" aria-label="시간대별 인원">
        <thead className={compact ? "event-groups__visually-hidden" : undefined}>
          <tr>
            {slotDays(slots).map((day) => (
              <th key={day.day} colSpan={day.count} scope="colgroup" title={day.label}>
                {day.short}
              </th>
            ))}
          </tr>
          <tr>
            {slots.map((slot) => (
              <th key={slot.slotId} scope="col" title={slotFullLabel(slot)}>
                {slotShortLabel(slot)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {slots.map((slot, index) => {
              const missing = known - counts[index];
              return (
                <td
                  key={slot.slotId}
                  className={missing > 0 ? "event-groups__headcount-short" : undefined}
                  title={`${slotFullLabel(slot)} ${counts[index]}명${missing > 0 ? ` · ${missing}명 빠짐` : ""}`}
                >
                  {counts[index]}
                  {missing > 0 ? <span className="event-groups__visually-hidden"> ({missing}명 빠짐)</span> : null}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
