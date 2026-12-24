package app.scene.event.question;

import java.time.Instant;
import java.util.UUID;

/** One {@code participant_questions} row, with the asker's name and the answerer's. */
public record QuestionRow(
    UUID id,
    UUID participantId,
    String name,
    String cohort,
    String body,
    String answer,
    Instant answeredAt,
    String answeredByName,
    UUID faqId,
    Instant createdAt) {

  public boolean answered() {
    return answer != null;
  }
}
