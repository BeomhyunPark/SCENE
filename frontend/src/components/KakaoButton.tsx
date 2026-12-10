import { kakaoStartUrl } from "../api/participant";

/**
 * "카카오로 …" (DEC-120 §2·§3). A plain link, not a script: the same window goes to Kakao and comes
 * back, which also works inside the KakaoTalk in-app browser. Kakao's login button colours (yellow,
 * dark label) with its speech-bubble symbol. In the mock dev server there is no Kakao, so the link
 * goes where the server would send a new Kakao account (`mockTarget`).
 */
export function KakaoButton({ eventId, label, mockTarget }: { eventId: string; label: string; mockTarget: string }) {
  const href = import.meta.env.DEV && import.meta.env.VITE_API_MOCK === "1" ? mockTarget : kakaoStartUrl(eventId);
  return (
    <a className="kakao-button" href={href}>
      <svg className="kakao-button__symbol" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3.5c-5.25 0-9.5 3.3-9.5 7.37 0 2.62 1.75 4.92 4.4 6.22l-.95 3.48c-.08.3.26.54.52.37l4.15-2.74c.45.05.91.08 1.38.08 5.25 0 9.5-3.3 9.5-7.4S17.25 3.5 12 3.5z" />
      </svg>
      <span>{label}</span>
    </a>
  );
}
