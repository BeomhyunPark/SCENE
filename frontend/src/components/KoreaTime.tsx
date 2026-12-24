import "./KoreaTime.css";

/** "한국 시간" on an item in Korea time; nothing otherwise. */
export function KoreaTimeTag({ item, className }: { item: { koreaTime: boolean }; className?: string }) {
  if (!item.koreaTime) return null;
  return <span className={className ? `korea-time-tag ${className}` : "korea-time-tag"}>한국 시간</span>;
}

/** The other clock in small type beside the time. */
export function OtherClock({ text }: { text: string | null }) {
  return text ? <span className="korea-time-other">{text}</span> : null;
}

type Clock = { startTime: string; endTime: string | null; endsNextDay: boolean };

/**
 * The time in a timetable block. The block sits on the event's local hour, so it reads that hour; an item
 * in Korea time adds its Korea start as "한국 09:00", and a border-day move keeps its quiet other clock.
 */
export function GridClock({ item, grid, other, clockClassName }: { item: Clock & { koreaTime: boolean }; grid: Clock; other: string | null; clockClassName?: string }) {
  const end = grid.endTime ? `–${grid.endTime}${grid.endsNextDay ? " (다음 날)" : ""}` : "";
  return (
    <>
      {clockClassName ? (
        <span className={clockClassName}>
          {grid.startTime}
          <span className="timetable__time-end">{end}</span>
        </span>
      ) : (
        <>
          {grid.startTime}
          <span className="timetable__time-end">{end}</span>
        </>
      )}
      {item.koreaTime ? <span className="korea-time-tag">한국 {item.startTime}</span> : <OtherClock text={other} />}
    </>
  );
}
