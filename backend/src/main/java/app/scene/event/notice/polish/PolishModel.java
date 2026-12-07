package app.scene.event.notice.polish;

/**
 * One call to the model that rewrites a notice (DEC-099). The real one is {@link
 * AnthropicPolishModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface PolishModel {

  /**
   * What goes out: the event name, who reads the notice, and the operator's title and body with
   * phone numbers and email addresses already replaced by placeholders ({@link ContactMask}), and
   * the voice the operator picked.
   */
  record Request(String eventName, String audienceLabel, String title, String body, Tone tone) {}

  /** The model's draft and the tokens it used. Text may still hold placeholders. */
  record Reply(String title, String body, String shareText, long inputTokens, long outputTokens) {}

  /** The call did not give a usable draft (timeout, API error, refusal, cut off, empty). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply polish(Request request) throws Failure;
}
