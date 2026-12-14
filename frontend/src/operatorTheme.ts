import { useEffect, useSyncExternalStore } from "react";

/**
 * The operator screens' look (#1192): light unless this browser chose dark. A per-browser choice
 * like the collapsed sidebar, so nothing goes to the server. Participant screens and print stay light.
 */
export type OperatorTheme = "light" | "dark";

const KEY = "scene.operatorTheme";
const listeners = new Set<() => void>();

export function readOperatorTheme(): OperatorTheme {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function setOperatorTheme(theme: OperatorTheme): void {
  try {
    if (theme === "dark") localStorage.setItem(KEY, "dark");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage refused: the choice lasts until the page reloads.
    fallback = theme;
  }
  for (const listener of listeners) listener();
}

let fallback: OperatorTheme | null = null;

function current(): OperatorTheme {
  return fallback ?? readOperatorTheme();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab's choice follows here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useOperatorTheme(): OperatorTheme {
  return useSyncExternalStore(subscribe, current, () => "light");
}

/**
 * Puts the chosen theme on `<html>` while an operator screen is open and takes it off when the
 * person leaves for a participant or public screen. Printing always uses the light colors.
 */
export function useApplyOperatorTheme(): void {
  const theme = useOperatorTheme();
  useEffect(() => {
    if (theme !== "dark") return;
    const root = document.documentElement;
    const on = () => root.setAttribute("data-theme", "dark");
    const off = () => root.removeAttribute("data-theme");
    on();
    window.addEventListener("beforeprint", off);
    window.addEventListener("afterprint", on);
    return () => {
      window.removeEventListener("beforeprint", off);
      window.removeEventListener("afterprint", on);
      off();
    };
  }, [theme]);
}
