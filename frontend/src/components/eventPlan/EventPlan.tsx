import { useMemo, useState } from "react";
import { PlanInput, type PlanMode } from "./PlanInput";
import { PlanReview } from "./PlanReview";
import { PageIcon } from "./PageIcon";
import { NO_LABELS, coverText, learn, textLines } from "./planMask";
import { sentImages } from "./planPages";
import { usePlanFiles } from "./usePlanFiles";
import { usePlanReading } from "./usePlanReading";
import "./EventPlan.css";

/** The way in, over the kinds of 새 행사 만들기 (DEC-191). */
export function PlanEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="event-plan__entry scene-press scene-press--card" onClick={onOpen}>
      <PageIcon />
      <span className="event-plan__entry-words">
        <span className="event-plan__entry-title">기획서로 만들기</span>
        <span className="event-plan__entry-sub">PDF나 사진으로</span>
      </span>
      <span className="scene-sparkle event-plan__spark" aria-hidden="true" />
    </button>
  );
}

/**
 * 기획서로 행사 만들기 (DEC-191): last year's plan goes in, and the event, its timetable, tasks and
 * application form come out for the operator to look over. The pages stay here while they do.
 */
export function EventPlan({ spaceId, onBack, onPlanLimit }: { spaceId: string; onBack: () => void; onPlanLimit: (limit: number) => void }) {
  const [mode, setMode] = useState<PlanMode>("files");
  const [text, setText] = useState("");
  const files = usePlanFiles();
  const textLabels = useMemo(() => learn([textLines(text)], NO_LABELS), [text]);
  const reading = usePlanReading(spaceId, onPlanLimit);
  const byText = mode === "text";

  if (reading.state !== "none") {
    return (
      <PlanReview
        spaceId={spaceId}
        source={byText ? { text } : { pages: files.pages }}
        read={reading.read}
        reading={reading.state === "reading"}
        note={reading.failure}
        onAgain={reading.clear}
        onPlanLimit={onPlanLimit}
      />
    );
  }
  return (
    <PlanInput
      spaceId={spaceId}
      mode={mode}
      onMode={setMode}
      text={text}
      onText={setText}
      labels={byText ? textLabels : files.labels}
      files={files}
      failure={reading.failure}
      onBack={onBack}
      onRead={() =>
        void reading.start(
          async () => (byText ? { text: coverText(text.trim(), textLabels), images: [] } : { text: "", images: await sentImages(files.pages) }),
          byText ? textLabels : files.labels,
        )
      }
    />
  );
}
