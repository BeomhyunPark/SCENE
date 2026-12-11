import { useState, useSyncExternalStore } from "react";
import type { Group } from "../api/groups";

const PAGE_QUERIES = [
  { query: "(min-width: 1680px)", size: 5 },
  { query: "(min-width: 1200px)", size: 4 },
  { query: "(min-width: 720px)", size: 2 },
];

function subscribeWidth(callback: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const lists = PAGE_QUERIES.map((item) => window.matchMedia(item.query));
  for (const list of lists) list.addEventListener("change", callback);
  return () => {
    for (const list of lists) list.removeEventListener("change", callback);
  };
}

/** Groups per carousel page: 5 on a wide window, 4 on desktop as in the design, 2 on tablets, 1 on phones. jsdom has no matchMedia: 4. */
function usePageSize(): number {
  return useSyncExternalStore(subscribeWidth, () => {
    if (typeof window.matchMedia !== "function") return 4;
    return PAGE_QUERIES.find((item) => window.matchMedia(item.query).matches)?.size ?? 1;
  });
}

/** 조별 카드의 쪽: 지금 보이는 조(shown)와 쪽 수. 조가 새로 생기면 그 조가 있는 쪽을 보여 준다. */
export function useGroupPages(groups: Group[]) {
  const [page, setPage] = useState(0);
  const pageSize = usePageSize();
  const pages = Math.max(1, Math.ceil(groups.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = groups.slice(current * pageSize, current * pageSize + pageSize);

  // A new group is added at the end; show the page it landed on.
  const [groupCount, setGroupCount] = useState(groups.length);
  if (groups.length !== groupCount) {
    if (groups.length > groupCount) setPage(Math.floor((groups.length - 1) / pageSize));
    setGroupCount(groups.length);
  }

  return { setPage, pageSize, pages, current, shown };
}
