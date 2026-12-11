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
 * The code side of auto assignment (DEC-103 §5–§7): checking the model's answer, evening out group
 * sizes, and the rule distribution used when the model is not. Groups are indexes in board order;
 * {@code fixed} holds the people already in each group (leader and members), who never move. Pairs
 * kept apart (DEC-123, {@link Apart}) come before every balance: the rule distribution avoids them,
 * {@link #repair} moves people out of a clash in the model's answer, and {@link #balance} never
 * evens sizes by making a clash.
 */
final class Distribution {

  private Distribution() {}

  /** A group with the people already in it. */
  record Slot(List<Person> fixed) {}

  /**
   * Pairs kept apart (DEC-123) in request numbers: {@code people} links two numbers placed in this
   * run (both ways), {@code groups} holds the group indexes a number should avoid because the other
   * of its pair is already fixed there, and {@code never} the indexes it must never take because
   * the other is that group's leader or deputy (§2-1). A {@code never} clash weighs {@link #NEVER},
   * more than every other clash together, so no choice below ever takes one while another group is
   * open; the caller leaves out anyone with no open group.
   */
  record Apart(
      Map<String, Set<String>> people,
      Map<String, Set<Integer>> groups,
      Map<String, Set<Integer>> never) {

    static final int NEVER = 1_000;

    static final Apart NONE = new Apart(Map.of(), Map.of(), Map.of());

    static Apart of(List<AssignModel.Apart> pairs, List<AssignModel.Away> away) {
      return of(pairs, away, Map.of());
    }

    /** From the model request's lists; {@code away} groups are 1-based as the model sees them. */
    static Apart of(
        List<AssignModel.Apart> pairs,
        List<AssignModel.Away> away,
        Map<String, Set<Integer>> never) {
      Map<String, Set<String>> people = new HashMap<>();
      for (AssignModel.Apart pair : pairs) {
        people.computeIfAbsent(pair.first(), key -> new HashSet<>()).add(pair.second());
        people.computeIfAbsent(pair.second(), key -> new HashSet<>()).add(pair.first());
      }
      Map<String, Set<Integer>> groups = new HashMap<>();
      for (AssignModel.Away item : away) {
        groups.computeIfAbsent(item.person(), key -> new HashSet<>()).add(item.group() - 1);
      }
      return new Apart(people, groups, never);
    }

    /**
     * How many of the person's pairs would share {@code group} with them under {@code placement}.
     */
    int clashes(String id, int group, Map<String, Integer> placement) {
      int out = groups.getOrDefault(id, Set.of()).contains(group) ? 1 : 0;
      if (never.getOrDefault(id, Set.of()).contains(group)) {
        out += NEVER;
      }
      for (String other : people.getOrDefault(id, Set.of())) {
        Integer at = placement.get(other);
        if (at != null && at == group) {
          out++;
        }
      }
      return out;
    }

    /** Pairs sharing a group under {@code placement}, each counted once. */
    int together(Map<String, Integer> placement) {
      int twice = 0;
      int fixed = 0;
      for (Map.Entry<String, Integer> entry : placement.entrySet()) {
        for (String other : people.getOrDefault(entry.getKey(), Set.of())) {
          if (entry.getValue().equals(placement.get(other))) {
            twice++;
          }
        }
        if (groups.getOrDefault(entry.getKey(), Set.of()).contains(entry.getValue())) {
          fixed++;
        }
      }
      return twice / 2 + fixed;
    }
  }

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

  static Map<String, Integer> rule(List<Slot> slots, List<Person> people) {
    return rule(slots, people, Apart.NONE);
  }

  /**
   * Rule distribution (§7): people ordered by gender, then cohort, each go to the group with the
   * fewest of their pairs kept apart (DEC-123), then the fewest people, then the fewest of their
   * gender, then of their cohort, then the earliest.
   */
  static Map<String, Integer> rule(List<Slot> slots, List<Person> people, Apart apart) {
    List<List<Person>> members = members(slots);
    List<Person> order = new ArrayList<>(people);
    order.sort(
        Comparator.comparing(Person::gender)
            .thenComparing(Person::cohort, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Person::id));
    Map<String, Integer> out = new LinkedHashMap<>();
    for (Person person : order) {
      int best = 0;
      int bestClashes = apart.clashes(person.id(), 0, out);
      for (int i = 1; i < members.size(); i++) {
        int clashes = apart.clashes(person.id(), i, out);
        if (clashes < bestClashes
            || (clashes == bestClashes && better(members.get(i), members.get(best), person))) {
          best = i;
          bestClashes = clashes;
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
   * Moves people placed in this run out of a group where one of their pairs kept apart is
   * (DEC-123), to the group with the fewest clashes for them, then the fewest people, then the
   * fewest of their gender, then the earliest. A person stays when no group has fewer clashes.
   * Returns a new map.
   */
  static Map<String, Integer> repair(
      List<Slot> slots, List<Person> people, Map<String, Integer> placement, Apart apart) {
    Map<String, Integer> out = new LinkedHashMap<>(placement);
    if (apart.people().isEmpty() && apart.groups().isEmpty() && apart.never().isEmpty()) {
      return out;
    }
    Map<String, Person> byId = new HashMap<>();
    for (Person person : people) {
      byId.put(person.id(), person);
    }
    List<List<Person>> members = members(slots);
    for (Map.Entry<String, Integer> entry : out.entrySet()) {
      members.get(entry.getValue()).add(byId.get(entry.getKey()));
    }
    boolean moved = true;
    for (int pass = 0; moved && pass < 3; pass++) {
      moved = false;
      for (Person person : people) {
        int at = out.get(person.id());
        int now = apart.clashes(person.id(), at, out);
        if (now == 0) {
          continue;
        }
        int best = -1;
        int bestClashes = now;
        for (int i = 0; i < members.size(); i++) {
          if (i == at) {
            continue;
          }
          int clashes = apart.clashes(person.id(), i, out);
          if (clashes < bestClashes
              || (best >= 0
                  && clashes == bestClashes
                  && better(members.get(i), members.get(best), person))) {
            best = i;
            bestClashes = clashes;
          }
        }
        if (best >= 0) {
          members.get(at).remove(person);
          members.get(best).add(person);
          out.put(person.id(), best);
          moved = true;
        }
      }
    }
    return out;
  }

  static Map<String, Integer> balance(
      List<Slot> slots, List<Person> people, Map<String, Integer> placement) {
    return balance(slots, people, placement, Apart.NONE);
  }

  /**
   * Evens out group sizes (§6): while the largest and smallest group differ by more than one, a
   * person placed in this run moves from the largest group that has one to the smallest group,
   * choosing whose gender, then cohort, the target has least of. A move never gives the mover more
   * clashes with their pairs kept apart (DEC-123) than they had; when no such move is left the
   * sizes stay as they are, so a pair can leave a difference of more than one. Returns a new map.
   */
  static Map<String, Integer> balance(
      List<Slot> slots, List<Person> people, Map<String, Integer> placement, Apart apart) {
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
      int min = Integer.MAX_VALUE;
      for (List<Person> group : members) {
        min = Math.min(min, group.size());
      }
      List<Integer> sources = new ArrayList<>();
      List<Integer> targets = new ArrayList<>();
      for (int i = 0; i < members.size(); i++) {
        if (members.get(i).size() == min) {
          targets.add(i);
        }
        if (!placed.get(i).isEmpty() && members.get(i).size() - min > 1) {
          sources.add(i);
        }
      }
      // Largest first; earliest among equals, as the first largest was before DEC-123.
      sources.sort(Comparator.comparing((Integer i) -> -members.get(i).size()));
      Person mover = null;
      int source = -1;
      int target = -1;
      for (int from : sources) {
        for (int to : targets) {
          mover = mover(members.get(from), members.get(to), placed.get(from), from, to, out, apart);
          if (mover != null) {
            source = from;
            target = to;
            break;
          }
        }
        if (mover != null) {
          break;
        }
      }
      if (mover == null) {
        return out;
      }
      members.get(source).remove(mover);
      placed.get(source).remove(mover);
      members.get(target).add(mover);
      placed.get(target).add(mover);
      out.put(Objects.requireNonNull(mover).id(), target);
    }
  }

  /**
   * Who of {@code candidates} moves from {@code from} to {@code to}: someone the move does not give
   * more clashes, with the fewest clashes after it, then whose gender, then cohort, the target has
   * least of. Null when everyone would clash more.
   */
  private static Person mover(
      List<Person> from,
      List<Person> to,
      List<Person> candidates,
      int fromIndex,
      int toIndex,
      Map<String, Integer> placement,
      Apart apart) {
    Person out = null;
    long outScore = Long.MIN_VALUE;
    for (Person person : candidates) {
      int before = apart.clashes(person.id(), fromIndex, placement);
      int after = apart.clashes(person.id(), toIndex, placement);
      if (after > before) {
        continue;
      }
      long score =
          -after * 1_000_000L
              + (same(from, person, Person::gender) - same(to, person, Person::gender)) * 1000
              + same(from, person, Person::cohort)
              - same(to, person, Person::cohort);
      if (score > outScore) {
        out = person;
        outScore = score;
      }
    }
    return out;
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
