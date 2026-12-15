package app.scene.event.form;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Public form read. Fields, and the event's name, period, and place for the top of the page (the
 * applicant is told these anyway). Acceptance, answers, and contact stay off.
 */
public record PublicForm(UUID formId, Event event, List<FormFieldView> fields) {

  public PublicForm {
    fields = List.copyOf(fields);
  }

  /** Absent period ends and place are null. */
  public record Event(String name, LocalDate startDate, LocalDate endDate, String place) {}
}
