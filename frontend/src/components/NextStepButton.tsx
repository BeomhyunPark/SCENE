import type { EventDetail } from "../api/events";
import type { NextStep } from "../api/nextSteps";
import { Button } from "./Button";
import { EventStartButton } from "./EventStartButton";
import { useSay } from "./eventWordsContext";
import { NEXT_STEP_COPY, START_BUTTON } from "./nextStepCopy";
import { AddressButton } from "./ParticipantAddress";

/** The one button of a 지금 할 일 line (DEC-122). */
export function NextStepButton({
  event,
  step,
  variant,
  opening,
  onOpen,
  errorClassName,
}: {
  event: EventDetail;
  step: NextStep;
  variant: "primary" | "secondary";
  /** The line being opened: none can be pressed meanwhile. */
  opening: string | null;
  onOpen: (step: NextStep) => Promise<void>;
  errorClassName: string;
}) {
  const t = useSay();
  if (step.action === "START_EVENT") return <EventStartButton event={event} size={32} errorClassName={errorClassName} />;
  if (step.action === "SHARE_ADDRESS") return <AddressButton eventId={event.eventId} variant={variant} size={32} />;
  return (
    <Button
      type="button"
      variant={variant}
      size={32}
      loading={opening === step.action}
      disabled={opening !== null}
      onClick={() => void onOpen(step)}
    >
      {t(step.feature ? START_BUTTON[step.feature] : NEXT_STEP_COPY[step.action].button)}
    </Button>
  );
}
