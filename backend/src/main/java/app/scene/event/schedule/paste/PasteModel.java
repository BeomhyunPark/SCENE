package app.scene.event.schedule.paste;

import java.util.List;

/**
 * One call to the model that reads a pasted timetable (DEC-104). The real one is {@link
 * AnthropicPasteModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface PasteModel {

  /**
   * What goes out: the event name, the period as one line per day ({@code 1일차 2027-02-26 (금)}), the
   * pasted text with phone numbers and email addresses already replaced by placeholders (may be
   * empty when only photos came), and the photos as they came (DEC-104 Follow-up 2026-12-09: a
   * photo cannot be masked). {@code abroad} is empty for an event in Korea, else the event zone and
   * how far it is from Korea ({@link SchedulePaste#abroad}, #1411).
   */
  record Request(
      String eventName, List<String> days, String text, List<Image> images, String abroad) {
    public Request {
      images = images == null ? List.of() : List.copyOf(images);
      abroad = abroad == null ? "" : abroad;
    }

    public Request(String eventName, List<String> days, String text, List<Image> images) {
      this(eventName, days, text, images, "");
    }

    public Request(String eventName, List<String> days, String text) {
      this(eventName, days, text, List.of(), "");
    }
  }

  /**
   * One photo: {@code image/jpeg}, {@code image/png} or {@code image/webp}, and its bytes as
   * base64. Held only for the one call. {@link #toString()} never carries the data, so a log line
   * that prints a request cannot hold the photo.
   */
  record Image(String mediaType, String base64, int bytes) {
    @Override
    public String toString() {
      return "Image[" + mediaType + ", " + bytes + " bytes]";
    }
  }

  /**
   * One row as the model wrote it. Every field is text: the code reads the day and the times and
   * decides whether they hold ({@link PasteRows}).
   */
  record Row(
      String day,
      String startTime,
      String endTime,
      String title,
      String place,
      String category,
      Boolean koreaTime) {

    public Row(
        String day, String startTime, String endTime, String title, String place, String category) {
      this(day, startTime, endTime, title, place, category, null);
    }
  }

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
