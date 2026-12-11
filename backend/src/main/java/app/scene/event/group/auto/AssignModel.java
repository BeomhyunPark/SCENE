package app.scene.event.group.auto;

import java.util.List;

/**
 * One call to the model that spreads people over groups (DEC-103). The real one is {@link
 * AnthropicAssignModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface AssignModel {

  /**
   * A person as the model sees them: a number made up for this request only ({@code P1}…) and
   * attributes. {@code gender} is {@code 남}·{@code 여}·{@code 모름}; {@code cohort} is a code made up
   * for this request ({@code Y1}…) or null; {@code newcomer} is null when not asked; {@code
   * attendance} is {@code FULL}·{@code PARTIAL}·{@code WORSHIP_ONLY}. No name, phone, answer or id.
   */
  record Person(String id, String gender, String cohort, Boolean newcomer, String attendance) {}

  /** A group: its number on the board (1…) and its leader's attributes ({@code id} unused). */
  record Team(int number, Person leader) {}

  /** Two people of {@code people} that must not share a group (DEC-125), by their numbers. */
  record Apart(String first, String second) {}

  /** A person of {@code people} that must not go into group {@code group} (1…) (DEC-125). */
  record Away(String person, int group) {}

  /**
   * A person of {@code people} that may only go into one of {@code groups} (1…) (DEC-126): the
   * options left them no other. People with no such line may go anywhere.
   */
  record Only(String person, List<Integer> groups) {}

  /**
   * What goes out. {@code apart} and {@code away} are empty when no pair concerns this run. {@code
   * only} and {@code rules} are empty when no option of DEC-126 is on; {@code rules} holds the
   * fixed words {@code 남녀 나눔} and {@code 나이 폭 N}.
   */
  record Request(
      List<Team> groups,
      List<Person> people,
      List<Apart> apart,
      List<Away> away,
      List<Only> only,
      List<String> rules) {
    Request(List<Team> groups, List<Person> people) {
      this(groups, people, List.of(), List.of());
    }

    Request(List<Team> groups, List<Person> people, List<Apart> apart, List<Away> away) {
      this(groups, people, apart, away, List.of(), List.of());
    }
  }

  /** One group of the model's answer, as returned: not yet checked. */
  record Placement(int group, List<String> people) {}

  /** The model's answer and the tokens it used. */
  record Reply(List<Placement> groups, long inputTokens, long outputTokens) {}

  /** No usable answer. The message is a short reason from code, never the model's text. */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply assign(Request request) throws Failure;
}
