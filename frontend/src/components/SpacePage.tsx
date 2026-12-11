import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";
import type { SpaceRole } from "../api/spaces";
import { reloadQuery } from "../api/queryClient";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { OperatorShell } from "./OperatorShell";
import { OperatorStatus } from "./RequireOperator";
import "./MenuPending.css";
import "./SpaceSettings.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";

export type CurrentSpace = { spaceId: string; spaceName: string; role: SpaceRole };

/**
 * The tabs of the 조직 menu (#625, Figma P14 638:35588): its information and settings, then its members,
 * then 플랜·결제 (#889, Figma 2503:86255) for the OWNER only.
 */
const tabs = [
  { label: "정보", to: "/organization" },
  { label: "멤버", to: "/organization/members" },
  { label: "플랜·결제", to: "/organization/plan", ownerOnly: true },
];

/**
 * Organization page frame of the 조직 menu (#376, #625): waits for the current space, offers 다시 시도,
 * says so when the account has no organization yet, and shows the 정보 · 멤버 tabs.
 */
export function SpacePage({ children }: { children: (space: CurrentSpace) => ReactNode }) {
  const title = "조직";
  const spaces = useCurrentSpace();

  if (spaces.isPending) {
    return <OperatorStatus title={title} busy message="불러오는 중이에요." />;
  }
  if (spaces.isError) {
    return (
      <OperatorStatus
        title={title}
        message="불러오지 못했어요."
        action={
          <RetryButton onClick={() => reloadQuery(spaces)}>
            다시 시도
          </RetryButton>
        }
      />
    );
  }
  if (!spaces.space) {
    // An event-only collaborator, or someone who left, has no organization page (#387). Their
    // events stay on the event list under 협력 중인 행사.
    return (
      <OperatorShell title={title} framed>
        <div className="space-settings">
          <section className="space-settings__card">
            <h2 className="space-settings__title">들어간 조직이 없어요</h2>
            <p className="space-settings__body">
              {sentenceLines(`${title} 화면은 조직 멤버만 써요. 운영자로 함께하는 행사는 행사 목록의 협력 중인 행사에서 열 수 있어요.`)}
            </p>
            <Link className="menu-pending__link scene-press scene-press--text" to="/events">
              행사 목록으로
            </Link>
          </section>
        </div>
      </OperatorShell>
    );
  }
  const { spaceId, name, role } = spaces.space;
  return (
    <OperatorShell title={title} spaceName={name} framed>
      <div className="space-settings">
        <nav className="space-settings__tabs" aria-label="조직">
          {tabs.filter((tab) => !tab.ownerOnly || role === "OWNER").map((tab) => (
            <NavLink key={tab.to} className="space-settings__tab" to={tab.to} end>
              {tab.label}
            </NavLink>
          ))}
        </nav>
        {children({ spaceId, spaceName: name, role })}
      </div>
    </OperatorShell>
  );
}
