import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { ApplicantLink } from "./ApplicantLink";

export type NameTone = "male" | "female" | "none";

/**
 * 사람 이름 한 칸 (조 편성·숙소·차량 공통, #1088): 배경 없는 굵은 글자와 이름 앞 6px 성별 점(남 파랑, 여 분홍).
 * 성별을 모르면 점 자리만 비워 이름이 다른 줄과 같은 x에서 시작한다. `mark={false}`는 성별을 다루지 않는 화면(차량)이라
 * 점 자리도 두지 않는다. `fit`: 이름은 한 줄, 잘리지 않게 — 칸보다 긴 이름만 글자를 10px까지 줄이고(fitName), 그래도
 * 넘치는 극단적인 이름만 말줄임되며 title에 전체 이름이 있다.
 */
export function PersonName({
  label,
  applicationId,
  tone,
  genderLabel,
  leader = false,
  deputy = false,
  mark = true,
  fit = false,
  title,
  children,
}: {
  label: string;
  /** The name opens 신청 상세 (I6 #348); null where pressing the name picks the person instead. */
  applicationId: string | null;
  tone: NameTone;
  genderLabel?: string | null;
  leader?: boolean;
  /** 부조장: 조장과 다른 이름 색. */
  deputy?: boolean;
  mark?: boolean;
  fit?: boolean;
  title?: string;
  /** Extra marks after the name (새가족 '새'). */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useNameFit(ref, fit, label);
  const classes = ["event-groups__pill-name", "event-groups__pill-name--dot", `event-groups__pill-name--${tone}`];
  if (leader) classes.push("event-groups__pill-name--leader");
  else if (deputy) classes.push("event-groups__pill-name--deputy");
  if (!mark) classes.push("event-groups__pill-name--nomark");
  return (
    <span ref={ref} className={classes.join(" ")} title={title ?? (fit ? label : undefined)}>
      <ApplicantLink applicationId={applicationId} className="event-groups__name">
        {label}
      </ApplicantLink>
      {genderLabel ? <span className="event-groups__visually-hidden"> ({genderLabel})</span> : null}
      {children}
    </span>
  );
}

const NAME_FIT_MIN = 10;

/** Sub-pixel check: scrollWidth/clientWidth are rounded, so a name 0.4px too wide would read as fitting yet show "…". */
function nameOverflows(name: HTMLElement): boolean {
  const range = document.createRange();
  range.selectNodeContents(name);
  if (typeof range.getBoundingClientRect !== "function") return name.scrollWidth > name.clientWidth;
  return range.getBoundingClientRect().width > name.getBoundingClientRect().width + 0.01;
}

/**
 * Starts from the name's own CSS size (12px on a 조 카드) and steps down 0.5px to 10px while the name is wider than its
 * room. The line height stays in CSS, so the row height and the bar do not move. A name still too wide at 10px (an
 * overly long one) ends in "…", with the full name in the title.
 */
function fitName(pill: HTMLElement) {
  const name = pill.querySelector<HTMLElement>(".event-groups__name");
  if (!name) return;
  name.style.fontSize = "";
  let size = parseFloat(getComputedStyle(name).fontSize);
  if (!Number.isFinite(size)) return;
  while (size > NAME_FIT_MIN && nameOverflows(name)) {
    size = Math.max(NAME_FIT_MIN, size - 0.5);
    name.style.fontSize = `${size}px`;
  }
}

function useNameFit(ref: RefObject<HTMLElement | null>, enabled: boolean, key: string) {
  useLayoutEffect(() => {
    const pill = ref.current;
    if (!enabled || !pill) return;
    const refit = () => fitName(pill);
    refit();
    // The web font can arrive after the first fit and change every name's width without resizing the column.
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.addEventListener?.("loadingdone", refit);
    void fonts?.ready.then(refit);
    const room = pill.parentElement;
    const observer = room && typeof ResizeObserver !== "undefined" ? new ResizeObserver(refit) : null;
    if (room) observer?.observe(room);
    return () => {
      observer?.disconnect();
      fonts?.removeEventListener?.("loadingdone", refit);
    };
  }, [ref, enabled, key]);
}
