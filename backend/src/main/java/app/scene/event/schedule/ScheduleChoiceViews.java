package app.scene.event.schedule;

import java.util.List;
import java.util.UUID;

/** Shapes of the 선택 특강 routes (DEC-189). */
public final class ScheduleChoiceViews {

  private ScheduleChoiceViews() {}

  /**
   * What the operator reads. {@code version} is 0 before the first save. {@code open}: participants
   * can pick now. {@code started}: the item began, so it is closed for good. {@code published}:
   * participants have the item on their timetable; until then nobody can pick or be told. {@code
   * unpicked}: people the item is for, there that day, without a pick.
   */
  public record State(
      UUID itemId,
      int version,
      boolean open,
      boolean started,
      boolean published,
      List<Counted> choices,
      int unpicked) {
    public State {
      choices = List.copyOf(choices);
    }
  }

  public record Counted(
      UUID choiceId, String title, String speaker, String place, int capacity, int picked) {}

  public record People(List<Person> people) {
    public People {
      people = List.copyOf(people);
    }
  }

  /** {@code choiceId} is null for someone who has not picked. */
  public record Person(UUID participantId, String name, String cohort, UUID choiceId) {}

  public record Reminded(int notifiedCount) {}

  /** What a participant reads on the pick screen. Closed: only their own pick is listed. */
  public record Offer(UUID itemId, boolean open, UUID pickedId, List<Offered> choices) {
    public Offer {
      choices = List.copyOf(choices);
    }
  }

  /** {@code left}: seats not taken, never below 0. */
  public record Offered(UUID choiceId, String title, String speaker, String place, int left) {}

  /**
   * {@code choice} of a participant's timetable item. {@code asked}: open, nothing picked, and the
   * person is there that day, so 홈 asks for it.
   */
  public record OnItem(boolean open, boolean asked, Picked picked) {}

  public record Picked(String title, String speaker, String place) {}
}
