import { useState } from "react";

/** 조 편성판에서 고른 사람(체크한 줄). 고른 사람은 함께 끌리고, 아래 막대나 "이 조로 보내기"로 보낸다. */
export function useGroupSelection() {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  function toggle(participantId: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(participantId)) next.delete(participantId);
      else next.add(participantId);
      return next;
    });
  }

  function selectAll(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return { selected, setSelected, toggle, selectAll };
}
