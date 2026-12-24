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
