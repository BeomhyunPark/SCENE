package app.scene.event.survey;

import app.scene.event.form.FormFieldView;
import java.time.Instant;
import java.util.List;

/**
 * The operator's survey (DEC-113). {@code status} is the stored state; {@code open} is whether
 * participants can answer right now (stored {@code OPEN} and the event ENDED). {@code locked} is
 * true once a response exists, which applies the form's question lock.
 */
public record SurveyView(
    String status,
    boolean open,
    List<FormFieldView> questions,
    int version,
    Instant openedAt,
    Instant closedAt,
    Instant updatedAt,
    String updatedByDisplayName,
    long responseCount,
    long participantCount,
    boolean locked) {}
