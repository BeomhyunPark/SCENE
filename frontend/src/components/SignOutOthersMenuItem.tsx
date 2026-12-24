import { useMutation } from "@tanstack/react-query";
import { signOutOtherDevices } from "../api/session";

/**
 * 다른 기기 모두 로그아웃 (DEC-161): for when a 새 기기 로그인 alert was not the operator. Every other
 * browser is signed out at once; this one stays. The row says how it went and the menu stays open.
 */
export function SignOutOthersMenuItem() {
  const signingOut = useMutation({ mutationFn: signOutOtherDevices, retry: false });
  const note = signingOut.isSuccess ? "끝났어요" : signingOut.isError ? "하지 못했어요" : null;
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-busy={signingOut.isPending || undefined}
      className="operator-account__item scene-press scene-press--row scene-press--inset"
      disabled={signingOut.isPending || signingOut.isSuccess}
      onClick={() => signingOut.mutate()}
    >
      <span className="operator-account__item-text">
        <span className="operator-account__item-name">다른 기기 모두 로그아웃</span>
        {note ? <span className="operator-account__item-note">{note}</span> : null}
      </span>
    </button>
  );
}
