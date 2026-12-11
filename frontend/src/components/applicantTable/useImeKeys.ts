import { useCallback, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { composing, justNow } from "./sheetGridHelpers";
import type { Cell, Editing, ImeKey } from "./sheetGridTypes";

const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/**
 * The editor's keys. While a syllable is composed the IME owns Enter, Tab and the arrows; the key
 * is remembered and replayed once the syllable is committed, and a second, plain copy of the same
 * key that some browsers send right after is swallowed, so a key never commits or moves twice.
 * `echo` is also asked by the sheet's own key handler, since the repeat may land on the next cell.
 */
export function useImeKeys(editing: Editing | null, cur: Cell, commitEdit: (next?: Cell) => void, cancelEdit: () => void) {
  const ime = useRef<{ pending: ImeKey | null; done: { name: string; at: number } | null }>({ pending: null, done: null });
  function editAction(name: string, shift: boolean, alt: boolean, ctrl: boolean): (() => void) | null {
    if (!editing) return null;
    if ((name === "Enter" || name === "NumpadEnter") && !alt) return () => commitEdit({ r: cur.r + (shift ? -1 : 1), c: cur.c });
    if (name === "Tab") return () => commitEdit({ r: cur.r, c: cur.c + (shift ? -1 : 1) });
    // Typed straight into a cell, the arrows commit and move; a formula keeps them for its text.
    const step = ARROWS[name];
    if (step && editing.typed && !editing.text.startsWith("=") && !shift && !alt && !ctrl) return () => commitEdit({ r: cur.r + step[0], c: cur.c + step[1] });
    return null;
  }
  const replay = useRef<(key: ImeKey) => void>(() => {});
  useLayoutEffect(() => {
    replay.current = (key) => editAction(key.name, key.shift, false, false)?.();
  });
  /** The plain repeat of a key already replayed after a composition; it may land on the next cell. */
  function echo(event: KeyboardEvent<HTMLElement>): boolean {
    const done = ime.current.done;
    ime.current.done = null;
    if (!done || done.name !== event.key || !justNow(done.at)) return false;
    event.preventDefault();
    return true;
  }
  function editKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    const native = event.nativeEvent;
    if (composing(event)) {
      if (editAction(native.code, event.shiftKey, event.altKey, event.ctrlKey || event.metaKey)) ime.current.pending = { name: native.code, shift: event.shiftKey };
      return;
    }
    if (echo(event)) return;
    ime.current.pending = null;
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
      return;
    }
    const action = editAction(event.key, event.shiftKey, event.altKey, event.ctrlKey || event.metaKey);
    if (!action) return;
    event.preventDefault();
    action();
  }
  const onCompositionStart = useCallback(() => {
    ime.current.pending = null;
    ime.current.done = null;
  }, []);
  const onCompositionEnd = useCallback(() => {
    const key = ime.current.pending;
    if (!key) return;
    // After the browser's last input event, so the committed syllable is in the text.
    setTimeout(() => {
      if (ime.current.pending !== key) return;
      ime.current.pending = null;
      replay.current(key);
      ime.current.done = { name: key.name === "NumpadEnter" ? "Enter" : key.name, at: performance.now() };
    }, 0);
  }, []);
  return { echo, editKey, onCompositionStart, onCompositionEnd };
}
