import { useEffect, useRef, type RefObject } from "react";

function focusableIn(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter(
    (element) => !element.hidden && element.tabIndex !== -1 && !element.hasAttribute("disabled"),
  );
}

/** The open dialogs, the last one on top: a photo opened over 신청서 예시 takes the keys alone. */
const open: symbol[] = [];

/** A modal's keyboard: focus moves in and back out, Tab stays inside, Escape closes. */
export function useDialogFocus(dialogRef: RefObject<HTMLElement | null>, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    // A field marked data-autofocus (the invite email) takes the first focus so typing starts at once (#525).
    (dialog?.querySelector<HTMLElement>("[data-autofocus]") ?? dialog)?.focus();
    const self = Symbol("dialog");
    open.push(self);
    function onKey(event: KeyboardEvent) {
      if (open.at(-1) !== self) return;
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = focusableIn(dialog);
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const atEdge = active === dialog || !dialog.contains(active);
      if (event.shiftKey) {
        if (atEdge || active === first) {
          event.preventDefault();
          last.focus();
        }
        return;
      }
      if (atEdge || active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      open.splice(open.indexOf(self), 1);
      previouslyFocused?.focus();
    };
  }, [dialogRef]);
}
