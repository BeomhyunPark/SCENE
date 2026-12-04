package app.scene.event.group.auto;

import app.scene.event.group.auto.AssignModel.Person;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * The code side of auto assignment (DEC-100 §5–§7): checking the model's answer, evening out group
 * sizes, and the rule distribution used when the model is not. Groups are indexes in board order;
 * {@code fixed} holds the people already in each group (leader and members), who never move.
 */
final class Distribution {

  private Distribution() {}

  /** A group with the people already in it. */
  record Slot(List<Person> fixed) {}

  /**
   * The model's answer as person id → group index, or a failure when any group number is unknown, a
   * person is unknown or appears twice, or someone is missing. Nothing of a bad answer is used.
   */
  static Map<String, Integer> check(
      List<AssignModel.Placement> answer, Set<String> people, int groupCount)
      throws AssignModel.Failure {
    if (answer == null) {
      throw new AssignModel.Failure("empty");
    }
    Map<String, Integer> out = new LinkedHashMap<>();
    for (AssignModel.Placement placement : answer) {
      if (placement == null || placement.group() < 1 || placement.group() > groupCount) {
        throw new AssignModel.Failure("unknown group");
      }
      if (placement.people() == null) {
        throw new AssignModel.Failure("empty");
      }
      for (String id : placement.people()) {
        if (id == null || !people.contains(id.strip())) {
          throw new AssignModel.Failure("unknown person");
        }
        if (out.put(id.strip(), placement.group() - 1) != null) {
          throw new AssignModel.Failure("duplicate person");
        }
      }
    }
    if (out.size() != people.size()) {
      throw new AssignModel.Failure("missing person");
    }
    return out;
  }

  /**
   * Rule distribution (§7): people ordered by gender, then cohort, each go to the group with the
   * fewest people, then the fewest of their gender, then of their cohort, then the earliest.
   */
  static Map<String, Integer> rule(List<Slot> slots, List<Person> people) {
    List<List<Person>> members = members(slots);
    List<Person> order = new ArrayList<>(people);
    order.sort(
        Comparator.comparing(Person::gender)
            .thenComparing(Person::cohort, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Person::id));
    Map<String, Integer> out = new LinkedHashMap<>();
    for (Person person : order) {
      int best = 0;
      for (int i = 1; i < members.size(); i++) {
        if (better(members.get(i), members.get(best), person)) {
          best = i;
        }
      }
      members.get(best).add(person);
      out.put(person.id(), best);
    }
    return out;
  }

  private static boolean better(List<Person> a, List<Person> b, Person person) {
    if (a.size() != b.size()) {
      return a.size() < b.size();
    }
    int gender = Long.compare(same(a, person, Person::gender), same(b, person, Person::gender));
    if (gender != 0) {
      return gender < 0;
    }
    return same(a, person, Person::cohort) < same(b, person, Person::cohort);
  }

  /**
   * Evens out group sizes (§6): while the largest and smallest group differ by more than one, a
   * person placed in this run moves from the largest group that has one to the smallest group,
   * choosing whose gender, then cohort, the target has least of. Returns a new map.
   */
  static Map<String, Integer> balance(
      List<Slot> slots, List<Person> people, Map<String, Integer> placement) {
    Map<String, Person> byId = new HashMap<>();
    for (Person person : people) {
      byId.put(person.id(), person);
    }
    Map<String, Integer> out = new LinkedHashMap<>(placement);
    List<List<Person>> members = members(slots);
    List<List<Person>> placed = new ArrayList<>();
    for (int i = 0; i < slots.size(); i++) {
      placed.add(new ArrayList<>());
    }
    for (Map.Entry<String, Integer> entry : out.entrySet()) {
      Person person = byId.get(entry.getKey());
      members.get(entry.getValue()).add(person);
      placed.get(entry.getValue()).add(person);
    }
    while (true) {
      int smallest = 0;
      for (int i = 1; i < members.size(); i++) {
        if (members.get(i).size() < members.get(smallest).size()) {
          smallest = i;
        }
      }
      int source = -1;
      for (int i = 0; i < members.size(); i++) {
        if (placed.get(i).isEmpty() || members.get(i).size() - members.get(smallest).size() <= 1) {
          continue;
        }
        if (source < 0 || members.get(i).size() > members.get(source).size()) {
          source = i;
        }
      }
      if (source < 0) {
        return out;
      }
      List<Person> from = members.get(source);
      List<Person> to = members.get(smallest);
      Person mover = null;
      long moverScore = Long.MIN_VALUE;
      for (Person person : placed.get(source)) {
        long score =
            (same(from, person, Person::gender) - same(to, person, Person::gender)) * 1000
                + same(from, person, Person::cohort)
                - same(to, person, Person::cohort);
        if (score > moverScore) {
          mover = person;
          moverScore = score;
        }
      }
      from.remove(mover);
      placed.get(source).remove(mover);
      to.add(mover);
      placed.get(smallest).add(mover);
      out.put(Objects.requireNonNull(mover).id(), smallest);
    }
  }

  /** People sharing the person's value of {@code key}; a null value matches nobody. */
  private static long same(
      List<Person> group, Person person, java.util.function.Function<Person, String> key) {
    String value = key.apply(person);
    if (value == null) {
      return 0;
    }
    return group.stream().filter(other -> value.equals(key.apply(other))).count();
  }

  private static List<List<Person>> members(List<Slot> slots) {
    List<List<Person>> out = new ArrayList<>();
    for (Slot slot : slots) {
      out.add(new ArrayList<>(slot.fixed()));
    }
    return out;
  }

  /** The ids the request holds; for {@link #check}. */
  static Set<String> ids(List<Person> people) {
    Set<String> out = new HashSet<>();
    for (Person person : people) {
      out.add(person.id());
    }
    return out;
  }
}
