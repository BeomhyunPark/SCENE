package app.scene.event.attendancecheck;

import java.time.Instant;
import java.time.LocalDate;

/** The event's {@code event_attendance_checks} row. */
public record CheckRow(LocalDate closesOn, Instant startedAt) {}
