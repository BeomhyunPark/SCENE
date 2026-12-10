import "./Status.css";

/** SCENE DS Status (Figma 23:240): 운영 상태 하나를 tone별 색과 14px 지시 아이콘으로 보인다. 장식으로 쓰지 않는다. */
export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

export function Status({ tone, label, indicator = true }: { tone: StatusTone; label: string; indicator?: boolean }) {
  return (
    <span className={`scene-status scene-status--${tone}`}>
      {indicator ? (
        <svg className="scene-status__indicator" width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
          <path d="M17 10C17 13.866 13.866 17 10 17C6.13401 17 3 13.866 3 10C3 6.13401 6.13401 3 10 3C13.866 3 17 6.13401 17 10Z" stroke="currentColor" strokeWidth="1.75" />
          <path d="M10 9V14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          <path d="M10 7.25C10.5523 7.25 11 6.80228 11 6.25C11 5.69772 10.5523 5.25 10 5.25C9.44772 5.25 9 5.69772 9 6.25C9 6.80228 9.44772 7.25 10 7.25Z" fill="currentColor" />
        </svg>
      ) : null}
      {label}
    </span>
  );
}
