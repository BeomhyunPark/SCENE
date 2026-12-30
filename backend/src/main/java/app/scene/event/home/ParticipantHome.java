package app.scene.event.home;

import app.scene.event.capacity.CapacityViews;
import app.scene.event.emergency.EmergencyContact;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.participant.kakao.ParticipantPeopleService;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * {@code GET /participant/home} (DEC-080 §3). Event header, the participant's own name and
 * application status, the form's current completion notice, the areas that are on, and the first
 * {@code updates} values. No phone, number, access key, or other participant's personal data.
 *
 * <p>{@code family} is everyone the session covers, oldest first (DEC-130 §5): the signed-in person
 * alone, or with Kakao every person of the account with a {@code SUBMITTED} application. {@code
 * applyFormId} is the event's form while it takes applications now ("한 명 더 신청하기"), else null.
 * {@code seats} holds the people of {@code family} who wait for a seat, by participant id
 * (DEC-158): a person missing there holds one.
 *
 * <p>{@code emergencyContacts} are the operator's 비상 연락 lines (DEC-160), in order; empty when none
 * is saved and once the event has ended (ENDED, ARCHIVED or past its last day).
 */
public record ParticipantHome(
    HomeEvent event,
    HomeParticipant participant,
    String completionNotice,
    ParticipantFeatures features,
    ParticipantUpdates updates,
    List<ParticipantPeopleService.Person> family,
    UUID applyFormId,
    Map<UUID, CapacityViews.ParticipantSeat> seats,
    List<EmergencyContact> emergencyContacts) {

  public static final String SUBMITTED = "SUBMITTED";
  public static final String NONE = "NONE";
  public static final String WAITING = "WAITING";

  /** {@code posterId} is the event's poster for the picture kept after it (DEC-184), or null. */
  public record HomeEvent(
      UUID eventId,
      String name,
      String status,
      LocalDate startDate,
      LocalDate endDate,
      String place,
      String timeZone,
      EventWords words,
      List<LocalDate> dates,
      UUID posterId) {}

  /** {@code applicationStatus} is {@code SUBMITTED}, {@code WAITING} (DEC-158) or {@code NONE}. */
  public record HomeParticipant(String name, String applicationStatus) {}
}
