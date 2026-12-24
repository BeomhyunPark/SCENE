package app.scene.event.question;

import java.time.Instant;
import java.util.UUID;

/** One {@code event_faqs} row. */
public record FaqRow(UUID id, String question, String answer, Instant updatedAt) {}
