package app.scene.event.headcount;

import app.scene.common.audit.AuditActions;
import app.scene.common.audit.AuditLogRepository;
import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.permission.Permission;
import app.scene.common.permission.PermissionEvaluator;
import app.scene.event.headcount.HeadcountViews.Contact;
import app.scene.event.headcount.HeadcountViews.Headcount;
import app.scene.event.headcount.HeadcountViews.Lead;
import app.scene.event.headcount.HeadcountViews.RideCount;
import app.scene.event.headcount.mapper.HeadcountMapper;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.ride.RidePerson;
import app.scene.event.ride.RideRepository;
import app.scene.event.ride.RideRow;
import app.scene.space.EventUserPermissionRepository;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 인원 확인 for the 차량 screen (DEC-176). Reading is for whoever reads the ride board (effective {@code
 * RIDE_WRITE}, or an active space owner or admin); choosing the 담당 and marking need {@code
 * RIDE_WRITE}. A phone also needs {@code PARTICIPANT_CONTACT_READ} and writes one {@code
 * APPLICANT_CONTACTS_VIEWED} audit row, the applicant table's rule.
 */
@Service
public class OperatorHeadcountService {

  private final EventAccessGate gate;
  private final EventRepository events;
  private final EventUserPermissionRepository permissions;
  private final RideRepository rides;
  private final HeadcountService headcounts;
  private final HeadcountMapper mapper;
  private final AuditLogRepository auditLogs;
  private final Clock clock;

  public OperatorHeadcountService(
      EventAccessGate gate,
      EventRepository events,
      EventUserPermissionRepository permissions,
      RideRepository rides,
      HeadcountService headcounts,
      HeadcountMapper mapper,
      AuditLogRepository auditLogs,
      Clock clock) {
    this.gate = gate;
    this.events = events;
    this.permissions = permissions;
    this.rides = rides;
    this.headcounts = headcounts;
    this.mapper = mapper;
    this.auditLogs = auditLogs;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public List<RideCount> counts(UUID actorId, UUID eventId) {
    return headcounts.allRideCounts(openForRead(actorId, eventId), eventId);
  }

  @Transactional(readOnly = true)
  public Headcount view(UUID actorId, UUID eventId, UUID rideId) {
    return headcounts.view(headcounts.rideScope(openForRead(actorId, eventId), eventId, rideId));
  }

  @Transactional
  public Headcount mark(
      UUID actorId, UUID eventId, UUID rideId, UUID participantId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    boolean present = HeadcountBodies.present(body);
    return headcounts.mark(headcounts.rideScope(spaceId, eventId, rideId), participantId, present);
  }

  @Transactional
  public Headcount restart(UUID actorId, UUID eventId, UUID rideId) {
    UUID spaceId = openForWrite(actorId, eventId);
    return headcounts.restart(headcounts.rideScope(spaceId, eventId, rideId));
  }

  @Transactional
  public Contact contact(UUID actorId, UUID eventId, UUID rideId, UUID participantId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)
        || !allows(opened, actorId, Permission.PARTICIPANT_CONTACT_READ)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    Optional<String> phone =
        headcounts.phone(headcounts.rideScope(spaceId, eventId, rideId), participantId);
    if (phone.isPresent()) {
      auditLogs.save(
          spaceId,
          eventId,
          actorId,
          AuditActions.APPLICANT_CONTACTS_VIEWED,
          "{\"count\":1,\"participantId\":\"" + participantId + "\"}",
          clock.instant());
    }
    return new Contact(phone.orElse(null));
  }

  /**
   * Chooses the 담당 of a vehicle, or none. The person must be in the working copy of that vehicle
   * ({@code 409} otherwise), a carpool has none ({@code 404}). It works at once, without a
   * publication; the 담당 counts once the publication has them in the vehicle.
   */
  @Transactional
  public Lead lead(UUID actorId, UUID eventId, UUID rideId, JsonNode body) {
    UUID spaceId = openForWrite(actorId, eventId);
    UUID participantId = HeadcountBodies.lead(body);
    String status = events.getForUpdate(spaceId, eventId).lifecycleStatus();
    if ("ENDED".equals(status)) {
      throw new SceneException(ErrorCode.EVENT_ENDED);
    }
    if ("ARCHIVED".equals(status)) {
      throw new SceneException(ErrorCode.EVENT_ARCHIVED);
    }
    RideRow ride =
        rides
            .find(spaceId, eventId, rideId)
            .filter(row -> !row.carpool())
            .orElseThrow(HeadcountService::notFound);
    if (participantId == null) {
      mapper.deleteLead(spaceId, eventId, rideId);
      return new Lead(rideId, null);
    }
    RidePerson person =
        rides.people(spaceId, eventId, ride.lane(), List.of(participantId)).stream()
            .findFirst()
            .orElseThrow(HeadcountService::notFound);
    if (!person.submitted() || !rideId.equals(person.rideId())) {
      throw new SceneException(ErrorCode.CONFLICT);
    }
    mapper.upsertLead(
        spaceId,
        eventId,
        rideId,
        participantId,
        actorId,
        clock.instant().truncatedTo(ChronoUnit.MICROS));
    return new Lead(rideId, participantId);
  }

  private UUID openForRead(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!mayRead(opened, actorId)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private UUID openForWrite(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!allows(opened, actorId, Permission.RIDE_WRITE)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    return opened.location().spaceId();
  }

  private boolean mayRead(EventAccessGate.Opened opened, UUID actorId) {
    return allows(opened, actorId, Permission.RIDE_WRITE) || opened.membership().seesEveryEvent();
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
