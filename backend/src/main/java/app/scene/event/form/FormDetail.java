package app.scene.event.form;

import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * Form read. Fields are included. Answers and contact stay off. {@code locked} is true once a
 * submitted application exists, so type changes, option removal, condition changes, and deletes
 * answer {@code FIELD_LOCKED} (DEC-068). {@code setup} is the operator's form setup, or null before
 * the first one is saved (DEC-070). {@code startNotice} is the plain-text notice shown above the
 * questions, or null (#1374). {@code completionNotice} is the plain-text notice shown after submit,
 * or null (#406). Neither is ever locked. {@code opensAt}, {@code closesAt} are the registration
 * period as times with the event zone offset ({@code +09:00} in Seoul, DEC-131), and {@code
 * registration} is the state computed now (DEC-095).
 */
public record FormDetail(
    UUID formId,
    boolean acceptingApplications,
    boolean acceptingEdits,
    String opensAt,
    String closesAt,
    RegistrationWindow.State registration,
    List<FormFieldView> fields,
    boolean locked,
    JsonNode setup,
    String startNotice,
    String completionNotice) {

  public FormDetail {
    fields = List.copyOf(fields);
  }
}
