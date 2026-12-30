import { useEffect, useRef, useState, type RefObject } from "react";
import {
  isCheckInQr,
  isFamilyQr,
  type BatchCheckInItem,
  type BatchCheckInResult,
  type BatchDepartureItem,
  type BatchDepartureResult,
  type CheckInResult,
  type DepartureResult,
} from "../api/checkIns";
import { deskRoomText } from "../api/deskRoom";
import { isApiError } from "../api/errors";
import { Button } from "./Button";
import { PickupInput } from "./FieldPickup";
import { participantLabel } from "./participantLabel";
import { CameraError, startQrCamera, type CameraFailure } from "./qrCamera";
import { isEventBlocked, type ActionDelivery, type CheckInAction } from "./useCheckInQueue";
import { NOT_PRACTICE } from "./fieldPractice";
import type { DeskMode } from "./fieldState";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";
import { plain, type Say } from "../api/eventWords";

/** A just-handled QR read again within this window after "다음 스캔" is ignored (#286). */
const REPEAT_MS = 2500;
/** 체크인됨 stays this long, then the next read starts by itself (#792). */
export const AUTO_NEXT_MS = 1000;
/**
 * After 체크인됨 the same QR is ignored this long (#792): the participant is often still holding it up
 * when the next read starts, and it must not turn into 이미 체크인됨 over the name just shown.
 */
const SUCCESS_REPEAT_MS = 8000;
/** One short buzz on 체크인됨 where the phone supports it (Android); no sound, no extra words (#792). */
const SUCCESS_VIBRATE_MS = 60;

type Outcome =
  | { kind: "checked-in"; result: CheckInResult; already?: boolean }
  | { kind: "departed"; result: DepartureResult; already?: boolean }
  /** DEC-135: a family QR, one line per person; it waits for "다음 스캔" so the names can be matched. */
  | { kind: "family"; mode: DeskMode; items: (BatchCheckInItem | BatchDepartureItem)[] }
  | { kind: "offline"; code: string; pickedUpBy?: string }
  | { kind: "not-scene" | "not-event" | "withdrawn" | "not-arrived" | "not-practice" | "forbidden" | "unconfirmed" | "failed" };

type CameraState = "starting" | "live" | CameraFailure;

/**
 * Camera QR check-in for 현장 운영 (#286, DEC-071). One read at a time: while a request is out or a
 * result is on screen every read is ignored, so a QR held in front of the camera sends one request.
 * Values without the SCENE prefix never reach the server. Requests go through the page's check-in queue
 * (#287): the same QR keeps its Idempotency-Key until the server answers, so scanning it again after
 * "확인 안 됨" resends rather than checking in twice. 체크인됨 goes on to the next read after
 * AUTO_NEXT_MS, and so does a QR that was already checked in: the server answers ALREADY_CHECKED_IN without a
 * new record and the screen treats it the same (#792); anything else stays until "다음 스캔". The camera stops when this unmounts. Copy is a draft.
 */
export function FieldScan({
  mode = "arrival",
  pickup = false,
  submit,
  groupOf,
  onClose,
  onSearchInstead,
  onEventBlocked,
  cancelled,
}: {
  /**
   * 귀가 (#964, DEC-117): the same QR records a departure. The page remounts the scanner when this changes,
   * so a read in flight never lands on the other point.
   */
  mode?: DeskMode;
  /**
   * 데려간 사람 (#1229, DEC-133) on a 성경학교·캠프 귀가 scan: typed before the QR is shown, sent with the next
   * read and cleared once a departure is recorded.
   */
  pickup?: boolean;
  /** The page's useCheckInQueue; it also reloads the summary and roster after an answer. */
  submit: (action: CheckInAction) => Promise<ActionDelivery>;
  /** Published group name (#288): a name, null for "조 없음"; absent before the first publish. */
  groupOf?: (participantId: string) => string | null;
  onClose: () => void;
  onSearchInstead: () => void;
  /** The event left ACTIVE: the page shows why and closes the scanner. */
  onEventBlocked: (error: unknown) => void;
  /** A check-in cancelled on this page: that participant's QR is read again right away. `seq` makes repeats distinct. */
  cancelled?: { participantId: string; seq: number } | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<CameraState>("starting");
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pickedUpBy, setPickedUpBy] = useState("");
  const busy = useRef(false);
  /** The last QR handled and until when the same value is ignored. */
  const last = useRef<{ code: string; until: number; participantId?: string } | null>(null);
  const mounted = useRef(true);
  const handler = useRef<(code: string) => void>(() => {});
  const answer = useRef<(delivery: ActionDelivery, code: string, shown: number, sentPickup?: string) => void>(() => {});
  /** Counts reads and "다음 스캔", so a late answer does not replace what is on screen now. */
  const round = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Puts an answer for `code` on screen, unless "다음 스캔" or another read came since (`shown`). */
  function show(delivery: ActionDelivery, code: string, shown: number, sentPickup?: string) {
    if (!mounted.current || shown !== round.current) return;
    if (delivery.kind === "done" && isFamilyQr(code)) {
      const items = (delivery.value as BatchCheckInResult | BatchDepartureResult).items;
      last.current = { code, until: Date.now() + SUCCESS_REPEAT_MS };
      navigator.vibrate?.(SUCCESS_VIBRATE_MS);
      if (mode === "departure" && items.some((item) => item.result === "DEPARTED")) setPickedUpBy("");
      setOutcome({ kind: "family", mode, items });
      return;
    }
    if (delivery.kind === "done" && mode === "departure") {
      const result = delivery.value as DepartureResult;
      last.current = { code, until: Date.now() + SUCCESS_REPEAT_MS, participantId: result.participant.participantId };
      navigator.vibrate?.(SUCCESS_VIBRATE_MS);
      if (result.result === "DEPARTED") setPickedUpBy("");
      setOutcome({ kind: "departed", result, already: result.result === "ALREADY_DEPARTED" });
      return;
    }
    if (delivery.kind === "done") {
      const result = delivery.value as CheckInResult;
      // CHECKED_IN and ALREADY_CHECKED_IN look and act the same (#792).
      last.current = { code, until: Date.now() + SUCCESS_REPEAT_MS, participantId: result.participant.participantId };
      navigator.vibrate?.(SUCCESS_VIBRATE_MS);
      setOutcome({ kind: "checked-in", result, already: result.result === "ALREADY_CHECKED_IN" });
      return;
    }
    if (delivery.kind === "refused" && isEventBlocked(delivery.error)) {
      onEventBlocked(delivery.error);
      return;
    }
    const kind = delivery.kind === "refused" ? failureKind(delivery.error) : delivery.kind;
    // A rescan of the same QR is the way forward after these, so it is not held back.
    last.current =
      kind === "unconfirmed" || kind === "offline" || kind === "failed" ? null : { code, until: Date.now() + REPEAT_MS };
    setOutcome(kind === "offline" ? { kind, code, pickedUpBy: sentPickup } : { kind });
  }

  useEffect(() => {
    answer.current = show;
    handler.current = (code: string) => {
      if (busy.current) return;
      const now = Date.now();
      if (last.current && last.current.code === code && now < last.current.until) return;
      busy.current = true;
      last.current = { code, until: now + REPEAT_MS };
      if (!isCheckInQr(code)) {
        setOutcome({ kind: "not-scene" });
        return;
      }
      setSending(true);
      const shown = ++round.current;
      const sentPickup = pickup ? pickedUpBy.trim() || undefined : undefined;
      void submit(scanAction(mode, code, sentPickup)).then((delivery) => {
        if (!mounted.current) return;
        setSending(false);
        show(delivery, code, shown, sentPickup);
      });
    };
  });

  // Cancelling a check-in on this page frees that participant's QR from the ignore window.
  useEffect(() => {
    if (cancelled && last.current?.participantId === cancelled.participantId) last.current = null;
  }, [cancelled]);

  // An offline read is resent by the page's queue when the connection returns (#704). Asking the queue
  // for the same QR joins that resend rather than sending again, and its answer replaces "오프라인이에요".
  const offlineCode = outcome?.kind === "offline" ? outcome.code : null;
  const offlinePickup = outcome?.kind === "offline" ? outcome.pickedUpBy : undefined;
  useEffect(() => {
    if (!offlineCode) return;
    const shown = round.current;
    const onOnline = () => {
      void submit(scanAction(mode, offlineCode, offlinePickup)).then((delivery) =>
        answer.current(delivery, offlineCode, shown, offlinePickup),
      );
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [offlineCode, offlinePickup, submit, mode]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const abort = new AbortController();
    startQrCamera(video, (code) => handler.current(code), abort.signal).then(
      (started) => {
        if (abort.signal.aborted) started.stop();
        else setCamera("live");
      },
      (error: unknown) => {
        if (!abort.signal.aborted) setCamera(error instanceof CameraError ? error.reason : "failed");
      },
    );
    // Aborting stops the camera, whether it has opened yet or not.
    return () => abort.abort();
  }, [attempt]);

  function next() {
    round.current += 1;
    setOutcome(null);
    if (last.current) last.current = { ...last.current, until: Math.max(last.current.until, Date.now() + REPEAT_MS) };
    busy.current = false;
  }

  // 체크인됨 (and 귀가 기록됨) moves on by itself (#792); every other answer waits for "다음 스캔".
  useEffect(() => {
    if (outcome?.kind !== "checked-in" && outcome?.kind !== "departed") return;
    const timer = window.setTimeout(next, AUTO_NEXT_MS);
    return () => window.clearTimeout(timer);
  }, [outcome]);

  function retryCamera() {
    setCamera("starting");
    setAttempt((value) => value + 1);
  }

  const failed = camera !== "starting" && camera !== "live";

  return (
    <section className="event-field__scan" aria-label="QR 스캔">
      <div className="event-field__scan-head">
        <h2 className="event-field__scan-title">{mode === "departure" ? "귀가 QR 스캔" : "QR 스캔"}</h2>
        <Button type="button" variant="secondary" size={40} onClick={onClose}>
          스캔 닫기
        </Button>
      </div>

      {pickup ? <PickupInput value={pickedUpBy} onChange={setPickedUpBy} /> : null}

      {failed ? (
        <div className="event-field__scan-error" role="alert">
          <p className="event-field__scan-error-title">{cameraCopy(camera).title}</p>
          <p>{sentenceLines(cameraCopy(camera).detail)}</p>
          <div className="event-field__scan-actions">
            <Button type="button" variant="primary" size={40} onClick={onSearchInstead}>
              이름으로 찾기
            </Button>
            {camera === "denied" || camera === "busy" || camera === "offline" || camera === "failed" ? (
              <RetryButton onClick={retryCamera}>
                다시 시도
              </RetryButton>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="event-field__scan-view" hidden={failed}>
        <video ref={videoRef} className="event-field__scan-video" playsInline muted aria-label="카메라 화면" />
        <span className="event-field__scan-frame" aria-hidden="true" />
        {camera === "starting" ? <p className="event-field__scan-hint">카메라를 여는 중이에요.</p> : null}
        {outcome || sending ? <div className="event-field__scan-dim" aria-hidden="true" /> : null}
      </div>

      {!failed ? (
        <div className="event-field__scan-result-slot" aria-live="polite">
          {sending ? (
            <p className="event-field__scan-status" role="status">
              확인하는 중이에요.
            </p>
          ) : outcome ? (
            <ScanOutcome outcome={outcome} groupOf={groupOf} onNext={next} />
          ) : camera === "live" ? (
            <p className="event-field__scan-status">참가자의 체크인 QR을 네모 안에 맞춰 주세요.</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function ScanOutcome({
  outcome,
  groupOf,
  onNext,
}: {
  outcome: Outcome;
  groupOf?: (participantId: string) => string | null;
  onNext: () => void;
}) {
  const t = useSay();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>(".event-field__scan-next")?.focus();
  }, []);
  if (outcome.kind === "family") {
    return <FamilyOutcome outcome={outcome} groupOf={groupOf} onNext={onNext} box={box} />;
  }
  const person = outcome.kind === "checked-in" ? outcome.result : null;
  const leaver = outcome.kind === "departed" ? outcome.result : null;
  const copy = outcomeCopy(outcome, t);
  const group = person && groupOf ? groupOf(person.participant.participantId) : undefined;
  return (
    <div
      ref={box}
      className={`event-field__scan-result event-field__scan-result--${copy.tone}`}
      role={copy.tone === "error" ? "alert" : "status"}
    >
      <p className="event-field__scan-label">{copy.label}</p>
      {person ? (
        <>
          <p className="event-field__scan-name">{participantLabel(person.participant)}</p>
          {outcome.kind === "checked-in" && outcome.already ? <p className="event-field__scan-already">이미 체크인됨</p> : null}
          {group !== undefined ? (
            <p className="event-field__scan-group">
              <span className="event-field__scan-group-label">{t`조`}</span> {group ?? "없음"}
            </p>
          ) : null}
          <ScanRoom room={person.room} lodging={person.lodging} />
        </>
      ) : null}
      {leaver ? (
        <>
          <p className="event-field__scan-name">{participantLabel(leaver.participant)}</p>
          {outcome.kind === "departed" && outcome.already ? <p className="event-field__scan-already">이미 귀가</p> : null}
          {leaver.departure.pickedUpBy ? (
            <p className="event-field__scan-group">
              <span className="event-field__scan-group-label">데려간 사람</span> {leaver.departure.pickedUpBy}
            </p>
          ) : null}
          {groupOf ? (
            <p className="event-field__scan-group">
              <span className="event-field__scan-group-label">{t`조`}</span> {groupOf(leaver.participant.participantId) ?? "없음"}
            </p>
          ) : null}
        </>
      ) : null}
      {copy.detail ? <p className="event-field__scan-detail">{sentenceLines(copy.detail)}</p> : null}
      <Button type="button" variant="primary" size={48} className="event-field__scan-next" onClick={onNext}>
        다음 스캔
      </Button>
    </div>
  );
}

/** What each family member's line says after its name (DEC-135); a fresh record says nothing more. */
const FAMILY_TAGS: Record<string, string> = {
  ALREADY_CHECKED_IN: "이미 체크인됨",
  ALREADY_DEPARTED: "이미 귀가",
  APPLICATION_NOT_SUBMITTED: "신청 취소",
  NOT_CHECKED_IN: "도착 전",
};

function FamilyOutcome({
  outcome,
  groupOf,
  onNext,
  box,
}: {
  outcome: Extract<Outcome, { kind: "family" }>;
  groupOf?: (participantId: string) => string | null;
  onNext: () => void;
  box: RefObject<HTMLDivElement | null>;
}) {
  const t = useSay();
  const departure = outcome.mode === "departure";
  const ok = new Set(departure ? ["DEPARTED", "ALREADY_DEPARTED"] : ["CHECKED_IN", "ALREADY_CHECKED_IN"]);
  const count = outcome.items.filter((item) => ok.has(item.result)).length;
  const tone = count > 0 ? "success" : "error";
  const label =
    count > 0
      ? `${departure ? "귀가 기록됨" : "체크인됨"} ${count.toLocaleString("ko-KR")}명`
      : departure
        ? "귀가를 기록할 사람이 없어요"
        : "체크인할 사람이 없어요";
  return (
    <div ref={box} className={`event-field__scan-result event-field__scan-result--${tone}`} role={tone === "error" ? "alert" : "status"}>
      <p className="event-field__scan-label">{label}</p>
      <ul className="event-field__scan-family" aria-label="가족">
        {outcome.items.map((item) => {
          const group = groupOf ? (groupOf(item.participant.participantId) ?? "없음") : null;
          const stay = "room" in item ? item : null;
          const room = stay ? deskRoomText(stay.room, stay.lodging) : null;
          const picker = departure && "departure" in item ? item.departure?.pickedUpBy : null;
          const meta = [
            group ? t`조 ${group}` : "",
            room ? (stay?.room ? `방 ${room}` : room) : "",
            picker ? `데려간 사람 ${picker}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          const tag = FAMILY_TAGS[item.result];
          return (
            <li key={item.participant.participantId} className="event-field__scan-family-item">
              <span className="event-field__scan-family-name">{participantLabel(item.participant)}</span>
              {tag ? <span className="event-field__scan-already">{tag}</span> : null}
              {meta ? <span className="event-field__scan-family-meta">{meta}</span> : null}
            </li>
          );
        })}
      </ul>
      {count > 0 ? <p className="event-field__scan-detail">{t`또래와 이름이 맞는지 확인해 주세요.`}</p> : null}
      <Button type="button" variant="primary" size={48} className="event-field__scan-next" onClick={onNext}>
        다음 스캔
      </Button>
    </div>
  );
}

/** 방 (G5 #460): the published room under the name, or 숙박 안 함; nothing before the publication. */
function ScanRoom({ room, lodging }: { room: CheckInResult["room"]; lodging: CheckInResult["lodging"] }) {
  const text = deskRoomText(room, lodging);
  if (!text) return null;
  return (
    <p className="event-field__scan-group">
      {room ? <span className="event-field__scan-group-label">방</span> : null} {text}
    </p>
  );
}

function outcomeCopy(outcome: Outcome, t: Say = plain): { tone: "success" | "info" | "error"; label: string; detail?: string } {
  switch (outcome.kind) {
    case "checked-in":
      return { tone: "success", label: "체크인됨", detail: t`또래와 이름이 맞는지 확인해 주세요.` };
    case "departed":
      return { tone: "success", label: "귀가 기록됨", detail: t`또래와 이름이 맞는지 확인해 주세요.` };
    case "not-arrived":
      return { tone: "error", label: "도착 체크인 전이에요", detail: "체크인을 한 사람만 귀가로 기록할 수 있어요." };
    case "not-scene":
      return {
        tone: "error",
        label: "SCENE 체크인 QR이 아니에요",
        detail: "참가자에게 SCENE 체크인 화면의 QR을 보여 달라고 해 주세요.",
      };
    case "not-event":
      return {
        tone: "error",
        label: "이 행사의 QR이 아니에요",
        detail: "다른 행사의 QR일 수 있어요. 이름이나 전화 끝 4자리로 찾아 주세요.",
      };
    case "not-practice":
      return { tone: "error", label: "연습용 QR이 아니에요" };
    case "withdrawn":
      return { tone: "error", label: "취소한 신청이에요", detail: "신청을 취소한 참가자라 체크인할 수 없어요." };
    case "forbidden":
      return { tone: "error", label: "체크인 권한이 없어요", detail: "행사 Owner에게 권한을 요청해 주세요." };
    case "unconfirmed":
      return {
        tone: "error",
        label: "확인 안 됨",
        detail: "체크인 여부를 확인하지 못했어요. 연결을 확인하고 같은 QR을 다시 스캔하거나 '확인 안 된 요청'에서 다시 시도해 주세요.",
      };
    case "offline":
      return {
        tone: "info",
        label: "오프라인이에요",
        detail: "아직 보내지 않았어요. 연결되면 자동으로 다시 보내요. 결과는 '확인 안 된 요청'에서 볼 수 있어요.",
      };
    case "failed":
      return { tone: "error", label: "처리하지 못했어요", detail: "잠시 후 같은 QR을 다시 스캔해 주세요." };
    case "family":
      return { tone: "success", label: "" };
  }
}

function cameraCopy(reason: CameraFailure): { title: string; detail: string } {
  const fallback = "이름이나 전화 끝 4자리로 찾아 체크인할 수 있어요.";
  switch (reason) {
    case "insecure":
      return { title: "HTTPS 주소에서만 카메라를 쓸 수 있어요", detail: `지금 주소에서는 카메라를 열 수 없어요. ${fallback}` };
    case "unsupported":
      return { title: "이 브라우저에서는 카메라를 쓸 수 없어요", detail: `Safari나 Chrome에서 열어 주세요. ${fallback}` };
    case "denied":
      return {
        title: "카메라 권한이 꺼져 있어요",
        detail: `브라우저 설정에서 이 사이트의 카메라를 허용한 뒤 다시 시도해 주세요. ${fallback}`,
      };
    case "no-camera":
      return { title: "카메라를 찾지 못했어요", detail: fallback };
    case "busy":
      return { title: "다른 앱이 카메라를 쓰고 있어요", detail: `그 앱을 닫고 다시 시도해 주세요. ${fallback}` };
    case "offline":
      return { title: "연결이 끊겨 스캔을 열지 못했어요", detail: `연결되면 다시 시도해 주세요. ${fallback}` };
    default:
      return { title: "카메라를 열지 못했어요", detail: fallback };
  }
}

function failureKind(
  error: unknown,
): Exclude<Outcome["kind"], "checked-in" | "departed" | "family" | "not-scene" | "unconfirmed" | "offline"> {
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return "not-event";
  if (isApiError(error, "INVALID_STATE_TRANSITION") && error.extensions.reason === "APPLICATION_NOT_SUBMITTED") {
    return "withdrawn";
  }
  if (isApiError(error, "INVALID_STATE_TRANSITION") && error.extensions.reason === "NOT_CHECKED_IN") return "not-arrived";
  if (isApiError(error, "INVALID_STATE_TRANSITION") && error.extensions.reason === NOT_PRACTICE) return "not-practice";
  if (isApiError(error, "FORBIDDEN")) return "forbidden";
  return "failed";
}

function scanAction(mode: DeskMode, code: string, pickedUpBy?: string): CheckInAction {
  // A family QR (DEC-135) goes to the batch routes; one person's QR exactly as before.
  if (isFamilyQr(code)) {
    return mode === "departure"
      ? { kind: "depart-batch", mode: "QR", code, pickedUpBy }
      : { kind: "check-in-batch", mode: "QR", code };
  }
  return mode === "departure" ? { kind: "depart", mode: "QR", code, pickedUpBy } : { kind: "check-in", mode: "QR", code };
}
