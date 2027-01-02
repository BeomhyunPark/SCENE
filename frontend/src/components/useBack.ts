import { useLocation, useParams } from "react-router";

/** 디자인 화면의 "열기"로 온 화면은 디자인 화면으로 돌아간다. */
export const FROM_DESIGN = { from: "design" } as const;

/** 화면 머리의 뒤로 가는 곳. 보통은 `usual`이다. */
export function useBack(usual: { to: string; label: string }): { to: string; label: string } {
  const { state } = useLocation();
  const { eventId = "" } = useParams();
  return (state as { from?: unknown } | null)?.from === FROM_DESIGN.from ? { to: `/events/${eventId}/design`, label: "디자인" } : usual;
}
