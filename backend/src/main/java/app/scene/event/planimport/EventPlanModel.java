package app.scene.event.planimport;

import app.scene.event.form.importer.FormImportModel;
import app.scene.event.schedule.paste.PasteModel;
import java.util.List;
import java.util.function.Consumer;

/**
 * One call to the model that reads the plan of an earlier event (DEC-191). The real one is {@link
 * AnthropicEventPlanModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface EventPlanModel {

  /**
   * What goes out: the pasted plan (may be empty) and its pages as pictures (may be none). The
   * screen covered the names and contacts before sending; they are {@code [이름1]} and {@code [연락처1]}
   * here and in everything that comes back.
   */
  record Request(String text, List<PasteModel.Image> pages) {
    public Request {
      pages = List.copyOf(pages);
    }
  }

  /**
   * What the model writes, one by one and in this order. {@link PlanReading} decides what holds.
   */
  sealed interface Item permits Info, Row, Todo, Question {}

  /** The event itself. Dates are {@code YYYY-MM-DD}, with year 0000 when the plan has none. */
  record Info(
      String name,
      String eventType,
      String startDate,
      String endDate,
      Integer days,
      String place,
      String purpose,
      String audience,
      Long budgetWon,
      String formNotice)
      implements Item {}

  record Row(
      Integer day,
      String startTime,
      String endTime,
      String title,
      String place,
      String note,
      String category,
      Integer page)
      implements Item {}

  /** {@code daysBefore} is for "D-30" and the like, when the plan has no date. */
  record Todo(String title, String note, String dueDate, Integer daysBefore, Integer page)
      implements Item {}

  record Question(FormImportModel.Question question, Integer page) implements Item {}

  /** The tokens it took. */
  record Reply(long inputTokens, long outputTokens) {}

  /** Hands each item on as soon as it is written. Fails when the answer did not come whole. */
  Reply read(Request request, Consumer<Item> onItem) throws PasteModel.Failure;
}
