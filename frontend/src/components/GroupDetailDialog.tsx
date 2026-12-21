import type { AttendanceSlot, BoardParticipant, Group } from "../api/groups";
import { ConfirmDialog } from "./ConfirmDialog";
import { AttendanceBar, SlotHeadcount, SlotHeader } from "./GroupAttendance";
import { attendanceCounts, genderSummary } from "./groupBoardView";
import { AttendanceTag, NamePill, RoleBadge } from "./GroupPerson";
import { SeparationGroupChip } from "./GroupSeparationWarnings";
import { useSay } from "./eventWordsContext";

/**
 * 조 크게 보기: 카드가 좁아 잘리는 이름·소속과 날짜별 참석 막대, 시간대별 인원을 한 창에 넓게 보여 준다.
 * 보기만 한다. 옮기기는 편성판, 조장·부조장은 조장 정하기에서 한다.
 */
export function GroupDetailDialog({
  group,
  slots,
  members,
  genderOrder,
  onClose,
}: {
  group: Group;
  slots: AttendanceSlot[] | null;
  members: BoardParticipant[];
  genderOrder: { value: string; label: string; count: number }[];
  onClose: () => void;
}) {
  const t = useSay();
  const gender = genderSummary(members, genderOrder);
  const attendance = attendanceCounts(members, t);
  return (
    <ConfirmDialog title={group.name} dismiss="닫기" onClose={onClose} scroll portrait>
      <div className="event-groups__detail">
        <SeparationGroupChip groupId={group.groupId} />
        <p className="event-groups__card-gender">{[`${members.length}명`, gender].filter(Boolean).join(" · ")}</p>
        {attendance.length > 0 ? (
          <div className="event-groups__card-pills">
            {attendance.map((item) => (
              <span key={item.value} className={`event-groups__pill event-groups__pill--${item.value.toLowerCase()}`}>
                {item.label} {item.count}
              </span>
            ))}
          </div>
        ) : null}
        {members.length === 0 ? (
          <p className="event-groups__card-empty">{t`아직 조원이 없어요.`}</p>
        ) : (
          <div className="event-groups__detail-table">
            <SlotHeader slots={slots} />
            <ul className="event-groups__members" aria-label={t`${group.name} 조원`}>
              {members.map((person) => {
                const meta = [person.gender?.label, person.cohort, person.middleGroup, person.cell].filter(Boolean);
                return (
                  <li key={person.participantId} className={`event-groups__member${person.leader ? " event-groups__member--leader" : ""}`}>
                    <span className="event-groups__member-lead event-groups__detail-lead">
                      {/* 배지 칸은 조장·부조장이 아니어도 비워 둔다: 모든 이름이 같은 세로줄에서 시작한다. */}
                      <span className="event-groups__detail-heart">
                        <RoleBadge person={person} />
                      </span>
                      <span className="event-groups__detail-name">
                        <NamePill person={person} compact />
                        {meta.length > 0 ? <span className="event-groups__meta">{meta.join(" · ")}</span> : null}
                      </span>
                    </span>
                    {slots && slots.length > 0 ? <AttendanceBar slots={slots} person={person} /> : <AttendanceTag person={person} />}
                  </li>
                );
              })}
            </ul>
            <SlotHeadcount slots={slots} members={members} />
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}
