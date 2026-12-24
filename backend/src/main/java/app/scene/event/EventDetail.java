package app.scene.event;

import app.scene.event.lifecycle.EventWords;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Event read and name-patch body. Contact stays off. Absent period, place, and type are null. The
 * space id and name tell an event-only collaborator which organization runs it (#387). {@code
 * features} are the keys of the features that are on (DEC-120, #1003). {@code timeZone} is the
 * event's IANA zone, {@code Asia/Seoul} unless the operator chose another (DEC-131, #1227). {@code
 * myTeamId} is the reader's team (#1273) on the read route, null for the 준비팀 and on every other
 * body; {@code myUnassigned} is true there for a STAFF the OWNER has not placed yet (미배정). {@code
 * checkInDaily} is 날마다 도착·귀가 (#1305). {@code dates} lists every event date of an event on days
 * apart (1월 9·10일과 17일, #1324), and is null for one on every day from start to end. {@code words}
 * are the event's 또래·집회·조 words (#1302, DEC-142). {@code privacyRetentionMonths} is how long after
 * the last day participants are kept (#1395, DEC-153), shown on the form's consent.
 */
public record EventDetail(
    UUID eventId,
    String name,
    String lifecycleStatus,
    int lifecycleVersion,
    LocalDate startDate,
    LocalDate endDate,
    String place,
    EventType eventType,
    UUID spaceId,
    String spaceName,
    List<String> features,
    String timeZone,
    EventWords words,
    UUID myTeamId,
    boolean myUnassigned,
    boolean checkInDaily,
    List<LocalDate> dates,
    int privacyRetentionMonths) {

  public EventDetail(
      UUID eventId,
      String name,
      String lifecycleStatus,
      int lifecycleVersion,
      LocalDate startDate,
      LocalDate endDate,
      String place,
      EventType eventType,
      UUID spaceId,
      String spaceName,
      List<String> features,
      String timeZone,
      boolean checkInDaily,
      EventWords words,
      List<LocalDate> dates,
      int privacyRetentionMonths) {
    this(
        eventId,
        name,
        lifecycleStatus,
        lifecycleVersion,
        startDate,
        endDate,
        place,
        eventType,
        spaceId,
        spaceName,
        features,
        timeZone,
        words,
        null,
        false,
        checkInDaily,
        dates,
        privacyRetentionMonths);
  }

  /** The same body as read by someone in {@code teamId}, or in 미배정. */
  public EventDetail withMyTeam(UUID teamId, boolean unassigned) {
    return new EventDetail(
        eventId,
        name,
        lifecycleStatus,
        lifecycleVersion,
        startDate,
        endDate,
        place,
        eventType,
        spaceId,
        spaceName,
        features,
        timeZone,
        words,
        teamId,
        unassigned,
        checkInDaily,
        dates,
        privacyRetentionMonths);
  }
}
