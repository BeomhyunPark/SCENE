package app.scene.event.question;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Bodies of api.md "질문". */
public final class QuestionViews {

  private QuestionViews() {}

  /**
   * One question as an operator sees it: who asked, and the answer once there is one. {@code
   * mayDraft}: "AI로 답변 쓰기" is offered (DEC-188).
   */
  public record Question(
      UUID questionId,
      UUID participantId,
      String name,
      String cohort,
      String body,
      String answer,
      Instant askedAt,
      Instant answeredAt,
      String answeredByName,
      UUID faqId,
      boolean mayDraft) {

    static Question of(QuestionRow row, boolean drafts) {
      return new Question(
          row.id(),
          row.participantId(),
          row.name(),
          row.cohort(),
          row.body(),
          row.answer(),
          row.createdAt(),
          row.answeredAt(),
          row.answeredByName(),
          row.faqId(),
          drafts && !QuestionPrivacy.aboutHealth(row.body()));
    }
  }

  /** One 자주 묻는 질문 entry. */
  public record Faq(UUID faqId, String question, String answer, Instant updatedAt) {

    static Faq of(FaqRow row) {
      return new Faq(row.id(), row.question(), row.answer(), row.updatedAt());
    }
  }

  /** {@code GET …/questions}: every question, newest first, and 자주 묻는 질문 in order. */
  public record Board(List<Question> questions, List<Faq> faqs) {}

  /** {@code PUT …/questions/{questionId}/answer}: the question and the entry it made or changed. */
  public record Answered(Question question, Faq faq) {}

  /** A participant's own question. No name: it is theirs. */
  public record Mine(
      UUID questionId, String body, String answer, Instant askedAt, Instant answeredAt) {

    static Mine of(QuestionRow row) {
      return new Mine(row.id(), row.body(), row.answer(), row.createdAt(), row.answeredAt());
    }
  }

  /** {@code GET /participant/questions}: the participant's own questions and 자주 묻는 질문. */
  public record ParticipantBoard(List<Mine> mine, List<Faq> faqs) {}
}
