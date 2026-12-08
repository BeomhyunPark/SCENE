package app.scene.event.participant;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * "생년월일로 들어오게 하기" (DEC-111 §8). The operator enters the birth date the person told them. Needs
 * effective {@code PARTICIPANT_WRITE}. The order is 404 (event, participant) → 403 → 400 → 409
 * {@code EVENT_ARCHIVED}. Stores the hash, clears the Kakao link, ends every session of the
 * participant, unlocks the phone, and writes {@code PARTICIPANT_SIGN_IN_RESET} without the date.
 */
@Service
public class ParticipantSignInResetService {

  private static final String ARCHIVED = "ARCHIVED";

  private final EventAccessGate gate;
  private final EventRepository events;
  private final ParticipantRepository participants;
  private final ParticipantSessionRepository sessions;
  private final ParticipantSecrets secrets;
  private final ParticipantGuard guard;
  private final ParticipantProperties properties;
  private final EventUserPermissionRepository permissions;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  public ParticipantSignInResetService(
      EventAccessGate gate,
      EventRepository events,
      ParticipantRepository participants,
      ParticipantSessionRepository sessions,
      ParticipantSecrets secrets,
      ParticipantGuard guard,
      ParticipantProperties properties,
      EventUserPermissionRepository permissions,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.participants = participants;
    this.sessions = sessions;
    this.secrets = secrets;
    this.guard = guard;
    this.properties = properties;
    this.permissions = permissions;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  @Transactional
  public void reset(UUID actorId, UUID eventId, UUID participantId, JsonNode body) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    UUID spaceId = opened.location().spaceId();
    ParticipantIdentity participant =
        participants
            .findById(spaceId, eventId, participantId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    if (!allows(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    String birthDate = birthDate(body);
    EventRow locked = events.getForUpdate(spaceId, eventId);
    if (ARCHIVED.equals(locked.lifecycleStatus())) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    Instant now = clock.instant();
    participants.updateSignIn(spaceId, eventId, participantId, secrets.hash(birthDate), now);
    sessions.deleteByParticipant(spaceId, eventId, participantId, null);
    guard.succeeded(eventId, ParticipantSecrets.phoneKey(participant.phone()));
    auditLogs.save(
        spaceId,
        eventId,
        actorId,
        AuditActions.PARTICIPANT_SIGN_IN_RESET,
        "{\"participantId\":\""
            + participantId
            + "\",\"kakaoUnlinked\":"
            + (participant.kakaoUserId() != null)
            + "}",
        now);
  }

  /** The body is {@code { birthDate }} and nothing else. */
  private String birthDate(JsonNode body) {
    if (body == null || !body.isObject()) {
      throw field("birthDate");
    }
    for (String key : body.propertyNames()) {
      if (!"birthDate".equals(key)) {
        throw field(key);
      }
    }
    JsonNode value = body.get("birthDate");
    if (value == null || !value.isString()) {
      throw field("birthDate");
    }
    return ParticipantSecrets.birthDate(
            value.asString().strip(),
            LocalDate.ofInstant(clock.instant(), ZoneId.of(properties.zone())))
        .orElseThrow(() -> field("birthDate"));
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }

  private boolean allows(EventAccessGate.Opened opened, UUID actorId) {
    if (opened.eventRole() == null) {
      return false;
    }
    EventLocation location = opened.location();
    String effect =
        permissions
            .findEffect(
                location.spaceId(), location.id(), actorId, Permission.PARTICIPANT_WRITE.name())
            .orElse(null);
    return PermissionEvaluator.allows(
        Permission.PARTICIPANT_WRITE, opened.eventRole(), opened.authorityEnded(), effect);
  }
}
