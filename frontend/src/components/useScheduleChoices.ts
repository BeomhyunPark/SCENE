import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { CHOICE_CAPACITY_DEFAULT, getScheduleChoices, saveScheduleChoices, type CountedChoice, type ScheduleChoices } from "../api/scheduleChoices";
import { commonFailure } from "./scheduleAccess";

const SAVE_DELAY_MS = 600;
const POLL_MS = 15_000;

/**
 * The 선택 특강 list on screen (DEC-189), kept the way the 큐시트 is (`useCueSheet`): edits show at once and are
 * saved together a moment later, one save at a time, and an answer from the server never replaces a field
 * being typed in. The counts always come from the server.
 */
export function useScheduleChoices(eventId: string, itemId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.scheduleChoices(eventId, itemId),
    queryFn: ({ signal }) => getScheduleChoices(eventId, itemId, signal),
    refetchInterval: POLL_MS,
  });
  const [draft, setDraft] = useState<CountedChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const work = useRef({ draft: null as CountedChoice[] | null, version: 0, dirty: false, drop: false, saving: false, editing: false, timer: 0 });

  const stored = useCallback(() => queryClient.getQueryData<ScheduleChoices>(queryKeys.scheduleChoices(eventId, itemId)), [queryClient, eventId, itemId]);

  const keep = useCallback(
    async (next: ScheduleChoices) => {
      // A poll that left before the change must not bring the old state back.
      await queryClient.cancelQueries({ queryKey: queryKeys.scheduleChoices(eventId, itemId), exact: true });
      queryClient.setQueryData(queryKeys.scheduleChoices(eventId, itemId), next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId), exact: true });
    },
    [queryClient, eventId, itemId],
  );

  const settle = useCallback(() => {
    const now = work.current;
    if (now.dirty || now.saving || now.editing) return;
    now.draft = null;
    setDraft(null);
  }, []);

  const save = useCallback(async () => {
    const now = work.current;
    window.clearTimeout(now.timer);
    if (!now.dirty || now.saving || !now.draft) return;
    now.saving = true;
    while (now.dirty && now.draft) {
      now.dirty = false;
      const before = new Map(stored()?.choices.map((choice) => [choice.choiceId, choice]));
      // A row with no name yet waits; a name or 정원 being retyped keeps the saved one.
      const choices = (now.draft ?? []).flatMap((choice) => {
        const title = choice.title.trim() || before.get(choice.choiceId)?.title;
        const capacity = choice.capacity || before.get(choice.choiceId)?.capacity || CHOICE_CAPACITY_DEFAULT;
        return title ? [{ ...choice, title, capacity }] : [];
      });
      if (now.version === 0 && choices.length === 0) break;
      const drop = now.drop;
      now.drop = false;
      try {
        const saved = await saveScheduleChoices(eventId, itemId, now.version, choices, drop);
        now.version = saved.version;
        await keep(saved);
        setError(null);
      } catch (failure) {
        const clash = isApiError(failure, "CONCURRENT_MODIFICATION");
        if (clash || isApiError(failure, "CONFIRMATION_REQUIRED")) {
          now.dirty = false;
          now.drop = false;
          now.draft = null;
          setDraft(null);
          setError(clash ? "그사이 다른 운영자가 고쳤어요. 최신 내용을 불러왔으니 다시 고쳐 주세요." : "지우는 사이에 신청한 사람이 있어요. 확인하고 다시 지워 주세요.");
          void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleChoices(eventId, itemId) });
        } else {
          // Kept on screen; the next change or 다시 시도 sends it again.
          now.dirty = true;
          now.drop ||= drop;
          now.saving = false;
          setError(commonFailure(failure)?.replace(/ 일정표를 다시 불러왔으니.*/, "") ?? "저장하지 못했어요.");
          return;
        }
      }
    }
    now.saving = false;
    settle();
  }, [eventId, itemId, queryClient, keep, settle, stored]);

  // Leaving the screen sends what is still waiting.
  useEffect(() => {
    const now = work.current;
    return () => {
      window.clearTimeout(now.timer);
      void save();
    };
  }, [save]);

  function change(next: (choices: CountedChoice[]) => CountedChoice[]) {
    const now = work.current;
    if (!now.draft) now.version = stored()?.version ?? 0;
    now.draft = next(now.draft ?? stored()?.choices ?? []);
    now.dirty = true;
    setDraft(now.draft);
    window.clearTimeout(now.timer);
    now.timer = window.setTimeout(() => void save(), SAVE_DELAY_MS);
  }

  /** `drop`: the operator agreed that the people on it lose their pick. */
  function remove(choiceId: string, drop: boolean) {
    if (drop) work.current.drop = true;
    change((list) => list.filter((choice) => choice.choiceId !== choiceId));
    // The button went with its row, so no blur says that the list was left.
    editing(false);
  }

  /** Focus went into or out of the list. */
  function editing(on: boolean) {
    work.current.editing = on;
    if (on) return;
    if (work.current.dirty) void save();
    else settle();
  }

  const counts = new Map(query.data?.choices.map((choice) => [choice.choiceId, choice.picked]));
  const choices = draft ? draft.map((choice) => ({ ...choice, picked: counts.get(choice.choiceId) ?? 0 })) : (query.data?.choices ?? []);
  return { query, choices, change, remove, editing, keep, error, unsaved: error !== null && draft !== null, retry: save };
}
