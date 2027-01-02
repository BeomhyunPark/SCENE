package app.scene.event.design.ai;

import java.time.Instant;
import java.util.UUID;

/** A draft without its pictures. {@code letters} and {@code wideLetters} are JSON or null. */
public record DesignDraftRow(
    UUID id,
    String wish,
    String verse,
    String title,
    String prompt,
    String widePrompt,
    UUID fromDraft,
    boolean repaint,
    String note,
    boolean hasPortrait,
    boolean hasLandscape,
    boolean hasBanner,
    String letters,
    String wideLetters,
    int tries,
    Instant workingSince,
    Instant chosenAt,
    Instant createdAt) {}
