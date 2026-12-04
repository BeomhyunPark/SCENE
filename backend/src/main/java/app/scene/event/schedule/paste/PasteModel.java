package app.scene.event.schedule.paste;

import java.util.List;

/**
 * One call to the model that reads a pasted timetable (DEC-100). The real one is {@link
 * AnthropicPasteModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface PasteModel {

  /**
   * What goes out: the event name, the period as one line per day ({@code 1일차 2027-02-26 (금)}), and
   * the pasted text with phone numbers and email addresses already replaced by placeholders.
   */
  record Request(String eventName, List<String> days, String text) {}

  /**
   * One row as the model wrote it. Every field is text: the code reads the day and the times and
   * decides whether they hold ({@link PasteRows}).
   */
  record Row(
      String day, String startTime, String endTime, String title, String place, String category) {}

  /** The rows and the tokens they took. Text may still hold placeholders. */
  record Reply(List<Row> rows, long inputTokens, long outputTokens) {}

  /** The call did not give usable rows (timeout, API error, refusal, cut off). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply read(Request request) throws Failure;
}
