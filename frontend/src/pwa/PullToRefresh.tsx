import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { ConfirmDialog, DialogAction } from "../components/ConfirmDialog";
import { isStandalone } from "./installPrompt";
import "./PullToRefresh.css";

/**
 * 당겨서 새로고침 (#1407): the app added to the home screen has no address bar and no browser
 * pull-to-refresh, so pulling the page down from the top reloads it there. A browser tab keeps its own
 * pull-to-refresh, so this stays off there and the two never stack.
 *
 * A pull counts only from the very top of the page, with one finger, while no field is being typed in,
 * no dialog is open and nothing scrolled under the finger. If something was typed on this screen,
 * letting go asks first so a half-filled form is not thrown away.
 */

/** Finger travel is halved so the circle moves a little slower than the finger. */
const DRAG = 0.5;
/** The circle's travel, in px, past which letting go reloads. */
export const PULL_TRIGGER = 64;
const PULL_MAX = 96;

function isEditable(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement;
}

/** Something between the finger and the page that is itself scrolled down (a drawer, a table, a sheet). */
function scrolledUnder(target: EventTarget | null): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return false;
}

/** A dialog on screen. A closed one kept in the page (the operator drawer) has no box, so it does not count. */
function dialogOpen(): boolean {
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')].some(
    (element) => element.getClientRects().length > 0,
  );
}

/** A field the person typed into, not a search box or a read-only field. */
function countsAsTyping(target: EventTarget | null): boolean {
  if (!isEditable(target as Element | null)) return false;
  if (target instanceof HTMLInputElement && (target.type === "search" || target.readOnly)) return false;
  return true;
}

function reloadPage(): void {
  window.location.reload();
}

export function PullToRefresh({ enabled = isStandalone(window), reload = reloadPage }: { enabled?: boolean; reload?: () => void }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [asking, setAsking] = useState(false);
  const typed = useRef(false);
  const { pathname } = useLocation();

  // A new screen starts clean; so does a form that was just sent.
  useEffect(() => {
    typed.current = false;
  }, [pathname]);

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    root.classList.add("scene-pull-refresh");

    let startY: number | null = null;
    let distance = 0;

    const onInput = (event: Event) => {
      if (countsAsTyping(event.target)) typed.current = true;
    };
    const onSubmit = () => {
      typed.current = false;
    };
    const onStart = (event: TouchEvent) => {
      startY = null;
      distance = 0;
      if (event.touches.length !== 1) return;
      if (window.scrollY > 0) return;
      if (isEditable(document.activeElement) || dialogOpen() || scrolledUnder(event.target)) return;
      startY = event.touches[0].clientY;
    };
    const onMove = (event: TouchEvent) => {
      if (startY === null) return;
      if (event.touches.length !== 1 || window.scrollY > 0) {
        startY = null;
        distance = 0;
        setPull(0);
        return;
      }
      distance = Math.min(PULL_MAX, Math.max(0, (event.touches[0].clientY - startY) * DRAG));
      setPull(distance);
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      const reached = distance >= PULL_TRIGGER;
      distance = 0;
      setPull(0);
      if (!reached) return;
      if (typed.current) {
        setAsking(true);
        return;
      }
      setRefreshing(true);
      reload();
    };

    document.addEventListener("input", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      root.classList.remove("scene-pull-refresh");
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled, reload]);

  if (!enabled) return null;

  const shown = refreshing ? PULL_TRIGGER : pull;
  const ready = refreshing || pull >= PULL_TRIGGER;

  return (
    <>
      {shown > 0 ? (
        <div
          className={`scene-pull-refresh__circle${ready ? " scene-pull-refresh__circle--ready" : ""}${refreshing ? " scene-pull-refresh__circle--spinning" : ""}`}
          style={{ transform: `translate(-50%, ${shown}px)`, opacity: Math.min(1, shown / PULL_TRIGGER) }}
          role={refreshing ? "status" : undefined}
          aria-label={refreshing ? "새로고침 중" : undefined}
          data-testid="pull-refresh"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style={refreshing ? undefined : { transform: `rotate(${(pull / PULL_TRIGGER) * 270}deg)` }}>
            <path d="M16 10a6 6 0 1 1-1.76-4.24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M16 3v3.5h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      ) : null}
      {asking ? (
        <ConfirmDialog
          title="새로고침할까요?"
          dismiss="취소"
          touch
          onClose={() => setAsking(false)}
          actions={
            <DialogAction
              variant="primary"
              onClick={() => {
                setAsking(false);
                setRefreshing(true);
                reload();
              }}
            >
              새로고침
            </DialogAction>
          }
        >
          <p>적던 내용은 사라져요.</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
