package app.scene.event.oneline;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.application.OperatorAnswerEdits;
import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.form.FieldDefinition;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.group.ActiveParticipant;
import app.scene.event.group.Group;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.GroupService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.lifecycle.EventWriteGuard;
import app.scene.event.ride.RideLane;
import app.scene.event.ride.RideRepository;
import app.scene.event.ride.RideRow;
import app.scene.event.room.PersonRow;
import app.scene.event.room.RoomRepository;
import app.scene.event.room.RoomRow;
import app.scene.space.EventUserPermissionRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/** Loads an {@link OneLineScene} and says who may use 참가자 빠른 수정 (DEC-179). */
@Component
class OneLineScenes {

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;
  private final EventFeatureRepository features;
  private final FormRepository forms;
  private final OperatorAnswerEdits edits;
  private final GroupService groupBoard;
  private final GroupRepository groups;
  private final RideRepository rides;
  private final RoomRepository rooms;

  OneLineScenes(
      EventAccessGate gate,
      EventRepository events,
      EventUserPermissionRepository permissions,
      EventFeatureRepository features,
      FormRepository forms,
      OperatorAnswerEdits edits,
      GroupService groupBoard,
      GroupRepository groups,
      RideRepository rides,
      RoomRepository rooms) {
    this.gate = gate;
    this.events = events;
    this.permissions = permissions;
    this.features = features;
    this.forms = forms;
    this.edits = edits;
    this.groupBoard = groupBoard;
    this.groups = groups;
    this.rides = rides;
    this.rooms = rooms;
  }

  /**
   * Whether the operator can use it on this event now: may change participants, the event is not
   * over, and someone has applied. 404/403 as any read of the event.
   */
  @Transactional(readOnly = true)
  public boolean usable(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.PARTICIPANT_WRITE)) {
      return false;
    }
    UUID spaceId = opened.location().spaceId();
    String status = event(spaceId, eventId).lifecycleStatus();
    if (!"DRAFT".equals(status) && !"ACTIVE".equals(status)) {
      return false;
    }
    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    return form != null && forms.countSubmitted(spaceId, eventId, form.id()) > 0;
  }

  /** 404 → 403 without {@code PARTICIPANT_WRITE} → 409 ended or archived → the event. */
  @Transactional(readOnly = true)
  public OneLineScene load(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.PARTICIPANT_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    EventRow event = event(spaceId, eventId);
    EventWriteGuard.requireDataOpen(event.lifecycleStatus());

    Set<EventFeature> on = features.find(spaceId, eventId);
    boolean ridesOn =
        on.contains(EventFeature.RIDES) && allows(opened, actorId, Permission.RIDE_WRITE);
    boolean roomsOn =
        on.contains(EventFeature.ROOMS) && allows(opened, actorId, Permission.ROOM_WRITE);
    Map<UUID, String> groupNames =
        on.contains(EventFeature.GROUPS) && allows(opened, actorId, Permission.GROUP_WRITE)
            ? groupNames(spaceId, eventId)
            : Map.of();

    List<OneLineScene.Member> members = new ArrayList<>();
    for (PersonRow row : rooms.people(spaceId, eventId)) {
      if (row.submitted()) {
        members.add(
            new OneLineScene.Member(
                row.participantId(),
                row.name(),
                row.cohort(),
                groupNames.get(row.participantId()),
                row.genderShown() ? row.genderOptionId() : null,
                roomsOn ? row.roomId() : null));
      }
    }
    List<RideRow> rideList = ridesOn ? rides.rides(spaceId, eventId) : null;
    Map<UUID, Map<RideLane, UUID>> riding = new HashMap<>();
    if (ridesOn) {
      for (RideRepository.Assignment row : rides.assignments(spaceId, eventId, null)) {
        riding
            .computeIfAbsent(row.participantId(), id -> new HashMap<>())
            .put(row.lane(), row.rideId());
      }
    }
    List<RoomRow> roomList = roomsOn ? rooms.rooms(spaceId, eventId) : null;

    FormRow form = forms.findByEvent(spaceId, eventId).orElse(null);
    List<FieldDefinition> fields =
        form == null ? List.of() : edits.fields(spaceId, eventId, form.id());
    JsonNode setup = groupBoard.setup(spaceId, eventId);
    AttendanceForm attendance =
        AttendanceForm.of(
            setup, groupBoard.slotDays(spaceId, eventId, setup), fields, event.days());
    Map<String, String> genders = new HashMap<>();
    FieldDefinition gender = attendance.preset("GENDER");
    if (gender != null) {
      gender.options().forEach(option -> genders.put(option.optionId(), option.label()));
    }
    return new OneLineScene(
        spaceId, event, attendance, members, rideList, riding, roomList, genders);
  }

  /** Whether the operator may read participants' contacts, for what an undo carries. */
  boolean contactVisible(UUID actorId, UUID eventId) {
    return allows(gate.open(actorId, eventId), actorId, Permission.PARTICIPANT_CONTACT_READ);
  }

  boolean mayAssignRooms(UUID actorId, UUID eventId) {
    return allows(gate.open(actorId, eventId), actorId, Permission.ROOM_WRITE);
  }

  private Map<UUID, String> groupNames(UUID spaceId, UUID eventId) {
    Map<UUID, String> names = new HashMap<>();
    for (Group group : groups.groups(spaceId, eventId)) {
      names.put(group.groupId(), group.name());
    }
    Map<UUID, String> byPerson = new HashMap<>();
    for (ActiveParticipant person : groups.active(spaceId, eventId)) {
      if (person.groupId() != null) {
        byPerson.put(person.participantId(), names.get(person.groupId()));
      }
    }
    return byPerson;
  }

  private EventRow event(UUID spaceId, UUID eventId) {
    return events
        .find(spaceId, eventId)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    String effect =
        permissions
            .findEffect(
                opened.location().spaceId(), opened.location().id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }
}
