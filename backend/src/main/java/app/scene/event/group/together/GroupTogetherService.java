package app.scene.event.group.together;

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
 * 꼭 같은 조 (DEC-126 §11, api.md "꼭 같은 조"). Reads and writes need effective {@code GROUP_WRITE};
 * writes also need a writable event. Order: 404 → 403 → 400 → 409 state → 404 person → 409 pair. A
 * withdrawn person's pairs stay stored but drop out of every read until the application is back.
 */
@Service
public class GroupTogetherService {

  /** One person of a pair; {@code groupId} and {@code groupName} are null when unassigned. */
  public record Person(UUID participantId, String name, UUID groupId, String groupName) {}

  /** {@code together}: both people are in the same group of the working copy now. */
  public record Pair(UUID togetherId, List<Person> people, boolean together) {}

  public record Pairs(List<Pair> items) {}

  /** Two participant ids always put in one group, for auto assignment. */
  public record Link(UUID first, UUID second) {}

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;
  private final GroupTogetherMapper mapper;
  private final Clock clock;

  public GroupTogetherService(
      EventAccessGate gate,
      EventRepository events,
      EventUserPermissionRepository permissions,
      GroupTogetherMapper mapper,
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
    for (TogetherRow row : mapper.findPairs(location.spaceId(), eventId)) {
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
    // Ordered as PostgreSQL compares uuids, the order of the lower-case text form.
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
        .map(GroupTogetherService::pair)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  @Transactional
  public void delete(UUID actorId, UUID eventId, UUID togetherId) {
    EventLocation location = open(actorId, eventId);
    requireWritable(location.spaceId(), eventId);
    if (mapper.delete(location.spaceId(), eventId, togetherId) != 1) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
  }

  /** Every active pair of the event, for auto assignment. */
  @Transactional(readOnly = true)
  public List<Link> links(UUID spaceId, UUID eventId) {
    List<Link> out = new ArrayList<>();
    for (TogetherRow row : mapper.findPairs(spaceId, eventId)) {
      out.add(new Link(row.participantA(), row.participantB()));
    }
    return out;
  }

  private EventLocation open(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (opened.eventRole() == null) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String effect =
        permissions
            .findEffect(
                opened.location().spaceId(), eventId, actorId, Permission.GROUP_WRITE.name())
            .orElse(null);
    if (!PermissionEvaluator.allows(
        Permission.GROUP_WRITE, opened.eventRole(), opened.authorityEnded(), effect)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location();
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

  private static Pair pair(TogetherRow row) {
    Person a = new Person(row.participantA(), row.nameA(), row.groupIdA(), row.groupNameA());
    Person b = new Person(row.participantB(), row.nameB(), row.groupIdB(), row.groupNameB());
    boolean together = row.groupIdA() != null && row.groupIdA().equals(row.groupIdB());
    return new Pair(row.id(), List.of(a, b), together);
  }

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
