import { useId } from "react";
import { Link } from "react-router";
import { useMemberId } from "./participant/familyContext";
import { isApiError } from "../api/errors";
import type { ParticipantGroup as GroupState, LeaderView, LeaderViewMember, ParticipantGroupMember } from "../api/participantGroup";
import { reloadQuery } from "../api/queryClient";
import { formatPublishedAt } from "./eventFormat";
import { participantLabel } from "./participantLabel";
import { HeadcountLink } from "./participant/HeadcountLink";
import { useParticipantGroupQuery } from "./participant/groupQuery";
import { beforeEvent, koreaDate, slotCounts, spanText, todayMovements, type Movement } from "./participant/groupStatusView";
import { participantPath } from "./participant/participantTabs";
import { BEFORE_CHECK_IN_GROUP } from "./participant/roomText";
import "./ParticipantGroup.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";
import { plain, type Say } from "../api/eventWords";

/**
 * "내 조" from the latest publication (#303, DEC-072, DEC-083 · F3 #453), laid out after Figma P18 · group ·
 * 내 조 (667:75530) and P18 · unpublished · 내 조 (667:75584). It sits under the arrival QR so the QR stays
 * first on the day. A republish can move people, so it reloads when `updates.group` changes (#425) and
 * "새로 고침" reloads on demand.
 *
 * - A member sees the roster (또래 이름, 성별, 조장·나 marks) while `rosterVisible`; otherwise only the group
 *   and leader names. The rows are plain text: members never open each other (DEC-083 §1).
 * - A leader sees 조원 현황 instead: 미도착 first so it fits one phone screen (nobody is 미도착 before the
 *   event's first day), then 오늘 오는·가는 사람,
 *   every member (each opens the member detail), and 끼니별 인원 counted on the phone from `leaderView`.
 *   While this tab is on screen the read repeats every 60 s.
 *
 * The value lives only in the query cache and is never written to web storage. Wording is a draft.
 */
export function ParticipantGroup({
  eventId,
  name,
  serverOffsetMs = 0,
}: {
  eventId: string;
  name: string;
  /** `serverTime` − phone time from the poll (§6), so "오늘" follows the server clock. */
  serverOffsetMs?: number;
}) {
  const t = useSay();
  const query = useParticipantGroupQuery(eventId, { leaderRefresh: true });
  // DEC-130: one per child in a family, so the heading id must stay unique.
  const titleId = `participant-group-title${useId()}`;
  // "오늘" is the Korea date when this answer arrived; the 60 s reread moves it past midnight.
  const now = query.dataUpdatedAt + serverOffsetMs;

  const refresh = (
    <RetryButton loading={query.isFetching} onClick={() => reloadQuery(query)}>
      새로 고침
    </RetryButton>
  );

  let body;
  if (query.isPending) {
    body = <p className="participant-gate__body">{t`내 조를 불러오는 중이에요.`}</p>;
  } else if (query.isError && !query.data) {
    body = <p className="participant-gate__body">{sentenceLines(errorText(query.error, t))}</p>;
  } else {
    body = <GroupBody eventId={eventId} data={query.data!} name={name} now={now} />;
  }

  return (
    <section className="participant-group" aria-labelledby={titleId}>
      <h2 id={titleId} className="participant-group__heading">
        {t`내 조`}
      </h2>
      {body}
      {query.isError && query.data ? (
        <p className="participant-gate__error">{sentenceLines(t`최신 조를 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.`)}</p>
      ) : null}
      {refresh}
    </section>
  );
}

function GroupBody({ eventId, data, name, now }: { eventId: string; data: GroupState; name: string; now: number }) {
  const t = useSay();
  // Someone on the waiting list still has the tab (#1425), so it says why there is no group yet.
  if (data.status === "NOT_ELIGIBLE") {
    return <Notice title={t`신청 접수를 마친 참가자에게만 조를 보여 드려요`} />;
  }
  if (data.status === "BEFORE_CHECK_IN") {
    return <Notice title={t(BEFORE_CHECK_IN_GROUP)} />;
  }
  if (data.status === "NOT_PUBLISHED") {
    return (
      <Notice title={t`조 편성을 아직 공개하지 않았어요`} body="공개되면 이 화면에서 확인할 수 있어요." />
    );
  }
  if (data.status === "UNASSIGNED" || !data.group) {
    return (
      <>
        <Notice title={t`아직 조가 정해지지 않았어요`} body={t`조가 정해지면 이 화면에서 확인할 수 있어요.`} />
        <UpdatedAt at={data.publishedAt} />
      </>
    );
  }
  const leaders = data.group.leaders.map((item) => item.name).filter((item) => item.trim().length > 0);
  const deputies = data.group.deputies.map((item) => item.name).filter((item) => item.trim().length > 0);
  return (
    <>
      <div className={`participant-group__summary${data.leaderView ? " participant-group__summary--compact" : ""}`}>
        {name ? <p className="participant-group__owner">{name}{t`님의 조`}</p> : null}
        <p className="participant-group__name">{data.group.name}</p>
        <p className="participant-group__leaders">
          {leaders.length > 0 ? (
            <>
              {t`조장`}<span className="participant-group__gap" aria-hidden="true" />
              {leaders.join(", ")}
            </>
          ) : (
            t`조장은 아직 정해지지 않았어요`
          )}
        </p>
        {deputies.length > 0 ? (
          <p className="participant-group__leaders">
            {t`부조장`}<span className="participant-group__gap" aria-hidden="true" />
            {deputies.join(", ")}
          </p>
        ) : null}
      </div>
      {data.leaderView?.headcount ? (
        <HeadcountLink to={participantPath(eventId, "group", "headcount")} count={data.leaderView.headcount} name={data.group.name} />
      ) : null}
      {data.leaderView ? (
        <LeaderStatus eventId={eventId} view={data.leaderView} today={koreaDate(now)} />
      ) : data.rosterVisible && data.members ? (
        <Roster members={data.members} />
      ) : null}
      <UpdatedAt at={data.publishedAt} />
    </>
  );
}

/** The 성별 dot of 조 편성 (남 파랑, 여 분홍) before the name; the word stays for screen readers. */
function MemberName({ member }: { member: Pick<ParticipantGroupMember, "name" | "cohort" | "gender"> }) {
  const tone = member.gender?.startsWith("남") ? "male" : member.gender?.startsWith("여") ? "female" : "none";
  return (
    <span className={`participant-group__member-name participant-group__member-name--${tone}`}>
      {participantLabel(member)}
      {member.gender ? <span className="participant-group__visually-hidden"> ({member.gender})</span> : null}
    </span>
  );
}

/** Members' roster (DEC-083 §1): nothing to press. No dot when the server has no 성별. */
function Roster({ members }: { members: ParticipantGroupMember[] }) {
  const t = useSay();
  return (
    <div className="participant-group__roster">
      <h3 className="participant-group__roster-title">{t`우리 조`} {members.length}명</h3>
      <ul className="participant-group__members" aria-label={t`우리 조 조원`}>
        {members.map((member, index) => (
          <li key={`${index}-${member.name}`} className="participant-group__member">
            <MemberName member={member} />
            <Marks leader={member.leader} deputy={member.deputy} me={member.me} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Right after the name, so the 성별 and 도착 columns keep the same place in every row. */
function Marks({ leader, deputy = false, me }: { leader: boolean; deputy?: boolean; me: boolean }) {
  const t = useSay();
  if (!leader && !deputy && !me) return null;
  return (
    <span className="participant-group__marks">
      {leader ? <span className="participant-group__badge">{t`조장`}</span> : null}
      {deputy ? <span className="participant-group__badge">{t`부조장`}</span> : null}
      {me ? <span className="participant-group__badge participant-group__badge--me">나</span> : null}
    </span>
  );
}

/** The leader's second line under a name: 참석 기간 or 방, whole rather than cut, and 최근 수정. */
function MemberNote({ text, revised = false }: { text: string | null; revised?: boolean }) {
  if (!text && !revised) return null;
  return (
    <span className="participant-group__member-notes">
      {text ? <span className="participant-group__member-note">{text}</span> : null}
      {revised ? <span className="participant-group__badge participant-group__badge--revised">최근 수정</span> : null}
    </span>
  );
}

/** 조원 현황 (F3): the leader's own member list with arrival, today's comings and goings, and per-slot counts. */
function LeaderStatus({ eventId, view, today }: { eventId: string; view: LeaderView; today: string }) {
  const t = useSay();
  const absent = view.members.filter((member) => !member.checkIn.checkedIn);
  const movements = todayMovements(view, today);
  const counts = slotCounts(view);
  const early = beforeEvent(view, today);
  const memberId = useMemberId();
  const href = (member: LeaderViewMember) =>
    participantPath(eventId, "group", "members", member.participantId) + (memberId ? `?for=${encodeURIComponent(memberId)}` : "");
  // The 조장 or the 부조장 reading this (#1303).
  const isMe = (member: LeaderViewMember) => member.me;

  return (
    <section className="participant-group__status" aria-labelledby="participant-group-status-title">
      <div className="participant-group__status-head">
        <h3 id="participant-group-status-title" className="participant-group__roster-title">
          {t`조원 현황`}
        </h3>
        {early ? null : (
          <p className="participant-group__arrival" aria-label={`도착 ${view.checkedInCount}명, 전체 ${view.activeCount}명`}>
            도착 <strong>{view.checkedInCount}</strong> / {view.activeCount}명
          </p>
        )}
      </div>

      {early ? null : (
        <div className="participant-group__block">
          <h4 className="participant-group__block-title">미도착 {absent.length}명</h4>
          {absent.length === 0 ? (
            <p className="participant-group__muted">모두 도착했어요.</p>
          ) : (
            <ul className="participant-group__members" aria-label={t`미도착 조원`}>
              {absent.map((member) => (
                <li key={member.participantId} className="participant-group__member participant-group__member--link">
                  <Link className="participant-group__member-link" to={href(member)}>
                    <span className="participant-group__member-body">
                      <span className="participant-group__member-line">
                        <MemberName member={member} />
                        <Marks leader={member.leader} deputy={member.deputy} me={isMe(member)} />
                      </span>
                      <MemberNote text={spanText(member.attendance, view.slots)} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {movements.inEvent ? (
        <div className="participant-group__block">
          <h4 className="participant-group__block-title">오늘 ({movements.dayLabel})</h4>
          <MovementList title="오는 사람" items={movements.coming} suffix="부터" />
          <MovementList title="가는 사람" items={movements.going} suffix="까지" showLeft />
          {movements.unknown.length > 0 ? (
            <p className="participant-group__muted">{t`참석 칸을 모르는 조원`} {movements.unknown.length}명은 세지 않았어요.</p>
          ) : null}
        </div>
      ) : null}

      <div className="participant-group__block">
        <h4 className="participant-group__block-title">{t`조원`} {view.members.length}명</h4>
        <ul className="participant-group__members" aria-label={t`우리 조 조원`}>
          {view.members.map((member) => (
            <li key={member.participantId} className="participant-group__member participant-group__member--link">
              <Link className="participant-group__member-link" to={href(member)}>
                <span className="participant-group__member-body">
                  <span className="participant-group__member-line">
                    <MemberName member={member} />
                    <Marks leader={member.leader} deputy={member.deputy} me={isMe(member)} />
                    {early ? null : (
                      <span
                        className={`participant-group__arrived${
                          member.checkIn.departedAt
                            ? " participant-group__arrived--departed"
                            : member.checkIn.checkedIn
                              ? ""
                              : " participant-group__arrived--absent"
                        }`}
                      >
                        {member.checkIn.departedAt
                          ? timeText("귀가", member.checkIn.departedAt)
                          : member.checkIn.checkedIn
                            ? arrivedText(member.checkIn.checkedInAt)
                            : "미도착"}
                      </span>
                    )}
                  </span>
                  <MemberNote
                    text={[early ? spanText(member.attendance, view.slots) : null, member.room ? `방 ${member.room.name}` : null].filter(Boolean).join(" · ") || null}
                    revised={member.applicationRevisedAt !== null}
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {counts.days.length > 0 ? (
        <div className="participant-group__block">
          <h4 className="participant-group__block-title">식사별 인원 (신청 기준)</h4>
          <dl className="participant-group__slots" aria-label={t`식사별 조 인원`}>
            {counts.days.map((day) => (
              <div key={day.day} className="participant-group__slot-day">
                <dt>{day.dayLabel}</dt>
                <dd>{day.slots.map(({ slot, count }) => `${slot.label}\u00a0${count}`).join(" · ")}</dd>
              </div>
            ))}
          </dl>
          {counts.unknown > 0 ? (
            <p className="participant-group__muted">{t`참석 칸을 모르는 조원`} {counts.unknown}명은 세지 않았어요.</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function MovementList({
  title,
  items,
  suffix,
  showLeft = false,
}: {
  title: string;
  items: Movement[];
  suffix: string;
  /** 가는 사람 only (#964): "· 귀가" once the desk recorded the member leaving. */
  showLeft?: boolean;
}) {
  return (
    <div className="participant-group__movement">
      <p className="participant-group__movement-title">
        {title} {items.length}명
      </p>
      {items.length > 0 ? (
        <ul className="participant-group__movement-list" aria-label={`오늘 ${title}`}>
          {items.map(({ member, slot }) => (
            <li key={member.participantId}>
              {participantLabel(member)} · {slot.label}
              {suffix}
              {showLeft && member.checkIn.departedAt ? " · 귀가" : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function arrivedText(at: string | null): string {
  return timeText("도착", at);
}

/** "도착 10:42" or "귀가 13:05" (#964): the word and the time of day only. */
function timeText(word: string, at: string | null): string {
  const text = at ? formatPublishedAt(at) : "";
  return text ? `${word} ${text.split(" ").at(-1)}` : word;
}

function Notice({ title, body }: { title: string; body?: string }) {
  return (
    <div className="participant-group__notice">
      <p className="participant-group__notice-title">{title}</p>
      {body ? <p className="participant-group__notice-body">{body}</p> : null}
    </div>
  );
}

function UpdatedAt({ at }: { at: string | null }) {
  const text = at ? formatPublishedAt(at) : "";
  return text ? <p className="participant-group__updated">{text} 기준</p> : null;
}

function errorText(error: unknown, t: Say = plain): string {
  if (isApiError(error, "AUTHENTICATION_REQUIRED")) return "행사 주소로 다시 들어와 주세요.";
  return t`내 조를 불러오지 못했어요.`;
}
