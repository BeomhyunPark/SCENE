import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router";
import { isApiError } from "../../api/errors";
import { queryKeys } from "../../api/queryKeys";
import { getParticipantChoices, pickChoice } from "../../api/scheduleChoices";
import { BackLink } from "../BackLink";
import { Button } from "../Button";
import { sentenceLines } from "../sentenceLines";
import { SeatGate } from "./cards/SeatCard";
import { EachMember } from "./family";
import { useFamily, useMemberId, withMember } from "./familyContext";
import { EmptyNote } from "./HomeCard";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";
import { useParticipantScheduleQuery } from "./scheduleQuery";
import { timeRange } from "./scheduleView";
import { useSessionGuard } from "./sessionGuard";
import "./ChoiceScreen.css";

/**
 * 선택 특강 고르기 (DEC-189): `/participate/{eventId}/schedule/{itemId}`, from the 일정 tab, the home card or the
 * notification. One person goes back to 일정 once it is saved; a family picks for each child here.
 */
export function ChoiceScreen() {
  const { itemId = "" } = useParams();
  const { eventId } = useParticipantFeed();
  const navigate = useNavigate();
  const family = useFamily();
  const schedule = useParticipantScheduleQuery(eventId);
  const item = schedule.data?.items.find((entry) => entry.itemId === itemId);
  const back = participantPath(eventId, "schedule");
  const day = schedule.data?.days.find((entry) => entry.day === item?.day)?.dayLabel;
  return (
    <section className="participant-tab" aria-labelledby="participant-choice-title">
      <div className="participant-tab__head">
        <BackLink className="participant-tab__back" label="일정" to={back} />
        <h1 id="participant-choice-title" className="participant-tab__title">
          {item?.title ?? "선택 특강"}
        </h1>
      </div>
      {item ? <p className="participant-choice__when">{[day, timeRange(item)].filter(Boolean).join(" ")}</p> : null}
      <EachMember>
        <SeatGate>
          <Pick key={itemId} eventId={eventId} itemId={itemId} onPicked={() => (family.length > 0 ? undefined : navigate(back))} />
        </SeatGate>
      </EachMember>
    </section>
  );
}

function Pick({ eventId, itemId, onPicked }: { eventId: string; itemId: string; onPicked: () => void }) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  const group = useId();
  const key = withMember(queryKeys.participantChoices(eventId, itemId), memberId);
  // The seats left move with everyone's picks, so they are read again each time the screen opens.
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => getParticipantChoices(itemId, signal, memberId) });
  const [chosen, setChosen] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (choiceId: string) => pickChoice(itemId, choiceId, memberId),
    onSuccess: async (next) => {
      queryClient.setQueryData(key, next);
      setChosen(null);
      await queryClient.invalidateQueries({ queryKey: withMember(queryKeys.participantSchedule(eventId), memberId), exact: true });
      onPicked();
    },
    onError: () => {
      setChosen(null);
      void queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
  });
  useSessionGuard(query.error ?? save.error);
  const data = query.data;
  if (!data) {
    const gone = isApiError(query.error, "RESOURCE_NOT_FOUND");
    return <EmptyNote>{gone ? "이 일정을 찾을 수 없어요." : query.isError ? "불러오지 못했어요." : "불러오는 중이에요."}</EmptyNote>;
  }
  const selected = chosen ?? data.pickedId;
  return (
    <>
      {save.isError && data.open ? (
        <p className="participant-gate__error" role="alert">
          {sentenceLines(failureText(save.error))}
        </p>
      ) : null}
      {data.open ? null : <EmptyNote>신청을 마감했어요.</EmptyNote>}
      <div className="participant-choice__list" role="radiogroup" aria-labelledby="participant-choice-title">
        {data.choices.map((choice) => {
          const mine = choice.choiceId === data.pickedId;
          const full = choice.left === 0 && !mine;
          const sub = [choice.speaker, choice.place].filter(Boolean).join(" · ");
          return (
            <label key={choice.choiceId} className={`participant-choice${selected === choice.choiceId ? " participant-choice--on" : ""}${full ? " participant-choice--full" : ""}`}>
              <input type="radio" name={group} checked={selected === choice.choiceId} disabled={full || !data.open || save.isPending} onChange={() => setChosen(choice.choiceId)} />
              <span className="participant-choice__copy">
                <span className="participant-choice__title">{choice.title}</span>
                {sub ? <span className="participant-choice__sub">{sub}</span> : null}
              </span>
              <span className="participant-choice__left">{mine ? "신청함" : full ? "마감" : `${choice.left}자리 남음`}</span>
            </label>
          );
        })}
      </div>
      {data.open ? (
        <Button type="button" variant="primary" size={48} className="participant-choice__save" disabled={!selected || selected === data.pickedId} loading={save.isPending} onClick={() => selected && save.mutate(selected)}>
          {data.pickedId ? "바꾸기" : "신청하기"}
        </Button>
      ) : null}
    </>
  );
}

function failureText(error: unknown): string {
  if (isApiError(error, "CHOICE_FULL")) return "방금 자리가 찼어요. 다른 특강을 골라 주세요.";
  if (isApiError(error, "CHOICE_CLOSED")) return "신청을 마감했어요.";
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return "특강이 바뀌었어요. 다시 골라 주세요.";
  return "신청하지 못했어요. 다시 눌러 주세요.";
}
