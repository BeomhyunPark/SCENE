package app.scene.event.lifecycle;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/**
 * Event detail columns. Period, place, and type stay off {@link EventLocation} so access checks do
 * not take them. The space name is the event's organization name (#387). {@code timeZone} is the
 * event's IANA zone (DEC-131). {@code checkInDaily} is 날마다 도착·귀가 (#1305). The three words are the
 * stored columns, NULL for 또래·집회·조 (#1302). {@code privacyRetentionMonths} is how long after the
 * last day participants are kept (#1395).
 */
public record EventProfile(
    UUID eventId,
    String name,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate startDate,
    LocalDate endDate,
    String place,
    String eventType,
    UUID spaceId,
    String spaceName,
    String timeZone,
    boolean checkInDaily,
    String cohortWord,
    String meetingWord,
    String groupWord,
    String eventDates,
    int privacyRetentionMonths) {

  /** The event days (#1324). */
  public EventDays days() {
    return EventDays.of(startDate, endDate, eventDates);
  }

  public ZoneId zone() {
    return EventZone.of(timeZone);
  }

  public EventWords words() {
    return EventWords.of(cohortWord, meetingWord, groupWord);
  }
}
