package app.scene.event.nametag;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.checkin.NameTagService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.nametag.mapper.NameTagTemplateMapper;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * The event's name-tag template (명찰 편집기 #990, DEC-113 Follow-up, api.md "명찰 템플릿"). Read and write
 * need what the name tags need ({@link NameTagService#mayRead}: effective {@code PARTICIPANT_READ},
 * or an active space owner or admin), because the editor shows real names in its preview. Write
 * order: 404 → 403 → 400 → 409 archived → 409 version. Each save is one audit row with the new
 * version only; the template is never logged.
 */
@Service
public class NameTagTemplateService {

  private static final String ARCHIVED = "ARCHIVED";

  /** What the screen gets. {@code template} is null (and version 0) before the first save. */
  public record Stored(
      JsonNode template, int version, Instant updatedAt, String updatedByDisplayName) {}

  /** The checks before an AI call or a save: who, which space, which event. */
  public record Target(UUID spaceId, UUID eventId, String eventName, String spaceName) {}

  private final EventAccessGate gate;
  private final NameTagService nameTags;
  private final EventRepository events;
  private final NameTagTemplateMapper templates;
  private final AuditLogRepository auditLogs;
  private final JsonMapper json;
  private final Clock clock;

  public NameTagTemplateService(
      EventAccessGate gate,
      NameTagService nameTags,
      EventRepository events,
      NameTagTemplateMapper templates,
      AuditLogRepository auditLogs,
      JsonMapper json,
      Clock clock) {
    this.gate = gate;
    this.nameTags = nameTags;
    this.events = events;
    this.templates = templates;
    this.auditLogs = auditLogs;
    this.json = json;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Stored read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!nameTags.mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return stored(opened.location().spaceId(), eventId);
  }

  @Transactional
  public Stored write(UUID actorId, UUID eventId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!nameTags.mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    if (body == null || !body.isObject()) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "template"));
    }
    ObjectNode template;
    try {
      template = NameTagTemplateSchema.check(body.get("template"));
    } catch (NameTagTemplateSchema.Invalid e) {
      throw new SceneException(
          ErrorCode.VALIDATION_FAILED,
          Map.of("field", e.path().equals("template") ? "template" : "template." + e.path()));
    }
    JsonNode expected = body.get("expectedVersion");
    if (expected == null
        || !expected.isIntegralNumber()
        || !expected.canConvertToInt()
        || expected.asInt() < 0) {
      throw new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", "expectedVersion"));
    }
    int expectedVersion = expected.asInt();
    UUID spaceId = opened.location().spaceId();
    EventRow locked = events.getForUpdate(spaceId, eventId);
    if (ARCHIVED.equals(locked.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    Instant now = clock.instant();
    String document = json.writeValueAsString(template);
    boolean written =
        expectedVersion == 0
            ? templates.insertFirst(spaceId, eventId, document, actorId, now) == 1
            : templates.updateVersion(spaceId, eventId, document, expectedVersion, actorId, now)
                == 1;
    if (!written) {
      NameTagTemplateRow current = templates.find(spaceId, eventId);
      throw new SceneException(
          ErrorCode.CONCURRENT_MODIFICATION,
          Map.of("version", current == null ? 0 : current.version()));
    }
    int version = expectedVersion + 1;
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.NAME_TAG_TEMPLATE_UPDATED,
        "{\"version\":" + version + "}",
        now);
    return stored(spaceId, eventId);
  }

  /** The read checks (404 → 403) for an AI draft, plus the event and space names it may send. */
  @Transactional(readOnly = true)
  public Target openForDraft(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!nameTags.mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    EventProfile profile =
        events
            .findProfile(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    if (ARCHIVED.equals(profile.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    return new Target(opened.location().spaceId(), eventId, profile.name(), profile.spaceName());
  }

  private Stored stored(UUID spaceId, UUID eventId) {
    NameTagTemplateRow row = templates.find(spaceId, eventId);
    if (row == null) {
      return new Stored(null, 0, null, null);
    }
    return new Stored(
        json.readTree(row.document()), row.version(), row.updatedAt(), row.updatedByDisplayName());
  }
}
