package app.scene.event.form;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Public form read. Fields, and the event's name, period, and place for the top of the page (the
 * applicant is told these anyway), and the operator's start notice, or null (#1374). Acceptance,
 * answers, and contact stay off. {@code retentionMonths}: the answers are deleted this long after
 * the event's last day (#1395), told on the form's consent. {@code admission} is null when a new
 * applicant takes a seat now, else {@code WAIT} (the seats are full), {@code LOTTERY} (drawn later)
 * or {@code MANUAL} (operators choose) (DEC-158).
 */
public record PublicForm(
    UUID formId,
    Event event,
    String startNotice,
    List<FormFieldView> fields,
    int retentionMonths,
    String admission) {

  public PublicForm {
    fields = List.copyOf(fields);
  }

  public PublicForm(
      UUID formId,
      Event event,
      String startNotice,
      List<FormFieldView> fields,
      int retentionMonths) {
    this(formId, event, startNotice, fields, retentionMonths, null);
  }

  /**
   * Absent period ends and place are null. {@code dates} lists the days of an event on days apart
   * (#1324), null otherwise. {@code posterId} is the poster on top of the page, or null (DEC-174).
   */
  public record Event(
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String place,
      List<LocalDate> dates,
      UUID posterId) {

    public Event(String name, LocalDate startDate, LocalDate endDate, String place) {
      this(name, startDate, endDate, place, null, null);
    }
  }
}
