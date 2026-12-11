import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";
import { listMySpaces } from "../api/spaces";
import pattern from "../assets/p01-04-hex-pattern.png";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { INVITE_ONLY_LINES, signOutFailed, useInviteOnlySignOut } from "./inviteOnly";
import { PublicHeader } from "./PublicHeader";
import "./PublicJoinPending.css";
import { sentenceLines } from "./sentenceLines";

/**
 * Shown where organization search would be until join requests reach the server (#356). Someone
 * with no organization may register one instead (DEC-097); a signed-out visitor is sent to login
 * from there. An account that already belongs to an organization does not see that way.
 */
export function PublicInviteOnly() {
  const spaces = useQuery({ queryKey: queryKeys.spaces, queryFn: listMySpaces });
  const member = (spaces.data?.items.length ?? 0) > 0;
  const signingOut = useInviteOnlySignOut();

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
            <p className="public-pending__copy">{INVITE_ONLY_LINES.join("\n")}</p>
          </div>
          {signOutFailed(signingOut) ? (
            <p role="alert">{sentenceLines("로그아웃하지 못했어요. 다시 시도해 주세요.")}</p>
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
