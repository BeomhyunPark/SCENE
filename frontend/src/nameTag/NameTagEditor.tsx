import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { Button } from "../components/Button";
import { BackgroundIcon, ImageIcon, LineIcon, LockIcon, PersonIcon, RectIcon, TextIcon, TimetableIcon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { RowMenu } from "../components/RowMenu";
import { SegmentedControl } from "../components/SegmentedControl";
import { Select } from "../components/Select";
import { NameTagCard } from "./NameTagCard";
import { ImageTooLarge, readImage } from "./imageFile";
import { josa, type EventWords } from "../api/eventWords";
import { useWords } from "../components/eventWordsContext";
import { snapMove, snapResize, type Guides } from "./snap";
import {
  ART_LABEL,
  ARTS,
  CARD_MAX,
  CARD_MIN,
  CARD_PRESETS,
  ELEMENTS_MAX,
  FONT_LABEL,
  VARIABLES,
  canLockRatio,
  clamp,
  createElement,
  fitInside,
  newId,
  ratioLocked,
  ratioResize,
  resizeCard,
  round,
  scaleTo,
  type Element,
  type FontKey,
  type ImageElement,
  type DesignValues,
  type SideKey,
  type SignExtra,
  type Template,
  type TextElement,
} from "./template";
import type { TimetableData } from "./timetableLayout";
import type { TemplateHistory } from "./useTemplateHistory";
import "./NameTagEditor.css";
import { sentenceLines } from "../components/sentenceLines";

const PX_PER_MM = 96 / 25.4;

type Drag = {
  kind: "move" | "resize";
  id: string;
  corner?: { left: boolean; top: boolean };
  startX: number;
  startY: number;
  start: Element;
  before: Template;
  moved: boolean;
};

/**
 * What the editor offers for a design that is not a name tag (DEC-186). Left out, it is the name-tag editor.
 */
export type EditorProfile = {
  /** What is being designed ("큰 화면"): the name of the middle column. */
  name: string;
  /** The menu that puts a value in, and the values in the order it offers them. */
  valuesLabel: string;
  valuesIcon: ReactNode;
  variables: readonly string[];
  /** The colour of a new text and line on this design's background. */
  ink: string;
  /** A design with one side keeps its elements on the front. */
  twoSided: boolean;
  /** Paper: the card's size to choose, millimetres and points in the labels, and the dashed margin for cutting. */
  sizes: boolean;
  units: boolean;
  safeArea: boolean;
  timetable: boolean;
  /** What a roster and an arrow show (안내 표지, DEC-187). */
  extra?: SignExtra;
  /** More tiles after the usual ones, for elements only this design has. */
  tools?: readonly { label: string; icon: ReactNode; create: (card: Template["card"]) => Element }[];
};

const NAME_TAG: EditorProfile = {
  name: "명찰",
  valuesLabel: "참가자 정보",
  valuesIcon: <PersonIcon />,
  variables: VARIABLES,
  ink: "#111111",
  twoSided: true,
  sizes: true,
  units: true,
  safeArea: true,
  timetable: true,
};

/**
 * 명찰 편집기 (#990): the card in the middle, what to add on the left, the selected element's settings on the right.
 * Drag to move, a corner to resize; edges snap to the card's and the other elements' edges and centres (hold Alt to
 * place freely). Keyboard: arrows move 1 mm (Shift 5 mm), Delete removes, Ctrl+D duplicates, Ctrl+Z / Ctrl+Shift+Z
 * (or Ctrl+Y) undo and redo. Desktop only; phones get the preview and the print.
 */
export function NameTagEditor({
  history,
  side,
  onSide,
  values,
  timetable,
  aiTools,
  preview,
  profile = NAME_TAG,
}: {
  history: TemplateHistory;
  side: SideKey;
  onSide: (side: SideKey) => void;
  values: DesignValues;
  timetable: TimetableData;
  aiTools?: ReactNode;
  preview?: ReactNode;
  profile?: EditorProfile;
}) {
  const { template } = history;
  const words = useWords();
  const [chosenId, setSelectedId] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] });
  const [notice, setNotice] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const zoom = useFitZoom(stage, template.card.widthMm, template.card.heightMm);
  const elements = template[side].elements;
  // A selection whose element is gone (undo, side switch) simply selects nothing.
  const selected = elements.find((element) => element.id === chosenId) ?? null;
  const selectedId = selected?.id ?? null;

  const setElements = useCallback(
    (next: Element[], merge?: string) => history.change({ ...template, [side]: { ...template[side], elements: next } }, merge),
    [history, template, side],
  );

  const update = useCallback(
    (id: string, patch: Partial<Element>, merge?: string) =>
      setElements(
        elements.map((element) => (element.id === id ? fitInside({ ...element, ...patch } as Element, template.card) : element)),
        merge,
      ),
    [elements, setElements, template.card],
  );

  const add = useCallback(
    (element: Element, atBottom = false) => {
      if (elements.length >= ELEMENTS_MAX) {
        setNotice(`한 면에 ${ELEMENTS_MAX}개까지 넣을 수 있어요.`);
        return;
      }
      setNotice(null);
      setElements(atBottom ? [element, ...elements] : [...elements, element]);
      setSelectedId(element.id);
      root.current?.focus();
    },
    [elements, setElements],
  );

  const remove = useCallback(() => {
    if (!selected) return;
    setElements(elements.filter((element) => element.id !== selected.id));
    setSelectedId(null);
  }, [elements, selected, setElements]);

  const duplicate = useCallback(() => {
    if (!selected) return;
    const copy = fitInside({ ...selected, id: newId(), x: selected.x + 3, y: selected.y + 3 } as Element, template.card);
    add(copy);
  }, [add, selected, template.card]);

  const reorder = useCallback(
    (to: "front" | "forward" | "backward" | "back") => {
      if (!selected) return;
      const index = elements.findIndex((element) => element.id === selected.id);
      const rest = elements.filter((element) => element.id !== selected.id);
      const at = to === "front" ? rest.length : to === "back" ? 0 : to === "forward" ? Math.min(rest.length, index + 1) : Math.max(0, index - 1);
      if (at === index) return;
      setElements([...rest.slice(0, at), selected, ...rest.slice(at)]);
    },
    [elements, selected, setElements],
  );

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [role='combobox'], [role='listbox']")) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === "z") {
      event.preventDefault();
      if (event.shiftKey) history.redo();
      else history.undo();
      return;
    }
    if (mod && key === "y") {
      event.preventDefault();
      history.redo();
      return;
    }
    if (!selected) return;
    if (mod && key === "d") {
      event.preventDefault();
      duplicate();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      remove();
      return;
    }
    const step = event.shiftKey ? 5 : 1;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (move) {
      event.preventDefault();
      update(selected.id, { x: round(selected.x + move[0]), y: round(selected.y + move[1]) }, `key-${selected.id}`);
    }
    if (event.key === "Escape") setSelectedId(null);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>("[data-handle]");
    const hit = target.closest<HTMLElement>("[data-hit]");
    root.current?.focus();
    const id = handle?.dataset.handle ? selectedId : (hit?.dataset.hit ?? null);
    if (!id) {
      setSelectedId(null);
      return;
    }
    const element = elements.find((e) => e.id === id);
    if (!element) return;
    setSelectedId(id);
    const corner = handle?.dataset.handle;
    drag.current = {
      kind: corner ? "resize" : "move",
      id,
      corner: corner ? { left: corner.includes("w"), top: corner.includes("n") } : undefined,
      startX: event.clientX,
      startY: event.clientY,
      start: element,
      before: template,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    const dx = (event.clientX - current.startX) / (zoom * PX_PER_MM);
    const dy = (event.clientY - current.startY) / (zoom * PX_PER_MM);
    if (!current.moved && Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) return;
    current.moved = true;
    const others = current.before[side].elements.filter((e) => e.id !== current.id);
    const card = template.card;
    const s = current.start;
    let rect = { x: s.x, y: s.y, w: s.w, h: s.h };
    let found: Guides = { x: [], y: [] };
    if (current.kind === "move") {
      rect = { ...rect, x: s.x + dx, y: s.y + dy };
      if (!event.altKey) ({ rect, guides: found } = snapMove(rect, card, others));
    } else if (current.corner && ratioLocked(s) !== (event.shiftKey && canLockRatio(s))) {
      // Ratio kept (an image by default, anything lockable with Shift; Shift frees a locked one). No snapping: it
      // would bend the ratio.
      rect = ratioResize(s, current.corner, dx, dy, card, 2);
    } else if (current.corner) {
      const min = s.type === "line" ? 0.5 : 2;
      const left = current.corner.left;
      const top = current.corner.top;
      const x2 = s.x + s.w;
      const y2 = s.y + s.h;
      const nx = left ? clamp(s.x + dx, 0, x2 - min) : s.x;
      const ny = top ? clamp(s.y + dy, 0, y2 - min) : s.y;
      const nw = left ? x2 - nx : clamp(s.w + dx, min, card.widthMm - s.x);
      const nh = top ? y2 - ny : clamp(s.h + dy, s.type === "line" ? 0.1 : min, card.heightMm - s.y);
      rect = { x: nx, y: ny, w: nw, h: nh };
      if (!event.altKey) ({ rect, guides: found } = snapResize(rect, { left, top }, card, others));
    }
    setGuides(found);
    const next = fitInside({ ...s, x: round(rect.x), y: round(rect.y), w: round(rect.w), h: round(rect.h) } as Element, card);
    history.preview({
      ...current.before,
      [side]: { ...current.before[side], elements: current.before[side].elements.map((e) => (e.id === current.id ? next : e)) },
    });
  };

  const endDrag = () => {
    const current = drag.current;
    drag.current = null;
    setGuides({ x: [], y: [] });
    if (current?.moved) history.commit(current.before);
  };

  const pickImage = useImagePicker((src, role) => {
    if (role === "replace" && selected?.type === "image") {
      update(selected.id, { src } as Partial<ImageElement>);
      return;
    }
    if (role === "background") {
      // A picture put in as the background takes the place of a drawn one, which would cover it.
      const background = createElement("image", template.card, { x: 0, y: 0, w: template.card.widthMm, h: template.card.heightMm, src, role: "background", fit: "cover" } as Partial<ImageElement>);
      const rest = elements.filter((element) => element.type !== "art");
      if (rest.length === elements.length) return add(background, true);
      setElements([background, ...rest]);
      setSelectedId(background.id);
    } else {
      add(createElement("image", template.card, { src, role: role === "logo" ? "logo" : "image", fit: "contain" } as Partial<ImageElement>));
    }
  }, setNotice);

  const addText = (text: string, extra: Partial<TextElement> = {}) => add(createElement("text", template.card, { text, color: profile.ink, ...extra } as Partial<TextElement>));

  return (
    <div className="nte" ref={root} tabIndex={-1} onKeyDown={onKeyDown}>
      <aside className="nte__tools" aria-label="요소">
        <div className="nte__tiles">
          <Tile icon={<TextIcon />} label="텍스트" onClick={() => addText("텍스트")} />
          <RowMenu
            label={profile.valuesLabel}
            trigger={{ className: "nte-tile scene-press scene-press--quiet", content: <TileFace icon={profile.valuesIcon} label={profile.valuesLabel} /> }}
            items={profile.variables.map((name) => ({ label: variableLabel(name, words), onSelect: () => addText(`{${name}}`, name === "이름" ? nameBox(template.card) : {}) }))}
          />
          <Tile icon={<BackgroundIcon />} label="배경" onClick={() => pickImage("background")} />
          <Tile icon={<ImageIcon />} label="이미지" onClick={() => pickImage("logo")} />
          <Tile icon={<LineIcon />} label="선" onClick={() => add(createElement("line", template.card, (profile === NAME_TAG ? {} : { color: profile.ink }) as Partial<Element>))} />
          <Tile icon={<RectIcon />} label="사각형" onClick={() => add(createElement("rect", template.card))} />
          {profile.timetable ? <Tile icon={<TimetableIcon />} label="시간표" onClick={() => add(createElement("timetable", template.card))} /> : null}
          {profile.tools?.map((tool) => <Tile key={tool.label} icon={tool.icon} label={tool.label} onClick={() => add(tool.create(template.card))} />)}
        </div>
        {aiTools ? <div className="nte__ai">{aiTools}</div> : null}
      </aside>

      <section className="nte__center" aria-label={profile.name}>
        <div className="nte__bar">
          {profile.twoSided ? (
            <SegmentedControl<SideKey>
              label="면"
              value={side}
              onChange={(next) => {
                setSelectedId(null);
                onSide(next);
              }}
              options={[
                { value: "front", label: "앞면" },
                { value: "back", label: "뒷면" },
              ]}
            />
          ) : (
            <span />
          )}
          <div className="nte__history">
            <Button type="button" variant="tertiary" size={32} disabled={!history.canUndo} onClick={history.undo} aria-keyshortcuts="Control+Z">
              되돌리기
            </Button>
            <Button type="button" variant="tertiary" size={32} disabled={!history.canRedo} onClick={history.redo} aria-keyshortcuts="Control+Shift+Z">
              다시하기
            </Button>
          </div>
        </div>
        <div className="nte__stage" ref={stage}>
          <div
            className="nte__zoom"
            style={{ width: template.card.widthMm * PX_PER_MM * zoom, height: template.card.heightMm * PX_PER_MM * zoom }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            data-testid="name-tag-canvas"
          >
            <div className="nte__scaled" style={{ transform: `scale(${zoom})` }}>
              <NameTagCard
                template={template}
                side={template[side]}
                values={values}
                timetable={timetable}
                editing
                extra={profile.extra}
                className="nte__card"
                overlay={<Overlay elements={elements} selectedId={selectedId} guides={guides} card={template.card} zoom={zoom} safeArea={profile.safeArea} />}
              />
            </div>
          </div>
        </div>
        {preview}
        {notice ? (
          <p className="nte__notice" role="alert">
            {sentenceLines(notice)}
          </p>
        ) : null}
      </section>

      <aside className="nte__panel" aria-label="설정">
        {selected ? (
          <ElementPanel
            key={selected.id}
            element={selected}
            update={(patch, merge) => update(selected.id, patch, merge)}
            onReplaceImage={() => pickImage("replace")}
            onDuplicate={duplicate}
            onRemove={remove}
            onReorder={reorder}
            card={template.card}
            profile={profile}
          />
        ) : (
          <CardPanel template={template} side={side} onChange={history.change} profile={profile} />
        )}
      </aside>
    </div>
  );
}

/** What the 참가자 정보 menu calls each value, in the event's words; the text it puts in is still `{조}` and the like. */
function variableLabel(name: string, words: Pick<EventWords, "group" | "cohort">): string {
  if (name === "조") return words.group;
  if (name === "조 역할") return `${josa(words.group, "와")} 역할`;
  if (name === "또래") return words.cohort;
  return name;
}

function TileFace({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <>
      {icon}
      <span className="nte-tile__label">{label}</span>
    </>
  );
}

function Tile({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" className="nte-tile scene-press scene-press--quiet" onClick={onClick}>
      <TileFace icon={icon} label={label} />
    </button>
  );
}

/**
 * A new {이름} box: big, fitted to the width, with about 8% of the card's width left free on each side (the
 * reference tag), so a fitted name never runs to the cut edge. It is tall enough for a two-letter name to fill the
 * width too (two Hangul letters measure about 0.9 em each, so with the letter space about 2.1 em; a line is 1.2 em tall), as long as that stays under
 * 40% of the card; on a flat card a short name is then held by the height and stays on the card.
 */
const NAME_SIDE_MARGIN = 0.08;
const NAME_LETTER_SPACING = 0.3;
const NAME_LINE_HEIGHT = 1.2;
const TWO_LETTERS_EM = 2 * 0.9 + NAME_LETTER_SPACING;
function nameBox(card: Template["card"]): Partial<TextElement> {
  const x = round(card.widthMm * NAME_SIDE_MARGIN);
  const w = round(card.widthMm - 2 * x);
  const h = round(Math.min((w / TWO_LETTERS_EM) * NAME_LINE_HEIGHT, card.heightMm * 0.4));
  return { size: 40, weight: 900, fit: true, letterSpacing: NAME_LETTER_SPACING, lineHeight: NAME_LINE_HEIGHT, x, w, h, y: round((card.heightMm - h) / 2) };
}

/** The safe area shown in the editor only: keep text this far from the edge, for cutting error. */
const SAFE_MM = 3;

/** The card fills the middle column; it never grows past 3× and never below 0.5× (0.3× for an A4 sign). */
function useFitZoom(stage: RefObject<HTMLDivElement | null>, widthMm: number, heightMm: number): number {
  const [zoom, setZoom] = useState(1.5);
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0) return;
      const height = Math.max(320, window.innerHeight - rect.top - 120);
      const z = Math.min((rect.width - 32) / (widthMm * PX_PER_MM), (height - 16) / (heightMm * PX_PER_MM));
      setZoom(clamp(Math.round(z * 100) / 100, widthMm > CARD_MAX ? 0.3 : 0.5, 3));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [stage, widthMm, heightMm]);
  return zoom;
}

function Overlay({ elements, selectedId, guides, card, zoom, safeArea }: { elements: Element[]; selectedId: string | null; guides: Guides; card: Template["card"]; zoom: number; safeArea: boolean }) {
  const selected = elements.find((e) => e.id === selectedId);
  const handle = `${10 / zoom}px`;
  return (
    <div className="nte-overlay">
      {safeArea ? (
        <div
          className="nte-overlay__safe"
          aria-hidden="true"
          style={{ left: `${SAFE_MM}mm`, top: `${SAFE_MM}mm`, width: `${card.widthMm - 2 * SAFE_MM}mm`, height: `${card.heightMm - 2 * SAFE_MM}mm`, borderWidth: `${1 / zoom}px` }}
        />
      ) : null}
      {elements.map((element) => (
        <div
          key={element.id}
          className="nte-overlay__hit"
          data-hit={element.id}
          aria-label={hitLabel(element)}
          style={{ left: `${element.x}mm`, top: `${element.y}mm`, width: `${element.w}mm`, height: `${Math.max(element.h, 1.5)}mm`, marginTop: element.h < 1.5 ? `${(element.h - 1.5) / 2}mm` : undefined }}
        />
      ))}
      {selected ? (
        <div
          className="nte-overlay__selection"
          style={{ left: `${selected.x}mm`, top: `${selected.y}mm`, width: `${selected.w}mm`, height: `${selected.h}mm`, borderWidth: `${1.5 / zoom}px` }}
        >
          {(["nw", "ne", "sw", "se"] as const).map((corner) => (
            <span key={corner} className={`nte-overlay__handle nte-overlay__handle--${corner}`} data-handle={corner} style={{ width: handle, height: handle }} />
          ))}
        </div>
      ) : null}
      {guides.x.map((x) => (
        <div key={`x${x}`} className="nte-overlay__guide nte-overlay__guide--v" style={{ left: `${x}mm`, height: `${card.heightMm}mm`, width: `${1 / zoom}px` }} />
      ))}
      {guides.y.map((y) => (
        <div key={`y${y}`} className="nte-overlay__guide nte-overlay__guide--h" style={{ top: `${y}mm`, width: `${card.widthMm}mm`, height: `${1 / zoom}px` }} />
      ))}
    </div>
  );
}

function hitLabel(element: Element): string {
  switch (element.type) {
    case "text":
      return `텍스트 ${element.text}`;
    case "image":
      return element.role === "background" ? "배경" : element.role === "logo" ? "로고" : "이미지";
    case "line":
      return "선";
    case "rect":
      return "사각형";
    case "timetable":
      return "시간표";
    case "roster":
      return "명단";
    case "arrow":
      return "화살표";
    case "art":
      return "그림";
  }
}

type PickRole = "background" | "logo" | "replace";

function useImagePicker(onImage: (src: string, role: PickRole) => void, onNotice: (text: string | null) => void): (role: PickRole) => void {
  return (role) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      readImage(file)
        .then((src) => {
          onNotice(null);
          onImage(src, role);
        })
        .catch((error: unknown) => onNotice(error instanceof ImageTooLarge ? "이미지가 너무 커요. 더 작은 파일을 골라 주세요." : "PNG·JPG·WebP 이미지를 골라 주세요."));
    };
    input.click();
  };
}

const WEIGHT_OPTIONS = [
  { value: "400", label: "보통" },
  { value: "700", label: "굵게" },
  { value: "900", label: "아주 굵게" },
];
const ALIGN_OPTIONS = [
  { value: "left", label: "왼쪽" },
  { value: "center", label: "가운데" },
  { value: "right", label: "오른쪽" },
];

function ElementPanel({
  element,
  update,
  onReplaceImage,
  onDuplicate,
  onRemove,
  onReorder,
  card,
  profile,
}: {
  element: Element;
  update: (patch: Partial<Element>, merge?: string) => void;
  onReplaceImage: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onReorder: (to: "front" | "forward" | "backward" | "back") => void;
  card: Template["card"];
  profile: EditorProfile;
}) {
  const words = useWords();
  const unit = (label: string, name: string) => (profile.units ? `${label}(${name})` : label);
  const text = useRef<HTMLTextAreaElement | null>(null);
  const locked = ratioLocked(element);
  const insert = (name: string) => {
    if (element.type !== "text") return;
    const area = text.current;
    const token = `{${name}}`;
    const at = area ? area.selectionStart : element.text.length;
    const end = area ? area.selectionEnd : element.text.length;
    update({ text: element.text.slice(0, at) + token + element.text.slice(end) } as Partial<TextElement>);
  };
  return (
    <div className="nte-panel">
      <p className="nte__heading">{hitLabel(element).split(" ")[0]}</p>
      {element.type === "text" ? (
        <>
          <label className="nte-field nte-field--full">
            <span>내용</span>
            <textarea
              ref={text}
              rows={2}
              maxLength={300}
              value={element.text}
              onChange={(event) => update({ text: event.target.value } as Partial<TextElement>, `text-${element.id}`)}
            />
          </label>
          <div className="nte-chips" aria-label={`${profile.valuesLabel} 넣기`}>
            {profile.variables.map((name) => (
              <button key={name} type="button" className="nte-chip" onClick={() => insert(name)}>
                {`{${name}}`}
              </button>
            ))}
          </div>
          <Field label="글꼴" full>
            <Select
              aria-label="글꼴"
              className="nte__select"
              value={element.font}
              options={(Object.keys(FONT_LABEL) as FontKey[]).map((key) => ({ value: key, label: FONT_LABEL[key] }))}
              onChange={(value) => update({ font: value as FontKey } as Partial<TextElement>)}
            />
          </Field>
          <NumberField label={unit("크기", "pt")} value={element.size} min={4} max={200} step={1} disabled={element.fit} onChange={(size) => update({ size } as Partial<TextElement>, `size-${element.id}`)} />
          <Field label="굵기">
            <Select aria-label="굵기" className="nte__select" value={String(element.weight)} options={WEIGHT_OPTIONS} onChange={(value) => update({ weight: Number(value) as TextElement["weight"] } as Partial<TextElement>)} />
          </Field>
          <ColorField label="색" value={element.color} onChange={(color) => update({ color } as Partial<TextElement>, `color-${element.id}`)} />
          <NumberField label={unit("자간", "em")} value={element.letterSpacing} min={-0.2} max={2} step={0.05} onChange={(letterSpacing) => update({ letterSpacing } as Partial<TextElement>, `ls-${element.id}`)} />
          <Field label="정렬">
            <Select aria-label="정렬" className="nte__select" value={element.align} options={ALIGN_OPTIONS} onChange={(value) => update({ align: value as TextElement["align"] } as Partial<TextElement>)} />
          </Field>
          <NumberField label="줄 간격" value={element.lineHeight} min={0.8} max={3} step={0.1} onChange={(lineHeight) => update({ lineHeight } as Partial<TextElement>, `lh-${element.id}`)} />
          <label className="nte-check nte-field--full">
            <input type="checkbox" checked={element.fit} onChange={(event) => update({ fit: event.target.checked } as Partial<TextElement>)} />
            폭에 맞추기
          </label>
        </>
      ) : null}
      {element.type === "image" ? (
        <>
          <Field label="쓰임" full>
            <Select
              aria-label="쓰임"
              className="nte__select"
              value={element.role}
              options={[
                { value: "background", label: "배경" },
                { value: "logo", label: "로고" },
                { value: "image", label: "이미지" },
              ]}
              onChange={(value) => update({ role: value as ImageElement["role"] } as Partial<ImageElement>)}
            />
          </Field>
          <Field label="맞춤" full>
            <Select
              aria-label="맞춤"
              className="nte__select"
              value={element.fit}
              options={[
                { value: "cover", label: "꽉 채우기" },
                { value: "contain", label: "전체 보이기" },
              ]}
              onChange={(value) => update({ fit: value as ImageElement["fit"] } as Partial<ImageElement>)}
            />
          </Field>
          <NumberField label="불투명도" value={element.opacity} min={0} max={1} step={0.05} onChange={(opacity) => update({ opacity } as Partial<ImageElement>, `op-${element.id}`)} />
          <div className="nte-field--full">
            <Button type="button" variant="secondary" size={32} onClick={onReplaceImage}>
              {element.src ? "이미지 바꾸기" : "이미지 올리기"}
            </Button>
          </div>
        </>
      ) : null}
      {element.type === "line" ? (
        <>
          <ColorField label="색" value={element.color} onChange={(color) => update({ color } as never, `color-${element.id}`)} />
          <NumberField label={unit("두께", "mm")} value={element.thickness} min={0.1} max={5} step={0.1} onChange={(thickness) => update({ thickness } as never, `th-${element.id}`)} />
        </>
      ) : null}
      {element.type === "rect" ? (
        <>
          <ColorField label="채우기" value={element.fill} none onChange={(fill) => update({ fill } as never, `fill-${element.id}`)} />
          <ColorField label="테두리" value={element.stroke} none onChange={(stroke) => update({ stroke, strokeWidth: stroke === "none" ? 0 : element.strokeWidth || 0.3 } as never, `stroke-${element.id}`)} />
          <NumberField label={unit("테두리", "mm")} value={element.strokeWidth} min={0} max={5} step={0.1} onChange={(strokeWidth) => update({ strokeWidth } as never, `sw-${element.id}`)} />
          <NumberField label={unit("모서리", "mm")} value={element.radius} min={0} max={50} step={0.5} onChange={(radius) => update({ radius } as never, `r-${element.id}`)} />
        </>
      ) : null}
      {element.type === "roster" ? (
        <>
          <NumberField label={unit("가장 큰 글씨", "pt")} value={element.size} min={8} max={80} step={1} onChange={(size) => update({ size } as Partial<Element>, `size-${element.id}`)} />
          <ColorField label="색" value={element.color} onChange={(color) => update({ color } as Partial<Element>, `color-${element.id}`)} />
          <Field label="정렬">
            <Select aria-label="정렬" className="nte__select" value={element.align} options={ALIGN_OPTIONS} onChange={(value) => update({ align: value as TextElement["align"] } as Partial<Element>)} />
          </Field>
          <label className="nte-check nte-field--full">
            <input type="checkbox" checked={element.group} onChange={(event) => update({ group: event.target.checked } as Partial<Element>)} />
            {`${words.group} 이름`}
          </label>
        </>
      ) : null}
      {element.type === "art" ? (
        <Field label="그림" full>
          <Select aria-label="그림" className="nte__select" value={element.art} options={ARTS.map((art) => ({ value: art, label: ART_LABEL[art] }))} onChange={(art) => update({ art } as Partial<Element>)} />
        </Field>
      ) : null}
      {element.type === "art" || element.type === "arrow" ? <ColorField label="색" value={element.color} onChange={(color) => update({ color } as Partial<Element>, `color-${element.id}`)} /> : null}
      {element.type === "timetable" ? (
        <>
          <NumberField label={unit("크기", "pt")} value={element.size} min={4} max={20} step={0.5} onChange={(size) => update({ size } as never, `size-${element.id}`)} />
          <ColorField label="글자색" value={element.color} onChange={(color) => update({ color } as never, `color-${element.id}`)} />
          <ColorField label="칸 색" value={element.fill} onChange={(fill) => update({ fill } as never, `fill-${element.id}`)} />
          <ColorField label="날짜 줄 색" value={element.headFill} onChange={(headFill) => update({ headFill } as never, `head-${element.id}`)} />
          <ColorField label="날짜 글자색" value={element.headColor ?? element.color} onChange={(headColor) => update({ headColor } as never, `headc-${element.id}`)} />
          <ColorField label="선 색" value={element.stroke} onChange={(stroke) => update({ stroke } as never, `stroke-${element.id}`)} />
          <NumberField label="시작 시" value={element.startHour} min={0} max={23} step={1} onChange={(startHour) => update({ startHour, endHour: Math.max(element.endHour, startHour + 1) } as never)} />
          <NumberField label="끝 시" value={element.endHour} min={element.startHour + 1} max={30} step={1} onChange={(endHour) => update({ endHour } as never)} />
        </>
      ) : null}
      <div className="nte-panel__size-head">
        <p className="nte__heading">{unit("위치·크기", "mm")}</p>
        {canLockRatio(element) ? (
          <IconButton
            label="비율 고정"
            variant="tertiary"
            size={32}
            aria-pressed={locked}
            icon={<LockIcon open={!locked} />}
            onClick={() => update({ lockRatio: !locked } as Partial<Element>)}
          />
        ) : null}
      </div>
      <NumberField label="X" value={element.x} min={0} max={card.widthMm} step={0.5} onChange={(x) => update({ x }, `x-${element.id}`)} />
      <NumberField label="Y" value={element.y} min={0} max={card.heightMm} step={0.5} onChange={(y) => update({ y }, `y-${element.id}`)} />
      <NumberField label="폭" value={element.w} min={0.5} max={card.widthMm} step={0.5} onChange={(w) => update(locked ? scaleTo(element, card, { w }) : { w }, `w-${element.id}`)} />
      <NumberField label="높이" value={element.h} min={0.1} max={card.heightMm} step={0.5} onChange={(h) => update(locked ? scaleTo(element, card, { h }) : { h }, `h-${element.id}`)} />
      <div className="nte-panel__row nte-field--full">
        <Button type="button" variant="secondary" size={32} onClick={() => update({ x: round((card.widthMm - element.w) / 2) })}>
          가로 가운데
        </Button>
      </div>
      <p className="nte__heading">순서</p>
      <div className="nte-panel__row nte-field--full">
        <Button type="button" variant="tertiary" size={32} onClick={() => onReorder("front")}>
          맨 앞
        </Button>
        <Button type="button" variant="tertiary" size={32} onClick={() => onReorder("forward")}>
          앞으로
        </Button>
        <Button type="button" variant="tertiary" size={32} onClick={() => onReorder("backward")}>
          뒤로
        </Button>
        <Button type="button" variant="tertiary" size={32} onClick={() => onReorder("back")}>
          맨 뒤
        </Button>
      </div>
      <div className="nte-panel__row nte-field--full">
        <Button type="button" variant="secondary" size={32} onClick={onDuplicate} aria-keyshortcuts="Control+D">
          복제
        </Button>
        <Button type="button" variant="danger-outline" size={32} onClick={onRemove} aria-keyshortcuts="Delete">
          삭제
        </Button>
      </div>
    </div>
  );
}

function CardPanel({ template, side, onChange, profile }: { template: Template; side: SideKey; onChange: (next: Template, merge?: string) => void; profile: EditorProfile }) {
  const preset = CARD_PRESETS.find((p) => p.widthMm === template.card.widthMm && p.heightMm === template.card.heightMm)?.key ?? "custom";
  // While a size is being typed ("1" → "12" → "120"), every step scales from the card as it was before typing,
  // so a passing small value does not squeeze the elements for good.
  const typing = useRef<Template | null>(null);
  const typed = (w: number | null, h: number | null) => {
    const base = (typing.current ??= template);
    return resizeCard(base, w ?? template.card.widthMm, h ?? template.card.heightMm);
  };
  const stopTyping = () => {
    typing.current = null;
  };
  return (
    <div className="nte-panel">
      <p className="nte__heading">{profile.sizes ? "카드" : profile.name}</p>
      {profile.sizes ? (
        <>
          <Field label="크기" full>
            <Select
              aria-label="카드 크기"
              className="nte__select"
              value={preset}
              options={[...CARD_PRESETS.map((p) => ({ value: p.key, label: p.label })), { value: "custom", label: "직접 입력" }]}
              onChange={(key) => {
                const p = CARD_PRESETS.find((item) => item.key === key);
                if (p) onChange(resizeCard(template, p.widthMm, p.heightMm));
              }}
            />
          </Field>
          <NumberField label="폭(mm)" value={template.card.widthMm} min={CARD_MIN} max={CARD_MAX} step={1} onBlur={stopTyping} onChange={(w) => onChange(typed(w, null), "card-w")} />
          <NumberField label="높이(mm)" value={template.card.heightMm} min={CARD_MIN} max={CARD_MAX} step={1} onBlur={stopTyping} onChange={(h) => onChange(typed(null, h), "card-h")} />
        </>
      ) : null}
      <ColorField
        label={!profile.twoSided ? "바탕색" : side === "front" ? "앞면 바탕" : "뒷면 바탕"}
        value={template[side].background}
        onChange={(background) => onChange({ ...template, [side]: { ...template[side], background } }, `bg-${side}`)}
      />
    </div>
  );
}

function Field({ label, full, children }: { label: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={["nte-field", full ? "nte-field--full" : ""].join(" ")}>
      <span>{label}</span>
      {children}
    </div>
  );
}

function NumberField({ label, value, min, max, step, disabled, onChange, onBlur }: { label: string; value: number; min: number; max: number; step: number; disabled?: boolean; onChange: (value: number) => void; onBlur?: () => void }) {
  // What is being typed ("1." or "") while it still stands for the current value; otherwise the value itself.
  const [typed, setTyped] = useState<{ text: string; value: number } | null>(null);
  const draft = typed && typed.value === value ? typed.text : String(value);
  return (
    <label className="nte-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(event) => {
          const parsed = Number(event.target.value);
          const valid = event.target.value !== "" && Number.isFinite(parsed);
          const next = valid ? round(clamp(parsed, min, max)) : value;
          setTyped({ text: event.target.value, value: next });
          if (valid) onChange(next);
        }}
        onBlur={() => {
          setTyped(null);
          onBlur?.();
        }}
      />
    </label>
  );
}

function ColorField({ label, value, none, onChange }: { label: string; value: string; none?: boolean; onChange: (value: string) => void }) {
  const isNone = value === "none";
  return (
    <div className="nte-field">
      <span>{label}</span>
      <div className="nte-color">
        <input type="color" aria-label={label} value={isNone ? "#ffffff" : value} onChange={(event) => onChange(event.target.value)} />
        {none ? (
          <label className="nte-check">
            <input type="checkbox" checked={isNone} onChange={(event) => onChange(event.target.checked ? "none" : "#000000")} />
            없음
          </label>
        ) : (
          <span className="nte-color__code">{value}</span>
        )}
      </div>
    </div>
  );
}
