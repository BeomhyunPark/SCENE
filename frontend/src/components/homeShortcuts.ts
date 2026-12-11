import { useState } from "react";
import type { ShortcutKey } from "./operatorMenu";

/**
 * 행사 홈 바로가기 (#1118): each operator's picks, kept in this browser only. A phone and a computer can
 * hold different picks on purpose. The key carries the user id because operators may share a browser.
 * Picks are menu keys, not addresses, so one choice serves every event; keys the menu no longer offers
 * (a feature turned off) are simply not shown.
 */
export function shortcutsKey(userId: string): string {
  return `scene.eventHome.shortcuts.${userId}`;
}

function read(userId: string): ShortcutKey[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(shortcutsKey(userId)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((key): key is ShortcutKey => typeof key === "string") : [];
  } catch {
    return [];
  }
}

export function useHomeShortcuts(userId: string): [ShortcutKey[], (keys: ShortcutKey[]) => void] {
  const [state, setState] = useState(() => ({ userId, keys: read(userId) }));
  // Another operator logs in on this browser: read their picks, not the last one's.
  const keys = state.userId === userId ? state.keys : read(userId);
  function change(next: ShortcutKey[]) {
    setState({ userId, keys: next });
    try {
      if (next.length > 0) localStorage.setItem(shortcutsKey(userId), JSON.stringify(next));
      else localStorage.removeItem(shortcutsKey(userId));
    } catch {
      // Keep the in-memory choice only.
    }
  }
  return [keys, change];
}
