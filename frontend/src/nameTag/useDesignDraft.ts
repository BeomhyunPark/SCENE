import { useEffect, useState } from "react";
import { isApiError } from "../api/errors";
import type { Template } from "./template";
import { useTemplateHistory, type TemplateHistory } from "./useTemplateHistory";

export type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "conflict" } | { kind: "failed"; text: string };

type Stored = { template: Template | null; version: number };

export type DesignDraft = {
  history: TemplateHistory;
  dirty: boolean;
  state: SaveState;
  /** True once it is stored. */
  save: () => Promise<boolean>;
  reload: () => Promise<void>;
};

/**
 * One design being edited (#990, DEC-186): its history, whether it differs from what is stored, and saving with the
 * version it was read at. Leaving the page with unsaved changes asks first.
 */
export function useDesignDraft({
  stored,
  first,
  write,
  read,
}: {
  stored: Stored;
  /** What an event without a saved design starts from. */
  first: () => Template;
  write: (template: Template, version: number) => Promise<{ version: number }>;
  /** What is stored now, after someone else saved. */
  read: () => Promise<Stored>;
}): DesignDraft {
  const [opened] = useState(() => stored.template ?? first());
  const history = useTemplateHistory(opened);
  const [version, setVersion] = useState(stored.version);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(opened));
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const template = history.template;
  const dirty = JSON.stringify(template) !== savedJson;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    setState({ kind: "saving" });
    try {
      const next = await write(template, version);
      setVersion(next.version);
      setSavedJson(JSON.stringify(template));
      setState({ kind: "saved" });
      return true;
    } catch (error) {
      if (isApiError(error, "CONCURRENT_MODIFICATION")) setState({ kind: "conflict" });
      else if (isApiError(error, "EVENT_ARCHIVED")) setState({ kind: "failed", text: "보관한 행사라 저장할 수 없어요." });
      else if (isApiError(error, "VALIDATION_FAILED")) setState({ kind: "failed", text: "저장할 수 없는 값이 있어요. 변수와 이미지 크기를 확인해 주세요." });
      else setState({ kind: "failed", text: "저장하지 못했어요." });
      return false;
    }
  };

  const reload = async () => {
    const fresh = await read();
    const next = fresh.template ?? first();
    history.reset(next);
    setVersion(fresh.version);
    setSavedJson(JSON.stringify(next));
    setState({ kind: "idle" });
  };

  return { history, dirty, state, save, reload };
}
