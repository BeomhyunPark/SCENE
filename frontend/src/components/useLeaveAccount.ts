import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { startGoogleSignIn } from "../api/googleSignIn";
import { clearInvitationToken } from "../invitationToken";

/** Drops every cached answer of this account and leaves; `switching` (다른 계정으로 로그인) goes on to Google's chooser. */
export function useLeaveAccount(): (switching: boolean) => void {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return (switching) => {
    queryClient.clear();
    // DEC-060: a sign-out other than 계정 바꾸기 drops a stored invitation token (#387).
    if (!switching) clearInvitationToken();
    if (switching && !import.meta.env.DEV) startGoogleSignIn(null);
    else void navigate("/login", { replace: true });
  };
}
