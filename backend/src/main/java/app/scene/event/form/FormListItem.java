package app.scene.event.form;

import java.util.UUID;

/**
 * One item on the event form list. {@code registration} is the state computed now (DEC-094); {@code
 * acceptingApplications} is the stored switch.
 */
public record FormListItem(
    UUID formId,
    boolean acceptingApplications,
    boolean acceptingEdits,
    String opensAt,
    String closesAt,
    RegistrationWindow.State registration) {}
