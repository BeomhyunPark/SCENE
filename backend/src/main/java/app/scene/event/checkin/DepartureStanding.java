package app.scene.event.checkin;

import app.scene.event.application.ArrivalRoster;
import app.scene.event.form.RegistrationWindow;
import java.time.Instant;
import java.time.LocalDate;

/**
 * The departure part of a person on the roster (#964, DEC-117 §4), apart from reading. Only a
 * checked-in person has one: a departure without the arrival is not shown. A current record is
 * {@code DEPARTED}. Without one, a person whose attended slots end before the event's last slot is
 * {@code DUE} from the leave day (event zone) on, {@code LEAVING} before it. Everyone else is null.
 */
final class DepartureStanding {

  private DepartureStanding() {}

  static RosterDeparture of(
      boolean checkedIn, Departure record, ArrivalRoster.Leave leave, Instant now) {
    if (!checkedIn) {
      return null;
    }
    ArrivalRoster.Slot slot = leave == null ? null : leave.slot();
    if (record != null && record.departed()) {
      return new RosterDeparture(
          RosterDeparture.DEPARTED,
          slot,
          record.departureId(),
          record.method(),
          record.departedAt(),
          record.departedByDisplayName(),
          record.pickedUpBy());
    }
    if (leave == null) {
      return null;
    }
    LocalDate today = LocalDate.ofInstant(now, RegistrationWindow.ZONE);
    String status = leave.date().isAfter(today) ? RosterDeparture.LEAVING : RosterDeparture.DUE;
    return new RosterDeparture(status, slot, null, null, null, null, null);
  }
}
