package app.scene.event.schedule.paste;

import java.util.List;
import java.util.function.Consumer;

/**
 * One call to the model that drafts a timetable for an event (DEC-149). The real one is {@link
 * AnthropicScheduleDraftModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface ScheduleDraftModel {

  /**
   * What goes out. Every text has phones and emails masked. {@code days} is one line per day as in
   * {@link PasteModel.Request}; {@code daily} is true when people come and go every day (#1305);
   * {@code purpose} and {@code audience} are the event overview (#1208), empty when not given;
   * {@code existing} is one line per item already on the board ({@code 1일차 18:00~19:00 저녁 식사}).
   * {@code answers} is one line per question the operator answered ({@link DraftAnswers#lines}).
   * {@code reference} and {@code images} are what the operator put in: an earlier event's
   * timetable, notes for this one, or nothing. {@code abroad} is empty in Korea, else as in {@link
   * PasteModel.Request} (#1411). {@code tasks} are the titles of the tasks already made, and {@code
   * lastEventName} and {@code lastRetrospective} as in the task suggestion (DEC-163); each empty
   * when there is none.
   */
  record Request(
      String eventName,
      String eventType,
      String place,
      List<String> days,
      boolean daily,
      String meetingWord,
      String groupWord,
      String purpose,
      String audience,
      List<String> existing,
      List<String> answers,
      String reference,
      List<PasteModel.Image> images,
      String abroad,
      List<String> tasks,
      String lastEventName,
      String lastRetrospective) {

    public Request {
      abroad = abroad == null ? "" : abroad;
    }
  }

  record Reply(int rows, long inputTokens, long outputTokens) {}

  /**
   * Calls {@code onRow} with each row as soon as the model has finished writing it, on the calling
   * thread. A {@link PasteModel.Failure} may come after some rows were already given.
   */
  Reply draft(Request request, Consumer<PasteModel.Row> onRow) throws PasteModel.Failure;
}
