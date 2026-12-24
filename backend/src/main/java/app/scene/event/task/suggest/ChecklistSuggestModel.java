package app.scene.event.task.suggest;

import java.util.List;

/**
 * One call to the model that proposes checklist items for one task (#1072). The real one is {@link
 * AnthropicChecklistSuggestModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface ChecklistSuggestModel {

  /**
   * What goes out (user decisions 2026-12-10 and 2026-12-23): the event as {@link
   * TaskSuggestModel.Request} describes it (name, kind, length, timing, place, purpose, audience),
   * the task title and description, and the items it already has. Phones and emails are masked;
   * place, purpose and audience are empty when not given. {@code schedule} and {@code otherTasks}
   * (DEC-163) are {@link app.scene.event.aicontext.EventContext}'s, empty when there is none.
   */
  record Request(
      String eventName,
      String eventType,
      String period,
      String timing,
      String place,
      String purpose,
      String audience,
      String title,
      String description,
      List<String> existing,
      List<String> schedule,
      List<String> otherTasks) {}

  record Reply(List<String> items, long inputTokens, long outputTokens) {}

  Reply suggest(Request request) throws TaskSuggestModel.Failure;
}
