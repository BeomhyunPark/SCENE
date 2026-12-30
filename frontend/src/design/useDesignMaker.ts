import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "../api/errors";
import { draftPicture, getDesignDrafts, layAgain, nextStep, type DesignDraft, type DesignDrafts } from "../api/eventDesignAi";
import { queryKeys } from "../api/queryKeys";
import { base64Of, draw, jpegUrl, laidOut, loadPicture, readyDesign, type Design } from "./compose";
import type { Shape } from "./layout";

const WAIT_MS = 3_000;
/** 다른 창이 만들고 있을 때 기다리는 횟수. 한 걸음은 100초를 넘지 않는다. */
const WAITS_MAX = 40;
const WIDE: readonly Shape[] = ["card", "tag", "banner"];

export const posterReady = (draft: DesignDraft) => draft.portrait && draft.letters !== null;
export const wideReady = (draft: DesignDraft) => posterReady(draft) && draft.landscape && draft.wideLetters !== null;

/**
 * 시안을 끝까지 만든다 (DEC-190). 서버가 한 걸음씩 저장하므로 화면을 떠났다 와도 `make`가 남은 데서 잇는다. 글자는 이 화면의 진짜
 * 글꼴로 재어 보고, 겹치거나 묻히면 한 번 더 놓게 한다.
 */
export function useDesignMaker(eventId: string) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlyMap<string, unknown>>(new Map());
  const running = useRef(new Map<string, Promise<DesignDraft | null>>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const keep = useCallback(
    (draft: DesignDraft) =>
      queryClient.setQueryData<DesignDrafts>(queryKeys.designDrafts(eventId), (before) => before && { ...before, drafts: before.drafts.map((one) => (one.draftId === draft.draftId ? draft : one)) }),
    [eventId, queryClient],
  );

  const run = useCallback(
    async (start: DesignDraft, wide: boolean): Promise<DesignDraft | null> => {
      const done = wide ? wideReady : posterReady;
      let draft = start;
      let waits = 0;
      while (!done(draft)) {
        if (!alive.current) return null;
        try {
          draft = await nextStep(eventId, draft.draftId, wide);
        } catch (error) {
          if (!isApiError(error, "CONCURRENT_MODIFICATION") || ++waits > WAITS_MAX) throw error;
          await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
          const fresh = (await getDesignDrafts(eventId)).drafts.find((one) => one.draftId === draft.draftId);
          if (!fresh) return null;
          draft = fresh;
        }
        // 그림만 온 시안도 먼저 보인다. 글자까지 놓인 것은 재어 본 뒤에 보인다.
        if (!done(draft)) keep(draft);
      }
      if (!done(start)) draft = await tidy(eventId, draft, wide, facts(queryClient.getQueryData<DesignDrafts>(queryKeys.designDrafts(eventId))));
      keep(draft);
      return draft;
    },
    [eventId, keep, queryClient],
  );

  const make = useCallback(
    (draft: DesignDraft, wide: boolean): Promise<DesignDraft | null> => {
      const key = draft.draftId;
      const already = running.current.get(key);
      if (already) return already;
      setBusy((before) => new Set(before).add(key));
      setFailed((before) => {
        const next = new Map(before);
        next.delete(key);
        return next;
      });
      const work = run(draft, wide)
        .catch((error: unknown) => {
          setFailed((before) => new Map(before).set(key, error));
          return null;
        })
        .finally(() => {
          running.current.delete(key);
          setBusy((before) => {
            const next = new Set(before);
            next.delete(key);
            return next;
          });
          void queryClient.invalidateQueries({ queryKey: queryKeys.aiCredits(eventId) });
        });
      running.current.set(key, work);
      return work;
    },
    [eventId, queryClient, run],
  );

  return { make, busy, failed };
}

const facts = (drafts: DesignDrafts | undefined) => drafts?.facts ?? { event: "", dates: "", days: "", place: "", church: "" };

export async function openDesign(eventId: string, draft: DesignDraft, words: DesignDrafts["facts"]): Promise<Design> {
  const [portrait, landscape] = await Promise.all([
    loadPicture(draftPicture(eventId, draft.draftId, "portrait")),
    draft.landscape ? loadPicture(draftPicture(eventId, draft.draftId, "landscape")) : null,
    draft.letters ? readyDesign(draft, words) : undefined,
  ]);
  return { draft, facts: words, pictures: { portrait, landscape } };
}

/** 재어 본 문제가 있으면 그린 결과와 함께 한 번 더 놓게 한다. */
async function tidy(eventId: string, draft: DesignDraft, wide: boolean, words: DesignDrafts["facts"]): Promise<DesignDraft> {
  const shapes = wide ? WIDE : (["poster"] as const);
  const look = async (one: DesignDraft) => {
    const design = await openDesign(eventId, one, words);
    const laid = shapes.map((shape) => ({ shape, laid: laidOut(design, shape) }));
    return { design, laid, notes: laid.flatMap(({ shape, laid: { notes } }) => notes.map((note) => (wide ? `${shape}: ${note}` : note))) };
  };
  try {
    const first = await look(draft);
    if (first.notes.length === 0) return draft;
    const picture = sheet(first.laid.map(({ shape, laid }) => draw(first.design, shape, wide ? 1100 : 800, laid)));
    return await layAgain(eventId, draft.draftId, wide, base64Of(picture), first.notes.slice(0, 12).map((note) => note.slice(0, 160)));
  } catch {
    // 다시 놓지 못해도 처음 것은 화면이 맞춰서 그릴 수 있다.
    return draft;
  }
}

/** 여러 모양을 위에서 아래로 한 장에. */
function sheet(canvases: HTMLCanvasElement[]): string {
  if (canvases.length === 1) return jpegUrl(canvases[0], 0.8);
  const gap = 20;
  const all = document.createElement("canvas");
  all.width = Math.max(...canvases.map((one) => one.width));
  all.height = canvases.reduce((sum, one) => sum + one.height + gap, -gap);
  const context = all.getContext("2d")!;
  context.fillStyle = "#808080";
  context.fillRect(0, 0, all.width, all.height);
  let y = 0;
  for (const one of canvases) {
    context.drawImage(one, 0, y);
    y += one.height + gap;
  }
  return jpegUrl(all, 0.8);
}
