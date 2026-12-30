package app.scene.event.sharecard;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.entry.EntryService;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.schedule.paste.SchedulePaste;
import app.scene.event.sharecard.mapper.PosterMapper;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 링크 미리보기와 포스터 (DEC-174, api.md "링크 미리보기와 포스터"). The card a messenger makes from the event's
 * address: its name, days and place, and the poster an operator put. The operator read goes with
 * the address itself ({@code EVENT_READ}, {@code EntryService}); putting and taking away the poster
 * need {@code EVENT_UPDATE} and an event that is not ARCHIVED. Both pictures are made on the
 * operator's device and stored as sent. The public reads tell only what the apply page tells anyone
 * with the address.
 */
@Service
public class ShareCardService {

  public static final int POSTER_BYTES_MAX = 2_500_000;
  public static final int CARD_BYTES_MAX = 800_000;

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EntryService entries;
  private final PosterMapper posters;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  public ShareCardService(
      EventAccessGate gate,
      EventRepository events,
      EntryService entries,
      PosterMapper posters,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.entries = entries;
    this.posters = posters;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  /** 404 for an unknown event, 403 without {@code EVENT_READ}. */
  @Transactional(readOnly = true)
  public ShareCard read(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!gate.mayRead(opened)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    boolean canEdit =
        mayUpdate(actorId, opened) && !"ARCHIVED".equals(opened.location().lifecycleStatus());
    return card(opened.location(), canEdit);
  }

  /** {@code {poster, card}}: two JPEGs as base64. Every save gets a new id. */
  @Transactional
  public ShareCard put(UUID actorId, UUID eventId, JsonNode body) {
    EventLocation location = openForUpdate(actorId, eventId);
    byte[] poster = jpeg(body, "poster", POSTER_BYTES_MAX);
    byte[] card = jpeg(body, "card", CARD_BYTES_MAX);
    requireWritable(location);
    var now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    posters.upsert(location.spaceId(), eventId, UUID.randomUUID(), poster, card, actorId, now);
    auditLogs.save(
        location.spaceId(), eventId, actorId, AuditActions.EVENT_POSTER_SAVED, "{}", now);
    return card(location, true);
  }

  /** Takes the poster away. Without one it changes nothing. */
  @Transactional
  public ShareCard remove(UUID actorId, UUID eventId) {
    EventLocation location = openForUpdate(actorId, eventId);
    requireWritable(location);
    if (posters.delete(location.spaceId(), eventId) > 0) {
      auditLogs.save(
          location.spaceId(),
          eventId,
          actorId,
          AuditActions.EVENT_POSTER_REMOVED,
          "{}",
          clock.instant().truncatedTo(ChronoUnit.MICROS));
    }
    return card(location, true);
  }

  public PosterImage poster(UUID posterId) {
    return found(posters.findPoster(posterId));
  }

  public PosterImage cardImage(UUID posterId) {
    return found(posters.findCard(posterId));
  }

  /** The card behind {@code /e/{code}}. A wrong code counts against the address's miss limit. */
  @Transactional(readOnly = true)
  public ShareCard byCode(String code, String address) {
    return byEvent(entries.eventOf(code, address));
  }

  /** The card behind an apply or participant address. */
  @Transactional(readOnly = true)
  public ShareCard byEvent(UUID eventId) {
    return card(
        events
            .findLocation(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND)),
        false);
  }

  private ShareCard card(EventLocation location, boolean canEdit) {
    EventProfile profile =
        events
            .findProfile(location.id())
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    String description =
        Stream.of(SharePeriod.text(profile.days()), profile.place())
            .filter(Objects::nonNull)
            .filter(text -> !text.isBlank())
            .collect(Collectors.joining(" · "));
    return new ShareCard(
        profile.name(),
        description.isEmpty() ? null : description,
        posters.findId(location.spaceId(), location.id()),
        canEdit);
  }

  private EventLocation openForUpdate(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayUpdate(actorId, opened)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location();
  }

  private boolean mayUpdate(UUID actorId, EventAccessGate.Opened opened) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, Permission.EVENT_UPDATE.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        Permission.EVENT_UPDATE, opened.eventRole(), opened.authorityEnded(), effect);
  }

  private void requireWritable(EventLocation location) {
    if ("ARCHIVED"
        .equals(events.getForUpdate(location.spaceId(), location.id()).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
  }

  private static PosterImage found(PosterImage image) {
    if (image == null) {
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return image;
  }

  private static byte[] jpeg(JsonNode body, String field, int max) {
    JsonNode node = body == null || !body.isObject() ? null : body.get(field);
    if (node == null || !node.isString() || node.asString().length() > (max / 3 + 1) * 4) {
      throw invalid(field);
    }
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(node.asString());
    } catch (IllegalArgumentException e) {
      throw invalid(field);
    }
    if (bytes.length > max || !SchedulePaste.looksLike("image/jpeg", bytes)) {
      throw invalid(field);
    }
    return bytes;
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
