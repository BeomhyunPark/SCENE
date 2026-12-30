package app.scene.event.design;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.common.web.RequestBodies;
import app.scene.event.design.mapper.EventDesignMapper;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.nametag.NameTagTemplateSchema;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * The designs an event keeps (DEC-186, api.md "행사 디자인 저장"), one per {@link EventDesignKind}. Checks
 * run 404 → 403 → 400 → 409 archived → 409 version, like the name tag's.
 */
@Service
public class EventDesignService {

  private static final String ARCHIVED = "ARCHIVED";

  /** {@code document} is null (and version 0) before the first save. */
  public record Stored(JsonNode document, int version) {}

  private final Map<String, EventDesignKind> kinds;
  private final EventAccessGate gate;
  private final EventUserPermissionRepository permissions;
  private final EventRepository events;
  private final EventDesignMapper designs;
  private final JsonMapper json;
  private final Clock clock;

  public EventDesignService(
      List<EventDesignKind> kinds,
      EventAccessGate gate,
      EventUserPermissionRepository permissions,
      EventRepository events,
      EventDesignMapper designs,
      JsonMapper json,
      Clock clock) {
    this.kinds =
        kinds.stream()
            .collect(Collectors.toUnmodifiableMap(EventDesignKind::name, Function.identity()));
    this.gate = gate;
    this.permissions = permissions;
    this.events = events;
    this.designs = designs;
    this.json = json;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Stored read(UUID actorId, UUID eventId, String kindName) {
    EventDesignKind kind = kind(kindName);
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    // A design holds no participant data, so a space owner or admin reads any of them.
    if (!allows(opened, actorId, kind.read()) && !opened.membership().seesEveryEvent()) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    EventDesignRow row = designs.find(opened.location().spaceId(), eventId, kind.name());
    return row == null
        ? new Stored(null, 0)
        : new Stored(json.readTree(row.document()), row.version());
  }

  /** The stored version without the document, 0 before the first save. The caller has checked. */
  public int version(UUID spaceId, UUID eventId, String kindName) {
    Integer version = designs.findVersion(spaceId, eventId, kindName);
    return version == null ? 0 : version;
  }

  @Transactional
  public Stored save(UUID actorId, UUID eventId, String kindName, JsonNode body) {
    EventDesignKind kind = kind(kindName);
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, kind.write())) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    int expected = RequestBodies.requiredVersion(RequestBodies.field(body, "expectedVersion"));
    ObjectNode document;
    try {
      document = kind.check(RequestBodies.field(body, "document"));
    } catch (NameTagTemplateSchema.Invalid e) {
      throw new SceneException(
          ErrorCode.VALIDATION_FAILED, Map.of("field", "document." + e.path()));
    }
    UUID spaceId = opened.location().spaceId();
    if (ARCHIVED.equals(events.getForUpdate(spaceId, eventId).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    Instant now = clock.instant();
    String text = json.writeValueAsString(document);
    int written =
        expected == 0
            ? designs.insertFirst(spaceId, eventId, kind.name(), text, actorId, now)
            : designs.updateVersion(spaceId, eventId, kind.name(), text, expected, actorId, now);
    if (written != 1) {
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION,
          Map.of("version", version(spaceId, eventId, kind.name())));
    }
    return new Stored(document, expected + 1);
  }

  private EventDesignKind kind(String name) {
    EventDesignKind kind = kinds.get(name);
    if (kind == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return kind;
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId, Permission permission) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect);
  }
}
