import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCueSheet, moveCurrentCue, saveCueSheet, type Cue, type CueSheet } from "../api/cueSheet";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { commonFailure } from "./scheduleAccess";

const SAVE_DELAY_MS = 600;
/** While the item runs, every phone follows the one that presses 다음. */
const LIVE_POLL_MS = 4_000;
const IDLE_POLL_MS = 30_000;

/**
 * The 큐시트 on screen (DEC-177). Edits show at once and are saved together a moment later, one save at a
 * time. What was typed stays on screen until it is saved and the operator has left the list, so an answer
 * from the server never replaces a field being typed in.
 */
export function useCueSheet(eventId: string, itemId: string, live: boolean) {
  const queryClient = useQueryClient();
  const key = queryKeys.cueSheet(eventId, itemId);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getCueSheet(eventId, itemId, signal),
    refetchInterval: live ? LIVE_POLL_MS : IDLE_POLL_MS,
  });
  const [draft, setDraft] = useState<Cue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const work = useRef({ draft: null as Cue[] | null, version: 0, dirty: false, saving: false, editing: false, timer: 0 });

  const stored = useCallback(() => queryClient.getQueryData<CueSheet>(queryKeys.cueSheet(eventId, itemId)), [queryClient, eventId, itemId]);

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
      const names = new Map(stored()?.cues.map((cue) => [cue.cueId, cue.title]));
      // A row with no name yet waits; one whose name is being retyped keeps the old name.
      const cues = (now.draft ?? []).flatMap((cue) => {
        const title = cue.title.trim() || names.get(cue.cueId);
        return title ? [{ ...cue, title }] : [];
      });
      try {
        const saved = await saveCueSheet(eventId, itemId, now.version, cues);
        now.version = saved.version;
        queryClient.setQueryData(queryKeys.cueSheet(eventId, itemId), saved);
        void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId), exact: true });
        setError(null);
      } catch (failure) {
        if (isApiError(failure, "CONCURRENT_MODIFICATION")) {
          now.dirty = false;
          now.draft = null;
          setDraft(null);
          setError("그사이 다른 운영자가 큐시트를 고쳤어요. 최신 내용을 불러왔으니 다시 고쳐 주세요.");
          void queryClient.invalidateQueries({ queryKey: queryKeys.cueSheet(eventId, itemId) });
        } else {
          // Kept on screen; the next change or 다시 시도 sends it again.
          now.dirty = true;
          now.saving = false;
          setError(commonFailure(failure)?.replace(/ 일정표를 다시 불러왔으니.*/, "") ?? "저장하지 못했어요.");
          return;
        }
      }
    }
    now.saving = false;
    settle();
  }, [eventId, itemId, queryClient, settle, stored]);

  // Leaving the screen sends what is still waiting.
  useEffect(() => {
    const now = work.current;
    return () => {
      window.clearTimeout(now.timer);
      void save();
    };
  }, [save]);

  function change(next: (cues: Cue[]) => Cue[]) {
    const now = work.current;
    if (!now.draft) now.version = stored()?.version ?? 0;
    now.draft = next(now.draft ?? stored()?.cues ?? []);
    now.dirty = true;
    setDraft(now.draft);
    window.clearTimeout(now.timer);
    now.timer = window.setTimeout(() => void save(), SAVE_DELAY_MS);
  }

  /** Focus went into or out of the list. */
  function editing(on: boolean) {
    work.current.editing = on;
    if (on) return;
    if (work.current.dirty) void save();
    else settle();
  }

  async function moveTo(from: string | null, to: string | null) {
    setMoving(true);
    try {
      const sheet = await moveCurrentCue(eventId, itemId, from, to);
      // A poll that left before the press must not bring the old cue back.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, sheet);
      setError(null);
    } catch (failure) {
      // Someone else pressed first: show where they are.
      if (!isApiError(failure, "CONCURRENT_MODIFICATION")) setError(commonFailure(failure) ?? "넘기지 못했어요. 다시 눌러 주세요.");
      void queryClient.invalidateQueries({ queryKey: key });
    } finally {
      setMoving(false);
    }
  }

  const started = new Map(query.data?.cues.map((cue) => [cue.cueId, cue.startedAt]));
  const cues = draft ? draft.map((cue) => ({ ...cue, startedAt: started.get(cue.cueId) ?? null })) : (query.data?.cues ?? []);
  return { query, cues, change, editing, moveTo, moving, error, unsaved: error !== null && draft !== null, retry: save };
}
