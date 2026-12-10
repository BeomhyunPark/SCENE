package app.scene.event.checkin;

import app.scene.event.application.ArrivalRoster;
import java.time.Instant;
import java.util.UUID;

/**
 * The departure part of a roster item (#964, DEC-113). {@code status} is {@code DEPARTED} (a
 * current departure record), {@code DUE} (checked in, leaves before the event's last slot, the
 * leave day is today or past, and no record yet) or {@code LEAVING} (checked in, leaves early on a
 * later day). {@code slot} is the last attended slot from the application, null when the person
 * stays to the end. The record fields are set only while {@code DEPARTED}. Null on the item when
 * none of these apply.
 */
public record RosterDeparture(
    String status,
    ArrivalRoster.Slot slot,
    UUID departureId,
    String method,
    Instant departedAt,
    String departedByDisplayName) {

  public static final String DEPARTED = "DEPARTED";
  public static final String DUE = "DUE";
  public static final String LEAVING = "LEAVING";
}
