import { useEffect, useRef, type ReactNode } from "react";
import "./SidePanel.css";

/**
 * 옆 창 (#1279, Figma P03 참가자 상세 · P11 일정 수정하기): a screen that has its own address opens over the list
 * it belongs to on a desktop, so the list stays where it was. The content brings its own heading. Esc, the ×
 * and the dimmed list close it; a dialog opened from inside (확인 창, 운영 정보 수정) takes the keys first.
 */
export function SidePanel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    function onKey(event: KeyboardEvent) {
      const own = panel.current;
      if (!own || event.defaultPrevented) return;
      // Another dialog is open on top of this one: it handles its own keys.
      const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
      if (dialogs[dialogs.length - 1] !== own) return;
      if (event.key === "Escape") {
        // An open list (Select) closes first.
        if (document.querySelector('[role="listbox"]')) return;
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...own.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter(
        (element) => !element.hasAttribute("disabled") && element.tabIndex !== -1,
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = active === own || !own.contains(active);
      if (event.shiftKey && (outside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus();
    };
  }, []);

  return (
    <div className="side-panel" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={panel} className="side-panel__panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <button type="button" className="side-panel__close scene-press scene-press--quiet" aria-label="닫기" onClick={onClose}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
            <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        <div className="side-panel__body">{children}</div>
      </div>
    </div>
  );
}
