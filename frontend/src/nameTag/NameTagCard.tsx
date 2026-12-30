import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { FONT_FAMILY, TIMETABLE_COLORS, fill, type Element, type Side, type DesignValues, type Template, type TextElement, type TimetableElement, type SignExtra, type RosterElement } from "./template";
import { hourLabels, layoutTimetable, visibleHours, type TimetableData } from "./timetableLayout";
import { SignArt } from "./SignArt";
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
  extra,
}: {
  template: Template;
  side: Side;
  values: DesignValues | null;
  timetable: TimetableData;
  editing?: boolean;
  overlay?: ReactNode;
  className?: string;
  label?: string;
  extra?: SignExtra;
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
          <ElementView element={element} values={values} timetable={timetable} editing={editing} extra={extra} />
        </div>
      ))}
      {overlay}
    </div>
  );
}

function box(element: Element): CSSProperties {
  return { left: `${element.x}mm`, top: `${element.y}mm`, width: `${element.w}mm`, height: `${element.h}mm` };
}

function ElementView({ element, values, timetable, editing, extra }: { extra?: SignExtra; element: Element; values: DesignValues | null; timetable: TimetableData; editing: boolean }) {
  switch (element.type) {
    case "text":
      return <TextView element={element} values={values} />;
    case "image":
      if (element.src) {
        return <img className="ntc__img" data-photo src={element.src} alt="" style={{ objectFit: element.fit, opacity: element.opacity }} draggable={false} />;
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
    case "art":
      return <SignArt art={element.art} color={element.color} />;
    case "roster":
      return <RosterView element={element} people={extra?.roster ?? []} />;
    case "arrow":
      return extra?.arrow ? (
        <svg viewBox="0 0 100 60" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path d={ARROW[extra.arrow]} fill="none" stroke={element.color} strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      ) : null;
  }
}

const PX_PER_PT = 96 / 72;
const PT_PER_MM = 72 / 25.4;
const ARROW = { right: "M12 30H88M64 8 88 30 64 52", left: "M88 30H12M36 8 12 30 36 52", up: "M50 54V7M28 27 50 7 72 27", down: "M50 6V53M28 33 50 53 72 33" };

/** 명단: 사람 수에 맞춰 칸 수를 고르고, 상자 안에서 가장 크게 쓴다. */
function RosterView({ element, people }: { element: RosterElement; people: SignExtra["roster"] }) {
  const longest = Math.max(3, ...people.map((p) => p.name.length + (element.group && p.group ? 0.6 + p.group.length * 0.62 : 0)));
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= Math.min(8, Math.max(1, people.length)); cols += 1) {
    const rows = Math.ceil(people.length / cols);
    const size = Math.min(element.size, (element.h / rows / 1.4) * PT_PER_MM, ((element.w / cols - 5) / (longest * 0.95)) * PT_PER_MM);
    if (size > best.size + 0.5) best = { cols, size };
  }
  return (
    <div className="ntc-roster" style={{ gridTemplateColumns: `repeat(${best.cols}, max-content)`, justifyContent: element.align === "center" ? "space-evenly" : element.align, columnGap: "1.2em", fontFamily: FONT_FAMILY[element.font], fontWeight: element.weight, fontSize: `${best.size}pt`, color: element.color }}>
      {people.map((person, index) => (
        <span key={index}>
          {person.name}
          {element.group && person.group ? <small>{person.group}</small> : null}
        </span>
      ))}
    </div>
  );
}

const COUNTING = /\{남은 시간\}/;

function steady(text: string): ReactNode {
  return [...text].map((letter, i) => (
    <span key={i} className={letter >= "0" && letter <= "9" ? "ntc__digit" : undefined}>
      {letter}
    </span>
  ));
}

/**
 * A text box. With `fit`, one line whose size makes it exactly as wide as the box (never taller than the box), so a
 * two-letter and a five-letter name both fill the width. The size is measured on a hidden copy at the set size and
 * measured again when the web fonts arrive.
 */
function TextView({ element, values }: { element: TextElement; values: DesignValues | null }) {
  const text = fill(element.text, values);
  // A count that runs (남은 시간, DEC-186) must not shift each second: every digit is as wide as a 0, and a count
  // that grew longer than its box ("1:02:34") gets smaller letters rather than a cut.
  const counting = COUNTING.test(element.text);
  const fitted = useFitSize(element, counting ? text.replace(/\d/g, "0") : text, counting);
  const size = element.fit ? fitted : counting ? Math.min(element.size, fitted) : element.size;
  const style: CSSProperties = {
    fontFamily: FONT_FAMILY[element.font],
    fontWeight: element.weight,
    color: element.color,
    letterSpacing: `${element.letterSpacing}em`,
    lineHeight: element.lineHeight,
    textAlign: element.align,
    justifyContent: element.align === "left" ? "flex-start" : element.align === "right" ? "flex-end" : "center",
    fontSize: `${size}pt`,
    whiteSpace: element.fit || counting ? "nowrap" : "pre-wrap",
  };
  return (
    <div className="ntc__text" style={style}>
      {/* The trailing letter space is taken back so spaced-out text stays centred. */}
      <span style={{ marginRight: `${-element.letterSpacing}em` }}>{counting ? steady(text) : text}</span>
    </div>
  );
}

function useFitSize(element: TextElement, text: string, always = false): number {
  const measured = element.fit || always;
  const [fontsTick, setFontsTick] = useState(0);

  useEffect(() => {
    if (!measured || typeof document === "undefined" || !document.fonts) return;
    let alive = true;
    const bump = () => alive && setFontsTick((t) => t + 1);
    void document.fonts.ready.then(bump);
    document.fonts.addEventListener?.("loadingdone", bump);
    return () => {
      alive = false;
      document.fonts.removeEventListener?.("loadingdone", bump);
    };
  }, [measured]);

  // Measured while rendering (on a detached copy) so the first paint, and the print, already have the size.
  // `fontsTick` makes it measure again once the web fonts are in.
  return useMemo(() => (measured && fontsTick >= 0 ? fitSize({ ...element, text }) : element.size), [element, text, measured, fontsTick]);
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

/** Every line of the timetable: one thin solid line, the same everywhere (about 0.3 pt). */
const TT_LINE = "0.1mm";

/**
 * 시간표: a plain table. One grid of thin lines; each item is a light fill laid on it with its own edges drawn on the
 * same lines (where an edge meets a grid line they overlap into one line, like border-collapse). Hours with no item
 * at the start or end are cut off so the table fills the box.
 */
function TimetableView({ element, data }: { element: TimetableElement; data: TimetableData }) {
  const [from, to] = useMemo(() => visibleHours(data, element.startHour, element.endHour), [data, element.startHour, element.endHour]);
  const columns = useMemo(() => layoutTimetable(data, from, to), [data, from, to]);
  const hours = hourLabels(from, to);
  // Colours a template saved before they existed fall back to the defaults.
  const lineColor = element.stroke ?? TIMETABLE_COLORS.stroke;
  const cellFill = element.fill ?? TIMETABLE_COLORS.fill;
  const headFill = element.headFill ?? TIMETABLE_COLORS.headFill;
  const style = { fontSize: `${element.size}pt`, color: element.color, borderColor: lineColor, borderWidth: TT_LINE } as CSSProperties;
  if (columns.length === 0) {
    return (
      <div className="ntc-tt ntc-tt--empty" style={style}>
        공개한 일정표가 없어요
      </div>
    );
  }
  const n = columns.length;
  // x of the left edge of day column `k` (k may be fractional for lanes), as CSS.
  const x = (k: number) => `calc(var(--tt-time) + (100% - var(--tt-time)) * ${k / n})`;
  const w = (k: number) => `calc((100% - var(--tt-time)) * ${k / n})`;
  const line = (extra: CSSProperties): CSSProperties => ({ position: "absolute", background: lineColor, ...extra });
  return (
    <div className="ntc-tt" style={style}>
      <div className="ntc-tt__head" style={{ background: headFill, color: element.headColor ?? element.color, borderBottom: `${TT_LINE} solid ${lineColor}` }}>
        <div className="ntc-tt__corner" />
        {columns.map((column) => (
          <div key={column.day} className="ntc-tt__day" style={{ borderLeft: `${TT_LINE} solid ${lineColor}` }}>
            {column.label}
          </div>
        ))}
      </div>
      <div className="ntc-tt__body">
        {hours.map((hour, h) => (
          <div key={hour} className="ntc-tt__hour" style={{ top: `${(h / hours.length) * 100}%`, height: `${100 / hours.length}%` }}>
            {hour}
          </div>
        ))}
        {hours.slice(1).map((hour, h) => (
          <div key={`l${hour}`} style={line({ left: 0, right: 0, top: `${((h + 1) / hours.length) * 100}%`, height: TT_LINE, marginTop: "-0.05mm" })} />
        ))}
        {columns.flatMap((column, c) =>
          column.blocks.map((block) => {
            const left = x(c + block.lane / block.lanes);
            const width = w(1 / block.lanes);
            const top = `${block.top * 100}%`;
            const bottom = `${(block.top + block.height) * 100}%`;
            return [
              <div
                key={`${column.day}-${block.key}`}
                className="ntc-tt__block"
                style={{ left, width, top, height: `${block.height * 100}%`, background: cellFill }}
              >
                <span>{block.title}</span>
              </div>,
              <div key={`${column.day}-${block.key}-t`} style={line({ left, width, top, height: TT_LINE, marginTop: "-0.05mm", zIndex: 2 })} />,
              <div key={`${column.day}-${block.key}-b`} style={line({ left, width, top: bottom, height: TT_LINE, marginTop: "-0.05mm", zIndex: 2 })} />,
              block.lane > 0 ? (
                <div key={`${column.day}-${block.key}-l`} style={line({ left, top, height: `${block.height * 100}%`, width: TT_LINE, marginLeft: "-0.05mm", zIndex: 2 })} />
              ) : null,
            ];
          }),
        )}
        {columns.map((column, c) => (
          <div key={`v${column.day}`} style={line({ left: x(c), top: 0, bottom: 0, width: TT_LINE, marginLeft: "-0.05mm", zIndex: 2 })} />
        ))}
      </div>
    </div>
  );
}
