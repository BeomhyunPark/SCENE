import { useEffect, useState } from "react";
import type { Notice } from "./boardText";

/**
 * 편성판 알림(`NoticeToast`)의 상태. 화면 아래에 떠서 잠시 뒤 사라지고, 오류는 닫을 때까지 남는다. 줄을 끼워 넣지 않으니
 * 옮길 때 화면이 밀리지 않는다.
 */
export function useBoardNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const timer = window.setTimeout(() => setNotice((current) => (current === notice ? null : current)), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return [notice, setNotice] as const;
}
