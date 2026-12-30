package app.scene.event.ask;

import java.time.Instant;
import java.util.UUID;

/**
 * One stored turn. {@code answer} and {@code outcome} are JSON; {@code team} is the asker's then.
 */
public record AskTurnRow(
    UUID id,
    String text,
    String answer,
    String readAs,
    String outcome,
    String readAreas,
    UUID teamId,
    Instant createdAt) {}
