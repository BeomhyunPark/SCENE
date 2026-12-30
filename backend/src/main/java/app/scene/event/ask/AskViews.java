package app.scene.event.ask;

import app.scene.event.nextstep.NextStepAsk.AskedStep;
import app.scene.event.oneline.OneLineViews.Preview;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/** Bodies of AI에게 묻기 (DEC-193, api.md "AI에게 묻기"). */
final class AskViews {

  private AskViews() {}

  /**
   * {@code available} false: the screen shows no icon. {@code mayChange}: the asker may also change
   * participants here. {@code starts} are asks the start screen offers.
   */
  record Conversation(
      boolean available, boolean mayChange, List<String> starts, List<Turn> turns) {}

  /** {@code outcome} is what the screen kept about the turn, see {@code PUT …/ask/{turnId}}. */
  record Turn(UUID turnId, String text, JsonNode answer, JsonNode outcome, Instant askedAt) {}

  /**
   * {@code kind}: FOUND (say, fact, cards, rows, table), TOLD (only {@code say}), CHANGE (the
   * preview of 참가자 빠른 수정), SHEET (the screen asks 시트 AI) or NEXT ({@code steps}). What does not
   * apply is left out. {@code rows} are all of them; {@code to} is the screen that shows the same.
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  record Answer(
      String kind,
      String say,
      Fact fact,
      List<Card> cards,
      List<Row> rows,
      Table table,
      Preview change,
      List<AskedStep> steps,
      To to) {

    static Answer told(String say) {
      return new Answer("TOLD", say, null, null, null, null, null, null, null);
    }

    static Answer rows(String say, List<Row> rows, To to) {
      return new Answer("FOUND", say, null, null, rows, null, null, null, to);
    }

    static Answer fact(String say, Fact fact, To to) {
      return new Answer("FOUND", say, fact, null, null, null, null, null, to);
    }

    static Answer cards(String say, List<Card> cards) {
      return new Answer("FOUND", say, null, cards, null, null, null, null, null);
    }

    static Answer table(String say, Table table, To to) {
      return new Answer("FOUND", say, null, null, null, table, null, null, to);
    }

    static Answer change(Preview preview) {
      return new Answer("CHANGE", null, null, null, null, null, preview, null, null);
    }

    static Answer next(String say, List<AskedStep> steps) {
      return new Answer("NEXT", say, null, null, null, null, null, steps, null);
    }

    static Answer sheet() {
      return new Answer("SHEET", null, null, null, null, null, null, null, null);
    }
  }

  /** One value: {@code 14명}, {@code 3호차}, {@code 20인승 · 6자리 남음}. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  record Fact(String value, String label, String meta) {}

  /** One person or thing with a line for each value. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  record Card(String title, List<Line> lines, To to) {}

  record Line(String label, String value) {}

  @JsonInclude(JsonInclude.Include.NON_NULL)
  record Row(String title, String meta, boolean late, To to) {}

  record Table(List<String> head, List<List<String>> rows) {}

  /**
   * Where a press goes. {@code screen}: PARTICIPANT, PARTICIPANTS, FIELD, GROUPS, ROOMS, RIDES,
   * FEES, EXPENSES, TASK, TASKS, SCHEDULE, NOTICE, NOTICES, QUESTIONS or SETTINGS. {@code id} is
   * for PARTICIPANT (the application), TASK and NOTICE.
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  record To(String screen, UUID id) {

    static To of(String screen) {
      return new To(screen, null);
    }
  }
}
