package app.scene.event.form.param;

import java.time.Instant;
import java.util.UUID;

/**
 * The "신청 받기" switch with the registration period (DEC-094). All three values are written; a null
 * time clears it.
 */
public final class FormPeriodUpdate {

  private final UUID spaceId;
  private final UUID eventId;
  private final UUID formId;
  private final boolean acceptingApplications;
  private final Instant opensAt;
  private final Instant closesAt;

  private FormPeriodUpdate(
      UUID spaceId,
      UUID eventId,
      UUID formId,
      boolean acceptingApplications,
      Instant opensAt,
      Instant closesAt) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.formId = formId;
    this.acceptingApplications = acceptingApplications;
    this.opensAt = opensAt;
    this.closesAt = closesAt;
  }

  public static FormPeriodUpdate of(
      UUID spaceId,
      UUID eventId,
      UUID formId,
      boolean acceptingApplications,
      Instant opensAt,
      Instant closesAt) {
    return new FormPeriodUpdate(spaceId, eventId, formId, acceptingApplications, opensAt, closesAt);
  }

  public UUID getSpaceId() {
    return spaceId;
  }

  public UUID getEventId() {
    return eventId;
  }

  public UUID getFormId() {
    return formId;
  }

  public boolean getAcceptingApplications() {
    return acceptingApplications;
  }

  public Instant getOpensAt() {
    return opensAt;
  }

  public Instant getClosesAt() {
    return closesAt;
  }
}
