import type { TableRow } from "../../api/applications";
import { Status, type StatusTone } from "../Status";
import { rowState } from "./model";

/** 현장 운영과 같은 tone (DEC-091): 도착은 성공, 미도착은 중립, 도착 예정은 아직 늦지 않아 지시 아이콘 없이 중립. */
const STATE_TONE: Record<ReturnType<typeof rowState>, { tone: StatusTone; indicator: boolean }> = {
  arrived: { tone: "success", indicator: true },
  absent: { tone: "neutral", indicator: true },
  expected: { tone: "neutral", indicator: false },
};

/** 참가현황 '현재 상태' 칸: 목록과 스프레드시트가 같은 Status를 쓴다 (#842). */
export function StateStatus({ row, label }: { row: TableRow; label: string }) {
  const { tone, indicator } = STATE_TONE[rowState(row)];
  return <Status tone={tone} indicator={indicator} label={label} />;
}
