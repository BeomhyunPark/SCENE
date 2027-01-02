import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { isApiError } from "../api/errors";
import { fixDesign, getDesignAiAvailable, getDesignDrafts, saveLetters, startDesigns, type DesignDraft, type DesignDrafts, type DesignWish } from "../api/eventDesignAi";
import { getEventDesign } from "../api/eventDesigns";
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
import { ConfirmDialog, DialogAction } from "../components/ConfirmDialog";
import { EventScreen } from "../components/EventScreen";
import { OperatorShell } from "../components/OperatorShell";
import { RetryButton } from "../components/RetryButton";
import { useWords } from "../components/eventWordsContext";
import { FROM_DESIGN } from "../components/useBack";
import { useWideTimetable } from "../components/useWideTimetable";
import { withJosa } from "../components/josa";
import { posterImages } from "../components/posterImages";
import { hallValues, sampleHall } from "../hallScreen/hallDesign";
import { LetterEditor } from "./LetterEditor";
import type { Sheets } from "./letterEdit";
import { NameTagCard } from "../nameTag/NameTagCard";
import { sampleTag, valuesOf, type SignExtra, type Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import { FRAME_KIND, readSignFrame } from "../signs/signSettings";
import { sampleSign } from "../signs/signData";
import { makeDesign, shapeOf, SHAPES, type SignKind, type SignShape } from "../signs/signDesigns";
import { FitCard } from "./FitCard";
import { PosterView } from "./PosterView";
import { applyDesign, OWN_LABEL, ownPieces, readSaved, type OwnPiece } from "./applyDesign";
import { forWhite } from "./color";
import type { Design } from "./compose";
import { DownloadDialog } from "./DownloadDialog";
import { savePhoto } from "./photo";
import type { PrintShape } from "./print/sizes";
import { addDrafts, posterReady, useDesignMaker, wideReady } from "./useDesignMaker";
import { useOpenDesign, useUprightPieces, useWidePieces } from "./usePieces";
import "../components/EventHome.css";
import "./EventDesignPage.css";

/** 다 만들지 못한 시안은 이만큼까지 저절로 잇는다. 그 뒤에는 누를 때만. */
const RESUME_MS = 60 * 60_000;
const DRAFTS_SHOWN = 6;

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

/** `back`은 들어오기 전에 보던 것. */
type View = { at: "ask"; back: View | null } | { at: "pick"; ids: string[] | null; back: View | null } | { at: "board"; id: string };

function Studio({ event, data }: { event: EventDetail; data: DesignDrafts }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const maker = useDesignMaker(eventId);
  const { make, busy, failed } = maker;
  const startKey = ["design-start", eventId];
  const starting = useIsMutating({ mutationKey: startKey }) > 0;
  const [view, setView] = useState<View>(() => (starting ? { at: "pick", ids: null, back: null } : firstView(data.drafts, busy)));
  const [words, setWords] = useState<DesignWish>(() => lastWords(data.drafts));
  const back = view.at === "ask" ? view.back : null;

  // 만들다 만 시안은 저절로 잇는다. 한 번 멈춘 것은 누를 때만.
  useEffect(() => {
    for (const draft of data.drafts) if (!posterReady(draft) && young(draft) && !busy.has(draft.draftId) && !failed.has(draft.draftId)) void make(draft, false);
  }, [data.drafts, make, busy, failed]);

  const begin = useMutation({
    mutationKey: startKey,
    mutationFn: (wish: DesignWish) => addDrafts(eventId, data.drafts, () => startDesigns(eventId, wish)),
    onMutate: () => setView({ at: "pick", ids: null, back }),
    onSuccess: (made) => {
      const known = new Set(data.drafts.map((draft) => draft.draftId));
      queryClient.setQueryData(queryKeys.designDrafts(eventId), made);
      setView({ at: "pick", ids: made.drafts.filter((draft) => !known.has(draft.draftId)).map((draft) => draft.draftId), back });
    },
    onError: () => setView({ at: "ask", back }),
  });

  // 장면을 짜는 동안 다른 메뉴에 다녀왔으면 끝났을 때 새 시안을 연다.
  if (view.at === "pick" && view.ids === null && !starting && begin.isIdle) setView(firstView(data.drafts, busy));

  if (view.at === "ask")
    return (
      <Ask
        eventId={eventId}
        words={words}
        onWords={setWords}
        error={begin.error ? failureText(begin.error) : null}
        onMake={() => begin.mutate(words)}
        onBack={data.drafts.length > 0 ? () => setView(view.back ?? firstView(data.drafts, busy)) : null}
      />
    );
  if (view.at === "pick") {
    const drafts = view.ids?.flatMap((id) => data.drafts.find((draft) => draft.draftId === id) ?? []) ?? null;
    const other = data.drafts.filter((draft) => posterReady(draft) && !view.ids?.includes(draft.draftId));
    const open = other.find((draft) => draft.chosen) ?? other[0];
    const stuck = !!drafts && drafts.every((draft) => failed.has(draft.draftId));
    const leave = view.back ?? (open ? { at: "board" as const, id: open.draftId } : stuck ? { at: "ask" as const, back: null } : null);
    return <Pick eventId={eventId} data={data} drafts={drafts} maker={maker} onPick={(id) => setView({ at: "board", id })} onBack={drafts && leave ? () => setView(leave) : null} />;
  }
  const draft = data.drafts.find((one) => one.draftId === view.id) ?? data.drafts[0];
  return <Board key={draft.draftId} event={event} data={data} draft={draft} maker={maker} onPick={(id) => setView({ at: "board", id })} onNew={() => setView({ at: "ask", back: view })} />;
}

const young = (draft: DesignDraft) => Date.now() - Date.parse(draft.createdAt) < RESUME_MS;
/** 누가 눌러야 이어지는가. 화면이 곧 스스로 잇는 시안에는 버튼이 잠깐도 비치지 않는다. */
const stopped = (draft: DesignDraft, { busy, failed }: Pick<Maker, "busy" | "failed">) => !posterReady(draft) && !busy.has(draft.draftId) && (failed.has(draft.draftId) || !young(draft));

/** 한 번에 만든 시안들. */
const batchOf = (drafts: DesignDraft[], one: DesignDraft) => drafts.filter((draft) => Math.abs(Date.parse(draft.createdAt) - Date.parse(one.createdAt)) < 1000);

/** 새로 만들 때 적었던 말. 수정하기에 적은 말은 아니다. */
function lastWords(drafts: DesignDraft[]): DesignWish {
  const last = drafts.find((draft) => batchOf(drafts, draft).length > 1) ?? drafts.at(-1);
  const trio = last ? batchOf(drafts, last) : [];
  // 주제를 적었으면 세 시안의 제목이 모두 그 주제다.
  const theme = trio.length > 1 && trio.every((draft) => draft.title === last?.title) ? trio[0].title : "";
  return { wish: last?.wish ?? "", theme, verse: last?.verse ?? "" };
}

/** 만들고 있는 시안들, 쓰고 있는 디자인, 이어서 만들던 디자인, 방금 만든 시안들 순서로 연다. */
function firstView(drafts: DesignDraft[], busy: ReadonlySet<string>): View {
  if (drafts.length === 0) return { at: "ask", back: null };
  const batch = batchOf(drafts, drafts[0]);
  const pick: View = { at: "pick", ids: batch.map((draft) => draft.draftId), back: null };
  if (batch.length > 1 && batch.some((draft) => !posterReady(draft) && young(draft))) return pick;
  const going = batch.find((draft) => posterReady(draft) && busy.has(draft.draftId)) ?? drafts.find((draft) => draft.chosen) ?? batch.find((draft) => draft.landscape || draft.letters?.own);
  if (going) return { at: "board", id: going.draftId };
  return batch.length > 1 ? pick : { at: "board", id: drafts[0].draftId };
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
function Pick({ eventId, data, drafts, maker, onPick, onBack }: { eventId: string; data: DesignDrafts; drafts: DesignDraft[] | null; maker: Maker; onPick: (id: string) => void; onBack: (() => void) | null }) {
  const stopped = !!drafts && drafts.every((draft) => posterReady(draft) || maker.failed.has(draft.draftId));
  return (
    <div className="event-home ed ed--pick">
      <Steps drafts={drafts} stopped={stopped} />
      <ul className="ed__trio">
        {(drafts ?? [null, null, null]).map((draft, i) => (
          <li key={draft?.draftId ?? i}>
            {draft ? <Tile eventId={eventId} data={data} draft={draft} maker={maker} label={`시안 ${i + 1}`} onPick={() => onPick(draft.draftId)} /> : <div className="ed__blank" data-live />}
          </li>
        ))}
      </ul>
      {onBack ? (
        <Button type="button" variant="secondary" size={40} onClick={onBack}>
          돌아가기
        </Button>
      ) : null}
    </div>
  );
}

type TileProps = { eventId: string; data: DesignDrafts; draft: DesignDraft; maker: Maker; label: string; onPick: () => void };

function Tile({ eventId, data, draft, maker, label, onPick }: TileProps) {
  if (!posterReady(draft))
    return (
      <div className="ed__draft ed__draft--making">
        <PosterView eventId={eventId} draft={draft} facts={data.facts} width={520} />
        <Stopped draft={draft} maker={maker} />
      </div>
    );
  return (
    <button type="button" className="ed__draft" aria-label={draft.chosen ? `${label}, 쓰는 중` : label} onClick={onPick}>
      <PosterView eventId={eventId} draft={draft} facts={data.facts} width={520} />
      {draft.chosen ? <span className="ed__chosen">쓰는 중</span> : null}
    </button>
  );
}

/** 멈춘 시안 위에 까닭과 이어 가는 버튼을 얹는다. */
function Stopped({ draft, maker }: { draft: DesignDraft; maker: Maker }) {
  if (!stopped(draft, maker)) return null;
  const problem = maker.failed.get(draft.draftId);
  return (
    <div className="ed__stopped">
      {problem ? <p role="alert">{failureText(problem)}</p> : null}
      <Button type="button" variant="secondary" size={40} onClick={() => void maker.make(draft, false)}>
        이어서 만들기
      </Button>
    </div>
  );
}

/** 포스터 아래의 작은 시안. 멈춘 것은 누르면 열리면서 이어서 만든다. */
function SmallTile({ eventId, data, draft, maker, label, pressed, onPick }: TileProps & { pressed: boolean }) {
  if (stopped(draft, maker))
    return (
      <button
        type="button"
        className="ed__more"
        aria-label={`${label} 이어서 만들기`}
        aria-pressed={pressed}
        onClick={() => {
          onPick();
          void maker.make(draft, false);
        }}
      >
        이어서
        <br />
        만들기
      </button>
    );
  return (
    <button type="button" className="ed__draft" aria-label={draft.chosen ? `${label}, 쓰는 중` : label} aria-pressed={pressed} onClick={onPick}>
      <PosterView eventId={eventId} draft={draft} facts={data.facts} width={160} />
      {draft.chosen ? <span className="ed__chosen">쓰는 중</span> : null}
    </button>
  );
}

/** 바꾸기 전에 묻는 것: 운영자가 직접 꾸며 둔 것과, 바꾼 뒤에 열 화면. */
type Ask = { own: OwnPiece[]; to: string | null };
/** 쓰는 디자인의 글자를 직접 수정하고 아직 다시 바꾸지 않은 시안. */
const editedSinceUse = new Set<string>();

function Board({ event, data, draft, maker, onPick, onNew }: { event: EventDetail; data: DesignDrafts; draft: DesignDraft; maker: Maker; onPick: (id: string) => void; onNew: () => void }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const [wish, setWish] = useState("");
  const [downloading, setDownloading] = useState<PrintShape | null>(null);
  const navigate = useNavigate();
  const [asking, setAsking] = useState<Ask | null>(null);
  const [byHand, setByHand] = useState(false);
  const ready = posterReady(draft);
  const open = useOpenDesign(eventId, draft, data.facts);
  const upright = useUprightPieces(open.data);
  const wide = useWidePieces(open.data);
  const busy = maker.busy.has(draft.draftId);
  const problem = maker.failed.get(draft.draftId);

  const fix = useMutation({
    mutationFn: () => addDrafts(eventId, data.drafts, () => fixDesign(eventId, draft.draftId, wish.trim())),
    onSuccess: (made) => {
      queryClient.setQueryData(queryKeys.designDrafts(eventId), made);
      onPick(made.drafts[0].draftId);
    },
  });

  const hand = useMutation({
    mutationFn: (sheets: Sheets) => saveLetters(eventId, draft.draftId, sheets),
    onSuccess: (made) => {
      queryClient.setQueryData(queryKeys.designDrafts(eventId), made);
      editedSinceUse.add(draft.draftId);
      use.reset();
      setByHand(false);
    },
  });

  const use = useMutation({
    mutationFn: async ({ keep, to }: { keep: OwnPiece[] | null; to: string | null }) => {
      const saved = await readSaved(eventId);
      const before = data.drafts.find((one) => one.chosen)?.letters?.palette.color;
      const own = ownPieces(saved, before ? forWhite(before) : null);
      if (keep === null && (to || own.length > 0)) return { ask: { own, to } };
      const { poster, signColor } = upright.data!;
      const { card, nameTag, hall, signFrame } = wide.data!;
      const failed = await applyDesign(queryClient, eventId, draft.draftId, { poster, card, nameTag, hall, signColor, signFrame }, { saved, keep: keep ?? [], forChildren: forChildren(event) });
      editedSinceUse.delete(draft.draftId);
      if (to && failed.length === 0) void navigate(to, { state: FROM_DESIGN });
      return { done: failed.length > 0 ? `${withJosa(failed.join(", "), "은/는")} 바꾸지 못했어요. 나머지는 바꿨어요.` : "이 디자인으로 바꿨어요." };
    },
    onSuccess: ({ ask }) => setAsking(ask ?? null),
    onError: () => setAsking(null),
  });
  const shared = useQuery({ queryKey: queryKeys.shareCard(eventId), queryFn: ({ signal }) => getShareCard(eventId, signal), retry: false });
  const frame = useQuery({ queryKey: queryKeys.eventDesign(eventId, FRAME_KIND), queryFn: ({ signal }) => getEventDesign(eventId, FRAME_KIND, readSignFrame, signal), enabled: draft.sign, retry: false });
  // 다른 포스터를 올렸거나 글자를 고친 뒤에는 저장된 것이 지금 보이는 것과 다르다.
  const inUse = draft.chosen && !editedSinceUse.has(draft.draftId) && (!draft.sign || !frame.data?.document || frame.data.document.poster === shared.data?.posterId);
  /** 보고 있는 디자인을 연다. 아직 쓰지 않는 디자인이면 먼저 이 디자인으로 바꾼다. */
  const openPiece = (to: string) => (inUse ? void navigate(to, { state: FROM_DESIGN }) : use.mutate({ keep: null, to }));
  const fresh = !open.isPlaceholderData && !upright.isPlaceholderData;
  const drawn = !!upright.data && !!wide.data && fresh;
  const shown = data.drafts.filter((one, i) => i < DRAFTS_SHOWN || one.chosen || one === draft);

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
          <PosterView eventId={eventId} draft={draft} facts={data.facts} width={800} label={`${draft.title} 포스터`} picture={fresh ? upright.data?.poster : undefined} />
          <Stopped draft={draft} maker={maker} />
        </div>
        {!ready ? <Steps drafts={[draft]} stopped={!busy} /> : null}
        <ul className="ed__drafts">
          {shown.map((one, i) => (
            <li key={one.draftId}>
              <SmallTile eventId={eventId} data={data} draft={one} maker={maker} label={`시안 ${i + 1}`} pressed={one.draftId === draft.draftId} onPick={() => onPick(one.draftId)} />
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
            <Button type="button" variant="primary" size={48} disabled={!drawn} loading={use.isPending} onClick={() => use.mutate({ keep: null, to: null })}>
              이 디자인으로 바꾸기
            </Button>
          ) : (
            <AiButton type="button" variant="primary" size={48} disabled={!ready} loading={ready && busy} onClick={() => void maker.make(draft, true)}>
              명찰·표지·현수막까지 만들기
            </AiButton>
          )}
          {ready && busy ? (
            <p className="ed__left" role="status">
              1분 반쯤 걸려요
            </p>
          ) : null}
          {ready && problem ? (
            <p className="ed__error" role="alert">
              {failureText(problem)}
            </p>
          ) : null}
          {use.data?.done ? (
            <p className="ed__done" role="status">
              {use.data.done}
            </p>
          ) : null}
          {use.isError ? (
            <p className="ed__error" role="alert">
              바꾸지 못했어요. 다시 시도해 주세요.
            </p>
          ) : null}
          <Button type="button" variant="tertiary" size={40} disabled={!open.data} onClick={() => setDownloading("poster")}>
            포스터 다운로드
          </Button>
        </div>
        <AiCreditLine eventId={eventId} />
      </aside>
      {ready || busy ? <Pieces event={event} data={data} draft={draft} design={open.data} upright={upright.data} wide={wide.data} making={busy && ready} onBanner={() => setDownloading("banner")} onOpen={openPiece} /> : null}
      {downloading && open.data ? <DownloadDialog design={open.data} shape={downloading} onClose={() => setDownloading(null)} /> : null}
      {asking ? (
        <ConfirmDialog
          title={asking.own.length > 0 ? `직접 꾸민 ${asking.own.map((one) => OWN_LABEL[one]).join(", ")}도 바꿀까요?` : "이 디자인으로 바꾸고 열까요?"}
          dismiss="취소"
          onClose={() => setAsking(null)}
          actions={
            asking.own.length > 0 ? (
              <>
                <DialogAction variant="secondary" disabled={use.isPending} onClick={() => use.mutate({ keep: asking.own, to: asking.to })}>
                  그대로 두기
                </DialogAction>
                <DialogAction variant="primary" loading={use.isPending} onClick={() => use.mutate({ keep: [], to: asking.to })}>
                  모두 바꾸기
                </DialogAction>
              </>
            ) : (
              <DialogAction variant="primary" loading={use.isPending} onClick={() => use.mutate({ keep: [], to: asking.to })}>
                바꾸고 열기
              </DialogAction>
            )
          }
        >
          {asking.own.length > 0 ? "바꾸면 전에 꾸민 것은 되돌릴 수 없어요." : "신청 화면의 포스터도 이 디자인으로 바뀌어요."}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

/** 아이 행사는 문 앞에 이름을 붙이지 않는다 (DEC-187). */
const forChildren = (event: EventDetail) => eventKind(event.eventType).startBundles.includes("CHILD");

const NO_TIMETABLE = timetableFrom(undefined);
const SIGN_LABEL: Record<SignKind, string> = { room: "방 표지", ride: "차량 표지", group: "식탁 표지", place: "장소 표지" };
type PiecesProps = { event: EventDetail; data: DesignDrafts; draft: DesignDraft; design: Design | undefined; upright: ReturnType<typeof useUprightPieces>["data"]; wide: ReturnType<typeof useWidePieces>["data"]; making: boolean; onBanner: () => void; onOpen: (to: string) => void };

/** 이 디자인이 쓰이는 곳들. 저장될 것과 같은 템플릿을 같은 그리기로 보인다. 가로 그림에서 나오는 것은 만들기 시작하면 보인다. */
function Pieces({ event, data, draft, design, upright, wide, making, onBanner, onOpen }: PiecesProps) {
  const at = `/events/${event.eventId}`;
  const roomy = useWideTimetable();
  // 다 그려진 뒤에야 이 디자인으로 열 수 있다.
  const open = (to: string) =>
    wide && upright ? (
      <Button type="button" variant="tertiary" size={32} onClick={() => onOpen(to)}>
        열기
      </Button>
    ) : null;
  const words = useWords();
  const features = enabledFeatures(event);
  const schedule = useQuery({ queryKey: [...queryKeys.scheduleBoard(event.eventId), "published"], queryFn: ({ signal }) => getPublishedSchedule(event.eventId, signal), retry: false });
  const timetable = useMemo(() => timetableFrom(schedule.data), [schedule.data]);
  const tag = valuesOf(sampleTag(words), event.name, data.facts.church, words);
  const signs = useMemo(() => {
    if (!upright || !wide) return null;
    const make = (shape: SignShape) => makeDesign("photo", { color: upright.signColor, shape, photo: upright.poster, frame: wide.signFrame, tag: null });
    return Object.fromEntries(SHAPES.map((shape) => [shape, make(shape)])) as Record<SignShape, Template>;
  }, [upright, wide]);
  const signValues = (name: string, more: string) => ({ 이름: name, 설명: more, "행사 이름": event.name, "조직 이름": data.facts.church });
  const signKinds = ([["room", "rooms"], ["ride", "rides"], ["group", "groups"]] as const).filter(([, feature]) => features.has(feature)).map(([kind]): SignKind => kind);
  if (signKinds.length === 0) signKinds.push("place");
  const hall = hallValues(sampleHall(event.name, data.facts.church), (12 * 60 + 40) * 1000);
  const card = (template: Template, side: "front" | "back", values: Record<string, string>, extra?: SignExtra, label?: string) => (
    <FitCard card={template.card}>
      <NameTagCard template={template} side={template[side]} values={values} timetable={side === "back" ? timetable : NO_TIMETABLE} extra={extra} label={label} />
    </FitCard>
  );
  const blank = (ratio: number) => <div className="ed__blank" data-live style={{ aspectRatio: ratio }} />;
  // 뒷면은 공개한 일정표다. 공개하기 전에는 보일 것이 없다.
  const twoSided = timetable.items.length > 0;
  const booklet = (
    <Item key="책자" name="책자" action={open(`${at}/print?sheet=booklet`)} ratio={1.414}>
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
  const sheets = signKinds.map((kind) => {
    const sign = sampleSign(kind, words.group);
    const shape = shapeOf(sign.sub, sign.extra, kind === "room" && !forChildren(event));
    const name = SIGN_LABEL[kind];
    return (
      <Item key={kind} name={name} action={open(`${at}/print?sheet=signs&kind=${kind}`)} ratio={1.414}>
        {signs ? card(signs[shape], "front", signValues(sign.name, sign.sub), sign.extra, name) : blank(1.414)}
      </Item>
    );
  });
  if (!wide && !making && !wideReady(draft))
    return (
      <div className="ed__board">
        <Row>{booklet}</Row>
      </div>
    );
  return (
    <div className="ed__board">
      <Row>
        <Item name="명찰" action={open(`${at}/participants/name-tags`)} ratio={twoSided ? 1.42 : 0.71} narrow={!twoSided}>
          {wide ? card(wide.nameTag, "front", tag, undefined, "명찰 앞면") : blank(105 / 148)}
          {!twoSided ? null : wide ? card(wide.nameTag, "back", tag, undefined, "명찰 뒷면") : blank(105 / 148)}
        </Item>
        {booklet}
        {sheets.length === 1 ? sheets : null}
      </Row>
      {sheets.length > 1 ? <Row>{sheets}</Row> : null}
      <Row>
        <Item name="카톡 카드" action={wide && design ? <Save onClick={() => void savePhoto(design, "card")} /> : null} ratio={2}>
          {wide ? <img src={wide.card} alt="카톡 카드" data-photo /> : blank(2)}
        </Item>
        <Item name="큰 화면" action={roomy ? open(`${at}/screen/design`) : null} ratio={1.778}>
          {wide ? card(wide.hall, "front", hall, undefined, "큰 화면") : blank(1.778)}
        </Item>
      </Row>
      <Row>
        <Item name="현수막" action={wide && design ? <Save onClick={onBanner} /> : null} ratio={5.556}>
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

function Save({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="tertiary" size={32} onClick={onClick}>
      다운로드
    </Button>
  );
}
