import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { SlotName } from "../api/eventDesignAi";
import { Button } from "../components/Button";
import { ConfirmDialog, DialogAction } from "../components/ConfirmDialog";
import { SegmentedControl } from "../components/SegmentedControl";
import type { Guides } from "../nameTag/snap";
import { useTemplateHistory } from "../nameTag/useTemplateHistory";
import { rgb } from "./color";
import { drawArt, drawLetters, groundOf, laidOut, measure, type Design } from "./compose";
import { cssFont, FACES, loadFaces } from "./faces";
import { layOut, SHAPES, wordsOf, type Box, type Placed, type Shape } from "./layout";
import { added, boxesOf, moved, reachOf, resized, restyle, scale, shift, slack, slotOf, WORD_LABEL, WORDS, type Sheets } from "./letterEdit";
import "./LetterEditor.css";

const SHAPE_LABEL: Record<Shape, string> = { poster: "포스터", tag: "명찰", card: "카톡 카드", banner: "현수막" };
const FONT_NAME: Record<string, string> = { brush: "붓", pen: "펜", song: "송명", batang: "바탕", hahm: "함렛", gothic: "고딕", block: "네모", round: "둥근", jua: "주아", poster: "굵은 제목" };
/** 화면에 그릴 픽셀 폭. */
const PIXELS: Record<Shape, number> = { poster: 1400, tag: 1800, card: 1800, banner: 2800 };
/** 이만큼(화면 px) 가까우면 붙는다. */
const SNAP_PX = 7;
const COLORS = 6;
const NO_GUIDES: Guides = { x: [], y: [] };
const CORNERS = ["nw", "ne", "sw", "se"] as const;
type Corner = (typeof CORNERS)[number];

type Drag = { word: SlotName; from: Sheets; box: Box; others: Box[]; x: number; y: number; unit: number; corner: Corner | null };

/** 지금 보이는 그대로를 고칠 것으로 삼는다. AI가 정한 자리를 앱이 맞춘 뒤의 값이라 열자마자 움직이는 글이 없다. */
function sheetsOf(design: Design): Sheets {
  const of = (shape: Shape) => laidOut(design, shape).placed.map(slotOf);
  return design.draft.wideLetters && design.pictures.landscape ? { poster: of("poster"), tag: of("tag"), card: of("card"), banner: of("banner") } : { poster: of("poster") };
}

/**
 * 글자를 직접 옮기고 키우고 바꾼다 (DEC-190). AI를 부르지 않아 크레딧이 들지 않고 바로 보인다. 글의 뜻(날짜·장소)은 여기서 바꾸지 않는다.
 */
export function LetterEditor({ design, saving, problem, onSave, onClose }: { design: Design; saving: boolean; problem: string | null; onSave: (sheets: Sheets) => void; onClose: () => void }) {
  const { draft, facts } = design;
  const { palette } = draft.letters!;
  const [first] = useState(() => sheetsOf(design));
  const history = useTemplateHistory<Sheets>(first);
  const sheets = history.template;
  const [shape, setShape] = useState<Shape>("poster");
  const [picked, setPicked] = useState<SlotName | null>("title");
  const [guides, setGuides] = useState<Guides>(NO_GUIDES);
  const [leaving, setLeaving] = useState(false);
  const drag = useRef<Drag | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const { w, h } = SHAPES[shape];

  const slots = sheets[shape]!;
  const art = useMemo(() => drawArt(shape, design, PIXELS[shape]), [design, shape]);
  const ground = useMemo(() => groundOf(art, SHAPES[shape]), [art, shape]);
  const placed = useMemo(() => layOut(shape, slots, facts, draft.verse, palette, measure, ground, true).placed, [shape, slots, facts, draft.verse, palette, ground]);
  const boxes = useMemo(() => boxesOf(placed), [placed]);
  const word = picked && boxes.has(picked) ? picked : null;

  useEffect(() => {
    const target = canvas.current;
    const context = target?.getContext("2d");
    if (!target || !context) return;
    if (target.width !== art.width || target.height !== art.height) [target.width, target.height] = [art.width, art.height];
    context.drawImage(art, 0, 0);
    drawLetters(context, placed, art.width / w);
  }, [art, placed, w]);

  const put = useCallback((next: typeof slots) => ({ ...sheets, [shape]: next }), [sheets, shape]);

  const { undo, redo, canUndo: changed } = history;
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [undo, redo]);

  const grab = (event: PointerEvent<HTMLElement>, on: SlotName, corner: Corner | null) => {
    if (event.button !== 0 || !stage.current) return;
    event.stopPropagation();
    setPicked(on);
    stage.current.setPointerCapture?.(event.pointerId);
    const others = [...boxes].filter(([name]) => name !== on).map(([, box]) => box);
    drag.current = { word: on, from: sheets, box: boxes.get(on)!, others, x: event.clientX, y: event.clientY, unit: w / Math.max(1, stage.current.getBoundingClientRect().width), corner };
  };

  const onMove = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    if (!now) return;
    const [dx, dy] = [(event.clientX - now.x) * now.unit, (event.clientY - now.y) * now.unit];
    const base = now.from[shape]!;
    if (!now.corner) {
      const to = moved(shape, now.box, now.others, dx, dy, event.altKey ? 0 : SNAP_PX * now.unit);
      setGuides(to.guides);
      history.preview({ ...now.from, [shape]: shift(base, now.word, to.dx, to.dy) });
      return;
    }
    const { box } = now;
    const anchor = { x: now.corner.endsWith("w") ? box.x1 : box.x0, y: now.corner.startsWith("n") ? box.y1 : box.y0 };
    const own = { x: now.corner.endsWith("w") ? box.x0 : box.x1, y: now.corner.startsWith("n") ? box.y0 : box.y1 };
    const [ax, ay] = [own.x - anchor.x, own.y - anchor.y];
    const k = 1 + (dx * ax + dy * ay) / Math.max(1, ax * ax + ay * ay);
    const { min, max } = reachOf(shape, base, now.word, box, anchor);
    history.preview({ ...now.from, [shape]: scale(base, now.word, anchor, Math.min(max, Math.max(min, k))) });
  };

  const onDrop = () => {
    if (!drag.current) return;
    history.commit(drag.current.from);
    drag.current = null;
    setGuides(NO_GUIDES);
  };

  const remove = (name: SlotName) => {
    history.change(put(slots.filter((slot) => slot.slot !== name)));
    setPicked("title");
  };

  const onKey = (event: KeyboardEvent, on: SlotName) => {
    const step = event.shiftKey ? 20 : 4;
    const way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (way) {
      event.preventDefault();
      const to = moved(shape, boxes.get(on)!, [], way[0], way[1], 0);
      history.change(put(shift(slots, on, to.dx, to.dy)), `move-${on}`);
    } else if ((event.key === "Delete" || event.key === "Backspace") && on !== "title") {
      event.preventDefault();
      remove(on);
    }
  };

  const style = async (patch: { font?: string; color?: string }) => {
    if (!word) return;
    if (patch.font) await loadFaces(placed.filter((one) => one.slot === word).map((one) => ({ font: patch.font!, weight: one.weight, text: one.text })));
    history.change(restyle(sheets, word, patch, facts, draft.verse, measure), patch.color ? `color-${word}` : undefined);
  };

  const shapes = (["poster", "tag", "card", "banner"] as const).filter((one) => sheets[one]);
  const missing = WORDS.filter((name) => !boxes.has(name) && name !== "title" && wordsOf({ slot: name, text: "" } as Placed, facts, draft.verse));
  const colors = useMemo(() => {
    const seen: string[] = [];
    for (const one of [...first.poster.map((slot) => slot.color), palette.onArt, palette.color, palette.ink, "#ffffff", "#111111"].map((color) => color.toLowerCase()))
      if (!seen.some((other) => rgb(other).every((v, i) => Math.abs(v - rgb(one)[i]) < 14))) seen.push(one);
    return seen.slice(0, COLORS);
  }, [first, palette]);
  // 큰 글 위에 작은 글이 놓이므로 작은 것을 위에 둔다.
  const hits = [...boxes].sort(([, a], [, b]) => area(b) - area(a));

  return (
    <div className="event-home ed le">
      <div className="le__bar">
        {shapes.length > 1 ? <SegmentedControl<Shape> label="모양" value={shape} onChange={setShape} options={shapes.map((value) => ({ value, label: SHAPE_LABEL[value] }))} /> : <span />}
        <div className="le__do">
          <Button type="button" variant="tertiary" size={40} disabled={!changed} onClick={undo} aria-keyshortcuts="Control+Z">
            되돌리기
          </Button>
          <Button type="button" variant="tertiary" size={40} disabled={!history.canRedo} onClick={redo} aria-keyshortcuts="Control+Shift+Z">
            다시하기
          </Button>
          <Button type="button" variant="secondary" size={40} onClick={changed ? () => setLeaving(true) : onClose}>
            취소
          </Button>
          <Button type="button" variant="primary" size={40} disabled={!changed} loading={saving} onClick={() => onSave(sheets)}>
            저장
          </Button>
        </div>
      </div>
      {problem ? (
        <p className="ed__error" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="le__room">
        <div className="le__table" onPointerDown={() => setPicked(null)}>
          <div ref={stage} className="le__stage" style={{ aspectRatio: `${w} / ${h}`, "--ratio": w / h } as CSSProperties} onPointerMove={onMove} onPointerUp={onDrop} onPointerCancel={onDrop}>
            <canvas ref={canvas} aria-hidden="true" />
            {hits.map(([name, box]) => (
              <button
                key={name}
                type="button"
                className="le__hit"
                style={{ ...spot(box, w, h), ...grip(box, [...boxes.values()].filter((other) => other !== box)) }}
                aria-label={`${WORD_LABEL[name]} 옮기기`}
                aria-pressed={name === word}
                onPointerDown={(event) => grab(event, name, null)}
                onFocus={() => setPicked(name)}
                onKeyDown={(event) => onKey(event, name)}
              />
            ))}
            {word ? (
              <div className="le__frame" style={spot(boxes.get(word)!, w, h)}>
                {CORNERS.map((corner) => (
                  <span key={corner} className={`le__corner le__corner--${corner}`} data-corner={corner} onPointerDown={(event) => grab(event, word, corner)} />
                ))}
              </div>
            ) : null}
            {guides.x.map((x) => (
              <span key={`x${x}`} className="le__guide le__guide--x" style={{ left: `${(x / w) * 100}%` }} />
            ))}
            {guides.y.map((y) => (
              <span key={`y${y}`} className="le__guide le__guide--y" style={{ top: `${(y / h) * 100}%` }} />
            ))}
          </div>
        </div>
        <aside className="le__panel" aria-label="글자">
          {word ? (
            <WordPanel
              key={word}
              word={word}
              placed={placed.filter((one) => one.slot === word)}
              colors={colors}
              size={(() => {
                const box = boxes.get(word)!;
                const { min, max } = reachOf(shape, slots, word, box, { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 });
                return { now: Math.max(...slots.filter((slot) => slot.slot === word).map((slot) => slot.size)), min, max };
              })()}
              onStyle={(patch) => void style(patch)}
              onSize={(k) => history.change(put(resized(shape, slots, word, boxes.get(word)!, k)), `size-${word}`)}
              onRemove={word === "title" ? null : () => remove(word)}
            />
          ) : null}
          {missing.length > 0 ? (
            <div className="le__field">
              <span>넣기</span>
              <div className="le__chips">
                {missing.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="le__chip"
                    onClick={() => {
                      const back = first[shape]!.filter((slot) => slot.slot === name);
                      history.change(put(back.length > 0 ? [...slots, ...back] : added(shape, slots, name, wordsOf({ slot: name, text: "" } as Placed, facts, draft.verse), placed, measure)));
                      setPicked(name);
                    }}
                  >
                    {WORD_LABEL[name]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
      {leaving ? (
        <ConfirmDialog
          title="수정한 글자를 버릴까요?"
          dismiss="계속 수정하기"
          onClose={() => setLeaving(false)}
          actions={
            <DialogAction variant="danger" onClick={onClose}>
              버리기
            </DialogAction>
          }
        >
          저장하지 않은 수정은 사라져요.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

const area = (box: Box) => (box.x1 - box.x0) * (box.y1 - box.y0);
/** 손가락으로 잡는 자리를 글 둘레로 넓힌다. 여기서는 이웃한 글에 닿지 않는 데까지만 정하고, 얼마나 넓힐지는 CSS가 정한다. */
function grip(box: Box, others: Box[]) {
  const { top, right, bottom, left } = slack(box, others);
  const of = (gap: number, length: number) => (gap === Infinity ? "-100vmax" : `${(-gap / length) * 100}%`);
  const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
  return { "--grip-top": of(top, h), "--grip-right": of(right, w), "--grip-bottom": of(bottom, h), "--grip-left": of(left, w) } as CSSProperties;
}

const spot = (box: Box, w: number, h: number) => ({ left: `${(box.x0 / w) * 100}%`, top: `${(box.y0 / h) * 100}%`, width: `${((box.x1 - box.x0) / w) * 100}%`, height: `${((box.y1 - box.y0) / h) * 100}%` });

function WordPanel({ word, placed, colors, size, onStyle, onSize, onRemove }: { word: SlotName; placed: Placed[]; colors: string[]; size: { now: number; min: number; max: number }; onStyle: (patch: { font?: string; color?: string }) => void; onSize: (k: number) => void; onRemove: (() => void) | null }) {
  const [lead] = placed;
  const sample = [...lead.text].slice(0, 7).join("").trim();
  const color = lead.color.toLowerCase();
  const fit = (font: string) => Math.min(27, (92 * 100) / Math.max(1, measure(sample, font, 700)));
  return (
    <>
      <p className="le__name">{WORD_LABEL[word]}</p>
      <div className="le__field">
        <span>글꼴</span>
        <div className="le__fonts">
          {Object.keys(FACES).map((font) => (
            <button key={font} type="button" className="le__font" aria-label={FONT_NAME[font] ?? font} aria-pressed={lead.font === font} style={{ font: cssFont(font, 700, fit(font)) }} onClick={() => onStyle({ font })}>
              {sample}
            </button>
          ))}
        </div>
      </div>
      <div className="le__field">
        <span>색</span>
        <div className="le__colors">
          {colors.map((one) => (
            <button key={one} type="button" className="le__color" aria-label={`색 ${one}`} aria-pressed={one === color} style={{ background: one }} onClick={() => onStyle({ color: one })} />
          ))}
          <label className="le__color le__color--any" data-on={colors.includes(color) ? undefined : true} style={colors.includes(color) ? undefined : { background: color }}>
            <input type="color" aria-label="다른 색" value={color} onChange={(event) => onStyle({ color: event.target.value })} />
          </label>
        </div>
      </div>
      <label className="le__field">
        <span>크기</span>
        <input type="range" min={size.now * size.min} max={size.now * size.max} step="any" value={size.now} onChange={(event) => onSize(Number(event.target.value) / size.now)} />
      </label>
      {onRemove ? (
        <Button type="button" variant="secondary" size={40} onClick={onRemove}>
          빼기
        </Button>
      ) : null}
    </>
  );
}
