package app.scene.event.group.separation;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 같은 조 피하기 (DEC-124, api.md "같은 조 피하기"). Reads and writes need effective {@code
 * GROUP_SEPARATION_MANAGE}: the event OWNER by default, anyone else only through the OWNER's
 * personal GRANT. Writes also need a writable event. Order: 404 → 403 → 400 → 409 state → 404
 * person → 409 pair. Nothing here writes audit, history or a log line: a pair never leaves the
 * table except to a holder of the key and, as pseudonyms, to auto assignment.
 */
@Service
public class GroupSeparationService {

  /** One person of a pair; {@code groupId} and {@code groupName} are null when unassigned. */
  public record Person(UUID participantId, String name, UUID groupId, String groupName) {}

  /** {@code together}: both people are in the same group of the working copy now. */
  public record Pair(UUID separationId, List<Person> people, boolean together) {}

  public record Pairs(List<Pair> items) {}

  /** Two participant ids kept apart, for auto assignment. */
  public record Apart(UUID first, UUID second) {}

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;
  private final GroupSeparationMapper mapper;
  private final Clock clock;

  public GroupSeparationService(
      EventAccessGate gate,
      EventRepository events,
      EventUserPermissionRepository permissions,
      GroupSeparationMapper mapper,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.permissions = permissions;
    this.mapper = mapper;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Pairs list(UUID actorId, UUID eventId) {
    EventLocation location = open(actorId, eventId);
    List<Pair> items = new ArrayList<>();
    for (SeparationRow row : mapper.findPairs(location.spaceId(), eventId)) {
      items.add(pair(row));
    }
    return new Pairs(items);
  }

  @Transactional
  public Pair add(UUID actorId, UUID eventId, JsonNode body) {
    EventLocation location = open(actorId, eventId);
    UUID spaceId = location.spaceId();
    List<UUID> ids = participantIds(body);
    requireWritable(spaceId, eventId);
    if (mapper.countActive(spaceId, eventId, ids) != 2) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    // The table orders the pair as PostgreSQL compares uuids (unsigned bytes), which is the order
    // of
    // the lower-case text form; UUID.compareTo compares signed longs and can disagree.
    UUID first =
        ids.get(0).toString().compareTo(ids.get(1).toString()) < 0 ? ids.get(0) : ids.get(1);
    UUID second = first.equals(ids.get(0)) ? ids.get(1) : ids.get(0);
    UUID id = UUID.randomUUID();
    try {
      mapper.insert(id, spaceId, eventId, first, second, clock.instant());
    } catch (DuplicateKeyException e) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    return mapper.findPairs(spaceId, eventId).stream()
        .filter(row -> row.id().equals(id))
        .findFirst()
        .map(GroupSeparationService::pair)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  @Transactional
  public void delete(UUID actorId, UUID eventId, UUID separationId) {
    EventLocation location = open(actorId, eventId);
    requireWritable(location.spaceId(), eventId);
    if (mapper.delete(location.spaceId(), eventId, separationId) != 1) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }

  /**
   * Whether the actor holds {@code GROUP_SEPARATION_MANAGE}. False for anyone who cannot open the
   * event; never throws for a missing key, so callers can leave pair details out silently.
   */
  @Transactional(readOnly = true)
  public boolean mayManage(UUID actorId, UUID eventId) {
    try {
      return allows(actorId, eventId, gate.open(actorId, eventId));
    } catch (SceneException e) {
      return false;
    }
  }

  /**
   * Every stored pair of the event, for auto assignment whoever runs it (DEC-124 §2): the pairs are
   * kept apart for every operator, and only a holder of the key is told about them.
   */
  @Transactional(readOnly = true)
  public List<Apart> pairs(UUID spaceId, UUID eventId) {
    List<Apart> out = new ArrayList<>();
    for (SeparationRow row : mapper.findPairs(spaceId, eventId)) {
      out.add(new Apart(row.participantA(), row.participantB()));
    }
    return out;
  }

  /**
   * Whether the two are a stored pair (DEC-124 §2-1), for the leader and deputy check of 조장 정하기.
   * The caller tells nobody why it refused.
   */
  @Transactional(readOnly = true)
  public boolean apart(UUID spaceId, UUID eventId, UUID first, UUID second) {
    return mapper.countPair(spaceId, eventId, first, second) > 0;
  }

  /** A withdraw (DEC-084 §4) drops the person's pairs. The caller holds the event lock. */
  @Transactional
  public void removeWithdrawn(UUID spaceId, UUID eventId, UUID participantId) {
    mapper.deleteFor(spaceId, eventId, participantId);
  }

  private EventLocation open(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(actorId, eventId, opened)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location();
  }

  private boolean allows(UUID actorId, UUID eventId, EventAccessGate.Opened opened) {
    if (opened.eventRole() == null) {
      return false;
    }
    String effect =
        permissions
            .findEffect(
                opened.location().spaceId(),
                eventId,
                actorId,
                Permission.GROUP_SEPARATION_MANAGE.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        Permission.GROUP_SEPARATION_MANAGE, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private void requireWritable(UUID spaceId, UUID eventId) {
    String status =
        events
            .find(spaceId, eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND))
            .lifecycleStatus();
    switch (status) {
      case "DRAFT", "ACTIVE" -> {}
      case "ENDED" -> throw new SceneException(ErrorCode.EVENT_ENDED);
      case "ARCHIVED" -> throw new SceneException(ErrorCode.EVENT_ARCHIVED);
      default ->
          throw new SceneException(
              ErrorCode.INVALID_STATE_TRANSITION, Map.of("eventStatus", status));
    }
  }

  private static Pair pair(SeparationRow row) {
    Person a = new Person(row.participantA(), row.nameA(), row.groupIdA(), row.groupNameA());
    Person b = new Person(row.participantB(), row.nameB(), row.groupIdB(), row.groupNameB());
    boolean together = row.groupIdA() != null && row.groupIdA().equals(row.groupIdB());
    return new Pair(row.id(), List.of(a, b), together);
  }

  /** {@code participantIds}: exactly two different participant ids. */
  private static List<UUID> participantIds(JsonNode body) {
    JsonNode node = body == null || !body.isObject() ? null : body.get("participantIds");
    if (node == null || !node.isArray() || node.size() != 2) {
      throw invalid();
    }
    List<UUID> out = new ArrayList<>();
    for (JsonNode item : node) {
      if (!item.isString()) {
        throw invalid();
      }
      try {
        out.add(UUID.fromString(item.asString()));
      } catch (IllegalArgumentException e) {
        throw invalid();
      }
    }
    if (out.get(0).equals(out.get(1))) {
      throw invalid();
    }
    return out;
  }

  private static SceneException invalid() {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "participantIds"));
  }
}
