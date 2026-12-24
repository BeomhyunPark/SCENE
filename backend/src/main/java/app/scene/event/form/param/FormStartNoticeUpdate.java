package app.scene.event.form.param;

import java.util.UUID;

/** Stores the form's start notice, or null to clear it (#1374). */
public final class FormStartNoticeUpdate {

  private final UUID spaceId;
  private final UUID eventId;
  private final UUID formId;
  private final String startNotice;

  private FormStartNoticeUpdate(UUID spaceId, UUID eventId, UUID formId, String startNotice) {
    this.spaceId = spaceId;
    this.eventId = eventId;
    this.formId = formId;
    this.startNotice = startNotice;
  }

  public static FormStartNoticeUpdate of(
      UUID spaceId, UUID eventId, UUID formId, String startNotice) {
    return new FormStartNoticeUpdate(spaceId, eventId, formId, startNotice);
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

  public String getStartNotice() {
    return startNotice;
  }
}
