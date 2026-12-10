import { useCallback, useReducer } from "react";
import type { Template } from "./template";

/**
 * 되돌리기/다시하기 (#990). Every change is one step, except: a drag updates the template live (`preview`) and
 * becomes one step when the pointer is released (`commit` with the template from before the drag), and typing in one
 * field within a second merges into one step (`change` with the same `merge` key).
 */
type State = { past: Template[]; present: Template; future: Template[]; mergeKey: string | null; mergeAt: number };

type Action =
  | { type: "change"; next: Template; merge: string | null; now: number }
  | { type: "preview"; next: Template }
  | { type: "commit"; before: Template }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; next: Template };

export const HISTORY_MAX = 100;
const MERGE_MS = 1000;

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "change": {
      if (action.next === state.present) return state;
      const merging = action.merge !== null && action.merge === state.mergeKey && action.now - state.mergeAt < MERGE_MS;
      return {
        past: merging ? state.past : [...state.past, state.present].slice(-HISTORY_MAX),
        present: action.next,
        future: [],
        mergeKey: action.merge,
        mergeAt: action.now,
      };
    }
    case "preview":
      return { ...state, present: action.next };
    case "commit":
      if (action.before === state.present) return state;
      return { past: [...state.past, action.before].slice(-HISTORY_MAX), present: state.present, future: [], mergeKey: null, mergeAt: 0 };
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future], mergeKey: null, mergeAt: 0 };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return { past: [...state.past, state.present], present: next, future: state.future.slice(1), mergeKey: null, mergeAt: 0 };
    }
    case "reset":
      return { past: [], present: action.next, future: [], mergeKey: null, mergeAt: 0 };
  }
}

export type TemplateHistory = {
  template: Template;
  change: (next: Template, merge?: string) => void;
  preview: (next: Template) => void;
  commit: (before: Template) => void;
  undo: () => void;
  redo: () => void;
  reset: (next: Template) => void;
  canUndo: boolean;
  canRedo: boolean;
};

export function useTemplateHistory(initial: Template): TemplateHistory {
  const [state, dispatch] = useReducer(reducer, { past: [], present: initial, future: [], mergeKey: null, mergeAt: 0 });
  const change = useCallback((next: Template, merge?: string) => dispatch({ type: "change", next, merge: merge ?? null, now: Date.now() }), []);
  const preview = useCallback((next: Template) => dispatch({ type: "preview", next }), []);
  const commit = useCallback((before: Template) => dispatch({ type: "commit", before }), []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const reset = useCallback((next: Template) => dispatch({ type: "reset", next }), []);
  return { template: state.present, change, preview, commit, undo, redo, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
