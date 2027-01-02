import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { isApiError } from "../api/errors";
import { draftPicture, getDesignDrafts, layAgain, nextStep, type DesignDraft, type DesignDrafts } from "../api/eventDesignAi";
import { queryKeys } from "../api/queryKeys";
import { base64Of, draw, jpegUrl, laidOut, loadPicture, readyDesign, type Design } from "./compose";
import type { Shape } from "./layout";

const WAIT_MS = 3_000;
/** 다른 창이 만들고 있거나 연결이 끊겼을 때 기다리는 횟수. 한 걸음은 100초를 넘지 않는다. */
const WAITS_MAX = 40;
/** 장면을 짜는 걸음은 길어야 이만큼이다. */
const START_MS = 60_000;
const WIDE: readonly Shape[] = ["card", "tag", "banner"];

export const posterReady = (draft: DesignDraft) => draft.portrait && draft.letters !== null;
export const wideReady = (draft: DesignDraft) => posterReady(draft) && draft.landscape && draft.wideLetters !== null;

const wait = () => new Promise((resolve) => setTimeout(resolve, WAIT_MS));
/** 답을 받지 못했을 뿐, 서버는 하던 일을 마친다(휴대폰 화면이 꺼지거나 연결이 끊기거나 서버를 다시 띄울 때). */
const lost = (error: unknown) => !isApiError(error) || error.code === "NETWORK_ERROR" || (error.code === "UNEXPECTED" && error.status >= 502);

/** 시안을 더하는 요청. 답을 받지 못했으면 새 시안이 생기는지 보고, 생겼으면 그것이 답이다. */
export async function addDrafts(eventId: string, known: readonly DesignDraft[], ask: () => Promise<DesignDrafts>): Promise<DesignDrafts> {
  const since = Date.now();
  try {
    return await ask();
  } catch (error) {
    if (!lost(error)) throw error;
    const before = new Set(known.map((draft) => draft.draftId));
    for (let tries = 0; tries < 3 || Date.now() - since < START_MS; tries++) {
      await wait();
      const now = await getDesignDrafts(eventId).catch(() => null);
      if (now?.drafts.some((draft) => !before.has(draft.draftId))) return now;
    }
    throw error;
  }
}

type Making = { busy: ReadonlySet<string>; failed: ReadonlyMap<string, unknown> };
type Maker = { subscribe: (heard: () => void) => () => void; now: () => Making; make: (draft: DesignDraft, wide: boolean) => Promise<DesignDraft | null> };

/** 만드는 일은 화면이 아니라 앱에 매여 있다. 다른 메뉴를 보고 와도 이어지고, 두 번 시키지 않는다. */
const makers = new WeakMap<QueryClient, Map<string, Maker>>();
function makerOf(queryClient: QueryClient, eventId: string): Maker {
  const own = makers.get(queryClient) ?? new Map<string, Maker>();
  makers.set(queryClient, own);
  const maker = own.get(eventId) ?? newMaker(queryClient, eventId);
  own.set(eventId, maker);
  return maker;
}

/**
 * 시안을 끝까지 만든다 (DEC-190). 서버가 한 걸음씩 저장하므로 앱을 닫았다 열어도 `make`가 남은 데서 잇는다. 글자는 이 화면의 진짜
 * 글꼴로 재어 보고, 겹치거나 묻히면 한 번 더 놓게 한다.
 */
export function useDesignMaker(eventId: string) {
  const maker = makerOf(useQueryClient(), eventId);
  const { busy, failed } = useSyncExternalStore(maker.subscribe, maker.now);
  return { make: maker.make, busy, failed };
}

function newMaker(queryClient: QueryClient, eventId: string): Maker {
  const key = queryKeys.designDrafts(eventId);
  const running = new Map<string, Promise<DesignDraft | null>>();
  const heard = new Set<() => void>();
  let making: Making = { busy: new Set(), failed: new Map() };
  const tell = (draftId: string, busy: boolean, error?: unknown) => {
    const next = { busy: new Set(making.busy), failed: new Map(making.failed) };
    if (busy) next.busy.add(draftId);
    else next.busy.delete(draftId);
    if (error === undefined) next.failed.delete(draftId);
    else next.failed.set(draftId, error);
    making = next;
    for (const listener of heard) listener();
  };
  const keep = (draft: DesignDraft) =>
    queryClient.setQueryData<DesignDrafts>(key, (before) => before && { ...before, drafts: before.drafts.map((one) => (one.draftId === draft.draftId ? draft : one)) });

  async function run(start: DesignDraft, wide: boolean): Promise<DesignDraft | null> {
    const done = wide ? wideReady : posterReady;
    let draft = start;
    let waits = 0;
    while (!done(draft)) {
      try {
        draft = await nextStep(eventId, draft.draftId, wide);
      } catch (error) {
        if (!(lost(error) || isApiError(error, "CONCURRENT_MODIFICATION")) || ++waits > WAITS_MAX) throw error;
        await wait();
        const fresh = await getDesignDrafts(eventId).catch(() => null);
        if (!fresh) continue;
        const own = fresh.drafts.find((one) => one.draftId === draft.draftId);
        if (!own) return null;
        draft = own;
      }
      // 그림만 온 시안도 먼저 보인다. 글자까지 놓인 것은 재어 본 뒤에 보인다.
      if (!done(draft)) keep(draft);
    }
    if (!done(start)) draft = await tidy(eventId, draft, wide, facts(queryClient.getQueryData<DesignDrafts>(key)));
    keep(draft);
    return draft;
  }

  const make: Maker["make"] = ({ draftId, ...seen }, wide) => {
    const already = running.get(draftId);
    if (already) return already;
    // 화면이 들고 있는 시안은 방금 만든 것보다 한 박자 늦을 수 있다.
    const draft = queryClient.getQueryData<DesignDrafts>(key)?.drafts.find((one) => one.draftId === draftId) ?? { draftId, ...seen };
    if (wide ? wideReady(draft) : posterReady(draft)) return Promise.resolve(draft);
    tell(draftId, true);
    let problem: unknown;
    const work = run(draft, wide)
      .catch((error: unknown) => {
        problem = error;
        return null;
      })
      .finally(() => {
        running.delete(draftId);
        tell(draftId, false, problem);
        void queryClient.invalidateQueries({ queryKey: queryKeys.aiCredits(eventId) });
      });
    running.set(draftId, work);
    return work;
  };

  return {
    subscribe: (listener) => {
      heard.add(listener);
      return () => heard.delete(listener);
    },
    now: () => making,
    make,
  };
}

const facts = (drafts: DesignDrafts | undefined) => drafts?.facts ?? { event: "", dates: "", days: "", place: "", church: "" };

export async function openDesign(eventId: string, draft: DesignDraft, words: DesignDrafts["facts"]): Promise<Design> {
  const [portrait, landscape, banner, sign, cover] = await Promise.all([
    loadPicture(draftPicture(eventId, draft.draftId, "portrait")),
    draft.landscape ? loadPicture(draftPicture(eventId, draft.draftId, "landscape")) : null,
    draft.banner ? loadPicture(draftPicture(eventId, draft.draftId, "banner")) : null,
    draft.sign ? loadPicture(draftPicture(eventId, draft.draftId, "sign")) : null,
    draft.cover ? loadPicture(draftPicture(eventId, draft.draftId, "cover")) : null,
    draft.letters ? readyDesign(draft, words) : undefined,
  ]);
  return { draft, facts: words, pictures: { portrait, landscape, banner, sign, cover } };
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
