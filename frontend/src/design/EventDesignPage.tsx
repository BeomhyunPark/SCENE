import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Navigate, useParams } from "react-router";
import { isApiError } from "../api/errors";
import { fixDesign, getDesignAiAvailable, getDesignDrafts, saveLetters, startDesigns, type DesignDraft, type DesignDrafts, type DesignWish } from "../api/eventDesignAi";
import { enabledFeatures } from "../api/eventFeatures";
import { eventKind } from "../api/eventKinds";
import type { EventDetail } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getPublishedSchedule } from "../api/schedule";
import { getShareCard, posterUrl, putPoster } from "../api/shareCard";
import { AiButton } from "../components/AiButton";
import { AiCreditLine } from "../components/AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT } from "../components/aiCredits";
import { Button } from "../components/Button";
import { ButtonLink } from "../components/ButtonLink";
import { ConfirmDialog, DialogAction } from "../components/ConfirmDialog";
import { EventScreen } from "../components/EventScreen";
import { OperatorShell } from "../components/OperatorShell";
import { RetryButton } from "../components/RetryButton";
import { useWords } from "../components/eventWordsContext";
import { withJosa } from "../components/josa";
import { posterImages } from "../components/posterImages";
import { saveFile } from "../components/saveFile";
import { hallValues } from "../hallScreen/hallDesign";
import { LetterEditor } from "./LetterEditor";
import type { Sheets } from "./letterEdit";
import { NameTagCard } from "../nameTag/NameTagCard";
import { sampleTag, valuesOf, type SignExtra, type Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import { makeDesign } from "../signs/signDesigns";
import { FitCard } from "./FitCard";
import { PosterView } from "./PosterView";
import { applyDesign, OWN_LABEL, ownPieces, readSaved, type OwnPiece } from "./applyDesign";
import { forWhite } from "./color";
import { draw, type Design } from "./compose";
import { PrintDialog } from "./print/PrintDialog";
import type { PrintShape } from "./print/sizes";
import { posterReady, useDesignMaker, wideReady } from "./useDesignMaker";
import { useOpenDesign, useUprightPieces, useWidePieces } from "./usePieces";
import "../components/EventHome.css";
import "./EventDesignPage.css";

/** 다 만들지 못한 시안은 이만큼까지 저절로 잇는다. 그 뒤에는 누를 때만. */
const RESUME_MS = 60 * 60_000;
const DRAFTS_SHOWN = 6;
const CARD_SAVE = 1200;

/**
 * 디자인 (DEC-190): 한 줄을 적으면 AI가 이 행사만의 포스터를 새로 그리고, 명찰·책자·안내 표지·카드·큰 화면·현수막까지 같은 디자인으로
 * 이어진다. 그림 AI 열쇠가 없는 서버에서는 이 화면도 메뉴도 없다. Figma 시안 없음.
 */
export function EventDesignPage() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => (
        <OperatorShell title="디자인" spaceName={spaceName} eventName={event.name} eventHref={`/events/${eventId}`} framed wide>
          <Gate event={event} />
        </OperatorShell>
      )}
    </EventScreen>
  );
}

function Gate({ event }: { event: EventDetail }) {
  const eventId = event.eventId;
  const available = useQuery({ queryKey: queryKeys.designAi, queryFn: ({ signal }) => getDesignAiAvailable(signal), staleTime: 5 * 60_000, retry: false });
  const drafts = useQuery({ queryKey: queryKeys.designDrafts(eventId), queryFn: ({ signal }) => getDesignDrafts(eventId, signal), enabled: available.data === true, staleTime: Infinity, refetchOnMount: "always", retry: false });
  if (available.data === false) return <Navigate to={`/events/${eventId}`} replace />;
  const failed = available.isError ? available : drafts.isError ? drafts : null;
  if (failed && isApiError(failed.error, "FORBIDDEN")) return <Notice>디자인을 바꿀 권한이 없어요.</Notice>;
  if (failed && !drafts.data)
    return (
      <Notice>
        디자인을 불러오지 못했어요.
        <RetryButton onClick={() => reloadQuery(failed)}>다시 시도</RetryButton>
      </Notice>
    );
  if (!drafts.data || !drafts.isFetchedAfterMount) return <p role="status">불러오는 중이에요.</p>;
  if (event.lifecycleStatus === "ARCHIVED") return <Notice>보관한 행사라 디자인을 바꿀 수 없어요.</Notice>;
  return <Studio event={event} data={drafts.data} />;
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="event-home ed ed--notice" role="alert">
      {children}
    </div>
  );
}

function failureText(error: unknown): string {
  if (isApiError(error, "AI_CREDITS_EXHAUSTED")) return AI_CREDITS_EXHAUSTED_TEXT;
  if (isApiError(error, "AI_DAILY_LIMIT")) return "오늘은 더 만들 수 없어요.";
  return "만들지 못했어요. 다시 시도해 주세요.";
}

type View = { at: "ask" } | { at: "pick"; ids: string[] | null } | { at: "board"; id: string };

function Studio({ event, data }: { event: EventDetail; data: DesignDrafts }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const maker = useDesignMaker(eventId);
  const { make } = maker;
  const [view, setView] = useState<View>(() => firstView(data.drafts));
  const [words, setWords] = useState<DesignWish>({ wish: data.drafts[0]?.wish ?? "", theme: "", verse: data.drafts[0]?.verse ?? "" });

  // 떠났다 돌아오면 만들다 만 것을 잇는다. 화면을 열 때 한 번만.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const young = data.drafts.filter((draft) => !posterReady(draft) && Date.now() - Date.parse(draft.createdAt) < RESUME_MS);
    for (const draft of young) void make(draft, false);
  }, [data.drafts, make]);

  const begin = useMutation({
    mutationFn: (wish: DesignWish) => startDesigns(eventId, wish),
    onMutate: () => setView({ at: "pick", ids: null }),
    onSuccess: (made) => {
      const known = new Set(data.drafts.map((draft) => draft.draftId));
      const fresh = made.drafts.filter((draft) => !known.has(draft.draftId));
      queryClient.setQueryData(queryKeys.designDrafts(eventId), made);
      setView({ at: "pick", ids: fresh.map((draft) => draft.draftId) });
      for (const draft of fresh) void make(draft, false);
    },
    onError: () => setView({ at: "ask" }),
  });

  if (view.at === "ask")
    return (
      <Ask
        eventId={eventId}
        words={words}
        onWords={setWords}
        error={begin.error ? failureText(begin.error) : null}
        onMake={() => begin.mutate(words)}
        onBack={data.drafts.length > 0 ? () => setView(firstView(data.drafts, true)) : null}
      />
    );
  if (view.at === "pick") {
    const drafts = view.ids?.flatMap((id) => data.drafts.find((draft) => draft.draftId === id) ?? []) ?? null;
    return <Pick eventId={eventId} data={data} drafts={drafts} maker={maker} onPick={(id) => setView({ at: "board", id })} />;
  }
  const draft = data.drafts.find((one) => one.draftId === view.id) ?? data.drafts[0];
  return <Board key={draft.draftId} event={event} data={data} draft={draft} maker={maker} onPick={(id) => setView({ at: "board", id })} onNew={() => setView({ at: "ask" })} />;
}

/** 쓰고 있는 디자인, 없으면 방금 만든 시안들. */
function firstView(drafts: DesignDraft[], leavingAsk = false): View {
  if (drafts.length === 0) return { at: "ask" };
  const chosen = drafts.find((draft) => draft.chosen);
  const newest = drafts[0];
  const batch = drafts.filter((draft) => Math.abs(Date.parse(draft.createdAt) - Date.parse(newest.createdAt)) < 1000);
  if (!leavingAsk && batch.length > 1 && batch.some((draft) => !posterReady(draft))) return { at: "pick", ids: batch.map((draft) => draft.draftId) };
  if (chosen) return { at: "board", id: chosen.draftId };
  return batch.length > 1 ? { at: "pick", ids: batch.map((draft) => draft.draftId) } : { at: "board", id: newest.draftId };
}

function Ask({ eventId, words, onWords, error, onMake, onBack }: { eventId: string; words: DesignWish; onWords: (words: DesignWish) => void; error: string | null; onMake: () => void; onBack: (() => void) | null }) {
  const set = (key: keyof DesignWish) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onWords({ ...words, [key]: event.target.value });
  return (
    <div className="event-home ed">
      <form
        className="ed__ask"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onMake();
        }}
      >
        <label className="ed__field">
          <span>원하는 느낌(선택)</span>
          <textarea rows={3} maxLength={300} value={words.wish} onChange={set("wish")} />
        </label>
        <div className="ed__pair">
          <label className="ed__field">
            <span>주제(선택)</span>
            <input maxLength={40} value={words.theme} onChange={set("theme")} />
          </label>
          <label className="ed__field">
            <span>말씀(선택)</span>
            <input maxLength={60} value={words.verse} onChange={set("verse")} />
          </label>
        </div>
        <div className="ed__go">
          <AiButton type="submit" variant="primary" size={48}>
            AI로 디자인하기
          </AiButton>
          {onBack ? (
            <Button type="button" variant="secondary" size={48} onClick={onBack}>
              돌아가기
            </Button>
          ) : (
            <OwnPoster eventId={eventId} />
          )}
        </div>
        {error ? (
          <p className="ed__error" role="alert">
            {error}
          </p>
        ) : null}
        <AiCreditLine eventId={eventId} />
      </form>
    </div>
  );
}

/** 이미 만든 포스터가 있는 교회. 주소·QR의 포스터와 같은 자리에 들어간다. */
function OwnPoster({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const card = useQuery({ queryKey: queryKeys.shareCard(eventId), queryFn: ({ signal }) => getShareCard(eventId, signal), retry: false });
  const save = useMutation({
    mutationFn: async (picked: File) => putPoster(eventId, await posterImages(picked)),
    onSuccess: (saved) => queryClient.setQueryData(queryKeys.shareCard(eventId), saved),
  });
  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (chosen) save.mutate(chosen);
  };
  return (
    <>
      <input ref={file} type="file" accept="image/*" hidden aria-label="포스터 파일" onChange={picked} />
      {card.data?.posterId ? <img className="ed__own" src={posterUrl(card.data.posterId)} alt="지금 포스터" /> : null}
      <Button type="button" variant="secondary" size={48} loading={save.isPending} onClick={() => file.current?.click()}>
        {card.data?.posterId ? "포스터 바꾸기" : "우리 포스터 올리기"}
      </Button>
      {save.isError ? (
        <p className="ed__error" role="alert">
          이 파일은 넣지 못했어요. JPG나 PNG로 넣어 주세요.
        </p>
      ) : null}
    </>
  );
}

type Maker = ReturnType<typeof useDesignMaker>;

/** 지금 어디쯤인가. `drafts`가 null이면 아직 장면을 짜는 중이다. */
function progressOf(drafts: DesignDraft[] | null): { step: 0 | 1 | 2 | 3; left: string } {
  if (!drafts) return { step: 0, left: "1~2분 걸려요" };
  if (drafts.some((draft) => !draft.portrait)) return { step: 1, left: "1분쯤 남았어요" };
  return drafts.some((draft) => !posterReady(draft)) ? { step: 2, left: "거의 다 됐어요" } : { step: 3, left: "" };
}

function Steps({ drafts, stopped }: { drafts: DesignDraft[] | null; stopped: boolean }) {
  const { step, left } = progressOf(drafts);
  if (step === 3 || stopped) return null;
  return (
    <div className="ed__making" role="status">
      <ol>
        {["장면 정하기", "그리기", "글자 놓기"].map((name, i) => (
          <li key={name} data-state={i < step ? "done" : i === step ? "now" : "next"}>
            {name}
          </li>
        ))}
      </ol>
      <p className="ed__left">{left}</p>
    </div>
  );
}

/** 새로 만든 시안 셋. 만들어지는 대로 하나씩 나타나고, 하나를 누르면 그 디자인으로 이어 간다. */
function Pick({ eventId, data, drafts, maker, onPick }: { eventId: string; data: DesignDrafts; drafts: DesignDraft[] | null; maker: Maker; onPick: (id: string) => void }) {
  const stopped = !!drafts && drafts.every((draft) => posterReady(draft) || maker.failed.has(draft.draftId));
  return (
    <div className="event-home ed ed--pick">
      <Steps drafts={drafts} stopped={stopped} />
      <ul className="ed__trio">
        {(drafts ?? [null, null, null]).map((draft, i) => (
          <li key={draft?.draftId ?? i}>
            {draft ? <Tile eventId={eventId} data={data} draft={draft} maker={maker} label={`시안 ${i + 1}`} width={520} onPick={() => onPick(draft.draftId)} /> : <div className="ed__blank" data-live />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tile({ eventId, data, draft, maker, label, width, pressed, onPick }: { eventId: string; data: DesignDrafts; draft: DesignDraft; maker: Maker; label: string; width: number; pressed?: boolean; onPick: () => void }) {
  const problem = maker.failed.get(draft.draftId);
  if (posterReady(draft))
    return (
      <button type="button" className="ed__draft" aria-label={draft.chosen ? `${label}, 쓰는 중` : label} aria-pressed={pressed} onClick={onPick}>
        <PosterView eventId={eventId} draft={draft} facts={data.facts} width={width} />
        {draft.chosen ? <span className="ed__chosen">쓰는 중</span> : null}
      </button>
    );
  return (
    <div className="ed__draft ed__draft--making">
      <PosterView eventId={eventId} draft={draft} facts={data.facts} width={width} />
      {!maker.busy.has(draft.draftId) ? (
        <div className="ed__stopped">
          {problem ? <p role="alert">{failureText(problem)}</p> : null}
          <Button type="button" variant="secondary" size={40} onClick={() => void maker.make(draft, false)}>
            이어서 만들기
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Board({ event, data, draft, maker, onPick, onNew }: { event: EventDetail; data: DesignDrafts; draft: DesignDraft; maker: Maker; onPick: (id: string) => void; onNew: () => void }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const [wish, setWish] = useState("");
  const [printing, setPrinting] = useState<PrintShape | null>(null);
  const [asking, setAsking] = useState<OwnPiece[] | null>(null);
  const [byHand, setByHand] = useState(false);
  const ready = posterReady(draft);
  const open = useOpenDesign(eventId, draft, data.facts);
  const upright = useUprightPieces(open.data);
  const wide = useWidePieces(open.data);
  const busy = maker.busy.has(draft.draftId);
  const problem = maker.failed.get(draft.draftId);

  const fix = useMutation({
    mutationFn: () => fixDesign(eventId, draft.draftId, wish.trim()),
    onSuccess: (made) => {
      queryClient.setQueryData(queryKeys.designDrafts(eventId), made);
      const [fresh] = made.drafts;
      void maker.make(fresh, false);
      onPick(fresh.draftId);
    },
  });

  const hand = useMutation({
    mutationFn: (sheets: Sheets) => saveLetters(eventId, draft.draftId, sheets),
    onSuccess: (made) => {
      queryClient.setQueryData(queryKeys.designDrafts(eventId), made);
      setByHand(false);
    },
  });

  const use = useMutation({
    mutationFn: async (keep: OwnPiece[] | null) => {
      const saved = await readSaved(eventId);
      const inUse = data.drafts.find((one) => one.chosen)?.letters?.palette.color;
      const own = ownPieces(saved, inUse ? forWhite(inUse) : null);
      if (keep === null && own.length > 0) return own;
      const { poster, signColor } = upright.data!;
      const { card, nameTag, hall } = wide.data!;
      const failed = await applyDesign(queryClient, eventId, draft.draftId, { poster, card, nameTag, hall, signColor }, { saved, keep: keep ?? [], forChildren: forChildren(event) });
      return failed.length > 0 ? `${withJosa(failed.join(", "), "은/는")} 바꾸지 못했어요. 나머지는 바꿨어요.` : "이 디자인으로 바꿨어요.";
    },
    onSuccess: (result) => setAsking(Array.isArray(result) ? result : null),
    onError: () => setAsking(null),
  });
  const drawn = !!upright.data && !!wide.data && !open.isPlaceholderData && !upright.isPlaceholderData;
  const shown = data.drafts.slice(0, DRAFTS_SHOWN);
  if (!shown.includes(draft)) shown.splice(-1, 1, draft);

  if (byHand && open.data && !open.isPlaceholderData)
    return (
      <LetterEditor
        design={open.data}
        saving={hand.isPending}
        problem={hand.isError ? "저장하지 못했어요. 다시 시도해 주세요." : null}
        onSave={(sheets) => hand.mutate(sheets)}
        onClose={() => {
          hand.reset();
          setByHand(false);
        }}
      />
    );
  return (
    <div className="event-home ed ed--board">
      <aside className="ed__side">
        <div className="ed__poster">
          <PosterView eventId={eventId} draft={draft} facts={data.facts} width={800} label={`${draft.title} 포스터`} />
        </div>
        {!ready ? <Steps drafts={[draft]} stopped={!busy} /> : null}
        <ul className="ed__drafts">
          {shown.map((one, i) => (
            <li key={one.draftId}>
              <Tile eventId={eventId} data={data} draft={one} maker={maker} label={`시안 ${i + 1}`} width={160} pressed={one.draftId === draft.draftId} onPick={() => onPick(one.draftId)} />
            </li>
          ))}
          <li>
            <button type="button" className="ed__more" onClick={onNew}>
              새로
              <br />
              만들기
            </button>
          </li>
        </ul>
        <Button type="button" variant="secondary" size={40} disabled={!open.data || busy} onClick={() => setByHand(true)}>
          직접 수정하기
        </Button>
        <form
          className="ed__fix"
          onSubmit={(form) => {
            form.preventDefault();
            if (wish.trim()) fix.mutate();
          }}
        >
          <label className="ed__field">
            <span>고칠 점</span>
            <input maxLength={300} value={wish} placeholder="예: 날짜를 더 크게" onChange={(change) => setWish(change.target.value)} />
          </label>
          <AiButton type="submit" variant="secondary" size={40} disabled={!ready || !wish.trim()} loading={fix.isPending}>
            수정하기
          </AiButton>
        </form>
        {fix.isError ? (
          <p className="ed__error" role="alert">
            {failureText(fix.error)}
          </p>
        ) : null}
        <div className="ed__actions">
          {wideReady(draft) ? (
            <Button type="button" variant="primary" size={48} disabled={!drawn} loading={use.isPending} onClick={() => use.mutate(null)}>
              이 디자인으로 바꾸기
            </Button>
          ) : (
            <AiButton type="button" variant="primary" size={48} disabled={!ready} loading={ready && busy} onClick={() => void maker.make(draft, true)}>
              명찰·카드·현수막까지 만들기
            </AiButton>
          )}
          {ready && busy ? (
            <p className="ed__left" role="status">
              1분쯤 걸려요
            </p>
          ) : null}
          {ready && problem ? (
            <p className="ed__error" role="alert">
              {failureText(problem)}
            </p>
          ) : null}
          {typeof use.data === "string" ? (
            <p className="ed__done" role="status">
              {use.data}
            </p>
          ) : null}
          {use.isError ? (
            <p className="ed__error" role="alert">
              바꾸지 못했어요. 다시 시도해 주세요.
            </p>
          ) : null}
          <Button type="button" variant="tertiary" size={40} disabled={!open.data} onClick={() => setPrinting("poster")}>
            포스터 다운로드
          </Button>
        </div>
        <AiCreditLine eventId={eventId} />
      </aside>
      <Pieces event={event} data={data} draft={draft} design={open.data} upright={upright.data} wide={wide.data} making={busy && ready} onPrintBanner={() => setPrinting("banner")} />
      {printing && open.data ? <PrintDialog design={open.data} shape={printing} onClose={() => setPrinting(null)} /> : null}
      {asking ? (
        <ConfirmDialog
          title={`직접 꾸민 ${asking.map((one) => OWN_LABEL[one]).join(", ")}도 바꿀까요?`}
          dismiss="취소"
          onClose={() => setAsking(null)}
          actions={
            <>
              <DialogAction variant="secondary" disabled={use.isPending} onClick={() => use.mutate(asking)}>
                그대로 두기
              </DialogAction>
              <DialogAction variant="primary" loading={use.isPending} onClick={() => use.mutate([])}>
                모두 바꾸기
              </DialogAction>
            </>
          }
        >
          바꾸면 전에 꾸민 것은 되돌릴 수 없어요.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function saveCard(design: Design) {
  draw(design, "card", CARD_SAVE).toBlob((blob) => (blob ? saveFile(blob, `${design.facts.event} 카톡 카드.jpg`) : undefined), "image/jpeg", 0.92);
}

/** 아이 행사는 문 앞에 이름을 붙이지 않는다 (DEC-187). */
const forChildren = (event: EventDetail) => eventKind(event.eventType).startBundles.includes("CHILD");

const NO_TIMETABLE = timetableFrom(undefined);
const NAMES = ["김하늘", "박지호", "이준서", "최시우", "정민재", "한도윤"];
const extraOf = (count: number): SignExtra => ({ roster: NAMES.slice(0, count).map((name) => ({ name, group: null })), arrow: null });

type PiecesProps = { event: EventDetail; data: DesignDrafts; draft: DesignDraft; design: Design | undefined; upright: ReturnType<typeof useUprightPieces>["data"]; wide: ReturnType<typeof useWidePieces>["data"]; making: boolean; onPrintBanner: () => void };

/** 이 디자인이 쓰이는 곳들. 저장될 것과 같은 템플릿을 같은 그리기로 보인다. 가로 그림에서 나오는 것은 만들기 시작하면 보인다. */
function Pieces({ event, data, draft, design, upright, wide, making, onPrintBanner }: PiecesProps) {
  const at = `/events/${event.eventId}`;
  const words = useWords();
  const features = enabledFeatures(event);
  const schedule = useQuery({ queryKey: [...queryKeys.scheduleBoard(event.eventId), "published"], queryFn: ({ signal }) => getPublishedSchedule(event.eventId, signal), retry: false });
  const timetable = useMemo(() => timetableFrom(schedule.data), [schedule.data]);
  const tag = valuesOf(sampleTag(words), event.name, data.facts.church, words);
  const signs = useMemo(() => {
    if (!upright) return null;
    const make = (roster: boolean, arrow = false) => makeDesign("photo", { color: upright.signColor, roster, arrow, photo: upright.poster, tag: null });
    return { named: make(true), plain: make(false), arrow: make(false, true) };
  }, [upright]);
  const signValues = (name: string, more: string) => ({ 이름: name, 설명: more, "행사 이름": event.name, "조직 이름": data.facts.church });
  const kinds: { name: string; template: "named" | "plain" | "arrow"; title: string; more: string; extra: SignExtra }[] = [
    ...(features.has("rooms") ? [{ name: "방 표지", template: forChildren(event) ? ("plain" as const) : ("named" as const), title: "201호", more: "2층", extra: extraOf(6) }] : []),
    ...(features.has("rides") ? [{ name: "차량 표지", template: "plain" as const, title: "1호차", more: "9:00 출발", extra: extraOf(0) }] : []),
    ...(features.has("groups") ? [{ name: "식탁 표지", template: "plain" as const, title: `3${words.group}`, more: "", extra: extraOf(0) }] : []),
  ];
  if (kinds.length === 0) kinds.push({ name: "장소 표지", template: "arrow", title: "예배실", more: "", extra: { roster: [], arrow: "right" } });
  const hall = hallValues({ title: "저녁 집회", start: "19:30", eventName: event.name, spaceName: data.facts.church }, (12 * 60 + 40) * 1000);
  const card = (template: Template, side: "front" | "back", values: Record<string, string>, extra?: SignExtra, label?: string) => (
    <FitCard card={template.card}>
      <NameTagCard template={template} side={template[side]} values={values} timetable={side === "back" ? timetable : NO_TIMETABLE} extra={extra} label={label} />
    </FitCard>
  );
  const blank = (ratio: number) => <div className="ed__blank" data-live style={{ aspectRatio: ratio }} />;
  // 뒷면은 공개한 일정표다. 공개하기 전에는 보일 것이 없다.
  const twoSided = timetable.days.length > 0;
  const booklet = (
    <Item key="책자" name="책자" action={<Open to={`${at}/print`} />} ratio={1.414}>
      {upright ? (
        <div className="ed__cover" role="img" aria-label="책자 표지">
          <div className={`ed__cover-back${upright.cover.darkBack ? "" : " ed__cover-back--light"}`}>
            <img src={upright.cover.back} alt="" data-photo />
            <span>{data.facts.church}</span>
          </div>
          <img src={upright.cover.front} alt="" data-photo />
        </div>
      ) : (
        blank(1.414)
      )}
    </Item>
  );
  const sheets = kinds.map((kind) => (
    <Item key={kind.name} name={kind.name} action={<Open to={`${at}/print`} />} ratio={1.414}>
      {signs ? card(signs[kind.template], "front", signValues(kind.title, kind.more), kind.extra, kind.name) : blank(1.414)}
    </Item>
  ));
  if (!wide && !making && !wideReady(draft)) {
    const made = [booklet, ...sheets];
    const split = made.length === 4 ? 2 : made.length;
    return (
      <div className="ed__board">
        <Row>{made.slice(0, split)}</Row>
        {split < made.length ? <Row>{made.slice(split)}</Row> : null}
      </div>
    );
  }
  return (
    <div className="ed__board">
      <Row>
        <Item name="명찰" action={<Open to={`${at}/participants/name-tags`} />} ratio={twoSided ? 1.42 : 0.71} narrow={!twoSided}>
          {wide ? card(wide.nameTag, "front", tag, undefined, "명찰 앞면") : blank(105 / 148)}
          {!twoSided ? null : wide ? card(wide.nameTag, "back", tag, undefined, "명찰 뒷면") : blank(105 / 148)}
        </Item>
        {booklet}
        {sheets.length === 1 ? sheets : null}
      </Row>
      {sheets.length > 1 ? <Row>{sheets}</Row> : null}
      <Row>
        <Item name="카톡 카드" action={wide && design ? <Save onClick={() => saveCard(design)} /> : null} ratio={2}>
          {wide ? <img src={wide.card} alt="카톡 카드" data-photo /> : blank(2)}
        </Item>
        <Item name="큰 화면" action={<Open to={`${at}/schedule`} />} ratio={1.778}>
          {wide ? card(wide.hall, "front", hall, undefined, "큰 화면") : blank(1.778)}
        </Item>
      </Row>
      <Row>
        <Item name="현수막" action={wide && design ? <Save onClick={onPrintBanner} /> : null} ratio={5.556}>
          {wide ? <img src={wide.banner} alt="현수막" data-photo /> : blank(5.556)}
        </Item>
      </Row>
    </div>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <ul className="ed__pieces">{children}</ul>;
}

function Item({ name, action, ratio, narrow, children }: { name: string; action: ReactNode; ratio: number; narrow?: boolean; children: ReactNode }) {
  return (
    <li className={narrow ? "ed__piece ed__piece--narrow" : "ed__piece"} style={{ flexGrow: ratio }}>
      <div className="ed__caption">
        <h3>{name}</h3>
        {action}
      </div>
      <div className="ed__sheets">{children}</div>
    </li>
  );
}

function Open({ to }: { to: string }) {
  return (
    <ButtonLink variant="tertiary" size={32} to={to}>
      열기
    </ButtonLink>
  );
}

function Save({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="tertiary" size={32} onClick={onClick}>
      다운로드
    </Button>
  );
}
