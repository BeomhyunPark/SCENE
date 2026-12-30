import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { FormField } from "../../api/forms";
import { ChevronDownIcon, ChevronUpIcon, CirclePlusIcon } from "../Icon";
import { buildFlow, isSamePlace, planMove, type FlowCard, type FlowMove, type FlowSpot } from "./formFlow";
import { HEAD, layoutFlow, ROW, type CardBox } from "./flowLayout";
import "./FormFlow.css";

const EVERYONE = "공통 질문";
/** How far the pointer goes before a press on a question becomes a drag. */
const DRAG_START = 5;
/** Near a side edge a drag scrolls the chart. */
const EDGE = 40;

type Drag = { field: FormField; x: number; y: number; to: { box: CardBox; index: number; move: FlowMove } | null };
type Press = { field: FormField; startX: number; startY: number; offsetX: number; offsetY: number };

/**
 * 순서도 (DEC-173): the questions as a flowchart, for a wide screen. A press opens a question, ⊕ adds one
 * where it stands, and a drag moves a question within its card or to another answer.
 */
export function FormFlow({
  fields,
  all,
  canEdit,
  locked,
  pending,
  editing,
  adding,
  stateOf,
  onOpen,
  onAdd,
  onMove,
}: {
  /** The questions the form asks, in order. */
  fields: FormField[];
  /** Those and the generated ones that are off. */
  all: FormField[];
  canEdit: boolean;
  locked: boolean;
  pending: boolean;
  /** The question open in the side panel. */
  editing: string | null;
  /** The place a new question is being written for. */
  adding: FlowSpot | null;
  /** 꺼짐·숨김, when the question is not shown to participants. */
  stateOf: (field: FormField) => string | null;
  onOpen: (field: FormField) => void;
  onAdd: (spot: FlowSpot) => void;
  onMove: (move: FlowMove) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  /** Set once a press became a drag, so the click that ends it does not open the question. */
  const dragged = useRef(false);
  const available = useWidth(scroller);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);

  const flow = useMemo(() => buildFlow(fields), [fields]);
  const layout = useMemo(() => layoutFlow(flow, available, folded, canEdit), [flow, available, folded, canEdit]);

  const isAdding = (card: FlowCard) => adding !== null && adding.before === card.before.at(-1) && adding.title === card.title;
  const active = layout.cards.find((box) => isAdding(box.card) || [...box.card.rows, ...box.card.pins].some((field) => field.fieldId === editing));
  const activeNode = layout.nodes.find((node) => node.question.fieldId === editing);
  const activeX = active?.x ?? activeNode?.x;
  const activeLane = active?.card.lane ?? activeNode?.lane ?? null;

  // The side panel narrows the chart, so the question it is about is brought back into view.
  useEffect(() => {
    const box = scroller.current;
    if (box && activeX !== undefined) box.scrollLeft = activeX + layout.column / 2 - box.clientWidth / 2;
  }, [activeX, layout.column]);

  function toggle(key: string) {
    setFolded((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  function pointAt(event: PointerEvent): { x: number; y: number } {
    const box = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function target(field: FormField, x: number, y: number): Drag["to"] {
    const box = layout.cards.find((item) => x > item.x - 16 && x < item.x + layout.column + 16 && y > item.y - 8 && y < item.y + item.h + 8);
    if (!box) return null;
    const last = box.card.rows.length;
    const index = box.folded ? last : Math.max(0, Math.min(last, Math.round((y - box.y - HEAD) / ROW)));
    const move = planMove(field, { when: box.card.when, before: box.card.before[index] }, fields, all, locked);
    return move && { box, index, move };
  }

  /** What makes a question draggable. The left button only, and touch keeps scrolling the page. */
  function handles(field: FormField, x: number, y: number) {
    if (!canEdit || pending) return {};
    const finish = (event: PointerEvent) => {
      press.current = null;
      if (!drag) return;
      setDrag(null);
      if (event.type === "pointerup" && drag.to && !isSamePlace(drag.to.move, all)) onMove(drag.to.move);
    };
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        dragged.current = false;
        if (event.button !== 0 || event.pointerType === "touch") return;
        const point = pointAt(event);
        press.current = { field, startX: event.clientX, startY: event.clientY, offsetX: point.x - x, offsetY: point.y - y };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      },
      onPointerMove: (event: PointerEvent) => {
        const held = press.current;
        if (!held || held.field.fieldId !== field.fieldId) return;
        if (!dragged.current && Math.hypot(event.clientX - held.startX, event.clientY - held.startY) < DRAG_START) return;
        dragged.current = true;
        const box = scroller.current!;
        const edges = box.getBoundingClientRect();
        if (event.clientX > edges.right - EDGE) box.scrollLeft += 14;
        else if (event.clientX < edges.left + EDGE) box.scrollLeft -= 14;
        const point = pointAt(event);
        setDrag({ field, x: point.x - held.offsetX, y: point.y - held.offsetY, to: target(field, point.x, point.y) });
      },
      onPointerUp: finish,
      onPointerCancel: finish,
    };
  }

  /** `answered` when the card already says which answer the question waits for. */
  function question(field: FormField, x: number, y: number, kind: "row" | "node", movable: boolean, answered: boolean) {
    const state = stateOf(field);
    const className = [
      `form-flow__${kind}`,
      field.fieldId === editing ? "form-flow__item--active" : "",
      drag?.field.fieldId === field.fieldId ? "form-flow__item--held" : "",
      movable && canEdit ? "form-flow__item--movable" : "",
      state ? "form-flow__item--off" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const style = kind === "node" ? { left: x, top: y, width: layout.column } : undefined;
    const inner = (
      <>
        {movable && canEdit ? <Grip /> : null}
        <span className="form-flow__label" title={field.label}>
          {field.label}
        </span>
        {state ? <span className="form-flow__mark">{state}</span> : null}
        {field.showWhen && !answered ? <span className="form-flow__mark">조건</span> : null}
        {field.required ? <span className="form-flow__mark form-flow__mark--required">필수</span> : null}
      </>
    );
    if (!canEdit) {
      return (
        <div key={field.fieldId} className={className} style={style}>
          {inner}
        </div>
      );
    }
    return (
      <button
        key={field.fieldId}
        type="button"
        className={className}
        style={style}
        aria-label={`${field.label} 수정`}
        aria-current={field.fieldId === editing ? "true" : undefined}
        onClick={() => {
          if (!dragged.current) onOpen(field);
          dragged.current = false;
        }}
        {...(movable ? handles(field, x, y) : {})}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="form-flow" ref={scroller}>
      <div className="form-flow__canvas" ref={canvas} style={{ width: layout.width, height: layout.height }}>
        <svg className="form-flow__lines" aria-hidden="true" width={layout.width} height={layout.height}>
          <path d={layout.lines.map((line) => line.d).join("")} />
          {activeLane ? (
            <path
              className="form-flow__line--active"
              d={layout.lines
                .filter((line) => line.lane === activeLane)
                .map((line) => line.d)
                .join("")}
            />
          ) : null}
        </svg>
        {layout.cards.map((box) => {
          const { card } = box;
          const title = card.title ?? EVERYONE;
          const count = card.rows.length + card.pins.length;
          const over = drag?.to?.box.card.key === card.key;
          const closed = drag !== null && !card.before.some((before) => planMove(drag.field, { when: card.when, before }, fields, all, locked));
          return (
            <section
              key={card.key}
              aria-label={title}
              className={[
                "form-flow__card",
                card.when ? "form-flow__card--answer" : "",
                over || (card.lane !== null && card.lane === activeLane) ? "form-flow__card--active" : "",
                closed ? "form-flow__card--closed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={{ left: box.x, top: box.y, width: layout.column, height: box.h }}
            >
              <h4 className="form-flow__title">
                <span className="form-flow__name" title={title}>
                  {title}
                </span>
                {box.ends ? <span className="form-flow__mark">여기서 끝</span> : null}
                {count > 0 ? (
                  <button
                    type="button"
                    className="form-flow__fold"
                    aria-expanded={!box.folded}
                    aria-label={`${title} 질문 ${count}개 ${box.folded ? "펼치기" : "접기"}`}
                    onClick={() => toggle(card.key)}
                  >
                    <span aria-hidden="true">{count}</span>
                    {box.folded ? <ChevronDownIcon /> : <ChevronUpIcon />}
                  </button>
                ) : null}
              </h4>
              {box.folded ? null : (
                <>
                  {card.rows.map((field, index) => question(field, box.x + 10, box.y + HEAD + index * ROW, "row", true, card.lane !== null))}
                  {canEdit ? (
                    <button
                      type="button"
                      className={isAdding(card) ? "form-flow__add form-flow__item--active" : "form-flow__add"}
                      aria-label={`${title} 질문 추가`}
                      disabled={pending}
                      onClick={() => onAdd({ when: card.when, before: card.before.at(-1) ?? null, title: card.title })}
                    >
                      {isAdding(card) ? "새 질문" : <CirclePlusIcon />}
                    </button>
                  ) : null}
                  {card.pins.map((field) => question(field, 0, 0, "row", false, card.lane !== null))}
                </>
              )}
            </section>
          );
        })}
        {layout.nodes.map((node) => question(node.question, node.x, node.y, "node", true, node.lane !== null))}
        {drag?.to && !drag.to.box.folded ? (
          <div
            className="form-flow__drop"
            style={{ left: drag.to.box.x + 10, top: drag.to.box.y + HEAD + drag.to.index * ROW - 5, width: layout.column - 20 }}
          />
        ) : null}
        {drag ? (
          <div className="form-flow__row form-flow__ghost" style={{ left: drag.x, top: drag.y, width: layout.column - 20 }}>
            <Grip />
            <span className="form-flow__label">{drag.field.label}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Grip() {
  return (
    <svg className="form-flow__grip" aria-hidden="true" width="8" height="14" viewBox="0 0 8 14">
      {[2, 7, 12].flatMap((y) => [1.5, 6.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />))}
    </svg>
  );
}

/** The width the chart may use. Starts at the page's usual width where it cannot be measured. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(1126);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
