import { useEffect, useRef, useState } from "react";
import { isApiError } from "../../api/errors";
import { readEventPlan } from "../../api/eventPlan";
import type { PasteImage } from "../../api/schedulePaste";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshSpaceAiCredits } from "../aiCredits";
import { NOTHING_READ, isEmptyRead, restore, type PlanRead } from "./planDraft";
import type { PlanLabels } from "./planMask";

export type PlanReading = {
  read: PlanRead;
  /** `cut`: it stopped after a part came. */
  state: "none" | "reading" | "done" | "cut";
  failure: string;
  start: (input: () => Promise<{ text: string; images: PasteImage[] }>, labels: PlanLabels) => Promise<void>;
  /** Lets go of what was read, also while reading. */
  clear: () => void;
};

function failureText(error: unknown): string {
  if (isApiError(error, "AI_CREDITS_EXHAUSTED")) return AI_CREDITS_EXHAUSTED_TEXT;
  if (isApiError(error, "AI_DAILY_LIMIT")) return "오늘은 더 읽을 수 없어요.";
  if (isApiError(error, "VALIDATION_FAILED")) return "파일이 너무 커요. 몇 쪽을 빼 주세요.";
  if (isApiError(error, "FORBIDDEN") || isApiError(error, "NOT_A_MEMBER")) return "행사는 조직 관리자만 만들 수 있어요.";
  return "기획서를 읽지 못했어요. 다시 시도해 주세요.";
}

/** One reading of a plan, part by part, with the covered names put back as each part comes. */
export function usePlanReading(spaceId: string, onPlanLimit: (limit: number) => void): PlanReading {
  const [read, setRead] = useState<PlanRead>(NOTHING_READ);
  const [state, setState] = useState<PlanReading["state"]>("none");
  const [failure, setFailure] = useState("");
  const running = useRef<AbortController | null>(null);
  const refreshCredits = useRefreshSpaceAiCredits(spaceId);

  useEffect(() => () => running.current?.abort(), []);

  async function start(input: Parameters<PlanReading["start"]>[0], labels: PlanLabels) {
    const run = new AbortController();
    running.current = run;
    let now = NOTHING_READ;
    const add = (part: (current: PlanRead) => Partial<PlanRead>) => {
      if (run.signal.aborted) return;
      now = { ...now, ...part(now) };
      setRead(now);
    };
    setRead(now);
    setFailure("");
    setState("reading");
    try {
      await readEventPlan(
        spaceId,
        await input(),
        {
          info: (info) => add(() => ({ info: restore(info, labels) })),
          row: (row) => add(({ rows }) => ({ rows: [...rows, restore(row, labels)] })),
          task: (task) => add(({ tasks }) => ({ tasks: [...tasks, restore(task, labels)] })),
          questions: (questions) => add(() => ({ questions })),
          form: (form) => add(() => ({ form: restore(form, labels) })),
        },
        run.signal,
      );
      if (run.signal.aborted) return;
      setState(isEmptyRead(now) ? "none" : "done");
      if (isEmptyRead(now)) setFailure("행사 내용을 찾지 못했어요.");
    } catch (error) {
      if (run.signal.aborted) return;
      setState(isEmptyRead(now) ? "none" : "cut");
      if (isApiError(error, "PLAN_LIMIT_REACHED")) {
        const { limit } = error.extensions;
        onPlanLimit(typeof limit === "number" ? limit : 0);
      } else setFailure(isEmptyRead(now) ? failureText(error) : "기획서를 다 읽지 못했어요.");
    } finally {
      refreshCredits();
    }
  }

  function clear() {
    running.current?.abort();
    setRead(NOTHING_READ);
    setFailure("");
    setState("none");
  }

  return { read, state, failure, start, clear };
}
