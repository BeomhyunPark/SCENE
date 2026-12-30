import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { breakAtCaret, composing } from "./sheetGridHelpers";
import type { Editing } from "./sheetGridTypes";

/**
 * The selected cell's one text field: hidden while the cell is only selected, the editor once text
 * arrives. Being the same element throughout, a Hangul syllable begun on a selected cell keeps
 * composing in it. Only the selected (or edited) cell renders it.
 */
export function CellField({
  label,
  text,
  r,
  c,
  editing,
  colors,
  complete,
  onType,
  onCompositionStart,
  onCompositionEnd,
  onEditChange,
  onEditKey,
  onEditBlur,
}: {
  label: string;
  text: string;
  r: number;
  c: number;
  editing: Editing | null;
  /** The formula's references are colored over the editor (#946). */
  colors: boolean;
  /** Tab's function-name completion of the text, when one is offered. */
  complete: ((value: string) => string) | null;
  onType: (r: number, c: number, text: string) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onEditChange: (text: string) => void;
  onEditKey: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onEditBlur: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const on = editing !== null;
  const opened = on && !editing.typed;
  useLayoutEffect(() => {
    // The editor has the focus (a composition is already in it, so this moves nothing then). Opened
    // with Enter, F2 or a double click, the caret goes after the text; a typed edit is left alone,
    // since moving the caret would break a syllable still being composed.
    const el = field.current;
    if (!on || !el) return;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    if (opened) el.setSelectionRange(el.value.length, el.value.length);
  }, [on, opened]);
  return (
    <textarea
      ref={field}
      className={editing ? (colors ? "sheet-editor has-colors" : "sheet-editor") : "sheet-catcher"}
      data-point-end={editing?.point?.end}
      aria-label={editing ? `${label} 수정하기` : `${label} ${text}`.trim()}
      tabIndex={-1}
      rows={1}
      spellCheck={editing ? undefined : false}
      value={editing ? editing.text : ""}
      onChange={(event) => (editing ? onEditChange(event.target.value) : event.target.value && onType(r, c, event.target.value))}
      onCompositionStart={() => {
        onCompositionStart();
        if (!editing) onType(r, c, "");
      }}
      onCompositionEnd={onCompositionEnd}
      onKeyDown={
        editing
          ? (event) => {
              if (!composing(event) && event.key === "Tab" && complete) {
                event.preventDefault();
                onEditChange(complete(editing.text));
                return;
              }
              if (!composing(event) && event.key === "Enter" && event.altKey) {
                event.preventDefault();
                onEditChange(breakAtCaret(event.currentTarget));
                return;
              }
              onEditKey(event);
            }
          : undefined
      }
      onBlur={editing ? onEditBlur : undefined}
    />
  );
}
