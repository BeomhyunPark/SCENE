package app.scene.event.ask;

import java.util.List;

/**
 * Reads what an operator asks (DEC-193). It only says what to look for: the answer, its numbers and
 * its names come from the event, never from the model.
 */
interface AskModel {

  /**
   * What goes out. Roster and operator names are {@code [사람1]} in every text, contacts are masked.
   * {@code moments} and {@code questions} are empty for an asker who may not read participants.
   */
  record Request(
      String ask,
      String now,
      List<Item> days,
      List<Item> moments,
      List<Item> schedule,
      List<Item> tasks,
      List<Question> questions,
      List<Before> before,
      boolean sheetOpen) {}

  /** {@code id} is short and lives for this request only ({@code s1}). */
  record Item(String id, String text) {}

  /** A choice question of the form with its options. */
  record Question(String id, String text, List<Item> options) {}

  /** An earlier ask of the conversation and how it was read. */
  record Before(String ask, String read) {}

  /** {@code not} turns the filter around. */
  record Filter(String by, String value, boolean not) {}

  /**
   * {@code kind}: FIND, CHANGE, SHEET, NEXT, PRIVATE or CANNOT. The rest is for FIND: {@code about}
   * what is looked for, {@code want} LIST, COUNT or BY, {@code by} what BY counts by.
   */
  record Plan(
      String kind,
      String about,
      String want,
      String by,
      List<Filter> filters,
      List<String> picks,
      List<String> show) {

    public Plan {
      filters = filters == null ? List.of() : List.copyOf(filters);
      picks = picks == null ? List.of() : List.copyOf(picks);
      show = show == null ? List.of() : List.copyOf(show);
    }

    static Plan of(String kind) {
      return new Plan(kind, "", "", "", null, null, null);
    }

    static Plan find(String about, String want, Filter... filters) {
      return new Plan("FIND", about, want, "", List.of(filters), null, null);
    }
  }

  record Reply(Plan plan, long inputTokens, long outputTokens) {}

  Reply read(Request request) throws Failure;

  /** The call failed or its output cannot be used. The message never holds the ask. */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    Failure(String message) {
      super(message);
    }

    Failure(String message, Throwable cause) {
      super(message, cause);
    }
  }
}
