package app.scene.event.checkin;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.group.GroupRepository;
import app.scene.event.group.Publication;
import app.scene.event.group.Snapshot;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.room.RoomDesk;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Name tags to print (명찰 인쇄, #963, DEC-113). Needs effective {@code PARTICIPANT_READ} or an active
 * space owner or admin. The answer carries every participant's arrival QR value, so it is not open
 * to the {@code EVENT_READ}-only STAFF default. Rows are the submitted applications of the check-in
 * roster (withdrawn people are not there); group and room come from the latest publications.
 * Nothing is stored. One audit row {@code NAME_TAGS_READ} records the count, no name and no QR
 * value. Without {@code scene.checkin.code-secret} no QR value can be made, so the answer is {@code
 * 404} like the operator QR check-in.
 */
@Service
public class NameTagService {

  private final EventAccessGate gate;
  private final CheckInRepository checkIns;
  private final GroupRepository groups;
  private final RoomDesk roomDesk;
  private final CheckInCodes codes;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  public NameTagService(
      EventAccessGate gate,
      CheckInRepository checkIns,
      GroupRepository groups,
      RoomDesk roomDesk,
      CheckInCodes codes,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.gate = gate;
    this.checkIns = checkIns;
    this.groups = groups;
    this.roomDesk = roomDesk;
    this.codes = codes;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  @Transactional
  public NameTags read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    if (!codes.configured()) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    UUID spaceId = opened.location().spaceId();

    List<RosterRow> people = checkIns.rosterAll(spaceId, eventId, null, false, null);
    Publication latest = groups.latestPublication(spaceId, eventId).orElse(null);
    Map<UUID, Snapshot.Placement> placed =
        latest == null ? Map.of() : latest.snapshot().placements();
    Map<UUID, Integer> order = new HashMap<>();
    Map<UUID, NameTags.GroupRef> refs = new LinkedHashMap<>();
    if (latest != null) {
      for (Snapshot.SnapshotGroup group : latest.snapshot().groups()) {
        order.put(group.groupId(), order.size());
        refs.put(group.groupId(), new NameTags.GroupRef(group.groupId(), group.name()));
      }
    }
    RoomDesk.Stays stays = roomDesk.all(spaceId, eventId);

    List<NameTags.Item> items = new ArrayList<>();
    for (RosterRow person : people) {
      Snapshot.Placement placement = placed.get(person.participantId());
      NameTags.GroupRef group = placement == null ? null : refs.get(placement.group().groupId());
      String roomName = stays.of(person.participantId()).roomName();
      String code = codes.issue(eventId, person.participantId()).orElseThrow();
      items.add(
          new NameTags.Item(
              person.participantId(),
              person.name(),
              person.cohort(),
              group,
              roomName == null ? null : new NameTags.Room(roomName),
              code));
    }
    // Print order: group in board order, unassigned last; the roster is already by name.
    items.sort(
        Comparator.comparingInt(
            item -> item.group() == null ? Integer.MAX_VALUE : order.get(item.group().groupId())));

    Map<UUID, Integer> counts = new HashMap<>();
    for (NameTags.Item item : items) {
      if (item.group() != null) {
        counts.merge(item.group().groupId(), 1, Integer::sum);
      }
    }
    List<NameTags.GroupCount> listed = new ArrayList<>();
    for (NameTags.GroupRef ref : refs.values()) {
      int count = counts.getOrDefault(ref.groupId(), 0);
      if (count > 0) {
        listed.add(new NameTags.GroupCount(ref.groupId(), ref.name(), count));
      }
    }

    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.NAME_TAGS_READ,
        "{\"count\":" + items.size() + "}",
        clock.instant());
    Instant groupsAt = latest == null ? null : latest.publishedAt();
    return new NameTags(groupsAt, stays.publishedAt(), listed, items);
  }

  private boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    if (opened.membership().seesEveryEvent()) {
      return true;
    }
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(
                location.spaceId(), location.id(), actorId, Permission.PARTICIPANT_READ.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        Permission.PARTICIPANT_READ, opened.eventRole(), opened.authorityEnded(), effect);
  }
}
