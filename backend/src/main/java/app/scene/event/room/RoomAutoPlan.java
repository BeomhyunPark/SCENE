package app.scene.event.room;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * "자동 배정" of rooms (DEC-105): a plain code plan, no AI and nothing leaves the server. It only
 * places the people it is given (the caller passes unassigned active participants who sleep over or
 * are unknown) into free beds; people already in a room are never moved.
 *
 * <p>Rules, in order:
 *
 * <ol>
 *   <li>Every room the plan touches holds one gender only (absolute rule, user decision
 *       2026-12-04). A person without a shown gender is not placed at all ({@code noGender}): the
 *       operator places them by hand. A room whose people already mix genders, or include someone
 *       without a gender, or someone of another gender than its split, is not used.
 *   <li>A room's gender split and capacity are never broken. A room without a capacity is not used
 *       (how many fit is unknown). A room without a split takes the gender of the people already in
 *       it, or of the first people the plan puts in it.
 *   <li>Groups mix as little as possible, with no fixed limit. People of the same group and gender
 *       go into one room when it fits (the fullest room that still fits, rooms already of that
 *       gender first). When no room fits, the group fills the room with the most free beds and the
 *       rest goes on the same way, so it splits into as few rooms as possible. Bigger groups go
 *       first, so the big pieces take whole rooms and only small pieces share. A room that already
 *       holds someone of the same group comes before any other room, so a group already in a room
 *       fills that room's free beds first (checklist 12-10 숙소-29). People without a group go after
 *       every group of their gender. Genders go by headcount.
 *   <li>People who do not fit anywhere stay unassigned ({@code noRoom}).
 * </ol>
 *
 * <p>The same input gives the same output: every choice breaks ties by room order, group order,
 * name and id.
 */
final class RoomAutoPlan {

  private RoomAutoPlan() {}

  /**
   * A person to place. {@code genderId} null is "no gender"; {@code groupId} null is "no group".
   */
  record Person(UUID participantId, String name, String genderId, UUID groupId, int groupOrder) {}

  /**
   * A room of the working copy. {@code memberGenders} holds the gender of each active person
   * already in the room (null for no gender), so its size is the beds taken. {@code memberGroups}
   * holds the groups of the people already in the room.
   */
  record Room(
      UUID roomId,
      int sortOrder,
      Integer capacity,
      String genderOptionId,
      List<String> memberGenders,
      Set<UUID> memberGroups) {

    Room(
        UUID roomId,
        int sortOrder,
        Integer capacity,
        String genderOptionId,
        List<String> memberGenders) {
      this(roomId, sortOrder, capacity, genderOptionId, memberGenders, Set.of());
    }
  }

  record Placement(UUID participantId, UUID roomId) {}

  record Result(List<Placement> placements, int noRoom, int noGender) {}

  static Result plan(List<Room> rooms, List<Person> people) {
    List<Bin> bins = new ArrayList<>();
    for (Room room : rooms) {
      if (room.capacity() == null) {
        continue;
      }
      int free = room.capacity() - room.memberGenders().size();
      if (free <= 0) {
        continue;
      }
      Set<String> present = new HashSet<>();
      boolean someoneWithoutGender = false;
      for (String gender : room.memberGenders()) {
        if (gender == null) {
          someoneWithoutGender = true;
        } else {
          present.add(gender);
        }
      }
      if (someoneWithoutGender || present.size() > 1) {
        continue;
      }
      String already = present.isEmpty() ? null : present.iterator().next();
      if (room.genderOptionId() != null) {
        if (already == null || already.equals(room.genderOptionId())) {
          bins.add(new Bin(room, free, room.genderOptionId(), room.memberGroups()));
        }
        continue;
      }
      bins.add(new Bin(room, free, already, room.memberGroups()));
    }

    Map<String, List<Person>> byGender = new LinkedHashMap<>();
    int noGender = 0;
    for (Person person : people) {
      if (person.genderId() == null) {
        noGender++;
      } else {
        byGender.computeIfAbsent(person.genderId(), k -> new ArrayList<>()).add(person);
      }
    }
    List<String> genders = new ArrayList<>(byGender.keySet());
    genders.sort(Comparator.comparing((String g) -> -byGender.get(g).size()).thenComparing(g -> g));

    List<Placement> placements = new ArrayList<>();
    int noRoom = 0;
    for (String gender : genders) {
      for (List<Person> chunk : chunks(byGender.get(gender))) {
        noRoom += place(gender, chunk, bins, placements);
      }
    }
    return new Result(placements, noRoom, noGender);
  }

  /** Groups of one gender, biggest first, then group order and id; people without a group last. */
  private static List<List<Person>> chunks(List<Person> people) {
    Map<UUID, List<Person>> byGroup = new LinkedHashMap<>();
    List<Person> noGroup = new ArrayList<>();
    for (Person person : people) {
      if (person.groupId() == null) {
        noGroup.add(person);
      } else {
        byGroup.computeIfAbsent(person.groupId(), k -> new ArrayList<>()).add(person);
      }
    }
    List<List<Person>> out = new ArrayList<>(byGroup.values());
    out.sort(
        Comparator.comparing((List<Person> c) -> -c.size())
            .thenComparing(c -> c.get(0).groupOrder())
            .thenComparing(c -> c.get(0).groupId().toString()));
    if (!noGroup.isEmpty()) {
      out.add(noGroup);
    }
    Comparator<Person> byName =
        Comparator.comparing(Person::name, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(p -> p.participantId().toString());
    for (List<Person> chunk : out) {
      chunk.sort(byName);
    }
    return out;
  }

  /** Places one chunk; returns how many found no bed. */
  private static int place(String gender, List<Person> chunk, List<Bin> bins, List<Placement> out) {
    UUID group = chunk.get(0).groupId();
    int next = 0;
    while (next < chunk.size()) {
      int left = chunk.size() - next;
      List<Bin> open = new ArrayList<>();
      for (Bin bin : bins) {
        if (bin.free > 0 && (Objects.equals(bin.key, gender) || bin.key == null)) {
          open.add(bin);
        }
      }
      if (open.isEmpty()) {
        return left;
      }
      Comparator<Bin> keyedFirst = Comparator.comparing(bin -> bin.key == null);
      Comparator<Bin> roomOrder =
          Comparator.comparing((Bin bin) -> bin.room.sortOrder())
              .thenComparing(bin -> bin.room.roomId().toString());
      // A room that already holds this group takes it first (the most free beds of those rooms).
      Bin withGroup =
          group == null
              ? null
              : open.stream()
                  .filter(bin -> bin.groups.contains(group))
                  .min(Comparator.comparing((Bin bin) -> -bin.free).thenComparing(roomOrder))
                  .orElse(null);
      Bin target =
          withGroup != null
              ? withGroup
              : open.stream()
                  .filter(bin -> bin.free >= left)
                  .min(keyedFirst.thenComparing(bin -> bin.free).thenComparing(roomOrder))
                  .orElseGet(
                      () ->
                          open.stream()
                              .min(
                                  Comparator.comparing((Bin bin) -> -bin.free)
                                      .thenComparing(keyedFirst)
                                      .thenComparing(roomOrder))
                              .orElseThrow());
      int take = Math.min(left, target.free);
      for (int i = 0; i < take; i++) {
        out.add(new Placement(chunk.get(next + i).participantId(), target.room.roomId()));
      }
      next += take;
      target.free -= take;
      target.key = gender;
      if (group != null) {
        target.groups.add(group);
      }
    }
    return 0;
  }

  private static final class Bin {
    final Room room;
    int free;
    String key;
    final Set<UUID> groups;

    Bin(Room room, int free, String key, Set<UUID> groups) {
      this.room = room;
      this.free = free;
      this.key = key;
      this.groups = new HashSet<>(groups);
    }
  }
}
