package app.scene.event.oneline;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestBodies;
import app.scene.event.application.OperatorAnswerEdits;
import app.scene.event.application.OperatorAnswerEdits.Current;
import app.scene.event.application.OperatorApplicationEditService;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.oneline.OneLineViews.Answer;
import app.scene.event.oneline.OneLineViews.Applied;
import app.scene.event.oneline.OneLineViews.Change;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RideRepository;
import app.scene.event.ride.RideService;
import app.scene.event.room.RoomRepository;
import app.scene.event.room.RoomService;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Stores the rows the operator kept, all or none (DEC-179). Every write goes through the service
 * its own screen uses, so permissions, seats, places, nights, history, audit and notifications are
 * the same; one refusal undoes everything. The answer carries the changes that put it all back,
 * sent the same way.
 */
@Service
public class OneLineApplier {

  /** Ten people with attendance, four rides and a room each. */
  static final int CHANGES_MAX = 60;

  private final EventRepository events;
  private final OneLineScenes scenes;
  private final OperatorAnswerEdits edits;
  private final OperatorApplicationEditService applications;
  private final RideService rides;
  private final RideRepository rideRows;
  private final RoomService rooms;
  private final RoomRepository roomRows;
  private final JsonMapper json;

  OneLineApplier(
      EventRepository events,
      OneLineScenes scenes,
      OperatorAnswerEdits edits,
      OperatorApplicationEditService applications,
      RideService rides,
      RideRepository rideRows,
      RoomService rooms,
      RoomRepository roomRows,
      JsonMapper json) {
    this.events = events;
    this.scenes = scenes;
    this.edits = edits;
    this.applications = applications;
    this.rides = rides;
    this.rideRows = rideRows;
    this.rooms = rooms;
    this.roomRows = roomRows;
    this.json = json;
  }

  /**
   * {@code {"changes": [...]}} as {@link OneLineViews.Row#changes} or {@link Applied#undo} gave
   * them. 404/403/409 as an edit of an application → 400 → each service's own refusals. People
   * leave their rides first, then the answers change, then they get on: an edit to 자차 takes a
   * person out by itself (DEC-169), and a seat freed here can be taken here.
   */
  @Transactional
  public Applied apply(UUID actorId, UUID eventId, JsonNode body) {
    UUID spaceId = scenes.load(actorId, eventId).spaceId();
    List<Change> changes = changes(body);
    events.getForUpdate(spaceId, eventId);

    List<Change> undo = new ArrayList<>();
    List<Change> rideChanges = of(changes, Change.RIDE);
    List<Change> roomChanges = of(changes, Change.ROOM);

    ride(actorId, eventId, rideChanges, change -> change.to() == null);
    Map<UUID, List<Change>> byPerson = new LinkedHashMap<>();
    for (Change change : of(changes, Change.ANSWERS)) {
      byPerson.computeIfAbsent(change.participantId(), id -> new ArrayList<>()).add(change);
    }
    Set<UUID> toReview = rooms.withoutReview(spaceId, eventId, List.copyOf(byPerson.keySet()));
    boolean contactVisible = scenes.contactVisible(actorId, eventId);
    byPerson.forEach(
        (participantId, own) -> {
          Change back = answers(actorId, spaceId, eventId, own, contactVisible);
          if (back != null) {
            undo.add(back);
          }
        });
    ride(actorId, eventId, rideChanges, change -> change.to() != null);
    room(actorId, eventId, roomChanges);
    // The operator saw the room next to the new attendance, so it needs no "다시 볼 것".
    if (!toReview.isEmpty() && scenes.mayAssignRooms(actorId, eventId)) {
      ObjectNode seen = json.createObjectNode();
      ArrayNode ids = seen.putArray("participantIds");
      toReview.forEach(id -> ids.add(id.toString()));
      rooms.confirmReview(actorId, eventId, seen);
    }

    for (Change change : rideChanges) {
      undo.add(
          Change.ride(
              change.participantId(), change.leg(), change.kind(), change.to(), change.from()));
    }
    for (Change change : roomChanges) {
      undo.add(Change.room(change.participantId(), change.to(), change.from()));
    }
    return new Applied(
        undo,
        !rideChanges.isEmpty() && rideRows.published(spaceId, eventId),
        !roomChanges.isEmpty() && roomRows.published(spaceId, eventId));
  }

  /**
   * One edit for everything about one application; what puts it back, or null when it was equal.
   */
  private Change answers(
      UUID actorId, UUID spaceId, UUID eventId, List<Change> own, boolean contactVisible) {
    Change first = own.getFirst();
    Map<UUID, JsonNode> set = new LinkedHashMap<>();
    for (Change change : own) {
      if (!Objects.equals(change.applicationId(), first.applicationId())
          || !Objects.equals(change.expectedRevision(), first.expectedRevision())) {
        throw RequestBodies.invalid("changes");
      }
      for (Answer answer : change.answers()) {
        set.put(answer.fieldId(), answer.value());
      }
    }
    Current before =
        edits
            .current(spaceId, eventId, first.participantId())
            .orElseThrow(() -> new SceneException(ErrorCode.CONCURRENT_MODIFICATION));
    ObjectNode body = edits.body(before, set);
    body.put("expectedRevision", first.expectedRevision());
    OperatorApplicationEditService.Revised revised =
        applications.revise(actorId, eventId, first.applicationId(), body);
    if (!revised.revised()) {
      return null;
    }
    Current after = edits.current(spaceId, eventId, first.participantId()).orElseThrow();
    List<Answer> back = new ArrayList<>();
    OperatorAnswerEdits.reverse(before.answers(), after, contactVisible)
        .forEach((fieldId, value) -> back.add(new Answer(fieldId, value)));
    return Change.answers(first.participantId(), after.applicationId(), after.revision(), back);
  }

  private void ride(UUID actorId, UUID eventId, List<Change> all, Predicate<Change> which) {
    for (RideLane lane : RideLane.ORDER) {
      ObjectNode body = json.createObjectNode();
      body.put("leg", lane.leg());
      body.put("kind", lane.kind());
      ArrayNode moves = body.putArray("changes");
      for (Change change : all) {
        if (lane.equals(new RideLane(change.leg(), change.kind())) && which.test(change)) {
          move(moves, change, "fromRideId", "toRideId");
        }
      }
      if (!moves.isEmpty()) {
        rides.assign(actorId, eventId, body);
      }
    }
  }

  private void room(UUID actorId, UUID eventId, List<Change> changes) {
    if (changes.isEmpty()) {
      return;
    }
    ObjectNode body = json.createObjectNode();
    ArrayNode moves = body.putArray("changes");
    changes.forEach(change -> move(moves, change, "fromRoomId", "toRoomId"));
    rooms.assign(actorId, eventId, body);
  }

  private static void move(ArrayNode moves, Change change, String from, String to) {
    ObjectNode move = moves.addObject();
    move.put("participantId", change.participantId().toString());
    move.put(from, change.from() == null ? null : change.from().toString());
    move.put(to, change.to() == null ? null : change.to().toString());
  }

  private static List<Change> of(List<Change> changes, String type) {
    return changes.stream().filter(change -> type.equals(change.type())).toList();
  }

  private List<Change> changes(JsonNode body) {
    JsonNode node = RequestBodies.field(body, "changes");
    if (node == null || !node.isArray() || node.isEmpty() || node.size() > CHANGES_MAX) {
      throw RequestBodies.invalid("changes");
    }
    Change[] changes;
    try {
      changes = json.treeToValue(node, Change[].class);
    } catch (JacksonException malformed) {
      throw RequestBodies.invalid("changes");
    }
    Set<String> seats = new HashSet<>();
    for (Change change : changes) {
      if (!valid(change)) {
        throw RequestBodies.invalid("changes");
      }
      // One seat per lane and one room per person: a second one would be ambiguous.
      if (!Change.ANSWERS.equals(change.type())
          && !seats.add(change.participantId() + "/" + change.leg() + "/" + change.kind())) {
        throw RequestBodies.invalid("changes");
      }
    }
    return List.of(changes);
  }

  private static boolean valid(Change change) {
    if (change == null || change.type() == null || change.participantId() == null) {
      return false;
    }
    return switch (change.type()) {
      case Change.ANSWERS ->
          change.applicationId() != null
              && change.expectedRevision() != null
              && change.expectedRevision() > 0
              && change.answers() != null
              && !change.answers().isEmpty()
              && change.answers().stream()
                  .allMatch(answer -> answer != null && answer.fieldId() != null);
      case Change.RIDE ->
          change.leg() != null
              && change.kind() != null
              && RideLane.validLeg(change.leg())
              && RideLane.validKind(change.kind())
              && !Objects.equals(change.from(), change.to());
      case Change.ROOM ->
          change.leg() == null
              && change.kind() == null
              && !Objects.equals(change.from(), change.to());
      default -> false;
    };
  }
}
