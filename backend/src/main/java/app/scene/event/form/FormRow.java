package app.scene.event.form;

import java.time.Instant;
import java.util.UUID;

/**
 * One stored form. Answers are not loaded. {@code setup} is the stored jsonb as text, or null.
 * {@code startNotice} is the operator's plain-text notice above the questions, or null. {@code
 * completionNotice} is the operator's plain-text notice shown after submit, or null. {@code
 * opensAt} and {@code closesAt} are the registration period, or null (DEC-095).
 */
public record FormRow(
    UUID id,
    UUID spaceId,
    UUID eventId,
    boolean acceptingApplications,
    boolean acceptingEdits,
    String setup,
    String startNotice,
    String completionNotice,
    Instant opensAt,
    Instant closesAt) {}
