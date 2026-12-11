import { useState } from "react";
import type { ColumnDef } from "./model";
import { isOperatorColumn, type SheetRowRef } from "./sheet";
import type { Menu } from "./sheetGridTypes";
import type { SheetEditor } from "./useRosterSheet";

export function SheetMenu({
  menu,
  column,
  rowRef,
  editor,
  free,
  letter,
  selectedOperatorRows,
  sorted,
  filtered,
  hiddenColumns,
  onClose,
  onSort,
  onHide,
  onShow,
  onFilter,
  onOpen,
  onEditRow,
  onCopy,
  onCut,
  onClear,
  operatorIndex,
}: {
  menu: NonNullable<Menu>;
  column: ColumnDef | undefined;
  rowRef: SheetRowRef | undefined;
  editor: SheetEditor;
  free: boolean;
  letter: string;
  selectedOperatorRows: string[];
  sorted: boolean;
  filtered: boolean;
  hiddenColumns: ColumnDef[];
  onClose: () => void;
  onSort: (dir: "asc" | "desc" | null) => void;
  onHide: () => void;
  onShow: (id: string) => void;
  onFilter: (clear?: boolean) => void;
  onOpen: () => void;
  onEditRow?: () => void;
  onCopy: () => void;
  onCut: () => void;
  onClear: () => void;
  operatorIndex: (id: string) => number;
}) {
  const [renaming, setRenaming] = useState(false);
  const [showing, setShowing] = useState(false);
  const [label, setLabel] = useState(column?.label ?? "");
  if (!column) return null;
  const operator = isOperatorColumn(column.id);
  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const item = (text: string, fn: () => void, disabled = false) => (
    <button type="button" role="menuitem" disabled={disabled} onClick={act(fn)}>
      {text}
    </button>
  );
  const style = { left: Math.min(menu.x, window.innerWidth - 240), top: Math.min(menu.y, window.innerHeight - 360) };
  const may = editor.mayWrite;
  return (
    <div className="sheet-menu" role="menu" aria-label="칸 메뉴" style={style} onKeyDown={(event) => event.key === "Escape" && onClose()}>
      {menu.kind === "column" && free ? (
        <>
          {item("왼쪽에 열 삽입", () => editor.addColumn(leftOf(column.id)), !may)}
          {item("오른쪽에 열 삽입", () => editor.addColumn(column.id), !may)}
          <hr />
          {item("오름차순 정렬 (가→하)", () => onSort("asc"))}
          {item("내림차순 정렬 (하→가)", () => onSort("desc"))}
          {sorted ? item("정렬 해제", () => onSort(null)) : null}
          {item("필터", () => onFilter())}
          {filtered ? item("필터 해제", () => onFilter(true)) : null}
          <hr />
          {item(`${letter}열 삭제`, () => {
            if (window.confirm(`${letter}열과 그 안의 값을 지울까요? Ctrl+Z로 되돌릴 수 있어요.`)) editor.deleteColumn(column.id);
          }, !may)}
        </>
      ) : menu.kind === "column" ? (
        <>
          {renaming ? (
            <form
              className="sheet-menu__rename"
              onSubmit={(event) => {
                event.preventDefault();
                editor.renameColumn(column.id, label);
                onClose();
              }}
            >
              <input aria-label="열 이름" autoFocus value={label} maxLength={100} onChange={(event) => setLabel(event.target.value)} />
              <button type="submit">저장</button>
            </form>
          ) : null}
          {operator && may ? (
            <button type="button" role="menuitem" onClick={() => setRenaming(true)}>
              열 이름 바꾸기
            </button>
          ) : null}
          {may && column.id !== "person" ? item("왼쪽에 열 삽입", () => editor.addColumn(leftOf(column.id))) : null}
          {may ? item("오른쪽에 열 삽입", () => editor.addColumn(column.id)) : null}
          <hr />
          {item("오름차순 정렬 (가→하)", () => onSort("asc"))}
          {item("내림차순 정렬 (하→가)", () => onSort("desc"))}
          {sorted ? item("정렬 해제", () => onSort(null)) : null}
          {item("필터", () => onFilter())}
          {filtered ? item("필터 해제", () => onFilter(true)) : null}
          <hr />
          {column.id !== "person" ? item("열 숨기기", onHide) : null}
          {hiddenColumns.length > 0 ? (
            <button type="button" role="menuitem" aria-expanded={showing} onClick={() => setShowing(!showing)}>
              숨긴 열 보이기 ({hiddenColumns.length})
            </button>
          ) : null}
          {showing ? (
            <span className="sheet-menu sheet-menu--inline" role="group" aria-label="숨긴 열">
              {hiddenColumns.map((hidden) => (
                <button key={hidden.id} type="button" role="menuitem" onClick={act(() => onShow(hidden.id))}>
                  {hidden.label}
                </button>
              ))}
            </span>
          ) : null}
          {operator && may
            ? item("열 삭제", () => {
                if (window.confirm(`"${column.label}" 열과 그 안의 값을 지울까요? Ctrl+Z로 되돌릴 수 있어요.`)) editor.deleteColumn(column.id);
              })
            : null}
        </>
      ) : (
        <>
          {item("잘라내기 (Ctrl+X)", onCut, !may)}
          {item("복사 (Ctrl+C)", onCopy)}
          <span className="sheet-menu__note">붙여넣기는 Ctrl(⌘)+V</span>
          {item("값 지우기", onClear, !may)}
          <hr />
          {rowRef?.kind === "participant" ? (
            <>
              {item("신청 상세 보기", onOpen)}
              {onEditRow ? item("운영 정보 수정 (E)", onEditRow) : null}
            </>
          ) : rowRef?.kind === "operator" && may ? (
            <>
              {item("위에 행 삽입", () => editor.addRows(1, operatorIndex(rowRef.id)))}
              {item("아래에 행 삽입", () => editor.addRows(1, operatorIndex(rowRef.id) + 1))}
              {item(selectedOperatorRows.length > 1 ? `행 ${selectedOperatorRows.length}개 삭제` : "행 삭제", () =>
                editor.deleteRows(selectedOperatorRows.length > 0 ? selectedOperatorRows : [rowRef.id]),
              )}
            </>
          ) : null}
        </>
      )}
    </div>
  );

  function leftOf(id: string): string | null {
    // "Insert left" is "insert right of the column before"; the menu passes the shown order.
    const shown = [...document.querySelectorAll<HTMLElement>("th[data-col]")].map((th) => th.dataset.col!);
    const at = shown.indexOf(id);
    return at > 0 ? shown[at - 1] : null;
  }
}
