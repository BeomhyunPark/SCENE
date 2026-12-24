import "./AiPendingRow.css";

/** The place where the AI's next item will appear, while it is still writing (#1363). */
export function AiPendingRow({ label = "추천을 받는 중이에요" }: { label?: string }) {
  return (
    <li className="ai-pending-row" role="status" aria-label={label}>
      <span />
      <span />
    </li>
  );
}
