import type { DeletionBlock } from "../api/watch";

/** Why an account has to wait, one short line each. */
export function blockLabel(block: Pick<DeletionBlock, "kind" | "spaceName" | "eventName">): string {
  switch (block.kind) {
    case "SPACE_OWNER":
      return `${block.spaceName} 대표를 먼저 넘겨야 해요`;
    case "EVENT_OWNER":
      return `${block.eventName} Owner를 먼저 넘겨야 해요`;
    case "RECEIVING":
      return `${block.eventName} 넘겨받는 중이에요`;
    case "RUNNING":
      return `${block.eventName} 행사를 먼저 종료해야 해요`;
    default:
      return "내 계정이에요";
  }
}

