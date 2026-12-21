import { ATTENDANCE_LABEL } from "./groupBoardView";
import type { BoardParticipant } from "../api/groups";
import { SeparationMark } from "./GroupSeparationWarnings";
import { PersonName } from "./PersonName";
import { participantLabel } from "./participantLabel";
import { useSay } from "./eventWordsContext";

/** "94 김하늘" on a tint of the GENDER answer; the gender is also in words for screen readers and the title. */
/**
 * `link`: the name opens 신청 상세 (I6 #348). A selectable 미배정 card leaves it off: there pressing the name
 * picks the person ("이름을 눌러 고른 뒤 조로 보내요").
 */
export function NamePill({
  person,
  compact = false,
  link = true,
  showNewcomer = true,
  fit = false,
}: {
  person: BoardParticipant;
  compact?: boolean;
  link?: boolean;
  /** 조 카드 줄: the name stays on one line and uncut; a name wider than the shared name column shrinks to fit. */
  fit?: boolean;
  /** 미배정 카드는 새가족 배지를 이름 칸 밖(맨 아랫줄 오른쪽)에 따로 둔다. */
  showNewcomer?: boolean;
}) {
  const tone = person.gender?.optionId === "opt_male" ? "male" : person.gender?.optionId === "opt_female" ? "female" : "none";
  const label = participantLabel(person);
  return (
    <PersonName
      label={label}
      applicationId={link ? person.applicationId : null}
      tone={tone}
      genderLabel={person.gender?.label}
      leader={person.leader}
      deputy={person.deputy}
      fit={fit}
      title={compact ? label : undefined}
    >
      {person.newcomer && showNewcomer ? (
        compact ? (
          <span className="event-groups__newcomer" title="새가족">
            새<span className="event-groups__visually-hidden">가족</span>
          </span>
        ) : (
          <span className="event-groups__newcomer">새가족</span>
        )
      ) : null}
    </PersonName>
  );
}

/** 조장 · 부조장 (DEC-112): a fixed badge, set only in 조장 정하기. Nothing for other members. */
/** `compact` (조 카드 줄): one letter, 장 or 부, so the name keeps its room; the whole word stays for screen readers and the tooltip. */
/** The role badge, then the holder-only 같은 조 피하기 mark (DEC-125), which renders nothing for anyone else. */
export function RoleBadge(props: { person: BoardParticipant; compact?: boolean }) {
  return (
    <>
      <Role {...props} />
      <SeparationMark participantId={props.person.participantId} />
    </>
  );
}

/** The word the form's 구분 uses for staff (#1303), shown where no 조장·부조장 mark is. */
export const STAFF_WORD = "교사·스태프";

function Role({ person, compact = false }: { person: BoardParticipant; compact?: boolean }) {
  const t = useSay();
  if (!person.leader && !person.deputy && !person.staff) return null;
  const word = person.leader ? t`조장` : person.deputy ? t`부조장` : STAFF_WORD;
  if (!compact) return <span className={`event-groups__role${person.leader ? " event-groups__role--leader" : ""}`}>{word}</span>;
  // 조 카드 줄: 배지 없이 이름 색(조장·부조장)으로 보인다. 말은 화면 읽기용으로만 남긴다.
  return <span className="event-groups__visually-hidden">{word}</span>;
}

/** `quiet`: 글씨는 화면 읽기용으로만 남기고 눈에는 보이지 않는다(참석은 막대 색으로 읽는다). */
export function AttendanceTag({ person, quiet = false }: { person: BoardParticipant; quiet?: boolean }) {
  const t = useSay();
  return (
    <span className={`event-groups__tag event-groups__tag--${person.attendance.toLowerCase()}${quiet ? " event-groups__visually-hidden" : ""}`}>
      {t(ATTENDANCE_LABEL[person.attendance])}
    </span>
  );
}
