package app.scene.event.task.suggest;

import java.util.List;

/**
 * One call to the model that proposes checklist items for one task (#1072). The real one is {@link
 * AnthropicChecklistSuggestModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface ChecklistSuggestModel {

  /**
   * What goes out (user decision 2026-12-10, plan A): the event kind as a word, the task title and
   * description, and the items it already has. Phones and emails in the text are masked.
   */
  record Request(String eventType, String title, String description, List<String> existing) {}

  record Reply(List<String> items, long inputTokens, long outputTokens) {}

  Reply suggest(Request request) throws TaskSuggestModel.Failure;
}
