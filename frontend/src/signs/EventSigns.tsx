import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { EventDetail } from "../api/events";
import { getNameTagTemplate } from "../api/nameTagTemplate";
import type { Printout } from "../api/printout";
import { queryKeys } from "../api/queryKeys";
import { getRideBoard } from "../api/rides";
import type { PublishedSchedule } from "../api/schedule";
import { Button } from "../components/Button";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon, PrintIcon } from "../components/Icon";
import { SegmentedControl } from "../components/SegmentedControl";
import { Switch } from "../components/Switch";
import { useSay, useWords } from "../components/eventWordsContext";
import { NameTagCard } from "../nameTag/NameTagCard";
import { NameTagEditor } from "../nameTag/NameTagEditor";
import "../nameTag/fonts";
import type { ArrowWay, Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import { useTemplateHistory } from "../nameTag/useTemplateHistory";
import { posterColor } from "./posterColor";
import { EMPTY_TEXT, groupSigns, placeNames, placeSign, rideSigns, roomSigns, type Sign } from "./signData";
import { COLORS, DESIGN_LABEL, DESIGNS, SIGN, makeDesign, recolor, type DesignKey, type SignKind } from "./signDesigns";
import "../components/EventNameTags.css";
import "./EventSigns.css";

type Size = "a4" | "a5" | "tent";
const NO_TIMETABLE = timetableFrom(undefined);
const PX = 96 / 25.4;
const FIELDS = [
  { name: "이름", label: "이름" },
  { name: "설명", label: "위치·출발·조장" },
  { name: "행사 이름", label: "행사 이름" },
  { name: "조직 이름", label: "조직 이름" },
];

/** 안내 표지 (DEC-187): 방문·차량·식탁·장소에 붙이는 종이를 한 디자인으로 한꺼번에 찍는다. 디자인은 명찰과 같은 편집기로 고친다. */
export function EventSigns({ event, spaceName, printout, schedule, poster = null }: { event: EventDetail; spaceName: string; printout: Printout; schedule: PublishedSchedule | undefined; poster?: string | null }) {
  const eventId = event.eventId;
  const t = useSay();
  const words = useWords();
  const board = useQuery({ queryKey: [...queryKeys.printout(eventId), "rides"], queryFn: ({ signal }) => getRideBoard(eventId, undefined, signal) });
  const tag = useQuery({ queryKey: queryKeys.nameTagTemplate(eventId), queryFn: ({ signal }) => getNameTagTemplate(eventId, signal) });
  const tint = useQuery({ queryKey: ["poster-color", poster], queryFn: () => posterColor(poster!), enabled: !!poster, staleTime: Infinity });

  const [kind, setKind] = useState<SignKind>("room");
  const [pickedDesign, setDesign] = useState<DesignKey | null>(null);
  const [pickedColor, setColor] = useState<string | null>(null);
  const [each, setEach] = useState(false);
  const [names, setNames] = useState<Record<SignKind, boolean>>({ room: true, ride: false, group: false, place: false });
  const [size, setSize] = useState<Record<SignKind, Size>>({ room: "a4", ride: "a4", group: "tent", place: "a4" });
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<string[]>([]);
  const [ways, setWays] = useState<Record<string, ArrowWay | null>>({});
  const [custom, setCustom] = useState<Partial<Record<SignKind, Template>>>({});
  const [editing, setEditing] = useState(false);

  const tagTemplate = tag.data?.template && tag.data.template.front.elements.length > 0 ? tag.data.template : null;
  const colors = [...(tint.data ? [tint.data] : []), ...COLORS];
  const color = pickedColor ?? colors[0];
  const designs = DESIGNS.filter((key) => (key === "tag" ? tagTemplate : key === "photo" ? poster : true));
  const design = pickedDesign ?? designs[0];
  const input = { color, roster: kind !== "place" && names[kind], arrow: kind === "place", photo: poster, tag: tagTemplate };
  const template = custom[kind] ?? makeDesign(design, input);

  const signs = useMemo<Sign[]>(() => {
    if (kind === "room") return roomSigns(printout);
    if (kind === "group") return groupSigns(printout, words.leader);
    if (kind === "ride") return board.data ? rideSigns(board.data) : [];
    return [...placeNames(schedule), ...added].map((name, index) => placeSign(`${index}:${name}`, name, ways[name] === undefined ? "right" : ways[name]));
  }, [kind, printout, board.data, schedule, added, ways, words.leader]);
  const chosen = signs.filter((sign) => !off.has(sign.key));
  const valuesOf = (sign: Sign) => ({ 이름: sign.name, 설명: sign.sub, "행사 이름": event.name, "조직 이름": spaceName });
  const templateOf = (sign: Sign) => (each ? recolor(template, color, COLORS[signs.indexOf(sign) % COLORS.length]) : template);
  const card = (sign: Sign) => <NameTagCard template={templateOf(sign)} side={templateOf(sign).front} values={valuesOf(sign)} timetable={NO_TIMETABLE} extra={sign.extra} label={`${sign.name} 표지`} />;
  const sheets = size[kind] === "a5" ? Math.ceil(chosen.length / 2) : chosen.length;

  if (editing && signs.length > 0) {
    return (
      <SignEditor
        start={template}
        signs={signs}
        valuesOf={valuesOf}
        arrow={kind === "place"}
        onClose={() => setEditing(false)}
        onDone={(next) => {
          setCustom({ ...custom, [kind]: next });
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div className="signs">
      <div className="signs__side">
        <SegmentedControl<SignKind>
          label="표지 종류"
          className="signs__kinds"
          value={kind}
          onChange={setKind}
          options={[
            { value: "room", label: "방" },
            { value: "ride", label: "차량" },
            { value: "group", label: t`조` },
            { value: "place", label: "장소" },
          ]}
        />
        <section>
          <h2>디자인</h2>
          <div className="signs__designs">
            {designs.map((key) => (
              <button
                key={key}
                type="button"
                className="signs__design"
                aria-pressed={!custom[kind] && key === design}
                onClick={() => {
                  setDesign(key);
                  setCustom({ ...custom, [kind]: undefined });
                }}
              >
                <Scaled width={82}>
                  {signs[0] ? <NameTagCard template={makeDesign(key, input)} side={makeDesign(key, input).front} values={valuesOf(signs[0])} timetable={NO_TIMETABLE} extra={signs[0].extra} /> : null}
                </Scaled>
                {DESIGN_LABEL[key]}
              </button>
            ))}
          </div>
          <Button variant="secondary" size={40} disabled={signs.length === 0} onClick={() => setEditing(true)}>
            직접 꾸미기
          </Button>
        </section>
        <section>
          <h2>색</h2>
          <div className="signs__colors">
            {colors.map((value) => (
              <button key={value} type="button" aria-label={value} aria-pressed={!each && value === color} style={{ background: value }} onClick={() => (setEach(false), setColor(value))} />
            ))}
            <button type="button" className="signs__each" aria-pressed={each} onClick={() => setEach(!each)}>
              하나씩 다르게
            </button>
          </div>
        </section>
        {kind === "place" ? null : (
          <div className="signs__row">
            <span>명단</span>
            <Switch size="s" checked={names[kind]} aria-label="명단" onChange={(on) => setNames({ ...names, [kind]: on })} />
          </div>
        )}
        <SegmentedControl<Size>
          label="크기"
          className="signs__kinds"
          value={size[kind]}
          onChange={(value) => setSize({ ...size, [kind]: value })}
          options={[...(kind === "group" ? [{ value: "tent" as const, label: "접어 세우기" }] : []), { value: "a4", label: "A4" }, { value: "a5", label: "A5" }]}
        />
      </div>

      <div className="signs__main">
      <div className="signs__bar">
        <span>A4 {sheets}장</span>
        <Button variant="primary" size={40} disabled={chosen.length === 0} onClick={() => void document.fonts.ready.then(() => window.print())}>
          <PrintIcon />
          인쇄
        </Button>
      </div>
      <div className="signs__preview">
        {signs.length === 0 && kind !== "place" ? <p role="status">{kind === "group" ? t`공개한 조가 없어요.` : EMPTY_TEXT[kind]}</p> : null}
        <ul>
          {signs.map((sign) => (
            <li key={sign.key} className={off.has(sign.key) ? "signs__off" : undefined}>
              <Scaled>{size[kind] === "tent" ? <Tent>{card(sign)}</Tent> : card(sign)}</Scaled>
              <div className="signs__caption">
                <label>
                  <input
                    type="checkbox"
                    checked={!off.has(sign.key)}
                    onChange={() =>
                      setOff((before) => {
                        const next = new Set(before);
                        if (!next.delete(sign.key)) next.add(sign.key);
                        return next;
                      })
                    }
                  />
                  {sign.name}
                </label>
                {kind === "place" ? <Ways way={sign.extra.arrow} onChange={(way) => setWays({ ...ways, [sign.name]: way })} name={sign.name} /> : null}
              </div>
            </li>
          ))}
          {kind === "place" ? <AddPlace onAdd={(name) => setAdded([...added, name])} /> : null}
        </ul>
      </div>
      </div>
      {createPortal(<Paper size={size[kind]} cards={chosen.map((sign) => ({ key: sign.key, node: card(sign) }))} />, document.body)}
    </div>
  );
}

const WAYS: { way: ArrowWay | null; face: string; label: string }[] = [
  { way: "left", face: "←", label: "왼쪽" },
  { way: "up", face: "↑", label: "앞쪽" },
  { way: "right", face: "→", label: "오른쪽" },
  { way: null, face: "없음", label: "화살표 없음" },
];

function Ways({ way, onChange, name }: { way: ArrowWay | null; onChange: (way: ArrowWay | null) => void; name: string }) {
  return (
    <span className="signs__ways" role="group" aria-label={`${name} 화살표`}>
      {WAYS.map((item) => (
        <button key={item.label} type="button" aria-label={item.label} aria-pressed={item.way === way} onClick={() => onChange(item.way)}>
          {item.face}
        </button>
      ))}
    </span>
  );
}

function AddPlace({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <li>
      <form
        className="signs__add"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onAdd(name.trim());
          setName("");
        }}
      >
        <input value={name} maxLength={30} placeholder="화장실" aria-label="장소 이름" onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary" size={40}>
          <PlusIcon />
          추가
        </Button>
      </form>
    </li>
  );
}

/** 접어 세우기: 위쪽 절반은 거꾸로 찍혀, 가운데를 접으면 양쪽에서 바로 읽힌다. 화면에는 앞면만 세워 보인다. */
function Tent({ children }: { children: ReactNode }) {
  return <div className="signs-tent">{children}</div>;
}

function Scaled({ width, children }: { width?: number; children: ReactNode }) {
  const frame = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState((width ?? 300) / (SIGN.widthMm * PX));
  useLayoutEffect(() => {
    if (width || !frame.current) return;
    const element = frame.current;
    const measure = () => setScale(element.clientWidth / (SIGN.widthMm * PX));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div ref={frame} className="signs-scaled" style={{ width, height: SIGN.heightMm * PX * scale }}>
      <div style={{ width: `${SIGN.widthMm}mm`, transform: `scale(${scale})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
}

function Paper({ size, cards }: { size: Size; cards: { key: string; node: ReactNode }[] }) {
  const pages: ReactNode[] = [];
  if (size === "a4") cards.forEach((c) => pages.push(<div key={c.key} className="signs-paper__a4">{c.node}</div>));
  else if (size === "tent")
    cards.forEach((c) =>
      pages.push(
        <div key={c.key} className="signs-paper__a5">
          <div className="signs-paper__turned">{c.node}</div>
          <div>{c.node}</div>
        </div>,
      ),
    );
  else
    for (let at = 0; at < cards.length; at += 2)
      pages.push(
        <div key={cards[at].key} className="signs-paper__a5">
          {cards.slice(at, at + 2).map((c) => (
            <div key={c.key}>{c.node}</div>
          ))}
        </div>,
      );
  return (
    <div className="signs-paper" aria-hidden="true">
      {/* 이름 붙인 @page로는 크롬이 종이 방향을 바꾸지 않아 여기서 정한다 (책자와 같음). */}
      <style>{`@page { size: ${size === "a4" ? "297mm 210mm" : "210mm 297mm"}; margin: 0; }`}</style>
      {pages}
    </div>
  );
}

function SignEditor({ start, signs, valuesOf, arrow, onClose, onDone }: { start: Template; signs: Sign[]; valuesOf: (sign: Sign) => Record<string, string>; arrow: boolean; onClose: () => void; onDone: (template: Template) => void }) {
  const history = useTemplateHistory(start);
  const [index, setIndex] = useState(0);
  const sign = signs[Math.min(index, signs.length - 1)];
  return (
    <div className="signs-editor">
      <div className="signs-editor__bar">
        <Button variant="tertiary" size={40} onClick={onClose}>
          취소
        </Button>
        <Button variant="primary" size={40} onClick={() => onDone(history.template)}>
          저장
        </Button>
      </div>
      <NameTagEditor
        history={history}
        side="front"
        onSide={() => undefined}
        values={valuesOf(sign)}
        timetable={NO_TIMETABLE}
        sign={{ extra: sign.extra, fields: FIELDS, arrow }}
        preview={
          <div className="name-tags__flip">
            <Button variant="tertiary" size={32} aria-label="이전" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <ChevronLeftIcon />
            </Button>
            <span className="name-tags__who">
              {sign.name}{" "}
              <span className="name-tags__muted">
                {index + 1}/{signs.length}
              </span>
            </span>
            <Button variant="tertiary" size={32} aria-label="다음" disabled={index >= signs.length - 1} onClick={() => setIndex(index + 1)}>
              <ChevronRightIcon />
            </Button>
          </div>
        }
      />
    </div>
  );
}
