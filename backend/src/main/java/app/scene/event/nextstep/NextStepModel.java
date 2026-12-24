package app.scene.event.nextstep;

import java.util.List;

/**
 * One call to the model that orders the "다음 할 일" candidates (DEC-122 §4). The real one is {@link
 * AnthropicNextStepModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface NextStepModel {

  /**
   * What goes out: words and numbers the server made, and in {@code urgentTasks} the titles of the
   * asker's tasks that are late or due soon, contacts taken out (DEC-163). No date, no contact, no
   * event name. {@code features} are the Korean names of the features that are on.
   */
  record Request(
      String eventType,
      String period,
      String timing,
      String status,
      List<String> features,
      long applicants,
      List<Candidate> candidates,
      List<String> urgentTasks) {}

  /**
   * One candidate: the action key, its fixed description, its number and whether doing it turns a
   * feature on.
   */
  record Candidate(String action, String words, Long count, boolean turnsFeatureOn) {}

  /**
   * One pick: an action key and one line of reason. Unchecked: the caller drops what is not usable.
   */
  record Pick(String action, String reason) {}

  record Reply(List<Pick> picks, long inputTokens, long outputTokens) {}

  /** The call did not give a usable answer (timeout, API error, refusal, cut off, empty). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply pick(Request request) throws Failure;
}
