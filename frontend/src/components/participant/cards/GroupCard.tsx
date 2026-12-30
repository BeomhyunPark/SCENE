import { Link } from "react-router";
import { useParticipantGroupQuery } from "../groupQuery";
import { EmptyNote, HomeCard } from "../HomeCard";
import { beforeEvent, koreaDate } from "../groupStatusView";
import { serverNow, useParticipantFeed } from "../participantFeed";
import { participantPath } from "../participantTabs";
import { BEFORE_CHECK_IN_BOTH, BEFORE_CHECK_IN_GROUP } from "../roomText";
import { useSay } from "../../eventWordsContext";

/**
 * 내 조 summary (§1): group name, leader and deputy (DEC-112) names; the whole card opens the 내 조 tab. A leader gets
 * the "조원 현황" shortcut with the 미도착 count (F3). Same query as the tab, so no second request.
 * Before the arrival check-in (DEC-110) it is one line; with rooms on, the same line covers 숙소 and
 * the room card steps aside.
 */
export function GroupCard() {
  const t = useSay();
  const { eventId, features, poll } = useParticipantFeed();
  const query = useParticipantGroupQuery(eventId);
  const to = participantPath(eventId, "group");
  const data = query.data;
  if (data?.status === "NOT_ELIGIBLE") return null;
  if (data?.status === "BEFORE_CHECK_IN") {
    const both = Boolean(features?.rooms);
    return (
      <HomeCard title={both ? t`조·숙소` : t`내 조`}>
        <EmptyNote>{t(both ? BEFORE_CHECK_IN_BOTH : BEFORE_CHECK_IN_GROUP)}</EmptyNote>
      </HomeCard>
    );
  }

  let body;
  if (!data) {
    body = <EmptyNote>{query.isError ? t`내 조를 불러오지 못했어요.` : "불러오는 중이에요."}</EmptyNote>;
  } else if (data.status === "NOT_PUBLISHED") {
    body = <EmptyNote>{t`조가 공개되면 여기에 보여요.`}</EmptyNote>;
  } else if (data.status === "UNASSIGNED" || !data.group) {
    body = <EmptyNote>{t`아직 조가 정해지지 않았어요.`}</EmptyNote>;
  } else {
    const leaders = data.group.leaders.map((item) => item.name).filter((item) => item.trim().length > 0);
    const deputies = data.group.deputies.map((item) => item.name).filter((item) => item.trim().length > 0);
    body = (
      <>
        <p className="participant-card__event">{data.group.name}</p>
        <p className="participant-card__meta">
          {leaders.length > 0 ? t`조장 ${leaders.join(", ")}` : t`조장은 아직 정해지지 않았어요`}
          {deputies.length > 0 ? t` · 부조장 ${deputies.join(", ")}` : ""}
        </p>
        {data.leaderView ? (
          <Link className="participant-card__link" to={to}>
            {t`조원 현황`}{!beforeEvent(data.leaderView, koreaDate(serverNow({ poll }, query.dataUpdatedAt))) ? ` · 미도착 ${data.leaderView.activeCount - data.leaderView.checkedInCount}명` : ""}
          </Link>
        ) : null}
      </>
    );
  }
  return (
    <HomeCard
      title={t`내 조`}
      failed={query.isError && Boolean(data)}
      action={
        <Link className="participant-card__link" to={to} aria-label={t`내 조 자세히 보기`}>
          자세히
        </Link>
      }
    >
      {body}
    </HomeCard>
  );
}
