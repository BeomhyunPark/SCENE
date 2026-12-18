package app.scene.event.application;

import java.util.UUID;

/**
 * One changed question of a revision with its stored answers before and after (JSON text, null when
 * that side has no answer). The field columns are null when the question no longer exists.
 */
public record RevisionValueRow(
    UUID applicationId,
    String label,
    String systemKey,
    String answerType,
    String config,
    String beforeValue,
    String afterValue) {}
