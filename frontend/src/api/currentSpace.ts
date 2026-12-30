import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { queryKeys } from "./queryKeys";

/**
 * The organization the operator picked in the menu (#606), kept in this browser so a reload stays in
 * it. Storage failures (private mode) keep the choice in memory for this tab only. A remembered id that
 * is not among the operator's organizations is ignored by `useCurrentSpace`.
 */
const KEY = "scene.currentSpace";
let memory: string | null = null;
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

export function chooseSpace(spaceId: string): void {
  memory = spaceId;
  try {
    localStorage.setItem(KEY, spaceId);
  } catch {
    // In memory only.
  }
  listeners.forEach((listener) => listener());
}

/**
 * Moves to another organization. Nothing of the previous one stays on screen: only who is signed in
 * and the list of organizations are kept.
 */
export function moveToSpace(queryClient: QueryClient, spaceId: string): void {
  chooseSpace(spaceId);
  const kept = [JSON.stringify(queryKeys.me), JSON.stringify(queryKeys.spaces)];
  queryClient.removeQueries({ predicate: (query) => !kept.includes(JSON.stringify(query.queryKey)) });
}

/** Test helper: forget the choice. */
export function resetChosenSpace(): void {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab picking an organization changes this one too.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useChosenSpaceId(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
