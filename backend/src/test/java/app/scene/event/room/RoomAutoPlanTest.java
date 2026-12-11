package app.scene.event.room;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.room.RoomAutoPlan.Person;
import app.scene.event.room.RoomAutoPlan.Placement;
import app.scene.event.room.RoomAutoPlan.Result;
import app.scene.event.room.RoomAutoPlan.Room;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** DEC-105 "자동 배정": the plan alone, no database. */
class RoomAutoPlanTest {

  private static final String M = "opt_male";
  private static final String F = "opt_female";

  private int seq;

  private UUID id() {
    return new UUID(0, ++seq);
  }

  private Room room(int order, Integer capacity, String gender, String... memberGenders) {
    List<String> members = new ArrayList<>();
    Collections.addAll(members, memberGenders);
    return new Room(id(), order, capacity, gender, members);
  }

  private List<Person> people(int count, String gender, UUID groupId, int groupOrder) {
    List<Person> out = new ArrayList<>();
    for (int i = 0; i < count; i++) {
      out.add(new Person(id(), "p" + seq, gender, groupId, groupOrder));
    }
    return out;
  }

  private static Map<UUID, UUID> roomOf(Result result) {
    Map<UUID, UUID> out = new HashMap<>();
    for (Placement placement : result.placements()) {
      out.put(placement.participantId(), placement.roomId());
    }
    return out;
  }

  private static Set<UUID> roomsOf(Result result, List<Person> who) {
    Map<UUID, UUID> roomOf = roomOf(result);
    Set<UUID> out = new HashSet<>();
    for (Person person : who) {
      out.add(roomOf.get(person.participantId()));
    }
    return out;
  }

  @Test
  void aWholeGroupGoesIntoOneRoomWhenItFits() {
    Room big = room(1, 6, M);
    Room small = room(2, 4, M);
    List<Person> group = people(4, M, id(), 1);

    Result result = RoomAutoPlan.plan(List.of(big, small), group);

    assertThat(result.noRoom()).isZero();
    assertThat(roomsOf(result, group)).containsExactly(small.roomId());
  }

  @Test
  void capacityIsNeverExceededAndABigGroupSplitsIntoAsFewRoomsAsPossible() {
    Room a = room(1, 4, M);
    Room b = room(2, 4, M);
    Room c = room(3, 2, M);
    List<Person> group = people(7, M, id(), 1);

    Result result = RoomAutoPlan.plan(List.of(a, b, c), group);

    assertThat(result.noRoom()).isZero();
    assertThat(roomsOf(result, group)).hasSize(2);
    Map<UUID, Integer> count = new HashMap<>();
    roomOf(result).values().forEach(r -> count.merge(r, 1, Integer::sum));
    assertThat(count.getOrDefault(a.roomId(), 0)).isLessThanOrEqualTo(4);
    assertThat(count.getOrDefault(b.roomId(), 0)).isLessThanOrEqualTo(4);
    assertThat(count.getOrDefault(c.roomId(), 0)).isLessThanOrEqualTo(2);
  }

  @Test
  void leftoverBedsAreFilledWithASmallerGroupInsteadOfSplittingIt() {
    Room a = room(1, 6, null);
    Room b = room(2, 6, null);
    List<Person> four = people(4, M, id(), 1);
    List<Person> two = people(2, M, id(), 2);
    List<Person> five = people(5, M, id(), 3);

    Result result = RoomAutoPlan.plan(List.of(a, b), concat(four, two, five));

    assertThat(result.noRoom()).isZero();
    assertThat(roomsOf(result, four)).hasSize(1);
    assertThat(roomsOf(result, two)).hasSize(1);
    assertThat(roomsOf(result, five)).hasSize(1);
    assertThat(roomsOf(result, two)).isEqualTo(roomsOf(result, four));
  }

  @Test
  void theGenderSplitHoldsAndAnUnsplitRoomTakesOneGender() {
    Room men = room(1, 4, M);
    Room women = room(2, 4, F);
    Room open1 = room(3, 4, null);
    Room open2 = room(4, 4, null);
    UUID group = id();
    List<Person> boys = people(6, M, group, 1);
    List<Person> girls = people(6, F, group, 1);

    Result result = RoomAutoPlan.plan(List.of(men, women, open1, open2), concat(boys, girls));

    assertThat(result.noRoom()).isZero();
    assertThat(roomsOf(result, boys)).doesNotContain(women.roomId());
    assertThat(roomsOf(result, girls)).doesNotContain(men.roomId());
    Set<UUID> shared = new HashSet<>(roomsOf(result, boys));
    shared.retainAll(roomsOf(result, girls));
    assertThat(shared).isEmpty();
  }

  @Test
  void aGroupAlreadyInARoomFillsThatRoomFirst() {
    // Checklist 12-10 숙소-29: 301 men (4), 302 women (2), 303 and 304 unsplit (2 each); 2조 최지은 is
    // already in 303. 2조 윤서진 joins her there instead of taking the women's room.
    UUID group2 = id();
    UUID group3 = id();
    Room men = room(1, 4, M);
    Room women = room(2, 2, F);
    Room withJieun = new Room(id(), 3, 2, null, List.of(F), Set.of(group2));
    Room other = room(4, 2, null);
    List<Person> seojin = people(1, F, group2, 2);
    List<Person> group3Women = people(1, F, group3, 3);
    List<Person> everyone = new ArrayList<>(seojin);
    everyone.addAll(group3Women);

    Result result = RoomAutoPlan.plan(List.of(men, women, withJieun, other), everyone);

    assertThat(result.noRoom()).isZero();
    assertThat(roomsOf(result, seojin)).containsExactly(withJieun.roomId());
    assertThat(roomsOf(result, group3Women)).containsExactly(women.roomId());
  }

  @Test
  void aGroupAlreadyInARoomFillsItsFreeBedsBeforeSplittingElsewhere() {
    UUID group = id();
    Room withMember = new Room(id(), 1, 3, M, List.of(M), Set.of(group));
    Room big = room(2, 6, M);
    List<Person> rest = people(4, M, group, 1);

    Result result = RoomAutoPlan.plan(List.of(withMember, big), rest);

    assertThat(result.noRoom()).isZero();
    assertThat(roomOf(result).values().stream().filter(withMember.roomId()::equals).count())
        .isEqualTo(2);
  }

  @Test
  void aPersonWithoutGenderIsLeftForTheOperator() {
    Room open = room(1, 4, null);
    List<Person> unknown = people(3, null, null, 0);
    List<Person> boys = people(1, M, null, 0);

    Result result = RoomAutoPlan.plan(List.of(open), concat(unknown, boys));

    assertThat(result.noGender()).isEqualTo(3);
    assertThat(result.noRoom()).isZero();
    assertThat(result.placements()).hasSize(1);
    assertThat(roomsOf(result, boys)).containsExactly(open.roomId());
  }

  @Test
  void bedsAlreadyTakenCountAndARoomThatWouldMixGendersIsNotUsed() {
    Room half = room(1, 4, null, M, M);
    Room mixed = room(2, 10, null, M, F);
    Room noCapacity = room(3, null, null);
    Room womenAlready = room(4, 4, null, F);
    Room withoutGender = room(5, 4, null, (String) null);
    Room menRoomWithAWoman = room(6, 4, M, F);
    List<Person> boys = people(5, M, id(), 1);

    Result result =
        RoomAutoPlan.plan(
            List.of(half, mixed, noCapacity, womenAlready, withoutGender, menRoomWithAWoman), boys);

    assertThat(roomsOf(result, boys)).containsOnly(half.roomId(), null);
    assertThat(result.placements()).hasSize(2);
    assertThat(result.noRoom()).isEqualTo(3);
  }

  @Test
  void everyRoomHoldsOneGender() {
    List<Room> rooms = new ArrayList<>();
    for (int i = 0; i < 10; i++) {
      rooms.add(
          i % 4 == 3
              ? room(i, 4, null, i % 2 == 0 ? M : F)
              : room(i, 2 + (i % 3), i % 4 == 0 ? M : i % 4 == 1 ? F : null));
    }
    Map<UUID, String> genderOf = new HashMap<>();
    List<Person> all = new ArrayList<>();
    for (int g = 0; g < 5; g++) {
      UUID group = id();
      all.addAll(people(1 + g, M, group, g));
      all.addAll(people(2 + (g % 3), F, group, g));
    }
    all.forEach(p -> genderOf.put(p.participantId(), p.genderId()));

    Result result = RoomAutoPlan.plan(rooms, all);

    for (Room room : rooms) {
      Set<String> genders = new HashSet<>(room.memberGenders());
      for (Placement placement : result.placements()) {
        if (placement.roomId().equals(room.roomId())) {
          genders.add(genderOf.get(placement.participantId()));
        }
      }
      assertThat(genders).hasSizeLessThanOrEqualTo(1);
      if (room.genderOptionId() != null) {
        assertThat(genders).isSubsetOf(room.genderOptionId());
      }
    }
  }

  @Test
  void bigPiecesTakeWholeRoomsSoFewGroupsShareARoom() {
    Room a = room(1, 4, M);
    Room b = room(2, 4, M);
    Room c = room(3, 4, M);
    List<Person> five = people(5, M, id(), 1);
    List<Person> three = people(3, M, id(), 2);
    List<Person> twoA = people(2, M, id(), 3);
    List<Person> twoB = people(2, M, id(), 4);
    List<List<Person>> groups = List.of(five, three, twoA, twoB);

    Result result = RoomAutoPlan.plan(List.of(a, b, c), concat(five, three, twoA, twoB));

    assertThat(result.noRoom()).isZero();
    assertThat(roomsOf(result, five)).hasSize(2);
    for (List<Person> group : List.of(three, twoA, twoB)) {
      assertThat(roomsOf(result, group)).hasSize(1);
    }
    Map<UUID, Set<Integer>> groupsInRoom = new HashMap<>();
    Map<UUID, UUID> roomOf = roomOf(result);
    for (int g = 0; g < groups.size(); g++) {
      for (Person person : groups.get(g)) {
        groupsInRoom
            .computeIfAbsent(roomOf.get(person.participantId()), k -> new HashSet<>())
            .add(g);
      }
    }
    assertThat(groupsInRoom.get(a.roomId())).hasSize(1);
    assertThat(groupsInRoom.values())
        .allSatisfy(set -> assertThat(set).hasSizeLessThanOrEqualTo(2));
  }

  @Test
  void peopleWithoutAGroupComeLast() {
    Room a = room(1, 4, M);
    List<Person> loose = people(2, M, null, 0);
    List<Person> group = people(3, M, id(), 1);

    Result result = RoomAutoPlan.plan(List.of(a), concat(loose, group));

    assertThat(roomsOf(result, group)).containsExactly(a.roomId());
    assertThat(result.placements()).hasSize(4);
    assertThat(result.noRoom()).isEqualTo(1);
  }

  @Test
  void theSameInputGivesTheSameResultInAnyOrder() {
    List<Room> rooms = new ArrayList<>();
    for (int i = 0; i < 12; i++) {
      rooms.add(room(i, 3 + (i % 4), i % 3 == 0 ? M : i % 3 == 1 ? F : null));
    }
    List<Person> all = new ArrayList<>();
    for (int g = 0; g < 6; g++) {
      UUID group = id();
      all.addAll(people(2 + g, M, group, g));
      all.addAll(people(3 + (g % 2), F, group, g));
    }
    all.addAll(people(3, null, null, 0));

    Result first = RoomAutoPlan.plan(rooms, all);
    List<Person> shuffled = new ArrayList<>(all);
    Collections.shuffle(shuffled, new Random(7));
    Result second = RoomAutoPlan.plan(rooms, shuffled);

    assertThat(roomOf(second)).isEqualTo(roomOf(first));
    assertThat(second.noRoom()).isEqualTo(first.noRoom());
    assertThat(second.noGender()).isEqualTo(3);
  }

  @SafeVarargs
  private static List<Person> concat(List<Person>... lists) {
    List<Person> out = new ArrayList<>();
    for (List<Person> list : lists) {
      out.addAll(list);
    }
    return out;
  }
}
