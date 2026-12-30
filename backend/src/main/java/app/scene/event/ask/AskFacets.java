package app.scene.event.ask;

import app.scene.event.application.ApplicationTable;
import app.scene.event.application.ApplicationTable.Column;
import app.scene.event.application.ApplicationTable.Slot;
import app.scene.event.ask.AskFacet.Place;
import app.scene.event.ask.AskFacet.State;
import app.scene.event.checkin.CheckInService.Standing;
import app.scene.event.fee.FeeViews;
import app.scene.event.group.BoardParticipant;
import app.scene.event.group.Group;
import app.scene.event.group.GroupBoard;
import app.scene.event.group.PublishedGroups;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RideViews;
import app.scene.event.room.Lodging;
import app.scene.event.room.RoomViews;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * Loads the facets one ask needs, each from the screen that owns it: the working copy for one who
 * edits it, what was published for one who only reads that. Stops with the refusal sentence.
 */
final class AskFacets {

  static final String NONE = "NONE";
  static final String ARRIVAL = "ARRIVAL";
  static final String GROUP = "GROUP";
  static final String LEADER = "LEADER";
  static final String ROOM = "ROOM";
  static final String RIDE = "RIDE";
  static final String RIDE_OUT = "RIDE_OUT";
  static final String RIDE_BACK = "RIDE_BACK";
  static final String COHORT = "COHORT";
  static final String FEE = "FEE";
  static final String MOMENT = "MOMENT";

  static final String NOT_YET = "NOT_YET";
  static final String COMING = "COMING";
  static final String ARRIVED = "ARRIVED";
  static final String LEFT = "LEFT";
  static final String PAID = "PAID";
  static final String UNPAID = "UNPAID";
  static final String YES = "YES";

  private final AskScene scene;
  private final Map<String, AskFacet> loaded = new HashMap<>();

  AskFacets(AskScene scene) {
    this.scene = scene;
  }

  /** The facet {@code key} names, or null for a key nobody knows. */
  AskFacet get(String key) {
    AskFacet facet = loaded.get(key);
    if (facet == null) {
      facet = load(key);
      if (facet != null) {
        loaded.put(key, facet);
      }
    }
    return facet;
  }

  /** The facet if the asker may read it, else null. */
  AskFacet optional(String key) {
    try {
      return get(key);
    } catch (AskTold e) {
      return null;
    }
  }

  private AskFacet load(String key) {
    return switch (key) {
      case ARRIVAL -> arrival();
      case GROUP, LEADER -> groups(key);
      case ROOM -> rooms();
      case RIDE_OUT -> rides(RIDE_OUT, RideLane.OUTBOUND);
      case RIDE_BACK -> rides(RIDE_BACK, RideLane.RETURN);
      case COHORT -> cohorts();
      case FEE -> fees();
      case MOMENT -> moments();
      default -> question(key);
    };
  }

  private String groupWord() {
    return scene.access.event().words().group().word;
  }

  private AskFacet arrival() {
    scene.require(AskArea.DESK);
    Map<UUID, Set<String>> in = new HashMap<>();
    for (Standing person : scene.people()) {
      in.put(person.participantId(), Set.of(standing(person)));
    }
    return new AskFacet(
        ARRIVAL,
        "도착",
        List.of(
            new Place(NOT_YET, "미도착"),
            new Place(COMING, "도착 예정"),
            new Place(ARRIVED, "도착"),
            new Place(LEFT, "귀가")),
        in,
        Set.of());
  }

  static String standing(Standing person) {
    if (person.left()) {
      return LEFT;
    }
    if (person.arrived()) {
      return ARRIVED;
    }
    return person.coming() ? COMING : NOT_YET;
  }

  // ---- 조 ----

  /** Both the groups and their leaders come from one read. */
  private AskFacet groups(String key) {
    List<Place> places = new ArrayList<>();
    Map<UUID, Set<String>> in = new HashMap<>();
    Map<UUID, Set<String>> leaders = new HashMap<>();
    Set<UUID> none = new HashSet<>();
    Map<UUID, String> leaderOf = new HashMap<>();
    if (scene.access.sees(AskArea.GROUPS)) {
      GroupBoard board =
          scene.allowed(
              AskArea.GROUPS,
              () -> scene.reads.groups().board(scene.access.actorId(), scene.access.eventId()));
      for (BoardParticipant person : board.participants()) {
        if (person.groupId() == null) {
          none.add(person.participantId());
          continue;
        }
        in.put(person.participantId(), Set.of(person.groupId().toString()));
        if (person.leader()) {
          leaders.put(person.participantId(), Set.of(YES));
          leaderOf.put(person.groupId(), person.name());
        }
      }
      for (Group group : board.groups()) {
        places.add(group(group.groupId(), group.name(), in, leaderOf));
      }
    } else {
      scene.require(AskArea.GROUPS_SHOWN);
      PublishedGroups shown =
          scene.allowed(
              AskArea.GROUPS_SHOWN,
              () ->
                  scene
                      .reads
                      .shownGroups()
                      .published(scene.access.actorId(), scene.access.eventId()));
      if (shown.publishedAt() == null) {
        throw new AskTold("아직 공개한 " + AskWords.subject(groupWord()) + " 없어요.");
      }
      for (PublishedGroups.PublishedGroup group : shown.groups()) {
        for (PublishedGroups.Member member : group.members()) {
          in.put(member.participantId(), Set.of(group.groupId().toString()));
          if (member.leader()) {
            leaders.put(member.participantId(), Set.of(YES));
            leaderOf.put(group.groupId(), member.name());
          }
        }
        places.add(group(group.groupId(), group.name(), in, leaderOf));
      }
      shown.unassigned().forEach(person -> none.add(person.participantId()));
    }
    String leader = scene.access.event().words().group().leader;
    loaded.put(GROUP, new AskFacet(GROUP, groupWord(), places, in, none));
    loaded.put(
        LEADER, new AskFacet(LEADER, leader, List.of(new Place(YES, leader)), leaders, Set.of()));
    return loaded.get(key);
  }

  private Place group(UUID id, String name, Map<UUID, Set<String>> in, Map<UUID, String> leaderOf) {
    boolean empty = in.values().stream().noneMatch(ids -> ids.contains(id.toString()));
    String leader = leaderOf.get(id);
    return new Place(
        id.toString(),
        name,
        leader == null ? null : scene.access.event().words().group().leader + " " + leader,
        empty ? State.EMPTY : State.OPEN);
  }

  // ---- 방 ----

  private AskFacet rooms() {
    List<Place> places = new ArrayList<>();
    Map<UUID, Set<String>> in = new HashMap<>();
    Set<UUID> none = new HashSet<>();
    if (scene.access.sees(AskArea.ROOMS)) {
      RoomViews.Board board =
          scene.allowed(
              AskArea.ROOMS,
              () -> scene.reads.rooms().board(scene.access.actorId(), scene.access.eventId()));
      for (RoomViews.BoardRoom room : board.rooms()) {
        places.add(seats(room.roomId(), room.name(), room.capacity(), "인실", room.memberCount()));
      }
      for (RoomViews.BoardPerson person : board.participants()) {
        if (person.roomId() != null) {
          in.put(person.participantId(), Set.of(person.roomId().toString()));
        } else if (person.lodging() != Lodging.NOT_LODGING) {
          none.add(person.participantId());
        }
      }
    } else {
      scene.require(AskArea.ROOMS_SHOWN);
      RoomViews.Published shown =
          scene.allowed(
              AskArea.ROOMS_SHOWN,
              () ->
                  scene
                      .reads
                      .shownRooms()
                      .published(scene.access.actorId(), scene.access.eventId()));
      if (shown.publishedAt() == null) {
        throw new AskTold("아직 공개한 방 배정이 없어요.");
      }
      for (RoomViews.PublishedRoom room : shown.rooms()) {
        places.add(seats(room.roomId(), room.name(), room.capacity(), "인실", room.members().size()));
        room.members()
            .forEach(member -> in.put(member.participantId(), Set.of(room.roomId().toString())));
      }
      shown.unassigned().forEach(person -> none.add(person.participantId()));
    }
    return new AskFacet(ROOM, "방", places, in, none);
  }

  /** {@code 20인승 · 6자리 남음}. */
  static Place seats(UUID id, String name, Integer capacity, String unit, long members) {
    State state = members == 0 ? State.EMPTY : State.OPEN;
    if (capacity == null) {
      return new Place(id.toString(), name, null, state);
    }
    long left = capacity - members;
    String rest = left > 0 ? left + "자리 남음" : left == 0 ? "자리 없음" : -left + "명 넘음";
    return new Place(
        id.toString(),
        name,
        capacity + unit + " · " + rest,
        members == 0 ? State.EMPTY : left > 0 ? State.FREE : left < 0 ? State.OVER : State.OPEN);
  }

  // ---- 차량 ----

  private AskFacet rides(String key, String leg) {
    String word = RIDE_OUT.equals(key) ? "갈 때 차량" : "올 때 차량";
    List<Place> places = new ArrayList<>();
    Map<UUID, Set<String>> in = new HashMap<>();
    Set<UUID> none = new HashSet<>();
    if (scene.access.sees(AskArea.RIDES)) {
      RideViews.Board first = board(leg, RideLane.VEHICLE);
      ride(first, places, in, none);
      if (first.lanes().stream()
          .anyMatch(lane -> leg.equals(lane.leg()) && RideLane.FLIGHT.equals(lane.kind()))) {
        ride(board(leg, RideLane.FLIGHT), places, in, new HashSet<>());
      }
      if (places.isEmpty()) {
        none.clear();
      }
      return new AskFacet(key, word, places, in, none);
    }
    scene.require(AskArea.RIDES_SHOWN);
    ApplicationTable table = scene.table();
    if (table.ridePublishedAt() == null) {
      throw new AskTold("아직 공개한 차량 배정이 없어요.");
    }
    Map<String, String> names = new LinkedHashMap<>();
    for (ApplicationTable.Row row : table.rows()) {
      if (row.ride() == null) {
        continue;
      }
      Set<String> ids = new LinkedHashSet<>();
      for (ApplicationTable.Segment segment : row.ride().segments()) {
        names.put(segment.rideId().toString(), segment.name());
        ids.add(segment.rideId().toString());
      }
      in.put(row.participantId(), ids);
    }
    names.entrySet().stream()
        .sorted(Map.Entry.comparingByValue())
        .forEach(ride -> places.add(new Place(ride.getKey(), ride.getValue())));
    return new AskFacet(key, "차량", places, in, none);
  }

  private RideViews.Board board(String leg, String kind) {
    return scene.allowed(
        AskArea.RIDES,
        () -> scene.reads.rides().board(scene.access.actorId(), scene.access.eventId(), leg, kind));
  }

  private static void ride(
      RideViews.Board board, List<Place> places, Map<UUID, Set<String>> in, Set<UUID> none) {
    boolean flight = RideLane.FLIGHT.equals(board.kind());
    for (RideViews.BoardRide ride : board.rides()) {
      places.add(
          seats(
              ride.rideId(),
              ride.name(),
              ride.capacity(),
              flight ? "석" : "인승",
              ride.memberCount()));
    }
    for (RideViews.BoardPerson person : board.participants()) {
      if (person.rideId() != null) {
        in.computeIfAbsent(person.participantId(), id -> new LinkedHashSet<>())
            .add(person.rideId().toString());
      } else if (person.wantsRide()) {
        none.add(person.participantId());
      }
    }
  }

  // ---- 그 밖 ----

  private AskFacet cohorts() {
    Map<UUID, Set<String>> in = new HashMap<>();
    Set<String> values = new TreeSet<>();
    for (Standing person : scene.people()) {
      if (person.cohort() != null && !person.cohort().isBlank()) {
        in.put(person.participantId(), Set.of(person.cohort()));
        values.add(person.cohort());
      }
    }
    return new AskFacet(
        COHORT,
        scene.access.event().words().cohort().label,
        values.stream().map(value -> new Place(value, value)).toList(),
        in,
        Set.of());
  }

  private AskFacet fees() {
    scene.require(AskArea.FEES);
    FeeViews.Board board =
        scene.allowed(
            AskArea.FEES,
            () -> scene.reads.fees().board(scene.access.actorId(), scene.access.eventId()));
    Map<UUID, Set<String>> in = new HashMap<>();
    for (FeeViews.Person person : board.people()) {
      in.put(person.participantId(), Set.of(person.paid() ? PAID : UNPAID));
    }
    return new AskFacet(
        FEE, "회비", List.of(new Place(PAID, "확인됨"), new Place(UNPAID, "확인 전")), in, Set.of());
  }

  /** {@code m1} the slot, {@code d1} anyone who is there for a slot of the day. */
  private AskFacet moments() {
    ApplicationTable table = scene.table();
    List<Slot> slots = scene.slots();
    if (slots.isEmpty()) {
      throw new AskTold("신청서에서 참석하는 때를 묻지 않았어요.");
    }
    Map<String, List<String>> ids = new HashMap<>();
    List<Place> places = new ArrayList<>();
    Map<Integer, String> days = new LinkedHashMap<>();
    for (int i = 0; i < slots.size(); i++) {
      Slot slot = slots.get(i);
      String id = "m" + (i + 1);
      ids.put(slot.slotId(), List.of(id, "d" + slot.day()));
      places.add(new Place(id, slot.dayLabel() + " " + slot.label()));
      days.put(slot.day(), slot.dayLabel());
    }
    days.forEach((day, label) -> places.add(new Place("d" + day, label)));
    Map<UUID, Set<String>> in = new HashMap<>();
    for (ApplicationTable.Row row : table.rows()) {
      Set<String> at = new HashSet<>();
      if (row.slotIds() != null) {
        row.slotIds().forEach(slot -> at.addAll(ids.getOrDefault(slot, List.of())));
      }
      in.put(row.participantId(), at);
    }
    return new AskFacet(MOMENT, "참석", places, in, Set.of());
  }

  private AskFacet question(String key) {
    Column column = scene.column(key);
    if (column == null) {
      return null;
    }
    Map<String, String> ids = new HashMap<>();
    List<Place> places = new ArrayList<>();
    for (JsonNode option : column.config().get("options")) {
      String id = "o" + (places.size() + 1);
      ids.put(option.path("optionId").asString(""), id);
      places.add(new Place(id, option.path("label").asString("")));
    }
    Map<UUID, Set<String>> in = new HashMap<>();
    for (ApplicationTable.Row row : scene.table().rows()) {
      JsonNode answer = row.answers().get(column.fieldId());
      if (answer == null) {
        continue;
      }
      Set<String> chosen = new LinkedHashSet<>();
      add(chosen, ids, answer.path("optionId"));
      answer.path("optionIds").forEach(id -> add(chosen, ids, id));
      if (!chosen.isEmpty()) {
        in.put(row.participantId(), chosen);
      }
    }
    return new AskFacet(key, column.label(), places, in, Set.of());
  }

  private static void add(Set<String> chosen, Map<String, String> ids, JsonNode id) {
    if (id.isString() && ids.containsKey(id.asString())) {
      chosen.add(ids.get(id.asString()));
    }
  }
}
