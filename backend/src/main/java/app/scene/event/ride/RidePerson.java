package app.scene.event.ride;

import java.util.UUID;

/**
 * A participant of the event with the working-copy vehicle of the outbound leg and the {@code
 * TRANSPORT_IN} answer of the latest SUBMITTED application. {@code transportAsked} is whether the
 * form has that question shown; {@code transportOptionId} and {@code transportLabel} are set only
 * while the chosen option is shown, and so are {@code genderOptionId} and {@code genderLabel}
 * (DEC-168). {@code carpoolArea} is where a 카풀 rider wants to be picked up (DEC-170). No phone.
 */
public record RidePerson(
    UUID participantId,
    String name,
    boolean submitted,
    UUID applicationId,
    String cohort,
    boolean transportAsked,
    String transportOptionId,
    String transportLabel,
    String genderOptionId,
    String genderLabel,
    String carpoolArea,
    UUID rideId) {

  /** The 단체 이동 차량 option of {@code FormPreset}. */
  public static final String GROUP_BUS = "opt_group";

  /** The 자차 (직접 운전) option of {@code FormPreset}. */
  public static final String OWN_CAR = "opt_car";

  /** The 카풀 option of {@code FormPreset}: rides in another participant's car. */
  public static final String CARPOOL = "opt_ride";

  /**
   * "차량 필요" (DEC-118 §4): chose 단체 이동 차량 or 카풀 (DEC-170), or the form does not ask how they come.
   */
  public boolean wantsRide() {
    return !transportAsked || GROUP_BUS.equals(transportOptionId) || wantsCarpool();
  }

  public boolean wantsCarpool() {
    return CARPOOL.equals(transportOptionId);
  }

  /** "93 박건우 차": the title of the car this person drives (DEC-170). */
  public String carName() {
    return (cohort == null ? "" : cohort + " ") + name + " 차";
  }
}
