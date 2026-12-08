import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { logout } from "../api/session";
import { listMySpaces } from "../api/spaces";
import { clearInvitationToken } from "../invitationToken";
import pattern from "../assets/p01-04-hex-pattern.png";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { PublicHeader } from "./PublicHeader";
import "./PublicJoinPending.css";

/**
 * Shown where organization search would be until join requests reach the server (#356). Someone
 * with no organization may register one instead (DEC-097); a signed-out visitor is sent to login
 * from there. An account that already belongs to an organization does not see that way.
 */
export function PublicInviteOnly() {
  const spaces = useQuery({ queryKey: queryKeys.spaces, queryFn: listMySpaces });
  const member = (spaces.data?.items.length ?? 0) > 0;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  /** Same exit as the operator menu's 로그아웃: drop the cached account and stored invitation, go to login. */
  function leave() {
    queryClient.clear();
    clearInvitationToken();
    navigate("/login", { replace: true });
  }
  const signingOut = useMutation({
    mutationFn: logout,
    retry: false,
    onSuccess: leave,
    // The session is already gone: same outcome as a sign-out.
    onError: (error) => {
      if (isApiError(error) && error.status === 401) leave();
    },
  });

  return (
    <>
      <PublicHeader login={false} />
      <main className="public-pending">
        <div className="public-pending__pattern" aria-hidden="true">
          <img className="public-pending__hex public-pending__hex--1" src={pattern} alt="" />
          <img className="public-pending__hex public-pending__hex--2" src={pattern} alt="" />
          <img className="public-pending__hex public-pending__hex--3" src={pattern} alt="" />
          <img className="public-pending__hex public-pending__hex--4" src={pattern} alt="" />
        </div>
        <section className="public-pending__card">
          <p className="public-pending__eyebrow">조직 들어가기</p>
          <div className="public-pending__banner">
            <h1 className="public-pending__title">초대 링크로 들어와 주세요</h1>
            <p className="public-pending__copy">
              {
                "조직 검색과 가입 요청은 아직 준비 중이에요.\n운영진에게 초대 링크를 받아 그 링크에서 Google로 로그인해 주세요.\n행사 참가자라면 운영진이 보낸 행사 주소로 들어와 주세요."
              }
            </p>
          </div>
          {signingOut.isError && !(isApiError(signingOut.error) && signingOut.error.status === 401) ? (
            <p role="alert">로그아웃하지 못했어요. 다시 시도해 주세요.</p>
          ) : null}
          <div className="public-pending__footer public-pending__footer--end">
            {member || spaces.isPending ? null : (
              <ButtonLink variant="secondary" size={40} to="/register-organization">
                새 교회·단체 등록
              </ButtonLink>
            )}
            {spaces.isPending ? null : member ? (
              <ButtonLink variant="primary" size={40} to="/events">
                행사 화면으로
              </ButtonLink>
            ) : (
              <Button type="button" variant="primary" size={40} disabled={signingOut.isPending} onClick={() => signingOut.mutate()}>
                로그아웃
              </Button>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
