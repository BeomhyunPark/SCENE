package app.scene.event.participant;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.UUID;

/**
 * An event a Kakao account applied to, found without the event's address (#1240): the event and the
 * person a session opens for (the oldest of the account, DEC-130).
 */
public record KakaoEvent(
    UUID eventId,
    UUID spaceId,
    String name,
    LocalDate startDate,
    LocalDate endDate,
    UUID participantId) {

  /** By start date, events without one last, then by name. */
  public static final Comparator<KakaoEvent> SOONEST_FIRST =
      Comparator.comparing(
              KakaoEvent::startDate, Comparator.nullsLast(Comparator.<LocalDate>naturalOrder()))
          .thenComparing(KakaoEvent::name);
}
