package app.scene.event.survey;

import app.scene.event.form.FormFieldView;
import java.time.Instant;
import java.util.List;
import tools.jackson.databind.JsonNode;

/**
 * What a participant sees (DEC-116 §4): the questions, whether answering is open now, and their own
 * answers ({@code null} before the first submit). Nothing about other participants.
 */
public record ParticipantSurvey(boolean open, List<FormFieldView> questions, MyResponse response) {

  /** {@code answers} is the stored list of {@code {"fieldId", "value"}}. */
  public record MyResponse(JsonNode answers, Instant submittedAt, Instant updatedAt) {}
}
