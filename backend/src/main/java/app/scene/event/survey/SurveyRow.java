package app.scene.event.survey;

import java.time.Instant;

/** Stored survey with the last writer's display name and the number of responses. */
public record SurveyRow(
    String status,
    String questions,
    int version,
    Instant openedAt,
    Instant closedAt,
    Instant notifiedAt,
    Instant updatedAt,
    String updatedByDisplayName,
    long responseCount) {}
