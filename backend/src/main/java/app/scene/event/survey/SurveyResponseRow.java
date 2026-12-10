package app.scene.event.survey;

import java.time.Instant;
import java.util.UUID;

/** One stored response. The participant id is never read back for operators. */
public record SurveyResponseRow(UUID id, String answers, Instant submittedAt, Instant updatedAt) {}
