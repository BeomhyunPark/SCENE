import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { dayLabel } from "./taskMonth";
import "./TaskDayMore.css";

const PHONE_QUERY = "(max-width: 640px)";

/** 휴대폰 너비인가. jsdom에는 matchMedia가 없어 false(작은 창)이다. */
function usePhone(): boolean {
  const [phone, setPhone] = useState(() => (typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY).matches : false));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);
  return phone;
}

/**
 * 월 달력의 "+N개"를 누르면 여는 그날 업무 목록 (구글 캘린더의 "더보기"처럼).
 * 넓은 화면에서는 그 날짜 칸 위에 뜨는 작은 창(팝오버), 휴대폰에서는 아래에서 올라오는 창이다.
 * 맨 위에 "12월 9일 (수)", 아래에 그날 업무(호출한 쪽이 순서를 정해 막대로 그려 준다).
 * 바깥을 누르거나 Esc를 누르면 닫히고, 포커스는 창으로 들어갔다가 닫으면 "+N개" 버튼으로 돌아온다.
 */
export function TaskDayMore({
  date,
  trigger,
  container,
  onClose,
  children,
}: {
  date: string;
  /** 연 "+N개" 버튼. 닫을 때 포커스가 돌아가고, 이 버튼을 누르는 것은 바깥 누름으로 치지 않는다. */
  trigger: HTMLElement | null;
  /** 팝오버 위치의 기준이 되는 달력 영역 (position: relative). */
  container: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const phone = usePhone();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  // 팝오버는 그 날짜 칸의 왼쪽 위에 맞추고, 달력 영역을 벗어나면 안으로 당긴다.
  useLayoutEffect(() => {
    if (phone || !container || !trigger) return;
    const cell = trigger.closest<HTMLElement>("[data-date]");
    if (!cell) return;
    const box = container.getBoundingClientRect();
    const at = cell.getBoundingClientRect();
    const width = Math.min(Math.max(at.width, 260), box.width);
    const left = Math.min(Math.max(at.left - box.left, 0), Math.max(box.width - width, 0));
    // 그리기 전에 바로 맞춘다(깜빡임 없음).
    if (panel.current) Object.assign(panel.current.style, { top: `${at.top - box.top}px`, left: `${left}px`, width: `${width}px` });
  }, [phone, container, trigger, date]);

  useEffect(() => {
    const before = trigger;
    const first = panel.current?.querySelector<HTMLElement>("button");
    (first ?? panel.current)?.focus();
    function onKey(event: KeyboardEvent) {
      if (!panel.current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...panel.current.querySelectorAll<HTMLElement>("button, a[href]")].filter((element) => !element.hasAttribute("disabled"));
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const firstItem = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = active === panel.current || !panel.current.contains(active);
      if (event.shiftKey && (outside || active === firstItem)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        firstItem.focus();
      }
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (panel.current?.contains(target) || before?.contains(target)) return;
      closeRef.current();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      if (before?.isConnected) before.focus();
    };
  }, [trigger]);

  // 팝업 안의 누름이 날짜 칸의 "새 업무 만들기" 끌기로 번지지 않게 한다.
  const stop = { onPointerDown: (event: React.SyntheticEvent) => event.stopPropagation(), onPointerUp: (event: React.SyntheticEvent) => event.stopPropagation() };

  // 팝오버와 시트는 같은 div 자리를 쓰므로 key를 달리해, 팝오버에 직접 준 위치(style)가 시트로 새지 않게 한다.
  const dialog = (
    <div
      key={phone ? "sheet-panel" : "popover"}
      ref={panel}
      className={`task-day-more ${phone ? "task-day-more--sheet" : "task-day-more--popover"}`}
      role="dialog"
      aria-modal={phone ? true : undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      {...(phone ? {} : stop)}
    >
      <h4 id={titleId} className="task-day-more__title">
        {dayLabel(date)}
      </h4>
      <div className="task-day-more__tasks">{children}</div>
    </div>
  );
  if (!phone) return dialog;
  return (
    <div key="sheet" className="task-day-more__backdrop" {...stop}>
      {dialog}
    </div>
  );
}
