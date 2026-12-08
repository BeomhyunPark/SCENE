package app.scene.event.application;

import java.time.Instant;

/**
 * Who withdrew an application, when, and why (DEC-084 §2). {@code withdrawnBy} is {@code OPERATOR}
 * or {@code PARTICIPANT} (the participant's own withdraw, DEC-084 Follow-up 2026-12-08; then {@code
 * withdrawnByDisplayName} is null), null for a withdraw stored before the history table. {@code
 * reason} is free text, null when none was given; it is shown to operators only and never goes to
 * audit, logs or the CSV. {@code reapplyBlocked} is true when the withdraw also made the six-digit
 * number unusable.
 */
public record ApplicationWithdrawal(
    Instant withdrawnAt,
    String withdrawnBy,
    String withdrawnByDisplayName,
    String reason,
    boolean reapplyBlocked) {}
