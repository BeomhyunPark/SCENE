import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import {
  SCHEDULE_DESCRIPTION_MAX,
  SCHEDULE_PLACE_MAX,
  SCHEDULE_TITLE_MAX,
  conflictReason,
  createScheduleItem,
  currentItemOf,
  deleteScheduleItem,
  diffInput,
  followingChanged,
  inputOf,
  otherChangesOf,
  updateScheduleItem,
  type PublishOptions,
  type PublishedSchedule,
  type ScheduleAudience,
  type ScheduleBoard,
  type ScheduleCategory,
  type ScheduleChanges,
  type ScheduleItem,
  type ScheduleItemInput,
  type ScheduleWriteResult,
} from "../api/schedule";
import { followingPlan, movesOf, type FollowingMode, type FollowingPlan } from "./scheduleFollowing";
import type { ScheduleNotice } from "./EventSchedule";
import { draftAfterPublish, withDraftOutcome, readBeforePublish, type ScheduleNoticeDraftState } from "./scheduleNoticeDraft";
import { commonFailure, publishedText, useScheduleWrite, writeBlocked } from "./scheduleAccess";

export type Draft = {
  day: number;
  startTime: string;
  endTime: string;
  title: string;
  place: string;
  description: string;
  category: ScheduleCategory;
  audience: ScheduleAudience;
  slotId: string;
  koreaTime: boolean;
};

export type Mode = "publish" | "save";
export type Confirming = { action: "write" | "delete"; mode: Mode; changes: ScheduleChanges };
export type Conflict = { current: ScheduleItem; mine: ScheduleItemInput; mode: Mode };

export function draftOf(input: ScheduleItemInput): Draft {
  return {
    day: input.day,
    startTime: input.startTime,
    endTime: input.endTime ?? "",
    title: input.title,
    place: input.place ?? "",
    description: input.description ?? "",
    category: input.category,
    audience: input.audience,
    slotId: input.slotId ?? "",
    koreaTime: input.koreaTime,
  };
}

export function inputFrom(draft: Draft): ScheduleItemInput {
  return {
    day: draft.day,
    startTime: draft.startTime,
    endTime: draft.endTime || null,
    title: draft.title.trim(),
    place: draft.place.trim() || null,
    description: draft.description.trim() || null,
    category: draft.category,
    audience: draft.audience,
    slotId: draft.slotId || null,
    koreaTime: draft.koreaTime,
  };
}

export function sameInput(a: ScheduleItemInput, b: ScheduleItemInput): boolean {
  return Object.keys(diffInput(a, b)).length === 0;
}

export function slotMeal(category: ScheduleCategory): "MEAL" | "WORSHIP" | null {
  if (category === "MEAL") return "MEAL";
  if (category === "WORSHIP") return "WORSHIP";
  return null;
}

/** Shift "HH:mm" by minutes; null when it would leave the day. */
export function shift(time: string, minutes: number): string | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + minutes;
  if (total < 0 || total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export const FIELD_LABEL: Record<keyof ScheduleItemInput, string> = {
  day: "일차",
  startTime: "시작",
  endTime: "끝",
  title: "제목",
  place: "장소",
  description: "설명",
  category: "분류",
  audience: "대상",
  slotId: "칸",
  koreaTime: "시간 기준",
};

/** What the draft starts with over the item's values: "자세히 쓰기" in the popover carries what was typed. */
export type ScheduleDraftSeed = Partial<Pick<Draft, "day" | "startTime" | "endTime" | "title" | "place" | "description" | "category" | "audience" | "koreaTime">>;

/**
 * The editor's rules in one place (C4): the draft, the length and time checks, "저장하고 바로 공개" /
 * "저장만" with the notify switch, the other-changes confirmation and the version conflict. The item page
 * and the timetable's add popover both use it, so a new item follows the same rules wherever it is
 * written. `onDone` gets the short report and the item's day once the write went through.
 */
export function useScheduleItemWriter({
  eventId,
  board,
  item,
  initialDay,
  initialSpan,
  seed,
  onDone,
}: {
  eventId: string;
  board: ScheduleBoard;
  item: ScheduleItem | null;
  initialDay: number;
  initialSpan?: { startTime: string; endTime: string };
  seed?: ScheduleDraftSeed;
  onDone: (notice: ScheduleNotice, day: number) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { mayWrite, pending, mayWriteNotices } = useScheduleWrite(eventId);
  const blocked = writeBlocked(board, mayWrite, pending);
  const readOnly = blocked !== null || pending;
  const creating = item === null;
  const empty: ScheduleItemInput = {
    day: initialDay,
    startTime: "",
    endTime: null,
    title: "",
    place: null,
    description: null,
    category: "PROGRAM",
    audience: "ALL",
    slotId: null,
    koreaTime: false,
  };
  const [baseline, setBaseline] = useState<{ input: ScheduleItemInput; version: number }>(() => ({
    input: item ? inputOf(item) : empty,
    version: item?.version ?? 0,
  }));
  // A new item picked on the timetable starts with that time filled in (still a change to save).
  const [initialDraft] = useState<Draft>(() => {
    const start = draftOf(baseline.input);
    const withSpan = creating && initialSpan?.startTime ? { ...start, startTime: initialSpan.startTime, endTime: initialSpan.endTime } : start;
    return { ...withSpan, ...seed };
  });
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [notify, setNotify] = useState(true);
  // "공지도 올리기" (C7): only once the schedule has been published (nothing "changed" before that).
  const [noticeDraft, setNoticeDraft] = useState(false);
  const offerNotice = mayWriteNotices && board.publication.lastPublishedAt !== null;
  const wantsNotice = (mode: Mode) => mode === "publish" && offerNotice && noticeDraft;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: keyof ScheduleItemInput | null; text: string } | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [deleting, setDeleting] = useState(false);
  // 뒤 일정 (DEC-171): what the items after this one do when its time changes, and the ones kept in place.
  const [followingMode, setFollowingMode] = useState<FollowingMode>("none");
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const planFrom = (base: ScheduleItemInput): FollowingPlan | null => (item && !item.outOfPeriod ? followingPlan(board, item.itemId, base, inputFrom(draft)) : null);
  const following = planFrom(baseline.input);

  function keepInPlace(itemId: string, keep: boolean) {
    setKept((current) => {
      const next = new Set(current);
      if (keep) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  }

  const endsNextDay = draft.endTime !== "" && draft.startTime !== "" && draft.endTime < draft.startTime;
  /** Something typed since opening: closing then asks before throwing it away. */
  const dirty = !sameInput(inputFrom(draft), inputFrom(initialDraft));

  function update(patch: Partial<Draft>) {
    setDraft((current) => {
      const next = { ...current, ...patch };
      // A slot must match the day and the category (api.md 항목 `slotId`); drop it rather than send a 400.
      const match = /^opt_d(\d+)_(breakfast|lunch|dinner|worship|c[a-z0-9]+)$/.exec(next.slotId);
      if (next.slotId && match) {
        // A column the operator added (#1320) may be a meal or a worship slot.
        const custom = match[2].startsWith("c");
        const kind = match[2] === "worship" ? "WORSHIP" : "MEAL";
        const category = slotMeal(next.category);
        if (Number(match[1]) !== next.day || (custom ? category === null || category === undefined : category !== kind)) next.slotId = "";
      }
      return next;
    });
    setError(null);
  }

  function moveBy(minutes: number) {
    const start = shift(draft.startTime, minutes);
    if (!start) return;
    const end = draft.endTime ? shift(draft.endTime, minutes) : "";
    update({ startTime: start, endTime: end ?? draft.endTime });
  }

  function check(input: ScheduleItemInput): { field: keyof ScheduleItemInput; text: string } | null {
    if (!/^\d{2}:\d{2}$/.test(input.startTime)) return { field: "startTime", text: "시작 시각을 넣어 주세요." };
    if (input.endTime && input.endTime === input.startTime) return { field: "endTime", text: "끝 시각이 시작 시각과 같아요." };
    if (input.title.length === 0) return { field: "title", text: "제목을 넣어 주세요." };
    if (input.title.length > SCHEDULE_TITLE_MAX) return { field: "title", text: `제목은 ${SCHEDULE_TITLE_MAX}자까지예요.` };
    if ((input.place ?? "").length > SCHEDULE_PLACE_MAX) return { field: "place", text: `장소는 ${SCHEDULE_PLACE_MAX}자까지예요.` };
    if ((input.description ?? "").length > SCHEDULE_DESCRIPTION_MAX) return { field: "description", text: `설명은 ${SCHEDULE_DESCRIPTION_MAX}자까지예요.` };
    return null;
  }

  async function finish(result: ScheduleWriteResult, mode: Mode, kind: "create" | "update" | "delete", before: PublishedSchedule | null = null) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
    const done = { create: "추가했어요", update: "저장했어요", delete: "지웠어요" }[kind];
    const andPublished = { create: "추가하고 공개했어요.", update: "저장하고 공개했어요.", delete: "지우고 공개했어요." }[kind];
    let notice: ScheduleNotice;
    if (mode === "publish" && result.publication?.result === "PUBLISHED") {
      notice = { tone: "success", text: publishedText(result.publication, notify, andPublished) };
    } else if (mode === "publish" && result.publication) {
      notice = { tone: "info", text: `${done}. 공개한 내용과 같아 새로 공개하지 않았어요.` };
    } else {
      notice = { tone: "success", text: `${done}. 아직 참가자에게 보이지 않아요. 공개를 눌러야 보여요.` };
    }
    if (wantsNotice(mode) && result.publication?.result === "PUBLISHED") {
      const outcome = await draftAfterPublish(eventId, before, result.publication);
      if (outcome.kind === "draft") {
        const state: ScheduleNoticeDraftState = { scheduleDraft: { ...outcome.draft, lead: notice.text } };
        navigate(`/events/${eventId}/notices/new`, { state });
        return;
      }
      notice = { ...notice, text: withDraftOutcome(notice.text, outcome) };
    }
    onDone(notice, result.item?.day ?? draft.day);
  }

  function options(mode: Mode, confirm: boolean): PublishOptions {
    return { publish: mode === "publish", confirmOtherChanges: confirm, notify };
  }

  async function write(mode: Mode, confirm = false, base = baseline) {
    const input = inputFrom(draft);
    const invalid = check(input);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const before = wantsNotice(mode) ? await readBeforePublish(eventId) : null;
      const result = item
        ? await updateScheduleItem(eventId, item.itemId, base.version, diffInput(base.input, input), options(mode, confirm), movesOf(planFrom(base.input), followingMode, kept))
        : await createScheduleItem(eventId, input, options(mode, confirm));
      await finish(result, mode, creating ? "create" : "update", before);
    } catch (failure) {
      handle(failure, "write", mode, input);
    } finally {
      setBusy(false);
    }
  }

  async function remove(mode: Mode, confirm = false) {
    if (!item) return;
    setBusy(true);
    setError(null);
    try {
      const before = wantsNotice(mode) ? await readBeforePublish(eventId) : null;
      const result = await deleteScheduleItem(eventId, item.itemId, baseline.version, options(mode, confirm));
      setDeleting(false);
      await finish({ ...result, item: null }, mode, "delete", before);
    } catch (failure) {
      setDeleting(false);
      handle(failure, "delete", mode, baseline.input);
    } finally {
      setBusy(false);
    }
  }

  function handle(failure: unknown, action: "write" | "delete", mode: Mode, mine: ScheduleItemInput) {
    const others = otherChangesOf(failure);
    if (others) {
      setConfirming({ action, mode, changes: others });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
    if (followingChanged(failure)) {
      setError({ field: null, text: "그사이 다른 운영자가 뒤 일정을 고쳤어요. 저장하지 않았어요. 바뀐 시각을 확인하고 다시 저장해 주세요." });
      return;
    }
    const current = currentItemOf(failure);
    if (current) {
      if (action === "write" && sameInput(inputOf(current), mine)) {
        // The same edit already went through (a resend after a lost answer, DEC-047).
        void finish({ item: current, boardVersion: board.boardVersion, publication: null }, "save", "update");
        return;
      }
      setConflict({ current, mine, mode });
      return;
    }
    if (isApiError(failure, "RESOURCE_NOT_FOUND")) {
      setError({ field: null, text: "다른 운영자가 이 일정을 지웠어요. 저장하지 않았어요." });
      return;
    }
    const reason = conflictReason(failure);
    if (reason === "SLOT_ALREADY_LINKED") {
      setError({ field: "slotId", text: "이 칸은 이미 다른 일정과 이어져 있어요. 다른 칸을 고르거나 비워 주세요." });
      return;
    }
    if (reason === "ITEMS_OUT_OF_PERIOD") {
      setError({ field: null, text: "행사 기간 밖의 다른 일정이 있어 공개하지 못했어요. 저장도 하지 않았어요. 일정표에서 그 일정을 옮기거나 지워 주세요." });
      return;
    }
    if (reason === "EVENT_PERIOD_REQUIRED") {
      setError({ field: null, text: "행사 기간이 없어 저장하지 않았어요. 행사 설정에서 기간을 정해 주세요." });
      return;
    }
    if (reason === "ITEM_LIMIT") {
      setError({ field: null, text: "일정은 행사당 300개까지예요." });
      return;
    }
    if (isApiError(failure, "VALIDATION_FAILED")) {
      const field = failure.errors?.[0]?.field as keyof ScheduleItemInput | undefined;
      setError({ field: field && field in FIELD_LABEL ? field : null, text: `${field && field in FIELD_LABEL ? FIELD_LABEL[field] : "입력"} 값을 확인해 주세요. 저장하지 않았어요.` });
      return;
    }
    setError({ field: null, text: commonFailure(failure) ?? "저장하지 못했어요. 다시 시도해 주세요." });
  }

  function takeCurrent() {
    if (!conflict) return;
    const next = { input: inputOf(conflict.current), version: conflict.current.version };
    setBaseline(next);
    setDraft(draftOf(next.input));
    setConflict(null);
  }

  function keepMine() {
    if (!conflict) return;
    const next = { input: inputOf(conflict.current), version: conflict.current.version };
    setBaseline(next);
    setDraft(draftOf(conflict.mine));
    setConflict(null);
    void write(conflict.mode, false, next);
  }

  return {
    board,
    item,
    creating,
    blocked,
    readOnly,
    draft,
    dirty,
    endsNextDay,
    update,
    moveBy,
    following,
    followingMode,
    setFollowingMode,
    kept,
    keepInPlace,
    notify,
    setNotify,
    noticeDraft,
    setNoticeDraft,
    offerNotice,
    busy,
    error,
    confirming,
    setConfirming,
    conflict,
    takeCurrent,
    keepMine,
    deleting,
    setDeleting,
    write,
    remove,
  };
}

export type ScheduleItemWriter = ReturnType<typeof useScheduleItemWriter>;
