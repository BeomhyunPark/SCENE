import { useEffect, useState } from "react";

const PHONE_QUERY = "(max-width: 640px)";
/** Below this the shell has the bottom bar instead of the sidebar. */
const NARROW_QUERY = "(max-width: 1023px)";

/** 휴대폰 너비인가. jsdom에는 matchMedia가 없어 false(작은 창)이다. */
export function usePhone(): boolean {
  return useMedia(PHONE_QUERY);
}

/** 하단 메뉴가 있는 너비(휴대폰·태블릿)인가. */
export function useNarrow(): boolean {
  return useMedia(NARROW_QUERY);
}

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
