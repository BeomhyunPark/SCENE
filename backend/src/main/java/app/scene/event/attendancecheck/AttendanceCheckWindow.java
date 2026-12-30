package app.scene.event.attendancecheck;

import app.scene.event.attendancecheck.mapper.AttendanceCheckMapper;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventLocation;
import java.time.Instant;
import org.springframework.stereotype.Component;

/**
 * Whether 참석 확인 is taking answers now, and with it whether an applicant may change or cancel their
 * application (DEC-180 §4): asking "변경이 있나요?" needs a way to change, so until the last day the
 * application is open even while 신청 수정 받기 is off. After it the switch alone decides again.
 */
@Component
public class AttendanceCheckWindow {

  private final AttendanceCheckMapper checks;

  public AttendanceCheckWindow(AttendanceCheckMapper checks) {
    this.checks = checks;
  }

  /** {@link RegistrationWindow#editsOpen}, with an open 참석 확인 counting as the switch being on. */
  public boolean editsOpen(EventLocation event, boolean acceptingEdits, Instant now) {
    return RegistrationWindow.editsOpen(
        event, acceptingEdits || open(checks.find(event.spaceId(), event.id()), event, now), now);
  }

  /** Through {@code closes_on} in the event's own zone, while the event has not ended. */
  static boolean open(CheckRow check, EventLocation event, Instant now) {
    return check != null
        && !RegistrationWindow.eventClosed(event, now)
        && !RegistrationWindow.pastEndDate(check.closesOn(), event.zone(), now);
  }
}
