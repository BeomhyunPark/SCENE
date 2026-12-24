import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import "./RowMenu.css";

export type RowMenuItem = {
  label: string;
  /** What choosing the item brings, one line each, under its name. Not part of the item's name. */
  details?: readonly string[];
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Starts a new group: a divider sits before it. */
  separated?: boolean;
};

/**
 * "⋯" row menu (SCENE DS Menu 37:47): one trigger at the end of a list row opens the row's actions.
 * The menu takes focus on open, moves with the arrow keys, Home and End, and closes on Escape, Tab,
 * or a click outside. Choosing an item puts focus back on the trigger first, so a dialog opened from
 * the item returns focus there when it closes. Danger items sit after a divider.
 */
export function RowMenu({
  label,
  items,
  disabled = false,
  trigger,
}: {
  label: string;
  items: RowMenuItem[];
  disabled?: boolean;
  /** A trigger other than "⋯" (the 명찰 편집기's 참가자 정보 tile); the menu then opens under its left edge. */
  trigger?: {
    className: string;
    content: ReactNode;
    /** The content is an icon or dots, so `label` names the button (a text trigger names itself). */
    labelled?: boolean;
    /** "end" opens the menu under the trigger's right edge. */
    align?: "end";
  };
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonsIn = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];

  useEffect(() => {
    if (!open) return;
    buttonsIn()[0]?.focus({ preventScroll: true });
    // A tall menu opened near the bottom of the screen would be cut off: bring all of it into view,
    // after the click that opened it is done.
    const frame = requestAnimationFrame(() => menuRef.current?.scrollIntoView?.({ block: "nearest" }));
    function onPointer(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = buttonsIn();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const move = (to: number) => {
      event.preventDefault();
      buttons[(to + buttons.length) % buttons.length]?.focus();
    };
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(buttons.length - 1);
    else if (event.key === "Escape") {
      // Keeps an enclosing dialog's Escape handler from closing it too.
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") setOpen(false);
  }

  const plain = items.filter((item) => !item.danger);
  const danger = items.filter((item) => item.danger);
  const render = (item: RowMenuItem, index: number) => {
    const button = (
      <button
        key={item.label}
        type="button"
        role="menuitem"
        tabIndex={-1}
        aria-label={item.details ? item.label : undefined}
        aria-describedby={item.details ? `${menuId}-${item.label}` : undefined}
        disabled={item.disabled}
        className={item.danger ? "row-menu__item row-menu__item--danger scene-press scene-press--row scene-press--inset" : "row-menu__item scene-press scene-press--row scene-press--inset"}
        onClick={() => {
          close();
          item.onSelect();
        }}
      >
        {item.label}
        {item.details ? (
          <span className="row-menu__details" id={`${menuId}-${item.label}`}>
            {item.details.map((detail) => (
              <span key={detail}>{detail}</span>
            ))}
          </span>
        ) : null}
      </button>
    );
    if (!item.separated || index === 0) return button;
    return [<div key={`${item.label}-divider`} className="row-menu__divider" role="separator" />, button];
  };
  return (
    <div className="row-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={trigger ? trigger.className : "row-menu__trigger scene-press scene-press--quiet"}
        aria-label={trigger && !trigger.labelled ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {trigger ? (
          trigger.content
        ) : (
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="4.5" cy="10" r="1.5" fill="currentColor" />
            <circle cx="10" cy="10" r="1.5" fill="currentColor" />
            <circle cx="15.5" cy="10" r="1.5" fill="currentColor" />
          </svg>
        )}
      </button>
      {open ? (
        <div ref={menuRef} id={menuId} className={[!trigger ? "row-menu__menu" : trigger.align === "end" ? "row-menu__menu row-menu__menu--compact" : "row-menu__menu row-menu__menu--start", items.some((item) => item.details) ? "row-menu__menu--detailed" : ""].join(" ").trim()} role="menu" aria-label={label} onKeyDown={onMenuKey}>
          {plain.map(render)}
          {plain.length > 0 && danger.length > 0 ? <div className="row-menu__divider" role="separator" /> : null}
          {danger.map(render)}
        </div>
      ) : null}
    </div>
  );
}
