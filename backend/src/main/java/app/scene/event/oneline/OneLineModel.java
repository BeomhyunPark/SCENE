package app.scene.event.oneline;

import java.util.List;

/**
 * One call that reads what a line asks for (DEC-179). The real one is {@link
 * AnthropicOneLineModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface OneLineModel {

  /**
   * What goes out: {@code line} with the roster names replaced by {@code [사람1]} and contacts by
   * {@code [연락처1]}, the event's local date and time, the days or slots {@code 참석} is said in, and
   * for each named person when they attend now. No name, no contact, no event name, and no list of
   * vehicles or rooms.
   */
  record Request(String line, String now, List<Day> days, List<Someone> people) {}

  /**
   * One event day: {@code d2} and {@code 1월 23일 (토)}. {@code slots} is empty when the form asks for
   * days only.
   */
  record Day(String id, String label, List<Slot> slots) {}

  /** One slot: {@code d2_dinner} and {@code 저녁 (18:00)}. */
  record Slot(String id, String label) {}

  /** {@code from} and {@code to} are slot ids of the current attendance, or null when unknown. */
  record Someone(String token, String from, String to) {}

  /**
   * What the line asks for one person. Unchecked: the caller drops what is not usable. Empty text
   * is "not said". {@code from} and {@code to} are a slot's id, or a day's when the line says no
   * more.
   */
  record Ask(
      String who,
      boolean notComing,
      boolean whole,
      String from,
      boolean fromUnclear,
      String to,
      boolean toUnclear,
      List<Ride> rides,
      String room,
      boolean roomOff) {}

  /** {@code way} is {@code 갈 때}, {@code 올 때} or empty; {@code name} is the line's own words. */
  record Ride(String way, String name, boolean ownCar, boolean off) {}

  /** {@code unknownNames}: names in the line that no token stands for. */
  record Reply(
      List<Ask> asks,
      List<String> unknownNames,
      boolean otherAsked,
      long inputTokens,
      long outputTokens) {}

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

  Reply read(Request request) throws Failure;
}
