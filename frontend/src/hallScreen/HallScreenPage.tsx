import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import { isApiError } from "../api/errors";
import { getEventDesign } from "../api/eventDesigns";
import { getHallScreen, type HallScreen } from "../api/hallScreen";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { Button } from "../components/Button";
import { ButtonLink } from "../components/ButtonLink";
import { RetryButton } from "../components/RetryButton";
import { useScheduleWrite } from "../components/scheduleAccess";
import { useWideTimetable } from "../components/useWideTimetable";
import { NameTagCard } from "../nameTag/NameTagCard";
import { parseTemplate, type Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import "../nameTag/fonts";
import { HALL_CARD, HALL_KIND, hallSide, hallTemplate, hallValues, splitBackground } from "./hallDesign";
import "./HallScreen.css";

/** A time changed on the timetable, and a design saved on another device, arrive within this. */
const POLL_MS = 30_000;
const IDLE_MS = 3_000;
const PX_PER_MM = 96 / 25.4;
const NO_TIMETABLE = timetableFrom(undefined);

/**
 * 집회장 큰 화면 (DEC-186): `/events/{eventId}/schedule/{itemId}/screen`, opened from the 큐시트 in its own window for
 * the projector. The name of the 집회 and the time left; from the start on, its name and hours. What it needs is read
 * once and counted here, so it goes on when the network or the sign-in does not.
 */
export function HallScreenPage() {
  const { eventId = "", itemId = "" } = useParams();
  const screen = useQuery({
    queryKey: queryKeys.hallScreen(eventId, itemId),
    queryFn: ({ signal }) => getHallScreen(eventId, itemId, signal),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
  const design = useQuery({
    queryKey: queryKeys.eventDesign(eventId, HALL_KIND),
    queryFn: ({ signal }) => getEventDesign(eventId, HALL_KIND, parseTemplate, signal),
    staleTime: Infinity,
  });
  const { refetch: readAgain } = design;
  const wanted = screen.data?.designVersion;
  const held = design.data?.version;
  useEffect(() => {
    if (wanted !== undefined && held !== undefined && wanted > held) void readAgain();
  }, [wanted, held, readAgain]);

  if (screen.data && (design.data || design.isError)) {
    return <Hall eventId={eventId} itemId={itemId} screen={screen.data} template={design.data?.document ?? null} />;
  }
  // The lock covers the 큐시트, where signing in again is.
  if (isApiError(screen.error, "OPERATOR_LOCKED")) return <Navigate to={`/events/${eventId}/schedule/${itemId}/cues`} replace />;
  return (
    <main className="hall" data-theme="dark">
      <div className="hall__notice">
        {!screen.isError ? (
          <p role="status">불러오는 중이에요.</p>
        ) : isApiError(screen.error) && (screen.error.status === 403 || screen.error.status === 404) ? (
          <p role="alert">이 일정을 찾을 수 없어요.</p>
        ) : (
          <>
            <p role="alert">큰 화면을 불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(screen)}>다시 시도</RetryButton>
          </>
        )}
      </div>
    </main>
  );
}

function Hall({ eventId, itemId, screen, template }: { eventId: string; itemId: string; screen: HallScreen; template: Template | null }) {
  const [first] = useState(hallTemplate);
  const leftMs = useTimeLeft(screen);
  const scale = useCardScale();
  const shown = useControls();
  useAwake();
  const started = leftMs <= 0;
  const card = template ?? first;
  const { picture, side } = splitBackground(hallSide(card.front, screen, started));
  return (
    <main className={`hall${shown ? "" : " hall--still"}`} data-theme="dark" style={{ background: card.front.background }}>
      {picture ? <img className="hall__picture" data-photo src={picture.src ?? undefined} alt="" style={{ opacity: picture.opacity }} draggable={false} /> : null}
      <div key={started ? "started" : "before"} className="hall__stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <NameTagCard template={card} side={{ ...side, background: "transparent" }} values={hallValues(screen, leftMs)} timetable={NO_TIMETABLE} />
      </div>
      <Controls eventId={eventId} itemId={itemId} shown={shown} />
    </main>
  );
}

/** 디자인 바꾸기 and 전체 화면, there while the pointer moves and gone from the hall when it rests. */
function Controls({ eventId, itemId, shown }: { eventId: string; itemId: string; shown: boolean }) {
  const { mayWrite } = useScheduleWrite(eventId);
  const wide = useWideTimetable();
  const [full, setFull] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  return (
    <div className={`hall__controls${shown ? "" : " hall__controls--away"}`}>
      {mayWrite && wide ? (
        <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/schedule/${itemId}/screen/design`}>
          디자인 바꾸기
        </ButtonLink>
      ) : null}
      {document.fullscreenEnabled ? (
        <Button type="button" variant="primary" size={40} onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}>
          {full ? "전체 화면 끝내기" : "전체 화면"}
        </Button>
      ) : null}
    </div>
  );
}

/** Milliseconds to the start by the server's clock, redrawn as each second turns. An item without a date has none. */
function useTimeLeft({ startsAt, clockOffset }: HallScreen): number {
  const [now, setNow] = useState(() => Date.now());
  const left = startsAt === null ? 0 : startsAt - (now + clockOffset);
  useEffect(() => {
    if (startsAt === null) return;
    let timer = 0;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      const rest = startsAt - (at + clockOffset);
      if (rest > 0) timer = window.setTimeout(tick, rest % 1000 || 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [startsAt, clockOffset]);
  return left;
}

/** The card as large as the window lets it be, whole. */
function useCardScale(): number {
  const measure = () => Math.min(window.innerWidth / (HALL_CARD.widthMm * PX_PER_MM), window.innerHeight / (HALL_CARD.heightMm * PX_PER_MM));
  const [scale, setScale] = useState(measure);
  useEffect(() => {
    const update = () => setScale(measure());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return scale;
}

/** True for a moment after the pointer or a key moved. */
function useControls(): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    let timer = window.setTimeout(() => setShown(false), IDLE_MS);
    const wake = () => {
      setShown(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setShown(false), IDLE_MS);
    };
    for (const type of ["pointermove", "pointerdown", "keydown"]) window.addEventListener(type, wake);
    return () => {
      window.clearTimeout(timer);
      for (const type of ["pointermove", "pointerdown", "keydown"]) window.removeEventListener(type, wake);
    };
  }, []);
  return shown;
}

/** Keeps the laptop's display on. The browser lets go of it whenever the window is hidden, so it is asked for again. */
function useAwake(): void {
  const lock = useRef<WakeLockSentinel | null>(null);
  useEffect(() => {
    let alive = true;
    const hold = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      const next = await navigator.wakeLock.request("screen").catch(() => null);
      if (alive) lock.current = next;
      else void next?.release();
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", hold);
      void lock.current?.release();
    };
  }, []);
}
