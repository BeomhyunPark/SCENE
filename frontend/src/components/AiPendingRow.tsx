import "./AiPendingRow.css";

/** The place where the AI's next task will appear, while it is still writing (#1363). */
export function AiPendingRow() {
  return (
    <li className="ai-pending-row" role="status" aria-label="추천을 받는 중이에요">
      <span />
      <span />
    </li>
  );
}
