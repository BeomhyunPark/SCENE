package app.scene.event.home;

import app.scene.event.lifecycle.EventWords;
import app.scene.event.participant.kakao.ParticipantPeopleService;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * {@code GET /participant/home} (DEC-080 §3). Event header, the participant's own name and
 * application status, the form's current completion notice, the areas that are on, and the first
 * {@code updates} values. No phone, number, access key, or other participant's personal data.
 *
 * <p>{@code family} is everyone the session covers, oldest first (DEC-130 §5): the signed-in person
 * alone, or with Kakao every person of the account with a {@code SUBMITTED} application. {@code
 * applyFormId} is the event's form while it takes applications now ("한 명 더 신청하기"), else null.
 */
public record ParticipantHome(
    HomeEvent event,
    HomeParticipant participant,
    String completionNotice,
    ParticipantFeatures features,
    ParticipantUpdates updates,
    List<ParticipantPeopleService.Person> family,
    UUID applyFormId) {

  public static final String SUBMITTED = "SUBMITTED";
  public static final String NONE = "NONE";

  public record HomeEvent(
      UUID eventId,
      String name,
      String status,
      LocalDate startDate,
      LocalDate endDate,
      String place,
      String timeZone,
      EventWords words,
      List<LocalDate> dates) {}

  /** {@code applicationStatus} is {@code SUBMITTED} or {@code NONE}. */
  public record HomeParticipant(String name, String applicationStatus) {}
}
