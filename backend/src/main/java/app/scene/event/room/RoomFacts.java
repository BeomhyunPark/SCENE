package app.scene.event.room;

import app.scene.event.form.MealSlots;
import app.scene.event.group.GroupService;
import app.scene.event.room.RoomViews.BoardRoom;
import app.scene.event.room.RoomViews.Gender;
import app.scene.event.room.RoomViews.Warning;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * What the room rules read of the event and its participants (DEC-085): the event's setup, slot
 * days and GENDER labels ({@link Context}), each participant's attendance, lodging nights and shown
 * gender ({@link Facts}), and the rooms with their warnings (room-contract §4). Shared by the
 * board, the publication, the front desk ({@link RoomDesk}) and the participant's room ({@link
 * ParticipantRoomService}). Not transactional: reads run in the caller's transaction.
 */
@Component
public class RoomFacts {

  private final RoomRepository rooms;
  private final GroupService groupBoard;
  private final JsonMapper json;

  RoomFacts(RoomRepository rooms, GroupService groupBoard, JsonMapper json) {
    this.rooms = rooms;
    this.groupBoard = groupBoard;
    this.json = json;
  }

  /** The event's setup, slot days and GENDER option labels, read once per request. */
  record Context(JsonNode setup, List<MealSlots.Day> days, Map<String, String> genderLabels) {

    Gender gender(String optionId) {
      return optionId == null ? null : new Gender(optionId, genderLabels.get(optionId));
    }

    String genderLabel(String optionId) {
      return optionId == null ? null : genderLabels.get(optionId);
    }
  }

  Context context(UUID spaceId, UUID eventId) {
    JsonNode setup = groupBoard.setup(spaceId, eventId);
    List<MealSlots.Day> days = groupBoard.slotDays(spaceId, eventId, setup);
    Map<String, String> labels = new HashMap<>();
    String config = rooms.genderConfig(spaceId, eventId);
    JsonNode options = config == null ? null : json.readTree(config).get("options");
    if (options != null && options.isArray()) {
      for (JsonNode option : options) {
        if (option.path("optionId").isString() && option.path("label").isString()) {
          labels.put(option.get("optionId").asString(), option.get("label").asString());
        }
      }
    }
    return new Context(setup, days, labels);
  }

  /**
   * What the room rules read of one participant. {@code genderId} is the chosen GENDER option only
   * while it is shown (null is "no gender"). {@code nights} and {@code lodging} come from {@link
   * MealSlots#lodgingNights}, the rule the summary and the group leader view use.
   */
  record Facts(
      PersonRow row,
      String attendance,
      List<String> slotIds,
      List<Integer> nights,
      Lodging lodging,
      String genderId) {}

  List<Facts> facts(List<PersonRow> rows, Context context) {
    List<Facts> out = new ArrayList<>();
    for (PersonRow row : rows) {
      out.add(facts(row, context));
    }
    return out;
  }

  Facts facts(PersonRow row, Context context) {
    String attendance = GroupService.attendance(row.attendanceAsked(), row.attendanceOptionId());
    MealSlots.Answers slots =
        new MealSlots.Answers(
            tree(row.mealsAnswer()), tree(row.arrivalAnswer()), tree(row.departureAnswer()));
    List<String> slotIds =
        context.days().isEmpty()
            ? null
            : MealSlots.attended(context.setup(), context.days(), attendance, slots);
    List<Integer> nights =
        row.submitted()
            ? MealSlots.lodgingNights(
                context.setup(),
                attendance,
                slots,
                new MealSlots.LodgingAnswers(
                    row.lodgingAsked(), tree(row.lodgingAnswer()), tree(row.noLodgingAnswer())))
            : null;
    return new Facts(
        row,
        attendance,
        slotIds,
        nights,
        Lodging.of(nights),
        row.genderShown() ? row.genderOptionId() : null);
  }

  /** Rooms in board order with active member counts and warnings. */
  List<BoardRoom> boardRooms(List<RoomRow> list, List<Facts> active, Context context) {
    Map<UUID, List<Facts>> byRoom = new HashMap<>();
    for (Facts person : active) {
      if (person.row().roomId() != null) {
        byRoom.computeIfAbsent(person.row().roomId(), id -> new ArrayList<>()).add(person);
      }
    }
    List<BoardRoom> out = new ArrayList<>();
    for (RoomRow room : list) {
      List<Facts> members = byRoom.getOrDefault(room.roomId(), List.of());
      out.add(
          new BoardRoom(
              room.roomId(),
              room.name(),
              room.locationNote(),
              room.capacity(),
              context.gender(room.genderOptionId()),
              room.sortOrder(),
              room.version(),
              members.size(),
              warnings(room, members)));
    }
    return out;
  }

  long roomsWithWarnings(List<RoomRow> list, List<Facts> active, Context context) {
    return boardRooms(list, active, context).stream().filter(r -> !r.warnings().isEmpty()).count();
  }

  /** Room-contract §4. Members are the room's active members by name, then id. */
  static List<Warning> warnings(RoomRow room, List<Facts> members) {
    List<Warning> out = new ArrayList<>();
    if (room.capacity() != null && members.size() > room.capacity()) {
      out.add(new Warning(Warning.OVER_CAPACITY, (long) members.size(), room.capacity(), null));
    }
    if (room.genderOptionId() != null) {
      List<UUID> mismatch = new ArrayList<>();
      List<UUID> unknown = new ArrayList<>();
      for (Facts person : members) {
        if (person.genderId() == null) {
          unknown.add(person.row().participantId());
        } else if (!person.genderId().equals(room.genderOptionId())) {
          mismatch.add(person.row().participantId());
        }
      }
      if (!mismatch.isEmpty()) {
        out.add(new Warning(Warning.GENDER_MISMATCH, null, null, mismatch));
      }
      if (!unknown.isEmpty()) {
        out.add(new Warning(Warning.GENDER_UNKNOWN, null, null, unknown));
      }
    }
    List<UUID> notLodging = new ArrayList<>();
    for (Facts person : members) {
      if (person.lodging() == Lodging.NOT_LODGING) {
        notLodging.add(person.row().participantId());
      }
    }
    if (!notLodging.isEmpty()) {
      out.add(new Warning(Warning.NOT_LODGING, null, null, notLodging));
    }
    return out;
  }

  private JsonNode tree(String text) {
    return text == null ? null : json.readTree(text);
  }
}
