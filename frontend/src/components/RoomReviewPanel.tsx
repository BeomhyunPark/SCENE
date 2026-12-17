import type { RoomBoard, RoomParticipant } from "../api/rooms";
import { Button } from "./Button";
import { participantLabel } from "./participantLabel";
import { REVIEW_LABEL, nightsText, roomName } from "./roomBoardView";
import { sentenceLines } from "./sentenceLines";

export function ReviewPanel({
  board,
  reviews,
  editable,
  busy,
  onConfirm,
  onTakeOut,
}: {
  board: RoomBoard;
  reviews: RoomParticipant[];
  editable: boolean;
  busy: boolean;
  onConfirm: (ids: string[], label: string) => void;
  onTakeOut: (person: RoomParticipant) => void;
}) {
  return (
    <section className="event-rooms__review" aria-labelledby="rooms-review-title">
      <div className="event-rooms__review-head">
        <h2 id="rooms-review-title" className="event-rooms__review-title">
          ⚑ 다시 볼 것 {reviews.length}명
        </h2>
        {editable && reviews.length > 1 ? (
          <Button
            type="button"
            variant="secondary"
            size={32}
            disabled={busy}
            onClick={() => onConfirm(reviews.map((person) => person.participantId), `${reviews.length}명을 모두`)}
          >
            모두 확인
          </Button>
        ) : null}
      </div>
      <p className="event-groups__muted">
        {sentenceLines("방에 넣은 뒤 신청을 고친 사람이에요. 방은 자동으로 바꾸지 않아요. 그대로 두려면 '확인'을 누르고, 숙박을 뺀 사람은 미배정으로 빼 주세요.")}
      </p>
      <ul className="event-rooms__review-list" aria-label="다시 볼 사람">
        {reviews.map((person) => {
          const label = participantLabel(person);
          return (
            <li key={person.participantId} className="event-rooms__review-row">
              <span className="event-rooms__review-text">
                <strong>{label}</strong>
                <span className="event-groups__meta">{roomName(board.rooms, person.roomId)} · 지금 {nightsText(person)}</span>
                <span className="event-rooms__review-reasons">{person.review!.reasons.map((reason) => REVIEW_LABEL[reason]).join(" · ")}</span>
              </span>
              {editable ? (
                <span className="event-rooms__review-actions">
                  {person.lodging === "NOT_LODGING" ? (
                    <Button type="button" variant="secondary" size={32} disabled={busy} aria-label={`${label} 미배정으로 빼기`} onClick={() => onTakeOut(person)}>
                      미배정으로 빼기
                    </Button>
                  ) : null}
                  <Button type="button" variant="tertiary" size={32} disabled={busy} aria-label={`${label} 확인`} onClick={() => onConfirm([person.participantId], label)}>
                    확인
                  </Button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
