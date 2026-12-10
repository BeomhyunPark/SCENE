import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../api/errors";
import { logout } from "../api/session";
import { clearInvitationToken } from "../invitationToken";

/**
 * What an account without an organization reads, on the invitation notice (/find-organization) and
 * on the empty event list (/events). One place, so both screens say the same thing.
 */
export const INVITE_ONLY_LINES = [
  "조직 검색과 가입 요청은 아직 준비 중이에요.",
  "운영진에게 초대 링크를 받아 그 링크에서 Google로 로그인해 주세요.",
  "행사 참가자라면 운영진이 보낸 행사 주소로 들어와 주세요.",
] as const;

/** Same exit as the operator menu's 로그아웃: drop the cached account and stored invitation, go to login. */
export function useInviteOnlySignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  function leave() {
    queryClient.clear();
    clearInvitationToken();
    navigate("/login", { replace: true });
  }
  return useMutation({
    mutationFn: logout,
    retry: false,
    onSuccess: leave,
    // The session is already gone: same outcome as a sign-out.
    onError: (error) => {
      if (isApiError(error) && error.status === 401) leave();
    },
  });
}

/** A failed sign-out other than an already-gone session. */
export function signOutFailed(signingOut: { isError: boolean; error: unknown }): boolean {
  return signingOut.isError && !(isApiError(signingOut.error) && signingOut.error.status === 401);
}
