import { isLocalTime, timeZoneLabel } from "./eventTimeZone";
import "./LocalTimeTag.css";

/**
 * "현지 시각" beside event times when the event is not in Seoul (DEC-131). Nothing for a Seoul event.
 * The zone's name is the title only, never a sentence on the screen.
 */
export function LocalTimeTag({ timeZone, className }: { timeZone: string | null | undefined; className?: string }) {
  if (!isLocalTime(timeZone)) return null;
  return (
    <span className={className ? `local-time-tag ${className}` : "local-time-tag"} title={timeZoneLabel(timeZone!)}>
      현지 시각
    </span>
  );
}
