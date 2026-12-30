package app.scene.event.question;

/**
 * Something every participant can already read that an answer may rest on (DEC-188 §2). {@code
 * text} is as the operator wrote it, cut when long.
 */
public record AnswerSource(Type type, String title, String text) {

  /** Where it stands in the app. */
  public enum Type {
    EVENT,
    NOTICE,
    SCHEDULE,
    FAQ
  }
}
