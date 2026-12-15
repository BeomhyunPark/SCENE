import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { getParticipantPeople, switchParticipant } from "../../api/participant";
import { queryKeys } from "../../api/queryKeys";
import { Button } from "../Button";
import { ParticipantFrame } from "../ParticipantFrame";
import { RetryButton } from "../RetryButton";
import { reloadQuery } from "../../api/queryClient";

/**
 * "누구로 볼까요?" (DEC-130): one Kakao account applied for several people (a guardian and children).
 * Opened by the Kakao return (`?choose=1`) and by "다른 사람으로 보기". Names come from the signed-in
 * session only. With one person there is nothing to choose and the screen closes at once.
 */
export function PeopleChooser({
  eventId,
  currentId,
  onChosen,
}: {
  eventId: string;
  currentId: string;
  /** `switched` is true when the session now belongs to another person. */
  onChosen: (switched: boolean) => void;
}) {
  const people = useQuery({
    queryKey: queryKeys.participantPeople(eventId),
    queryFn: ({ signal }) => getParticipantPeople(signal),
    retry: false,
    // A person added since (another submit on this phone) must be on the list.
    refetchOnMount: "always",
  });
  const choose = useMutation({
    mutationFn: switchParticipant,
    onSuccess: () => onChosen(true),
  });
  const list = people.data?.people ?? null;
  const single = list !== null && list.length <= 1;
  useEffect(() => {
    if (single) onChosen(false);
  }, [single, onChosen]);

  if (people.isError) {
    return (
      <ParticipantFrame title="불러오지 못했어요">
        <RetryButton onClick={() => reloadQuery(people)}>다시 시도</RetryButton>
      </ParticipantFrame>
    );
  }
  if (!list || single) {
    return (
      <ParticipantFrame title="누구로 볼까요?">
        <p className="participant-gate__body">불러오는 중이에요.</p>
      </ParticipantFrame>
    );
  }
  return (
    <ParticipantFrame title="누구로 볼까요?">
      <div className="participant-gate__choices participant-gate__choices--people">
        {list.map((person) => (
          <Button
            key={person.participantId}
            type="button"
            variant={person.participantId === currentId ? "primary" : "secondary"}
            size={40}
            block
            aria-current={person.participantId === currentId ? "true" : undefined}
            loading={choose.isPending && choose.variables === person.participantId}
            disabled={choose.isPending}
            onClick={() => (person.participantId === currentId ? onChosen(false) : choose.mutate(person.participantId))}
          >
            {person.name}
          </Button>
        ))}
      </div>
      {choose.isError ? (
        <p className="participant-gate__error" role="alert">
          잠시 후 다시 시도해 주세요.
        </p>
      ) : null}
    </ParticipantFrame>
  );
}
