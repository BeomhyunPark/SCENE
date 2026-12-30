import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "../api/errors";
import { getEventDesign, saveEventDesign, type StoredDesign } from "../api/eventDesigns";
import { queryKeys } from "../api/queryKeys";
import { SETTINGS_KIND, defaultSettings, readSettings, type SignSettings } from "./signSettings";

const SAVE_DELAY_MS = 600;

/**
 * 고른 디자인·색·크기·장소를 저절로 저장한다. 다른 운영자가 먼저 바꿨으면 그쪽 것을 보이고 알린다. 저장할 권한이 없거나
 * 보관한 행사여도 고르고 인쇄하는 데는 지장이 없어, 이때는 이 화면에서만 바뀐다.
 */
export function useSignSettings(eventId: string, children: boolean) {
  const queryClient = useQueryClient();
  const key = queryKeys.eventDesign(eventId, SETTINGS_KIND);
  const stored = useQuery({ queryKey: key, queryFn: ({ signal }) => getEventDesign(eventId, SETTINGS_KIND, readSettings, signal), staleTime: Infinity, retry: false });
  const [draft, setDraft] = useState<SignSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const work = useRef({ draft: null as SignSettings | null, dirty: false, saving: false, timer: 0 });
  const settings = draft ?? stored.data?.document ?? defaultSettings(children);

  const save = useCallback(async () => {
    const now = work.current;
    window.clearTimeout(now.timer);
    if (now.saving) return;
    now.saving = true;
    while (now.dirty && now.draft) {
      now.dirty = false;
      const designKey = queryKeys.eventDesign(eventId, SETTINGS_KIND);
      const version = queryClient.getQueryData<StoredDesign<SignSettings>>(designKey)?.version ?? 0;
      try {
        queryClient.setQueryData(designKey, await saveEventDesign(eventId, SETTINGS_KIND, now.draft, version, readSettings));
        setError(null);
      } catch (failure) {
        if (isApiError(failure, "CONCURRENT_MODIFICATION")) {
          now.dirty = false;
          await queryClient.invalidateQueries({ queryKey: designKey });
          now.draft = null;
          setDraft(null);
          setError("다른 운영자가 먼저 바꿔서 최신 내용을 불러왔어요.");
        } else if (!isApiError(failure, "FORBIDDEN") && !isApiError(failure, "EVENT_ARCHIVED")) {
          // 화면에 남아 있고, 다음에 바꾸거나 화면을 떠날 때 다시 보낸다.
          now.dirty = true;
          setError("저장하지 못했어요.");
          break;
        }
      }
    }
    now.saving = false;
  }, [eventId, queryClient]);

  // 화면을 떠날 때 기다리던 것을 보낸다.
  useEffect(() => () => void save(), [save]);

  const change = (next: (before: SignSettings) => SignSettings) => {
    const now = work.current;
    now.draft = next(now.draft ?? settings);
    now.dirty = true;
    setDraft(now.draft);
    window.clearTimeout(now.timer);
    now.timer = window.setTimeout(() => void save(), SAVE_DELAY_MS);
  };

  return { settings, change, error, ready: !stored.isPending };
}
