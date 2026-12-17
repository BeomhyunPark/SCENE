import { useEffect, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { ROSTER_TAB_NAME, TAB_NAME_MAX, TABS_MAX, tabNameProblem, type SheetTab } from "../../api/rosterSheet";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { sentenceLines } from "../sentenceLines";
import { isPointing } from "./pointing";
import "./SheetTabs.css";

/** The participant sheet's place in the tab bar. */
export const ROSTER_TAB_KEY = "";

type Menu = { id: string; x: number; y: number };

/**
 * The tab bar under the 참가 현황 sheet (#855), as in Sheets: 참가자 first and fixed, then the free
 * tabs. + adds a blank tab; a double click (or the tab's menu) renames it; the menu moves or
 * deletes it, and a tab can be dragged to another place. The look is the Tab / Item component of
 * the design system: one underline for the open tab.
 */
export function SheetTabs({
  tabs,
  active,
  mayWrite,
  onPick,
  onAdd,
  onRename,
  onMove,
  onDelete,
}: {
  tabs: readonly SheetTab[];
  /** The open tab's id; ROSTER_TAB_KEY for 참가자. */
  active: string;
  mayWrite: boolean;
  onPick: (id: string) => void;
  /** Adds a tab and returns its id. */
  onAdd: (name: string) => string;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, index: number) => void;
  onDelete: (id: string) => void;
}) {
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [menu, setMenu] = useState<Menu | null>(null);
  const [deleting, setDeleting] = useState<SheetTab | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(".sheet-tabs__menu")) setMenu(null);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  function add() {
    let n = tabs.length + 1;
    while (tabs.some((tab) => tab.name === `시트${n}`)) n++;
    onPick(onAdd(`시트${n}`));
  }

  function finishRename() {
    if (!renaming) return;
    const trouble = tabNameProblem(renaming.text, tabs, renaming.id);
    if (trouble) {
      setProblem(trouble);
      return;
    }
    onRename(renaming.id, renaming.text);
    setRenaming(null);
    setProblem("");
  }

  function openMenu(id: string, event: ReactMouseEvent) {
    if (!mayWrite || id === ROSTER_TAB_KEY) return;
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // The bar sits at the bottom: the menu opens upward from the tab.
    setMenu({ id, x: event.type === "contextmenu" ? event.clientX : box.left, y: event.type === "contextmenu" ? event.clientY : box.top });
  }

  function onTabKey(id: string, event: KeyboardEvent<HTMLButtonElement>) {
    const order = [ROSTER_TAB_KEY, ...tabs.map((tab) => tab.id)];
    const at = order.indexOf(id);
    const go = (to: number) => {
      event.preventDefault();
      const next = order[(to + order.length) % order.length];
      onPick(next);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-sheet-tab="${next}"]`)?.focus());
    };
    if (event.key === "ArrowRight") go(at + 1);
    else if (event.key === "ArrowLeft") go(at - 1);
    else if (event.key === "F2" && mayWrite && id !== ROSTER_TAB_KEY) {
      event.preventDefault();
      setRenaming({ id, text: tabs.find((tab) => tab.id === id)?.name ?? "" });
    }
  }

  const menuTab = menu ? tabs.find((tab) => tab.id === menu.id) : undefined;
  const menuIndex = menuTab ? tabs.indexOf(menuTab) : -1;

  const item = (id: string, name: string) => {
    const selected = id === active;
    const free = id !== ROSTER_TAB_KEY;
    if (renaming?.id === id) {
      return (
        <span key={id} className="sheet-tabs__item is-active">
          <input
            className="sheet-tabs__rename"
            aria-label="탭 이름"
            aria-invalid={problem ? true : undefined}
            autoFocus
            maxLength={TAB_NAME_MAX}
            value={renaming.text}
            size={Math.max(4, [...renaming.text].length + 1)}
            onChange={(event) => {
              setRenaming({ id, text: event.target.value });
              setProblem("");
            }}
            onBlur={() => {
              if (tabNameProblem(renaming.text, tabs, id)) {
                setRenaming(null);
                setProblem("");
              } else finishRename();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                finishRename();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setRenaming(null);
                setProblem("");
              }
            }}
          />
        </span>
      );
    }
    return (
      <span
        key={id}
        role="presentation"
        className={["sheet-tabs__item", selected ? "is-active" : "", dragging === id ? "is-dragging" : "", over === id && dragging !== id ? "is-drop" : ""]
          .filter(Boolean)
          .join(" ")}
        draggable={free && mayWrite}
        onContextMenu={(event) => openMenu(id, event)}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", id);
          setDragging(id);
        }}
        onDragEnd={() => {
          setDragging(null);
          setOver(null);
        }}
        onDragOver={(event) => {
          if (!dragging || !free) return;
          event.preventDefault();
          setOver(id);
        }}
        onDragLeave={() => setOver((before) => (before === id ? null : before))}
        onDrop={(event) => {
          event.preventDefault();
          if (dragging && free && dragging !== id) onMove(dragging, tabs.findIndex((tab) => tab.id === id));
          setDragging(null);
          setOver(null);
        }}
      >
        <button
          type="button"
          role="tab"
          className="sheet-tabs__tab"
          data-sheet-tab={id}
          aria-selected={selected}
          tabIndex={selected ? 0 : -1}
          title={free && mayWrite ? "두 번 눌러 이름 바꾸기" : undefined}
          onMouseDown={(event) => {
            // Mid-formula the editor keeps the focus, so the formula goes along to this tab (#946).
            if (isPointing(document.activeElement)) event.preventDefault();
          }}
          onClick={() => onPick(id)}
          onDoubleClick={() => free && mayWrite && setRenaming({ id, text: name })}
          onKeyDown={(event) => onTabKey(id, event)}
        >
          {name}
        </button>
        {free && mayWrite && selected ? (
          <button type="button" className="sheet-tabs__more" aria-label={`${name} 탭 메뉴`} aria-haspopup="menu" onClick={(event) => openMenu(id, event)}>
            ▾
          </button>
        ) : null}
      </span>
    );
  };

  return (
    <div className="sheet-tabs">
      {mayWrite ? (
        <button
          type="button"
          className="sheet-tabs__add"
          aria-label="시트 추가"
          title={tabs.length >= TABS_MAX ? `탭은 ${TABS_MAX}개까지 만들 수 있어요.` : "시트 추가"}
          disabled={tabs.length >= TABS_MAX}
          onClick={add}
        >
          +
        </button>
      ) : null}
      <div className="sheet-tabs__list" role="tablist" aria-label="시트">
        {item(ROSTER_TAB_KEY, ROSTER_TAB_NAME)}
        {tabs.map((tab) => item(tab.id, tab.name))}
      </div>
      {problem ? (
        <p className="sheet-tabs__problem" role="alert">
          {problem}
        </p>
      ) : null}

      {menu && menuTab ? (
        <div className="sheet-menu sheet-tabs__menu" role="menu" aria-label={`${menuTab.name} 탭 메뉴`} style={{ left: Math.min(menu.x, window.innerWidth - 200), bottom: window.innerHeight - menu.y + 4 }}>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setRenaming({ id: menuTab.id, text: menuTab.name });
              setMenu(null);
            }}
          >
            이름 바꾸기
          </button>
          <button type="button" role="menuitem" disabled={menuIndex <= 0} onClick={() => (onMove(menuTab.id, menuIndex - 1), setMenu(null))}>
            왼쪽으로 옮기기
          </button>
          <button type="button" role="menuitem" disabled={menuIndex >= tabs.length - 1} onClick={() => (onMove(menuTab.id, menuIndex + 1), setMenu(null))}>
            오른쪽으로 옮기기
          </button>
          <hr />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setDeleting(menuTab);
              setMenu(null);
            }}
          >
            삭제
          </button>
        </div>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`'${deleting.name}' 탭을 삭제할까요?`}
          dismiss="취소"
          onClose={() => setDeleting(null)}
          actions={
            <DialogAction
              variant="danger"
              onClick={() => {
                onDelete(deleting.id);
                if (active === deleting.id) onPick(ROSTER_TAB_KEY);
                setDeleting(null);
              }}
            >
              삭제
            </DialogAction>
          }
        >
          {sentenceLines("탭의 모든 칸을 지우며, 되돌릴 수 없어요. 이 탭을 참조하던 수식은 #REF!로 바뀌어요.")}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
