package app.scene.event.emergency;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.emergency.mapper.EmergencyContactMapper;
import app.scene.event.feed.FeedArea;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 비상 연락 (DEC-160, api.md "비상 연락"). Read needs {@code EVENT_READ}, the save {@code EVENT_UPDATE},
 * the same as the event settings screen it sits on. The save replaces every line, writes {@code
 * EMERGENCY_CONTACTS_UPDATED} (the count only, never a phone or a name) and raises {@code
 * participant_feed_versions.home} so the participant home card follows. Writes need an event that
 * is not ARCHIVED.
 */
@Service
public class EmergencyContactService {

  public static final int MAX_CONTACTS = 20;
  public static final int NAME_MAX = 60;
  public static final int PHONE_MAX = 30;
  public static final int ADDRESS_MAX = 200;

  /** Digits with the marks people write between them: +82 2-3210-0404, (031) 534-5500. */
  private static final Pattern PHONE = Pattern.compile("\\+?[0-9][0-9 ()\\-.]*");

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EmergencyContactMapper contacts;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final ParticipantFeedVersions feedVersions;
  private final Clock clock;

  public EmergencyContactService(
      EventAccessGate gate,
      EventRepository events,
      EmergencyContactMapper contacts,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      ParticipantFeedVersions feedVersions,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.contacts = contacts;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.feedVersions = feedVersions;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public Contacts read(UUID actorId, UUID eventId) {
    EventLocation location = open(actorId, eventId, Permission.EVENT_READ);
    return new Contacts(contacts.findContacts(location.spaceId(), eventId));
  }

  /**
   * Replaces the lines with {@code contacts}, in order. Each needs a {@code name} and a {@code
   * phone} or an {@code address}; blank values count as left out. The same lines store nothing.
   */
  @Transactional
  public Contacts save(UUID actorId, UUID eventId, JsonNode body) {
    EventLocation location = open(actorId, eventId, Permission.EVENT_UPDATE);
    List<EmergencyContact> next = parse(body);
    UUID spaceId = location.spaceId();
    if ("ARCHIVED".equals(events.getForUpdate(spaceId, eventId).lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    List<EmergencyContact> stored = contacts.findContacts(spaceId, eventId);
    if (stored.equals(next)) {
      return new Contacts(stored);
    }
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    contacts.deleteContacts(spaceId, eventId);
    for (int i = 0; i < next.size(); i++) {
      EmergencyContact contact = next.get(i);
      contacts.insertContact(
          spaceId, eventId, i, contact.name(), contact.phone(), contact.address(), actorId, now);
    }
    feedVersions.bump(spaceId, eventId, FeedArea.HOME);
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.EMERGENCY_CONTACTS_UPDATED,
        "{\"count\":" + next.size() + "}",
        now);
    return new Contacts(next);
  }

  /** {@code GET} and {@code PUT …/emergency-contacts}. */
  public record Contacts(List<EmergencyContact> contacts) {}

  private static List<EmergencyContact> parse(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw invalid("contacts");
    }
    JsonNode list = body.get("contacts");
    if (list == null || !list.isArray() || list.size() > MAX_CONTACTS) {
      throw invalid("contacts");
    }
    List<EmergencyContact> parsed = new ArrayList<>();
    for (JsonNode item : list) {
      if (item == null || !item.isObject()) {
        throw invalid("contacts");
      }
      String name = text(item.get("name"), NAME_MAX, "name");
      String phone = text(item.get("phone"), PHONE_MAX, "phone");
      String address = text(item.get("address"), ADDRESS_MAX, "address");
      if (name == null) {
        throw invalid("name");
      }
      if (phone == null && address == null) {
        throw invalid("phone");
      }
      if (phone != null && !PHONE.matcher(phone).matches()) {
        throw invalid("phone");
      }
      parsed.add(new EmergencyContact(name, phone, address));
    }
    return parsed;
  }

  /** One line of plain text up to {@code max} characters; missing, null or blank is null. */
  private static String text(JsonNode node, int max, String field) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw invalid(field);
    }
    String value = node.asString().strip().replaceAll("\\s+", " ");
    if (value.codePointCount(0, value.length()) > max) {
      throw invalid(field);
    }
    return value.isEmpty() ? null : value;
  }

  private EventLocation open(UUID actorId, UUID eventId, Permission permission) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (opened.eventRole() == null) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(location.spaceId(), location.id(), actorId, permission.name())
            .orElse(null);
    if (!PermissionEvaluator.allows(
        permission, opened.eventRole(), opened.authorityEnded(), effect)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return location;
  }

  private static SceneException invalid(String field) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", field));
  }
}
