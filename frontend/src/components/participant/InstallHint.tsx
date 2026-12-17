import { useState } from "react";
import { dismissInstallHint, openOutsideKakaoTalk, promptInstall, useInstallHint } from "../../pwa/installPrompt";
import { Button } from "../Button";

/**
 * #987, #1243: one line at the top of the participant home. On a desktop browser it offers 설치; on a
 * phone 홈 화면에 추가, so the next visit opens from the icon without the address or a sign-in:
 * the browser's own dialog where there is one, the share-menu steps on iOS, and from KakaoTalk (where
 * a page cannot be added) the phone's browser. Never inside the installed app. 닫기 hides it on this
 * browser for good.
 */
export function InstallHint() {
  const kind = useInstallHint();
  const [steps, setSteps] = useState(false);
  if (!kind) return null;
  return (
    <div className="participant-install">
      <div className="participant-install__row">
        <p className="participant-install__text">
          {kind === "desktop" ? "SCENE을 앱으로 설치할 수 있어요." : "홈 화면에 추가하면 바로 들어올 수 있어요."}
        </p>
        {kind === "desktop" || kind === "prompt" ? (
          <Button variant="primary" size={32} onClick={() => void promptInstall()}>
            {kind === "desktop" ? "설치" : "추가"}
          </Button>
        ) : kind === "ios" ? (
          <Button variant="primary" size={32} aria-expanded={steps} onClick={() => setSteps((open) => !open)}>
            추가
          </Button>
        ) : (
          <a className="scene-button scene-button--primary scene-button--size-32" href={openOutsideKakaoTalk()}>
            브라우저로 열기
          </a>
        )}
        <button type="button" className="participant-install__close scene-press scene-press--quiet" aria-label="닫기" onClick={dismissInstallHint}>
          ×
        </button>
      </div>
      {kind === "ios" && steps ? (
        <p className="participant-install__steps">
          <ShareIcon /> 공유 → 홈 화면에 추가
        </p>
      ) : null}
    </div>
  );
}

/** Safari's share symbol, so the step points at the button the person sees. */
function ShareIcon() {
  return (
    <svg className="participant-install__share" viewBox="0 0 24 24" aria-label="공유 버튼" role="img">
      <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
