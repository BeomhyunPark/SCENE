import { useEffect, useRef } from "react";
import { draftPicture, type DesignDraft, type DesignFacts } from "../api/eventDesignAi";
import { draw } from "./compose";
import { posterReady } from "./useDesignMaker";
import { useOpenDesign } from "./usePieces";

/**
 * 시안 하나의 포스터. 그림이 오면 그림부터, 글자까지 놓이면 완성된 것을 보인다. `width`는 그릴 픽셀. `picture`는 같은 그림의 JPEG으로,
 * 캔버스는 길게 눌러도 저장되지 않아서 위에 겹쳐 둔다.
 */
export function PosterView({ eventId, draft, facts, width, label, picture }: { eventId: string; draft: DesignDraft; facts: DesignFacts; width: number; label?: string; picture?: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const open = useOpenDesign(eventId, draft, facts);
  const design = open.data;
  useEffect(() => {
    const target = canvas.current;
    if (!target || !design) return;
    const drawn = draw(design, "poster", width);
    target.width = drawn.width;
    target.height = drawn.height;
    target.getContext("2d")!.drawImage(drawn, 0, 0);
  }, [design, width]);
  if (posterReady(draft) && design)
    return (
      <>
        <canvas ref={canvas} className="ed__sheet" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
        {picture ? <img className="ed__press" src={picture} alt="" data-photo /> : null}
      </>
    );
  return (
    <div className="ed__sheet ed__blank" data-live={open.isError ? undefined : true}>
      {draft.portrait ? <img src={draftPicture(eventId, draft.draftId, "portrait")} alt="" data-photo /> : null}
    </div>
  );
}
