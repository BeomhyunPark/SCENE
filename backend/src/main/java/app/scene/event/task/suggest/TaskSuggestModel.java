package app.scene.event.task.suggest;

import java.util.List;

/**
 * One call to the model that proposes preparation tasks (DEC-100). The real one is {@link
 * AnthropicTaskSuggestModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface TaskSuggestModel {

  /**
   * What goes out. {@code eventName} has phones and emails masked. Dates never do: {@code period}
   * and {@code timing} are words the server made from them ("2일간", "시작까지 45일 남음"). {@code
   * existingTitles} have phones and emails masked. {@code lastRetrospective} (#1202) is the latest
   * finished event of the same type's retrospective, masked the same way and cut to {@link
   * TaskSuggest#RETRO_MAX} characters ({@link RetrospectiveCut}), and {@code lastEventName} (#1359)
   * that event's name, contacts masked; both empty when there is none. {@code purpose}, {@code
   * audience} and {@code budget} (#1208) are the event overview, contacts masked, the budget as
   * words ("약 300만 원"); each empty when not given.
   */
  record Request(
      String eventName,
      String eventType,
      String period,
      String timing,
      String place,
      List<String> existingTitles,
      String lastEventName,
      String lastRetrospective,
      String purpose,
      String audience,
      String budget) {}

  /** One candidate. {@code daysBefore} is -1 when the task has no deadline. */
  record Candidate(String title, List<String> checklist, int daysBefore) {}

  record Reply(List<Candidate> tasks, long inputTokens, long outputTokens) {}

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

  Reply suggest(Request request) throws Failure;
}
