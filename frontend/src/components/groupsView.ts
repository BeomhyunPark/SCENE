import { useState } from "react";

/** 조 편성 보기 (#942): 조별 카드(기존) · 한눈에 보기. 브라우저마다 마지막 선택을 기억한다. */
export type GroupsView = "cards" | "overview";

export const GROUPS_VIEW_KEY = "scene.groups.view";

function readView(): GroupsView {
  try {
    return localStorage.getItem(GROUPS_VIEW_KEY) === "overview" ? "overview" : "cards";
  } catch {
    return "cards";
  }
}

export function useGroupsView(): [GroupsView, (view: GroupsView) => void] {
  const [view, setView] = useState<GroupsView>(readView);
  function change(next: GroupsView) {
    setView(next);
    try {
      if (next === "overview") localStorage.setItem(GROUPS_VIEW_KEY, next);
      else localStorage.removeItem(GROUPS_VIEW_KEY);
    } catch {
      // Keep the in-memory choice only.
    }
  }
  return [view, change];
}
