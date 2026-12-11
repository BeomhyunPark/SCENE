package app.scene.event.group.auto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.event.group.auto.AssignModel.Person;
import app.scene.event.group.auto.AssignModel.Placement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Checking, evening out and the rule distribution (DEC-103 §5–§7). */
class DistributionTest {

  @Test
  void aCompleteAnswerIsKept() throws Exception {
    List<Person> people = people(3);
    Map<String, Integer> plan =
        Distribution.check(
            List.of(new Placement(1, List.of("P1", " P3")), new Placement(2, List.of("P2"))),
            Distribution.ids(people),
            2);
    assertThat(plan).containsEntry("P1", 0).containsEntry("P3", 0).containsEntry("P2", 1);
  }

  @Test
  void unknownDuplicateOrMissingNumbersThrowTheWholeAnswerAway() {
    List<Person> people = people(3);
    var ids = Distribution.ids(people);
    assertThatThrownBy(
            () ->
                Distribution.check(
                    List.of(new Placement(1, List.of("P1", "P2", "P3", "P9"))), ids, 2))
        .hasMessage("unknown person");
    assertThatThrownBy(
            () ->
                Distribution.check(
                    List.of(
                        new Placement(1, List.of("P1", "P2")),
                        new Placement(2, List.of("P2", "P3"))),
                    ids,
                    2))
        .hasMessage("duplicate person");
    assertThatThrownBy(
            () -> Distribution.check(List.of(new Placement(1, List.of("P1", "P2"))), ids, 2))
        .hasMessage("missing person");
    assertThatThrownBy(
            () -> Distribution.check(List.of(new Placement(3, List.of("P1", "P2", "P3"))), ids, 2))
        .hasMessage("unknown group");
    assertThatThrownBy(() -> Distribution.check(null, ids, 2)).hasMessage("empty");
  }

  @Test
  void ruleSpreadsGenderAndCohortAndKeepsSizesEven() {
    // Three groups with one leader each; 12 men and 12 women in four cohorts.
    List<Distribution.Slot> slots = new ArrayList<>();
    for (int i = 0; i < 3; i++) {
      slots.add(
          new Distribution.Slot(List.of(new Person(null, i == 0 ? "여" : "남", "Y1", null, "FULL"))));
    }
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < 24; i++) {
      people.add(
          new Person("P" + (i + 1), i % 2 == 0 ? "남" : "여", "Y" + (i % 4 + 1), null, "FULL"));
    }
    Map<String, Integer> plan = Distribution.rule(slots, people);
    assertThat(plan).hasSize(24);
    int[] size = new int[3];
    int[] men = new int[3];
    Map<String, int[]> cohorts = new HashMap<>();
    for (Person person : people) {
      int g = plan.get(person.id());
      size[g]++;
      if (person.gender().equals("남")) {
        men[g]++;
      }
      cohorts.computeIfAbsent(person.cohort(), c -> new int[3])[g]++;
    }
    assertThat(size).containsExactly(8, 8, 8);
    for (int count : men) {
      assertThat(count).isBetween(3, 5);
    }
    // Six people per cohort: two in each group.
    for (int[] perGroup : cohorts.values()) {
      assertThat(perGroup).containsExactly(2, 2, 2);
    }
  }

  @Test
  void balanceMovesOnlyNewPeopleUntilSizesDifferByOne() {
    List<Distribution.Slot> slots =
        List.of(
            new Distribution.Slot(
                List.of(
                    new Person(null, "남", "Y1", null, "FULL"),
                    new Person(null, "남", "Y1", null, "FULL"))),
            new Distribution.Slot(List.of(new Person(null, "여", "Y2", null, "FULL"))));
    List<Person> people = people(5);
    Map<String, Integer> lopsided = new HashMap<>();
    for (Person person : people) {
      lopsided.put(person.id(), 0);
    }
    Map<String, Integer> plan = Distribution.balance(slots, people, lopsided);
    long first = plan.values().stream().filter(g -> g == 0).count() + 2;
    long second = plan.values().stream().filter(g -> g == 1).count() + 1;
    assertThat(Math.abs(first - second)).isLessThanOrEqualTo(1);
    assertThat(first + second).isEqualTo(8);
  }

  private static List<Person> people(int count) {
    List<Person> out = new ArrayList<>();
    for (int i = 0; i < count; i++) {
      out.add(new Person("P" + (i + 1), i % 2 == 0 ? "남" : "여", "Y" + (i % 3 + 1), null, "FULL"));
    }
    return out;
  }

  // DEC-123: pairs kept apart.

  private static List<Distribution.Slot> emptySlots(int count) {
    List<Distribution.Slot> slots = new ArrayList<>();
    for (int i = 0; i < count; i++) {
      slots.add(new Distribution.Slot(new ArrayList<>()));
    }
    return slots;
  }

  @Test
  void theRuleKeepsPairsApartBeforeEvenness() {
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < 6; i++) {
      people.add(new Person("P" + (i + 1), "남", "Y1", null, "FULL"));
    }
    // P1 with P2, P2 with P3, P1 with P3: three different groups. P4 must avoid group 0.
    Distribution.Apart apart =
        Distribution.Apart.of(
            List.of(
                new AssignModel.Apart("P1", "P2"),
                new AssignModel.Apart("P2", "P3"),
                new AssignModel.Apart("P1", "P3")),
            List.of(new AssignModel.Away("P4", 1)));
    Map<String, Integer> plan = Distribution.rule(emptySlots(3), people, apart);
    assertThat(java.util.Set.of(plan.get("P1"), plan.get("P2"), plan.get("P3"))).hasSize(3);
    assertThat(plan.get("P4")).isNotZero();
    assertThat(apart.together(plan)).isZero();
  }

  @Test
  void repairMovesPeopleOutOfAClashAndBalanceDoesNotMakeOne() {
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < 6; i++) {
      people.add(new Person("P" + (i + 1), i % 2 == 0 ? "남" : "여", null, null, "FULL"));
    }
    Distribution.Apart apart =
        Distribution.Apart.of(
            List.of(new AssignModel.Apart("P1", "P2"), new AssignModel.Apart("P3", "P4")),
            List.of());
    Map<String, Integer> lopsided = new HashMap<>();
    for (Person person : people) {
      lopsided.put(person.id(), 0);
    }
    assertThat(apart.together(lopsided)).isEqualTo(2);
    List<Distribution.Slot> slots = emptySlots(2);
    Map<String, Integer> repaired = Distribution.repair(slots, people, lopsided, apart);
    assertThat(apart.together(repaired)).isZero();
    Map<String, Integer> even = Distribution.balance(slots, people, repaired, apart);
    assertThat(apart.together(even)).isZero();
    long first = even.values().stream().filter(g -> g == 0).count();
    assertThat(first).isEqualTo(3);
  }

  @Test
  void aClashThatCannotBeAvoidedStaysAndIsCounted() {
    // One group only: the pair has nowhere else to go.
    List<Person> people =
        List.of(
            new Person("P1", "남", null, null, "FULL"), new Person("P2", "여", null, null, "FULL"));
    Distribution.Apart apart =
        Distribution.Apart.of(List.of(new AssignModel.Apart("P1", "P2")), List.of());
    List<Distribution.Slot> slots = emptySlots(1);
    Map<String, Integer> plan =
        Distribution.balance(
            slots,
            people,
            Distribution.repair(slots, people, Distribution.rule(slots, people, apart), apart),
            apart);
    assertThat(plan).containsEntry("P1", 0).containsEntry("P2", 0);
    assertThat(apart.together(plan)).isEqualTo(1);
  }

  @Test
  void aGroupLedByThePairIsNeverChosenNorMovedInto() {
    List<Person> people = new ArrayList<>();
    for (int i = 0; i < 6; i++) {
      people.add(new Person("P" + (i + 1), "남", null, null, "FULL"));
    }
    // P1 must never be in group 0, even though group 0 is empty and the others are not.
    Distribution.Apart apart =
        Distribution.Apart.of(List.of(), List.of(), Map.of("P1", java.util.Set.of(0)));
    List<Distribution.Slot> slots = emptySlots(2);
    Map<String, Integer> plan = Distribution.rule(slots, people, apart);
    assertThat(plan.get("P1")).isEqualTo(1);
    Map<String, Integer> lopsided = new HashMap<>();
    for (Person person : people) {
      lopsided.put(person.id(), 1);
    }
    lopsided.put("P1", 0);
    Map<String, Integer> fixed =
        Distribution.balance(
            slots, people, Distribution.repair(slots, people, lopsided, apart), apart);
    assertThat(fixed.get("P1")).isEqualTo(1);
    assertThat(fixed.values().stream().filter(g -> g == 0).count()).isEqualTo(3);
  }
}
