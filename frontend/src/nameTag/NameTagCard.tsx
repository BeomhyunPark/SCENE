import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { FONT_FAMILY, fill, type Element, type Side, type TagValues, type Template, type TextElement, type TimetableElement } from "./template";
import { hourLabels, layoutTimetable, type TimetableData } from "./timetableLayout";
import "./NameTagCard.css";

/**
 * The one name-tag renderer (#990): a box in real millimetres with absolutely placed elements, shared by the editor,
 * the preview and the print so what is on screen is what prints. Text sizes are points. `values` fills the
 * variables; null shows them as typed (`{이름}`). `editing` draws empty image places as a dashed box with a hint.
 * `overlay` is drawn on top (the editor's handles and guides).
 */
export function NameTagCard({
  template,
  side,
  values,
  timetable,
  editing = false,
  overlay,
  className,
  label,
}: {
  template: Template;
  side: Side;
  values: TagValues | null;
  timetable: TimetableData;
  editing?: boolean;
  overlay?: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      className={["ntc", className].filter(Boolean).join(" ")}
      style={{ width: `${template.card.widthMm}mm`, height: `${template.card.heightMm}mm`, background: side.background }}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      {side.elements.map((element) => (
        <div key={element.id} className="ntc__el" data-element-id={element.id} style={box(element)}>
          <ElementView element={element} values={values} timetable={timetable} editing={editing} />
        </div>
      ))}
      {overlay}
    </div>
  );
}

function box(element: Element): CSSProperties {
  return { left: `${element.x}mm`, top: `${element.y}mm`, width: `${element.w}mm`, height: `${element.h}mm` };
}

function ElementView({ element, values, timetable, editing }: { element: Element; values: TagValues | null; timetable: TimetableData; editing: boolean }) {
  switch (element.type) {
    case "text":
      return <TextView element={element} values={values} />;
    case "image":
      if (element.src) {
        return <img className="ntc__img" src={element.src} alt="" style={{ objectFit: element.fit, opacity: element.opacity }} draggable={false} />;
      }
      return editing ? <div className={`ntc__placeholder${element.role === "background" ? " ntc__placeholder--background" : ""}`}>{element.role === "background" ? "배경 이미지를 올려 주세요" : element.role === "logo" ? "로고" : "이미지"}</div> : null;
    case "line": {
      const horizontal = element.w >= element.h;
      return (
        <div className="ntc__line-wrap">
          <div
            style={{
              background: element.color,
              width: horizontal ? "100%" : `${element.thickness}mm`,
              height: horizontal ? `${element.thickness}mm` : "100%",
            }}
          />
        </div>
      );
    }
    case "rect":
      return (
        <div
          className="ntc__rect"
          style={{
            background: element.fill === "none" ? "transparent" : element.fill,
            border: element.stroke === "none" || element.strokeWidth <= 0 ? "none" : `${element.strokeWidth}mm solid ${element.stroke}`,
            borderRadius: `${element.radius}mm`,
          }}
        />
      );
    case "timetable":
      return <TimetableView element={element} data={timetable} />;
  }
}

const PX_PER_PT = 96 / 72;

/**
 * A text box. With `fit`, one line whose size makes it exactly as wide as the box (never taller than the box), so a
 * two-letter and a five-letter name both fill the width. The size is measured on a hidden copy at the set size and
 * measured again when the web fonts arrive.
 */
function TextView({ element, values }: { element: TextElement; values: TagValues | null }) {
  const text = fill(element.text, values);
  const fitted = useFitSize(element, text);
  const size = element.fit ? fitted : element.size;
  const style: CSSProperties = {
    fontFamily: FONT_FAMILY[element.font],
    fontWeight: element.weight,
    color: element.color,
    letterSpacing: `${element.letterSpacing}em`,
    lineHeight: element.lineHeight,
    textAlign: element.align,
    justifyContent: element.align === "left" ? "flex-start" : element.align === "right" ? "flex-end" : "center",
    fontSize: `${size}pt`,
    whiteSpace: element.fit ? "nowrap" : "pre-wrap",
  };
  return (
    <div className="ntc__text" style={style}>
      {/* The trailing letter space is taken back so spaced-out text stays centred. */}
      <span style={{ marginRight: `${-element.letterSpacing}em` }}>{text}</span>
    </div>
  );
}

function useFitSize(element: TextElement, text: string): number {
  const [fontsTick, setFontsTick] = useState(0);

  useEffect(() => {
    if (!element.fit || typeof document === "undefined" || !document.fonts) return;
    let alive = true;
    const bump = () => alive && setFontsTick((t) => t + 1);
    void document.fonts.ready.then(bump);
    document.fonts.addEventListener?.("loadingdone", bump);
    return () => {
      alive = false;
      document.fonts.removeEventListener?.("loadingdone", bump);
    };
  }, [element.fit]);

  // Measured while rendering (on a detached copy) so the first paint, and the print, already have the size.
  // `fontsTick` makes it measure again once the web fonts are in.
  return useMemo(() => (element.fit && fontsTick >= 0 ? fitSize({ ...element, text }) : element.size), [element, text, fontsTick]);
}

function fitSize(probe: TextElement): number {
  const boxHeight = (probe.h * 96) / 25.4;
  const byHeight = boxHeight / probe.lineHeight / PX_PER_PT;
  if (typeof document === "undefined" || !document.body) return Math.min(probe.size, byHeight);
  const span = document.createElement("span");
  Object.assign(span.style, {
    position: "absolute",
    visibility: "hidden",
    whiteSpace: "nowrap",
    left: "-10000px",
    top: "0",
    fontFamily: FONT_FAMILY[probe.font],
    fontWeight: String(probe.weight),
    fontSize: `${probe.size}pt`,
    letterSpacing: `${probe.letterSpacing}em`,
    lineHeight: String(probe.lineHeight),
  });
  span.textContent = probe.text || " ";
  document.body.appendChild(span);
  const natural = span.getBoundingClientRect().width - probe.letterSpacing * probe.size * PX_PER_PT;
  span.remove();
  const boxWidth = (probe.w * 96) / 25.4;
  // jsdom measures nothing: keep the set size there.
  const next = natural > 0 ? Math.min((probe.size * boxWidth) / natural, byHeight) : Math.min(probe.size, byHeight);
  return Math.max(1, Math.round(next * 100) / 100);
}

function TimetableView({ element, data }: { element: TimetableElement; data: TimetableData }) {
  const columns = useMemo(() => layoutTimetable(data, element.startHour, element.endHour), [data, element.startHour, element.endHour]);
  const hours = hourLabels(element.startHour, element.endHour);
  const style = { fontSize: `${element.size}pt`, color: element.color, borderColor: element.color } as CSSProperties;
  const header = (
    <div className="ntc-tt__head" style={{ borderColor: element.color }}>
      <div className="ntc-tt__corner" />
      {columns.map((column) => (
        <div key={column.day} className="ntc-tt__day" style={{ borderColor: element.color }}>
          {column.label}
        </div>
      ))}
    </div>
  );
  if (columns.length === 0) {
    return (
      <div className="ntc-tt ntc-tt--empty" style={style}>
        공개된 일정표가 없어요
      </div>
    );
  }
  return (
    <div className="ntc-tt" style={style}>
      {header}
      <div className="ntc-tt__body">
        <div className="ntc-tt__hours">
          {hours.map((hour) => (
            <div key={hour} className="ntc-tt__hour" style={{ borderColor: element.color }}>
              {hour}
            </div>
          ))}
        </div>
        {columns.map((column) => (
          <div key={column.day} className="ntc-tt__col" style={{ borderColor: element.color }}>
            {hours.map((hour) => (
              <div key={hour} className="ntc-tt__line" style={{ borderColor: element.color }} />
            ))}
            {column.blocks.map((block) => (
              <div
                key={block.key}
                className="ntc-tt__block"
                style={{
                  top: `${block.top * 100}%`,
                  height: `${block.height * 100}%`,
                  left: `${(block.lane / block.lanes) * 100}%`,
                  width: `${100 / block.lanes}%`,
                  borderColor: element.color,
                }}
              >
                <span>{block.title}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {header}
    </div>
  );
}
