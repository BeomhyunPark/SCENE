import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AiCreditLine } from "./AiCreditLine";
import { AskAnswerView } from "./AskAnswer";
import { AskWait } from "./AskWait";
import { useAsk, useAskTalk, type Ask } from "./askContext";
import type { AskTalk } from "../api/ask";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { CloseIcon } from "./Icon";
import { IconButton } from "./IconButton";
import { sentenceLines } from "./sentenceLines";
import { useDialogFocus } from "./useDialogFocus";
import { useNarrow } from "./usePhone";
import "./AskAi.css";

/**
 * AI에게 묻기 (DEC-193, #1524): the round icon on every screen of an event and its window. On a computer the icon
 * sits in the lower right corner and the window stays open beside the work; on a phone the icon is the last
 * thing in the bottom bar, where it covers no button, and the window comes up over the screen.
 */
const TEXT_MAX = 500;

function Symbol({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 123 123" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round">
        <path d="M25 84.3V46.0667C25 38.8333 29.1333 34.7 36.3667 32.6333L93.2 13" />
        <path d="M98.3667 41.9333V78.1C98.3667 85.3333 94.2333 89.4667 88.0333 91.5333L33.2667 110.133" />
      </g>
    </svg>
  );
}

export function AskOrb({ place }: { place: "bar" | "corner" }) {
  const ask = useAsk();
  const talk = useAskTalk(ask?.eventId ?? null);
  const button = useRef<HTMLButtonElement>(null);
  const open = ask?.open ?? false;
  const wasOpen = useRef(open);
  useEffect(() => {
    // Of the two icons only the one on the screen can take it.
    if (wasOpen.current && !open) button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  if (!ask || !talk.data?.available) return null;
  return (
    <button
      ref={button}
      type="button"
      className={`ask-orb ask-orb--${place} scene-press${ask.asking !== null || ask.making !== null ? " ask-orb--busy" : ""}`}
      aria-label="AI에게 묻기"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => ask.setOpen(!open)}
    >
      <span className="ask-orb__ball">
        <Symbol size={26} />
      </span>
    </button>
  );
}

export function AskPanel() {
  const ask = useAsk();
  const talk = useAskTalk(ask?.eventId ?? null);
  const narrow = useNarrow();
  if (!ask?.open || !ask.eventId || !talk.data?.available) return null;
  const Frame = narrow ? Sheet : Beside;
  return (
    <Frame ask={ask}>
      <Window ask={ask} eventId={ask.eventId} talk={talk.data} onGo={narrow ? () => ask.setOpen(false) : undefined} />
    </Frame>
  );
}

/** Over the screen, on a phone: a dialog like any other. */
function Sheet({ ask, children }: { ask: Ask; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const close = () => ask.setOpen(false);
  useDialogFocus(panel, close);
  useEffect(() => {
    const { body } = document;
    const overflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = overflow;
    };
  }, []);
  return (
    <>
      <div className="ask-panel__scrim" aria-hidden="true" onClick={close} />
      <section ref={panel} className="ask-panel" role="dialog" aria-modal="true" aria-label="AI에게 묻기" tabIndex={-1}>
        {children}
      </section>
    </>
  );
}

/** Beside the work, on a computer: the screen behind it stays in use, so it takes no keys but its own. */
function Beside({ ask, children }: { ask: Ask; children: ReactNode }) {
  const { takeFresh } = ask;
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // Only the press on the icon opens it; the next screen just draws it again.
    if (!takeFresh()) return;
    panel.current?.classList.add("ask-panel--opening");
    panel.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [takeFresh]);
  return (
    <aside
      ref={panel}
      className="ask-panel"
      aria-label="AI에게 묻기"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        ask.setOpen(false);
      }}
    >
      {children}
    </aside>
  );
}

function Window({ ask, eventId, talk, onGo }: { ask: Ask; eventId: string; talk: AskTalk; onGo?: () => void }) {
  const { turns, starts, mayChange } = talk;
  const { readPlace, asking, failure, making } = ask;
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState<"no" | "busy" | "failed">("no");
  const body = useRef<HTMLDivElement>(null);
  const failureId = useId();

  // The newest turn is in view as it is asked and answered, from its first line when it is a long one.
  // Another screen's window opens where the reader was.
  useLayoutEffect(() => {
    const box = body.current;
    if (!box) return;
    const settle = () => {
      const place = readPlace();
      if (place !== null) {
        box.scrollTop = place;
        return;
      }
      const last = box.querySelector<HTMLElement>("li.ask-turn:last-child");
      box.scrollTop = last && last.offsetHeight > box.clientHeight ? last.offsetTop - 8 : box.scrollHeight;
    };
    settle();
    // The credit line comes in under it later and takes some of its height.
    if (typeof ResizeObserver === "undefined") return;
    const sized = new ResizeObserver(settle);
    sized.observe(box);
    return () => sized.disconnect();
  }, [asking, making, readPlace, turns.length]);

  async function startOver() {
    setClearing("busy");
    try {
      await ask.startOver();
      setConfirming(false);
      setClearing("no");
    } catch {
      setClearing("failed");
    }
  }

  return (
    <>
      <header className="ask-panel__head">
        <h2 className="ask-panel__title">AI에게 묻기</h2>
        <span className="ask-panel__tools">
          {turns.length > 0 ? (
            <Button type="button" variant="tertiary" size={32} disabled={asking !== null || making !== null} onClick={() => setConfirming(true)}>
              새 대화
            </Button>
          ) : null}
          <IconButton label="닫기" variant="tertiary" size={40} icon={<CloseIcon />} onClick={() => ask.setOpen(false)} />
        </span>
      </header>
      <div
        ref={body}
        className="ask-panel__body"
        onScroll={(event) => {
          const box = event.currentTarget;
          // At the end it stays at the end, however the next screen draws it.
          ask.keepPlace(box.scrollHeight - box.scrollTop - box.clientHeight < 8 ? null : box.scrollTop);
        }}
      >
        {turns.length === 0 && asking === null ? (
          <div className="ask-panel__start">
            <span className="ask-panel__mark">
              <Symbol size={34} />
            </span>
            <ul className="ask-panel__chips">
              {starts.map((start) => (
                <li key={start}>
                  <button type="button" className="ask-panel__chip scene-press scene-press--chip" onClick={() => ask.send(start)}>
                    {start}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="ask-panel__turns" aria-live="polite">
            {turns.map((turn) => (
              <li key={turn.turnId} className="ask-turn">
                <p className="ask-turn__ask">{turn.text}</p>
                <AskAnswerView ask={ask} eventId={eventId} turn={turn} mayChange={mayChange} onGo={onGo} />
              </li>
            ))}
            {asking !== null ? (
              <li className="ask-turn">
                <p className="ask-turn__ask">{asking}</p>
                <AskWait />
              </li>
            ) : null}
          </ol>
        )}
      </div>
      <Foot ask={ask} eventId={eventId} failureId={failureId} placeholder={mayChange ? "예: 하늘이 내일 저녁에 온대" : undefined}>
        {failure ? (
          <p id={failureId} className="ask-panel__failure" role="alert">
            {sentenceLines(failure)}
          </p>
        ) : null}
      </Foot>
      {confirming ? (
        <ConfirmDialog
          title="새 대화를 시작할까요?"
          dismiss="취소"
          dismissDisabled={clearing === "busy"}
          onClose={() => setConfirming(false)}
          actions={
            <DialogAction variant="danger" loading={clearing === "busy"} disabled={clearing === "busy"} onClick={() => void startOver()}>
              지우고 시작
            </DialogAction>
          }
        >
          <p>지금까지의 대화는 지워져요.</p>
          {clearing === "failed" ? <p role="alert">지우지 못했어요. 다시 시도해 주세요.</p> : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function Foot({
  ask,
  eventId,
  failureId,
  placeholder,
  children,
}: {
  ask: Ask;
  eventId: string;
  failureId: string;
  placeholder?: string;
  children: ReactNode;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    ask.send(ask.draft);
  }
  return (
    <form className="ask-panel__foot" onSubmit={submit}>
      {children}
      <div className="ask-panel__field">
        <input
          type="text"
          className="ask-panel__input"
          aria-label="물어볼 내용"
          aria-describedby={ask.failure ? failureId : undefined}
          placeholder={placeholder}
          value={ask.draft}
          maxLength={TEXT_MAX}
          enterKeyHint="send"
          autoComplete="off"
          onChange={(event) => ask.setDraft(event.target.value)}
        />
        <button type="submit" className="ask-panel__send scene-press" aria-label="보내기" disabled={ask.asking !== null || ask.draft.trim() === ""}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M10 16V4M4.5 9.5 10 4l5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <AiCreditLine eventId={eventId} />
    </form>
  );
}
