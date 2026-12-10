import { dismissInstallHint, promptInstall, useInstallHint } from "../../pwa/installPrompt";
import { Button } from "../Button";

/**
 * #987: one line at the top of the participant home on a desktop browser that says it can install
 * SCENE as an app. Only when the browser offers install and the app is not already running; never on
 * a phone. 닫기 hides it on this browser for good.
 */
export function InstallHint() {
  const shown = useInstallHint();
  if (!shown) return null;
  return (
    <div className="participant-install">
      <p className="participant-install__text">SCENE을 앱으로 설치할 수 있어요.</p>
      <Button variant="secondary" size={32} onClick={() => void promptInstall()}>
        설치
      </Button>
      <button type="button" className="participant-install__close scene-press scene-press--quiet" aria-label="닫기" onClick={dismissInstallHint}>
        ×
      </button>
    </div>
  );
}
