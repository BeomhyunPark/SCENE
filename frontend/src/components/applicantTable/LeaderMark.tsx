import { useSay } from "../eventWordsContext";
/** 조장 mark: a small star, spoken as "조장" (the group cell's text reads "2조 · 조장" for copy and search). */
export function LeaderMark() {
  const t = useSay();
  return (
    <svg className="roster__leader" role="img" aria-label={t`조장`} width="14" height="14" viewBox="0 0 20 20" focusable="false">
      <path
        d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7L10 2.5z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
