import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { getEventDesign, saveEventDesign } from "../api/eventDesigns";
import { eventKind } from "../api/eventKinds";
import type { EventDetail } from "../api/events";
import { getNameTagTemplate } from "../api/nameTagTemplate";
import type { Printout } from "../api/printout";
import { queryKeys } from "../api/queryKeys";
import type { PublishedSchedule } from "../api/schedule";
import { getShareCard, posterUrl } from "../api/shareCard";
import { Button } from "../components/Button";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, FormIcon, PersonIcon, PlusIcon, PrintIcon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { SegmentedControl } from "../components/SegmentedControl";
import { Switch } from "../components/Switch";
import { eventDays } from "../components/eventDays";
import { useSay, useWords } from "../components/eventWordsContext";
import { NameTagCard } from "../nameTag/NameTagCard";
import { NameTagEditor, type EditorProfile } from "../nameTag/NameTagEditor";
import "../nameTag/fonts";
import { embedImage } from "../nameTag/imageFile";
import { createElement, type ArrowWay, type Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import { SaveStatus } from "../nameTag/SaveStatus";
import { useDesignDraft } from "../nameTag/useDesignDraft";
import { titleInArt } from "../design/pieceTemplates";
import { posterColor } from "./posterColor";
import { groupSigns, placeNames, placeSign, rideSigns, roomSigns, sampleSign, type Sign } from "./signData";
import { COLORS, DESIGN_LABEL, DESIGNS, SHAPES, SIGN, makeDesign, recolor, shapeOf, type DesignKey, type SignFrame, type SignKind, type SignShape } from "./signDesigns";
import { FRAME_KIND, PLACES_MAX, readSignFrame, readSignTemplate, templateKind, type KindSettings, type PlaceSetting, type SignSize } from "./signSettings";
import { useSignSettings } from "./useSignSettings";
import "../components/EventNameTags.css";
import "./EventSigns.css";

const NO_TIMETABLE = timetableFrom(undefined);
const PX = 96 / 25.4;
const VARIABLES = ["이름", "설명", "행사 이름", "조직 이름"];

/**
 * 안내 표지 (DEC-187): 방문·차량·식탁·장소에 붙이는 종이를 한 디자인으로 한꺼번에 찍는다. 방·차량·조는 공개본에서, 장소는 공개한
 * 일정표에서 읽는다. 디자인은 명찰과 같은 편집기로 고친다. Figma 시안 없음.
 */
export function EventSigns({ event, kind: first = "room", spaceName, printout, schedule }: { event: EventDetail; kind?: SignKind; spaceName: string; printout: Printout; schedule: PublishedSchedule | undefined }) {
  const eventId = event.eventId;
  const t = useSay();
  const words = useWords();
  const queryClient = useQueryClient();
  const { settings, change, error, ready } = useSignSettings(eventId, eventKind(event.eventType).startBundles.includes("CHILD"));
  const shared = useQuery({ queryKey: queryKeys.shareCard(eventId), queryFn: ({ signal }) => getShareCard(eventId, signal), retry: false });
  const poster = shared.data?.posterId ? posterUrl(shared.data.posterId) : null;
  const border = useQuery({
    queryKey: queryKeys.eventDesign(eventId, FRAME_KIND),
    queryFn: ({ signal }) => getEventDesign(eventId, FRAME_KIND, readSignFrame, signal),
    enabled: !!poster,
    retry: false,
  });
  const frame = border.data?.document?.poster === shared.data?.posterId ? (border.data?.document ?? null) : null;
  const tag = useQuery({ queryKey: queryKeys.nameTagTemplate(eventId), queryFn: ({ signal }) => getNameTagTemplate(eventId, signal), retry: false });
  const tint = useQuery({ queryKey: ["poster-color", poster], queryFn: () => posterColor(poster!), enabled: !!poster, staleTime: Infinity, retry: false });

  const [kind, setKind] = useState<SignKind>(first);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Template | null>(null);
  const own = useQuery({
    queryKey: queryKeys.eventDesign(eventId, templateKind(kind)),
    queryFn: ({ signal }) => getEventDesign(eventId, templateKind(kind), readSignTemplate, signal),
    staleTime: Infinity,
    retry: false,
  });

  const mine = settings.kinds[kind];
  const { roster, size } = mine;
  const setMine = (patch: Partial<KindSettings>) => change((before) => ({ ...before, kinds: { ...before.kinds, [kind]: { ...before.kinds[kind], ...patch } } }));
  const custom = own.data?.document ?? null;
  const usesCustom = mine.custom && !!custom;

  const tagTemplate = tag.data?.template && tag.data.template.front.elements.length > 0 && !titleInArt(tag.data.template) ? tag.data.template : null;
  const colors = [...new Set([...(tint.data ? [tint.data] : []), ...COLORS])];
  const color = settings.color ?? tint.data ?? COLORS[0];
  const designs = DESIGNS.filter((key) => (key === "tag" ? tagTemplate : key === "photo" ? poster : true));
  const design = settings.design && designs.includes(settings.design) ? settings.design : designs[0];
  const made = useDesigns(color, poster, frame, tagTemplate);
  const dressed = (sign: Sign, key = design) => made.get(key)![shapeOf(sign.sub, sign.extra, roster)];
  // 테두리의 글자색은 그림에 맞춰 정해져 있다.
  const colored = !usesCustom && !(design === "photo" && frame);
  const each = settings.each && colored;

  const signs = useMemo<Sign[]>(() => {
    if (kind === "room") return roomSigns(printout);
    if (kind === "group") return groupSigns(printout, words.leader);
    if (kind === "ride") return rideSigns(printout, eventDays(event));
    const set = new Map(settings.places.map((place) => [place.name, place]));
    const names = [...new Set([...placeNames(schedule), ...settings.places.filter((place) => place.added).map((place) => place.name)])];
    return names.map((name) => {
      const way = set.get(name)?.way ?? "right";
      return placeSign(name, name, way === "none" ? null : way);
    });
  }, [kind, printout, event, schedule, settings.places, words.leader]);
  const sample = signs.length === 0 ? sampleSign(kind, words.group) : null;
  const shown = sample ? [sample] : signs;
  const setPlace = (place: PlaceSetting) =>
    change((before) => ({ ...before, places: [...before.places.filter((other) => other.name !== place.name), place] }));
  const addedPlaces = new Set(settings.places.filter((place) => place.added).map((place) => place.name));

  const chosen = signs.filter((sign) => !off.has(sign.key));
  const valuesOf = (sign: Sign) => ({ 이름: sign.name, 설명: sign.sub, "행사 이름": event.name, "조직 이름": spaceName });
  const painted = useRecolored(made.get(design)!, color);
  const card = (sign: Sign, index: number) => {
    const one = usesCustom ? custom : each ? painted[index % painted.length][shapeOf(sign.sub, sign.extra, roster)] : dressed(sign);
    return <NameTagCard template={one} side={one.front} values={valuesOf(sign)} timetable={NO_TIMETABLE} extra={sign.extra} label={`${sign.name} 표지`} />;
  };
  // 직접 꾸민 것은 이 종류의 모든 표지에 쓰이므로, 명단이나 화살표 자리까지 있는 모양에서 시작한다.
  const start: SignShape = kind === "place" ? "arrow" : roster ? "roster" : "sub";
  const sheets = size === "a5" ? Math.ceil(chosen.length / 2) : chosen.length;

  if (!ready || (poster && border.isPending)) return <p role="status">불러오는 중이에요.</p>;

  if (editing) {
    return (
      <SignEditor
        start={editing}
        signs={shown}
        valuesOf={valuesOf}
        arrow={kind === "place"}
        onClose={() => setEditing(null)}
        version={own.data?.version ?? 0}
        write={async (next, version) => {
          const saved = await saveEventDesign(eventId, templateKind(kind), next, version, readSignTemplate);
          queryClient.setQueryData(queryKeys.eventDesign(eventId, templateKind(kind)), saved);
          return saved;
        }}
        read={async () => {
          const fresh = await getEventDesign(eventId, templateKind(kind), readSignTemplate);
          queryClient.setQueryData(queryKeys.eventDesign(eventId, templateKind(kind)), fresh);
          return { template: fresh.document, version: fresh.version };
        }}
        onSaved={() => {
          setMine({ custom: true });
          setEditing(null);
        }}
      />
    );
  }

  const thumb = (label: string, one: Template, pressed: boolean, onPick: () => void) => (
    <button key={label} type="button" className="signs__design" aria-pressed={pressed} onClick={onPick}>
      <Scaled width={82}><NameTagCard template={one} side={one.front} values={valuesOf(shown[0])} timetable={NO_TIMETABLE} extra={shown[0].extra} /></Scaled>
      {label}
    </button>
  );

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
            {custom ? thumb("직접 꾸민 것", custom, usesCustom, () => setMine({ custom: true })) : null}
            {designs.map((key) =>
              thumb(DESIGN_LABEL[key], dressed(shown[0], key), !usesCustom && key === design, () =>
                change((before) => ({ ...before, design: key, kinds: { ...before.kinds, [kind]: { ...before.kinds[kind], custom: false } } })),
              ),
            )}
          </div>
          <Button variant="secondary" size={40} disabled={own.isPending} onClick={() => void withOwnImages(usesCustom ? custom : made.get(design)![start]).then(setEditing)}>
            직접 꾸미기
          </Button>
        </section>
        {!colored ? null : (
          <section>
            <h2>색</h2>
            <div className="signs__colors">
              {colors.map((value) => (
                <button key={value} type="button" aria-label={value} aria-pressed={!each && value === color} style={{ background: value }} onClick={() => change((before) => ({ ...before, each: false, color: value }))} />
              ))}
              <button type="button" className="signs__each" aria-pressed={each} onClick={() => change((before) => ({ ...before, each: !each }))}>
                하나씩 다르게
              </button>
            </div>
          </section>
        )}
        {kind === "place" || usesCustom ? null : (
          <div className="signs__row">
            <span>명단</span>
            <Switch size="s" checked={roster} aria-label="명단" onChange={(on) => setMine({ roster: on })} />
          </div>
        )}
        <SegmentedControl<SignSize>
          label="크기"
          className="signs__kinds"
          value={size}
          onChange={(value) => setMine({ size: value })}
          options={[...(kind === "group" ? [{ value: "tent" as const, label: "접어 세우기" }] : []), { value: "a4", label: "A4" }, { value: "a5", label: "A5" }]}
        />
      </div>

      <div className="signs__main">
        <div className="signs__bar">
          {error ? (
            <span role="alert" className="signs__error">
              {error}
            </span>
          ) : null}
          <span>A4 {sheets}장</span>
          <Button variant="primary" size={40} disabled={chosen.length === 0} onClick={() => void readyToPrint().then(() => window.print())}>
            <PrintIcon />
            인쇄
          </Button>
        </div>
        <div className="signs__preview">
          <ul>
            {sample ? (
              <li>
                <Scaled>{size === "tent" ? <Tent>{card(sample, 0)}</Tent> : card(sample, 0)}</Scaled>
                <div className="signs__caption">예시</div>
              </li>
            ) : null}
            {signs.map((sign, index) => (
              <li key={sign.key} className={off.has(sign.key) ? "signs__off" : undefined}>
                <Scaled>{size === "tent" ? <Tent>{card(sign, index)}</Tent> : card(sign, index)}</Scaled>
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
                  {kind === "place" ? (
                    <>
                      <Ways way={sign.extra.arrow} name={sign.name} onChange={(way) => setPlace({ name: sign.name, way: way ?? "none", added: addedPlaces.has(sign.name) })} />
                      {addedPlaces.has(sign.name) ? (
                        <IconButton
                          label={`${sign.name} 빼기`}
                          variant="tertiary"
                          size={32}
                          icon={<CloseIcon />}
                          onClick={() => change((before) => ({ ...before, places: before.places.filter((place) => place.name !== sign.name) }))}
                        />
                      ) : null}
                    </>
                  ) : null}
                </div>
              </li>
            ))}
            {kind === "place" && settings.places.length < PLACES_MAX ? (
              <AddPlace onAdd={(name) => (signs.some((sign) => sign.name === name) ? undefined : setPlace({ name, way: "right", added: true }))} />
            ) : null}
          </ul>
        </div>
      </div>
      {createPortal(<Paper size={size} cards={signs.flatMap((sign, index) => (off.has(sign.key) ? [] : [{ key: sign.key, node: card(sign, index) }]))} />, document.body)}
    </div>
  );
}

/** 요소의 id가 다시 그릴 때마다 바뀌지 않게 고른 것이 바뀔 때만 만든다. */
type Shapes = Record<SignShape, Template>;
const mapShapes = (make: (shape: SignShape) => Template) => Object.fromEntries(SHAPES.map((shape) => [shape, make(shape)])) as Shapes;

function useDesigns(color: string, photo: string | null, frame: SignFrame | null, tag: Template | null): Map<DesignKey, Shapes> {
  return useMemo(() => new Map(DESIGNS.map((key) => [key, mapShapes((shape) => makeDesign(key, { color, shape, photo, frame, tag }))])), [color, photo, frame, tag]);
}

/** 하나씩 다른 색으로 찍을 때의 같은 디자인들. */
function useRecolored(shapes: Shapes, color: string): Shapes[] {
  return useMemo(() => COLORS.map((value) => mapShapes((shape) => recolor(shapes[shape], color, value))), [shapes, color]);
}

/** 글꼴과 포스터가 다 들어온 뒤에 인쇄 창을 연다. */
async function readyToPrint(): Promise<void> {
  await document.fonts?.ready;
  await Promise.all([...document.querySelectorAll<HTMLImageElement>(".signs-paper img")].map((image) => image.decode?.().catch(() => undefined)));
}

/** 직접 꾸미면 포스터가 바뀌거나 지워져도 그대로 남도록 그림을 디자인 안에 담는다. */
async function withOwnImages(template: Template): Promise<Template> {
  const elements = await Promise.all(
    template.front.elements.map(async (element) => {
      if (element.type !== "image" || !element.src || element.src.startsWith("data:")) return element;
      try {
        return { ...element, src: await embedImage(element.src) };
      } catch {
        return { ...element, src: null };
      }
    }),
  );
  return { ...template, front: { ...template.front, elements } };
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
    if (typeof ResizeObserver === "undefined") return;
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

function Paper({ size, cards }: { size: SignSize; cards: { key: string; node: ReactNode }[] }) {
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

function SignEditor({
  start,
  signs,
  valuesOf,
  arrow,
  onClose,
  version,
  write,
  read,
  onSaved,
}: {
  start: Template;
  signs: Sign[];
  valuesOf: (sign: Sign) => Record<string, string>;
  arrow: boolean;
  onClose: () => void;
  version: number;
  write: (template: Template, version: number) => Promise<{ version: number }>;
  read: () => Promise<{ template: Template | null; version: number }>;
  onSaved: () => void;
}) {
  const draft = useDesignDraft({ stored: { template: start, version }, first: () => start, write, read });
  const [index, setIndex] = useState(0);
  const sign = signs[Math.min(index, signs.length - 1)];
  const profile: EditorProfile = {
    name: "표지",
    valuesLabel: "정보",
    valuesIcon: <FormIcon />,
    variables: VARIABLES,
    ink: "#111111",
    twoSided: false,
    sizes: false,
    units: true,
    safeArea: true,
    timetable: false,
    extra: sign.extra,
    tools: [
      arrow
        ? { icon: <ChevronRightIcon />, label: "화살표", create: (card) => createElement("arrow", card) }
        : { icon: <PersonIcon />, label: "명단", create: (card) => createElement("roster", card) },
    ],
  };
  const saving = draft.state.kind === "saving";
  return (
    <div className="signs-editor">
      <div className="signs-editor__bar">
        <Button variant="tertiary" size={40} onClick={onClose}>
          취소
        </Button>
        <SaveStatus draft={draft} />
        <Button variant="primary" size={40} loading={saving} disabled={saving} onClick={() => void draft.save().then((saved) => saved && onSaved())}>
          저장
        </Button>
      </div>
      <NameTagEditor
        history={draft.history}
        side="front"
        onSide={() => undefined}
        values={valuesOf(sign)}
        timetable={NO_TIMETABLE}
        profile={profile}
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
