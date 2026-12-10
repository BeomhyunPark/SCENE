import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { NameTagCard } from "./NameTagCard";
import { A4, cutLines, gridFor, printPages } from "./printLayout";
import type { TagValues, Template } from "./template";
import type { TimetableData } from "./timetableLayout";
import "./nameTagPrint.css";

export type PrintTag = { key: string; values: TagValues };

/**
 * 인쇄할 A4 쪽들 (#990). The pages are real A4 in millimetres; on screen they are scaled down to the column width
 * (the print ignores the scale). With `duplex`, every front page is followed by its back page, cards mirrored for a
 * long-edge flip. Cut lines are drawn on the front pages only.
 */
export function NameTagPrintSheets({
  template,
  tags,
  duplex,
  timetable,
}: {
  template: Template;
  tags: readonly PrintTag[];
  duplex: boolean;
  timetable: TimetableData;
}) {
  const grid = gridFor(template.card);
  const pages = printPages(tags, template.card, duplex);
  const lines = cutLines(grid, template.card);
  const frame = useRef<HTMLDivElement | null>(null);
  const scale = useScaleToWidth(frame);
  const pageWidth = (A4.widthMm * 96) / 25.4;
  const pageHeight = (A4.heightMm * 96) / 25.4;
  return (
    <div className="ntp" ref={frame}>
      {pages.map((page, index) => (
        <div key={index} className="ntp__frame" style={{ width: pageWidth * scale, height: pageHeight * scale }}>
          <section
            className="ntp__page"
            aria-label={`${Math.floor(index / (duplex ? 2 : 1)) + 1}쪽 ${page.side === "front" ? "앞면" : "뒷면"}`}
            style={{ transform: `scale(${scale})` }}
          >
            {page.items.map(({ item, slot }) => (
              <div key={item.key} className="ntp__slot" style={{ left: `${slot.x}mm`, top: `${slot.y}mm` }}>
                <NameTagCard
                  template={template}
                  side={template[page.side]}
                  values={item.values}
                  timetable={timetable}
                  label={`${item.values.이름} ${page.side === "front" ? "앞면" : "뒷면"}`}
                />
              </div>
            ))}
            {page.side === "front" ? (
              <>
                {lines.vertical.map((x) => (
                  <div key={`v${x}`} className="ntp__cut ntp__cut--v" style={{ left: `${x}mm` }} />
                ))}
                {lines.horizontal.map((y) => (
                  <div key={`h${y}`} className="ntp__cut ntp__cut--h" style={{ top: `${y}mm` }} />
                ))}
              </>
            ) : null}
          </section>
        </div>
      ))}
    </div>
  );
}

function useScaleToWidth(frame: RefObject<HTMLDivElement | null>): number {
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      const width = element.getBoundingClientRect().width;
      if (width > 0) setScale(Math.min(1, width / ((A4.widthMm * 96) / 25.4)));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame]);
  return scale;
}
