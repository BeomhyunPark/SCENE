package app.scene.event.question;

import java.util.List;

/**
 * One call to the model that drafts an answer (DEC-188). The real one is {@link
 * AnthropicAnswerDraftModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface AnswerDraftModel {

  /** One source as it goes out: {@code id} is only for this call. */
  record Source(String id, String label, String text) {}

  /** The question and the sources, with names, contacts and long numbers already taken out. */
  record Request(String eventName, String question, List<Source> sources) {}

  /** {@code answer} is empty when the sources do not answer the question. */
  record Reply(String answer, List<String> sourceIds, long inputTokens, long outputTokens) {}

  /** The call did not give a usable reply (timeout, API error, refusal, cut off). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply draft(Request request) throws Failure;
}
