import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { CATEGORY_LABEL, conflictReason, SCHEDULE_CATEGORIES, type ScheduleBoard, type ScheduleCategory } from "../api/schedule";
import { addScheduleItems, draftSchedule, readSchedulePaste, type PasteDraftRow } from "../api/schedulePaste";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { AiButton } from "./AiButton";
import { AiPendingRow } from "./AiPendingRow";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { SegmentedControl } from "./SegmentedControl";
import { Select } from "./Select";
import { ScheduleShell, type ScheduleNotice } from "./EventSchedule";
import { commonFailure, useScheduleBoard, useSchedulePasteAvailable, useScheduleWrite, writeBlocked } from "./scheduleAccess";
import { isLocalTime } from "./eventTimeZone";
import { addItemOf, existingMatch, rowOf, rowProblems, type PasteRow } from "./schedulePasteRows";
import { PhotoMaskEditor } from "./PhotoMaskEditor";
import { PASTE_PHOTOS_MAX, preparePhoto, repaint, warmTextReader, type MaskBox, type PastePhoto } from "./schedulePastePhotos";
import "./EventGroups.css";
import "./EventSchedule.css";
import "./SchedulePaste.css";
import { eventPeriod } from "./apply/eventPeriod";
import { ScheduleDraftQuestions } from "./ScheduleDraftQuestions";
import { answersOf, NO_ANSWERS, type AnswerForm } from "./scheduleDraftAnswers";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

export const PASTE_TEXT_MAX = 6000;

/**
 * AI로 일정표 만들기. "새로 짜기" (DEC-149) drafts the timetable from the event and a few tapped answers,
 * with an earlier timetable, photos or notes as a reference when there are any; its rows appear one by one. "그대로 옮기기" (DEC-104)
 * turns a timetable from 한글·엑셀·카톡 into rows and adds nothing of its own. The server checks each
 * row's day and times. Rows the code marked, and rows that repeat
 * an item already on the board (식사·집회 above all, DEC-090), start unchecked. Only "작업본에 추가"
 * writes, all rows at once and without publishing; the board then says to publish as usual.
 */
export function SchedulePaste() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => (
        <ScheduleShell event={event} spaceName={spaceName} back={`/events/${eventId}/schedule`} board>
          <PasteLoader event={event} />
        </ScheduleShell>
      )}
    </EventScreen>
  );
}

function PasteLoader({ event }: { event: EventDetail }) {
  const board = useScheduleBoard(event.eventId);
  const { mayWrite, pending } = useScheduleWrite(event.eventId);
  const available = useSchedulePasteAvailable();
  if (!board.data) {
    return <p className="event-groups__muted">{board.isError ? "일정표를 불러오지 못했어요." : "불러오는 중이에요."}</p>;
  }
  const blocked = writeBlocked(board.data, mayWrite, pending) ?? (board.data.days.length === 0 ? "행사 기간이 없어 일정을 만들 수 없어요." : null);
  if (pending) return <p className="event-groups__muted">불러오는 중이에요.</p>;
  if (blocked || !available) {
    return (
      <div className="event-schedule__empty">
        <p className="event-groups__blocked" role="note">
          {sentenceLines(blocked ?? "지금은 AI로 만들 수 없어요.")}
        </p>
        <Link className="event-schedule__link scene-press scene-press--text" to={`/events/${event.eventId}/schedule`}>
          일정표로
        </Link>
      </div>
    );
  }
  return <PasteForm event={event} board={board.data} />;
}

type Failure = "failed" | "limit" | "credits" | "empty";

const FAILURE_TEXT: Record<Failure, string> = {
  failed: "표로 만들지 못했어요.",
  limit: "오늘은 더 만들 수 없어요.",
  credits: AI_CREDITS_EXHAUSTED_TEXT,
  empty: "일정을 찾지 못했어요.",
};

type Mode = "draft" | "paste";

const MODES: { value: Mode; label: string }[] = [
  { value: "draft", label: "새로 짜기" },
  { value: "paste", label: "그대로 옮기기" },
];

/** The memo and the earlier timetable as one reference; the headings tell the model which is which. */
function referenceOf(memo: string, earlier: string): string {
  if (!earlier.trim()) return memo.trim();
  return [memo.trim() ? `이번 행사 메모\n${memo.trim()}` : "", `예전 일정표\n${earlier.trim()}`].filter(Boolean).join("\n\n");
}

function PasteForm({ event, board }: { event: EventDetail; board: ScheduleBoard }) {
  const eventId = event.eventId;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("draft");
  const [answers, setAnswers] = useState<AnswerForm>(NO_ANSWERS);
  const [memo, setMemo] = useState("");
  /** The pasted timetable: what "그대로 옮기기" copies, and the earlier one "새로 짜기" follows. */
  const [text, setText] = useState("");
  const [earlierOpen, setEarlierOpen] = useState(false);
  const [photos, setPhotos] = useState<PastePhoto[]>([]);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoUrls = useRef<string[]>([]);
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [rows, setRows] = useState<PasteRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const refreshCredits = useRefreshAiCredits(eventId);

  useEffect(() => {
    photoUrls.current = photos.map((photo) => photo.url);
  }, [photos]);
  useEffect(() => () => photoUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  async function choosePhotos(files: File[]) {
    const room = PASTE_PHOTOS_MAX - photos.length;
    setPhotoNote(files.length > room ? `사진은 ${PASTE_PHOTOS_MAX}장까지예요.` : null);
    if (room <= 0) return;
    setShrinking(true);
    const added: PastePhoto[] = [];
    let unreadable = false;
    for (const [index, file] of files.slice(0, room).entries()) {
      try {
        // Painted on this device before anything is sent (#884): a photo that cannot be read is not added.
        added.push(await preparePhoto(file, `${Date.now()}-${index}`));
      } catch {
        unreadable = true;
      }
    }
    if (unreadable) setPhotoNote("읽을 수 없는 사진이에요.");
    setPhotos((current) => [...current, ...added]);
    setShrinking(false);
  }

  async function saveBoxes(key: string, boxes: MaskBox[]) {
    setEditing(null);
    const photo = photos.find((p) => p.key === key);
    if (!photo) return;
    const next = await repaint(photo, boxes);
    URL.revokeObjectURL(photo.url);
    setPhotos((current) => current.map((p) => (p.key === key ? next : p)));
  }

  function removePhoto(key: string) {
    setPhotos((current) => {
      current.filter((photo) => photo.key === key).forEach((photo) => URL.revokeObjectURL(photo.url));
      return current.filter((photo) => photo.key !== key);
    });
    setPhotoNote(null);
  }

  function newRow(draft: PasteDraftRow, index: number): PasteRow {
    const row = rowOf(draft, `${Date.now()}-${index}`);
    return { ...row, include: rowProblems(row, board.days).length === 0 && existingMatch(row, board.items) === null };
  }

  async function read() {
    setReading(true);
    setFailure(null);
    setAddError(null);
    const images = photos.map((photo) => ({ mediaType: photo.mediaType, data: photo.data }));
    try {
      if (mode === "draft") {
        let count = 0;
        await draftSchedule(eventId, { text: referenceOf(memo, text), images, answers: answersOf(answers) }, (draft) => {
          const row = newRow(draft, count);
          count += 1;
          setRows((current) => [...(current ?? []), row]);
        });
        return;
      }
      const drafts = await readSchedulePaste(eventId, text.trim(), images);
      if (drafts.length === 0) {
        setFailure("empty");
        return;
      }
      setRows(drafts.map(newRow));
    } catch (error) {
      setFailure(isApiError(error, "AI_CREDITS_EXHAUSTED") ? "credits" : isApiError(error, "AI_DAILY_LIMIT") ? "limit" : "failed");
    } finally {
      setReading(false);
      refreshCredits();
    }
  }

  function update(key: string, patch: Partial<PasteRow>) {
    setRows((current) =>
      (current ?? []).map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        // A row the operator fixed is meant to go in.
        if (!("include" in patch) && rowProblems(row, board.days).length > 0 && rowProblems(next, board.days).length === 0) next.include = true;
        return next;
      }),
    );
  }

  const chosen = (rows ?? []).filter((row) => row.include && rowProblems(row, board.days).length === 0);

  async function add() {
    if (chosen.length === 0) return;
    setAdding(true);
    setAddError(null);
    try {
      const result = await addScheduleItems(eventId, chosen.map(addItemOf));
      await queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
      const notice: ScheduleNotice = { tone: "success", text: `일정 ${result.added}건을 작업본에 추가했어요. 공개해야 참가자에게 보여요.` };
      navigate(`/events/${eventId}/schedule`, { state: { notice } });
    } catch (error) {
      if (conflictReason(error) === "ITEM_LIMIT") setAddError("일정은 행사당 300개까지예요. 추가하지 않았어요.");
      else if (isApiError(error, "VALIDATION_FAILED")) setAddError("확인할 줄이 있어 추가하지 않았어요.");
      else setAddError(commonFailure(error) ?? "추가하지 못했어요. 다시 시도해 주세요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
    } finally {
      setAdding(false);
    }
  }

  const input = mode === "draft" ? referenceOf(memo, text) : text;
  const tooLong = input.length > PASTE_TEXT_MAX;
  const hasInput = input.trim().length > 0 || photos.length > 0;
  const showEarlier = mode === "paste" || earlierOpen || text !== "";
  const period = eventPeriod(event.startDate, event.endDate, event.dates);
  return (
    <div className="schedule-paste">
      <h2 className="event-groups__title">AI로 일정표 만들기</h2>
      {rows === null ? (
        <>
          <SegmentedControl
            className="schedule-paste__mode"
            label="만드는 방법"
            options={MODES}
            value={mode}
            onChange={(next) => {
              if (reading) return;
              setMode(next);
              setFailure(null);
            }}
          />
          {mode === "draft" ? (
            <>
              <p className="schedule-paste__event">
                <span>{event.name}</span>
                {period ? <span>{period}</span> : null}
              </p>
              <ScheduleDraftQuestions event={event} days={board.days} value={answers} onChange={setAnswers} disabled={reading} />
              <label className="event-schedule__field">
                <span className="event-schedule__label">더 알려 줄 것 (선택)</span>
                <textarea
                  className="event-schedule__input event-schedule__textarea schedule-paste__memo"
                  rows={3}
                  value={memo}
                  onChange={(change) => setMemo(change.target.value)}
                  disabled={reading}
                />
              </label>
            </>
          ) : null}
          {showEarlier ? (
            <label className="event-schedule__field">
              <span className="event-schedule__label">{mode === "draft" ? "예전 일정표" : "복사한 일정표나 사진"}</span>
              <textarea
                className={`event-schedule__input event-schedule__textarea ${mode === "draft" ? "schedule-paste__earlier" : "schedule-paste__text"}`}
                rows={mode === "draft" ? 6 : 12}
                value={text}
                onChange={(event) => setText(event.target.value)}
                disabled={reading}
              />
            </label>
          ) : null}
          {tooLong ? <span className="event-schedule__field-error">{PASTE_TEXT_MAX.toLocaleString()}자까지 넣을 수 있어요.</span> : null}
          <div className="schedule-paste__photos">
            {photos.length > 0 ? (
              <ul className="schedule-paste__thumbs" aria-label="고른 사진">
                {photos.map((photo, index) => (
                  <li key={photo.key} className="schedule-paste__thumb">
                    <button
                      type="button"
                      className="schedule-paste__thumb-open scene-press"
                      aria-label={`사진 ${index + 1} 크게 보기`}
                      disabled={reading}
                      onClick={() => setEditing(photo.key)}
                    >
                      <img src={photo.url} alt={`사진 ${index + 1}`} />
                    </button>
                    <button
                      type="button"
                      className="schedule-paste__thumb-remove scene-press"
                      aria-label={`사진 ${index + 1} 빼기`}
                      disabled={reading}
                      onClick={() => removePhoto(photo.key)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              ref={fileInput}
              className="event-groups__visually-hidden"
              type="file"
              accept="image/*"
              multiple
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length > 0) void choosePhotos(files);
              }}
            />
            {showEarlier ? null : (
              <Button type="button" variant="secondary" size={40} disabled={reading} onClick={() => setEarlierOpen(true)}>
                예전 일정표 붙여넣기
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size={40}
              loading={shrinking}
              disabled={reading || shrinking || photos.length >= PASTE_PHOTOS_MAX}
              onClick={() => {
                warmTextReader();
                fileInput.current?.click();
              }}
            >
              사진 고르기
            </Button>
            <span className="schedule-paste__hint">이름, 연락처 등 개인정보는 가리고 올려 주세요.</span>
            {photoNote ? <span className="event-schedule__field-error">{photoNote}</span> : null}
          </div>
          {editing
            ? (() => {
                const index = photos.findIndex((p) => p.key === editing);
                return index < 0 ? null : (
                  <PhotoMaskEditor photo={photos[index]} index={index} onClose={() => setEditing(null)} onDone={(boxes) => void saveBoxes(editing, boxes)} />
                );
              })()
            : null}
          {failure ? (
            <p className="event-groups__notice event-groups__notice--error" role="alert">
              {sentenceLines(
                [
                  mode === "draft" && failure === "failed" ? "일정표를 짜지 못했어요." : FAILURE_TEXT[failure],
                  photos.length > 0 ? "글과 사진은 그대로예요." : hasInput ? (mode === "draft" ? "적은 글은 그대로예요." : "붙여 넣은 글은 그대로예요.") : "",
                ].join(" ").trim(),
              )}
            </p>
          ) : null}
          <div className="schedule-paste__bar">
            <AiButton type="button" variant="primary" size={40} loading={reading} disabled={reading || shrinking || (mode === "paste" && !hasInput) || tooLong} onClick={() => void read()}>
              {mode === "draft" ? "AI로 일정표 짜기" : "AI로 표 만들기"}
            </AiButton>
          </div>
          <AiCreditLine eventId={eventId} />
        </>
      ) : (
        <>
          <ol className="schedule-paste__rows" aria-label={mode === "draft" ? "짠 일정" : "붙여 넣은 일정"}>
            <li className="schedule-paste__row schedule-paste__row--head" aria-hidden="true">
              <span />
              <span>일차</span>
              <span>시작</span>
              <span>끝</span>
              <span>제목</span>
              <span>장소</span>
              <span>분류</span>
            </li>
            {rows.map((row, index) => (
              <RowEditor key={row.key} row={row} index={index} board={board} onChange={(patch) => update(row.key, patch)} />
            ))}
            {reading ? <AiPendingRow label="일정을 짜는 중이에요" /> : null}
          </ol>
          {failure ? (
            <p className="event-groups__notice event-groups__notice--error" role="alert">
              일정표를 끝까지 짜지 못했어요.
            </p>
          ) : null}
          {addError ? (
            <p className="event-groups__notice event-groups__notice--error" role="alert">
              {sentenceLines(addError)}
            </p>
          ) : null}
          <div className="schedule-paste__bar event-schedule__actions">
            <div className="event-schedule__buttons">
              <Button type="button" variant="primary" size={40} loading={adding} disabled={reading || adding || chosen.length === 0} onClick={() => void add()}>
                작업본에 추가 {chosen.length}건
              </Button>
              <Button type="button" variant="secondary" size={40} disabled={reading || adding}
                onClick={() => {
                  setRows(null);
                  setFailure(null);
                }}
              >
                {mode === "draft" ? "다시 짜기" : "글 고치기"}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function RowEditor({ row, index, board, onChange }: { row: PasteRow; index: number; board: ScheduleBoard; onChange: (patch: Partial<PasteRow>) => void }) {
  const t = useSay();
  const problems = rowProblems(row, board.days);
  const match = problems.length === 0 ? existingMatch(row, board.items) : null;
  const label = `${index + 1}번째 줄`;
  return (
    <li className={`schedule-paste__row${problems.length > 0 ? " schedule-paste__row--problem" : ""}${row.include ? "" : " schedule-paste__row--off"}`}>
      <label className="schedule-paste__check">
        <input
          type="checkbox"
          checked={row.include && problems.length === 0}
          disabled={problems.length > 0}
          onChange={(event) => onChange({ include: event.target.checked })}
          aria-label={`${label} 넣기`}
        />
      </label>
      <div className="schedule-paste__day">
        <Select
          className="event-schedule__input"
          value={row.day !== null && board.days.some((entry) => entry.day === row.day) ? String(row.day) : ""}
          placeholder="일차"
          options={board.days.map((entry) => ({ value: String(entry.day), label: `${entry.day}일차 · ${entry.dayLabel}` }))}
          onChange={(value) => onChange({ day: value ? Number(value) : null, dayOutside: false })}
          aria-label={`${label} 일차`}
        />
      </div>
      <input
        className="event-schedule__input schedule-paste__time"
        type="time"
        value={row.startTime}
        onChange={(event) => onChange({ startTime: event.target.value })}
        aria-label={`${label} 시작`}
      />
      <input
        className="event-schedule__input schedule-paste__time"
        type="time"
        value={row.endTime}
        onChange={(event) => onChange({ endTime: event.target.value, endUnknown: false })}
        aria-label={`${label} 끝`}
      />
      <input className="event-schedule__input schedule-paste__title" value={row.title} onChange={(event) => onChange({ title: event.target.value })} aria-label={`${label} 제목`} />
      <input
        className="event-schedule__input schedule-paste__place"
        value={row.place}
        placeholder="장소"
        onChange={(event) => onChange({ place: event.target.value })}
        aria-label={`${label} 장소`}
      />
      <div className="schedule-paste__category">
        <Select
          className="event-schedule__input"
          value={row.category}
          options={SCHEDULE_CATEGORIES.map((category) => ({ value: category, label: t(CATEGORY_LABEL[category]) }))}
          onChange={(value) => onChange({ category: value as ScheduleCategory })}
          aria-label={`${label} 분류`}
        />
      </div>
      {isLocalTime(board.timeZone) && (row.koreaTime || row.category === "MOVE") ? (
        <div className="schedule-paste__zone">
          <button
            type="button"
            className={`schedule-paste__zone-toggle${row.koreaTime ? " schedule-paste__zone-toggle--korea" : ""}`}
            aria-pressed={row.koreaTime}
            aria-label={`${label} 한국 시간`}
            onClick={() => onChange({ koreaTime: !row.koreaTime })}
          >
            {row.koreaTime ? "한국 시간" : "현지 시간"}
          </button>
        </div>
      ) : null}
      {problems.length > 0 ? (
        <p className="schedule-paste__note schedule-paste__note--problem">
          {problems.join(" · ")}
        </p>
      ) : match ? (
        <p className="schedule-paste__note">
          이미 있음 · {match.startTime} {match.title}
        </p>
      ) : null}
    </li>
  );
}
