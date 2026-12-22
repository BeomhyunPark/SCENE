package app.scene.event.lifecycle;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.mybatis.PageParam;
import app.scene.common.web.PageRequest;
import app.scene.event.lifecycle.mapper.EventLifecycleTransitionMapper;
import app.scene.event.lifecycle.mapper.EventLifecycleTransitionQueryMapper;
import app.scene.event.lifecycle.mapper.EventMapper;
import app.scene.event.lifecycle.mapper.EventQueryMapper;
import app.scene.event.lifecycle.param.EventDetailsUpdate;
import app.scene.event.lifecycle.param.EventInsert;
import app.scene.event.lifecycle.param.EventKey;
import app.scene.event.lifecycle.param.EventListQuery;
import app.scene.event.lifecycle.param.EventStatusUpdate;
import app.scene.event.lifecycle.param.EventWordsUpdate;
import app.scene.event.lifecycle.param.LifecycleTransitionInsert;
import app.scene.event.lifecycle.param.LifecycleTransitionListQuery;
import app.scene.event.lifecycle.param.OperatedEventListQuery;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Event row plus its lifecycle transition log. The two are written in one command. */
@Component
public class EventRepository {

  /**
   * Running events first, then those being prepared, then ended and archived ones, so the list can
   * keep ended events together at the end (#610). Name order within each status. Events have no
   * created-at column. Client sort is rejected before this clause is used.
   */
  static final String LIST_ORDER =
      "CASE e.lifecycle_status WHEN 'ACTIVE' THEN 0 WHEN 'DRAFT' THEN 1 WHEN 'ENDED' THEN 2"
          + " ELSE 3 END, e.name ASC, e.id ASC";

  /** The cross-space list (#387) keeps the same order as one space's list. */
  static final String OPERATED_ORDER = LIST_ORDER;

  private final EventMapper events;
  private final EventQueryMapper eventQueries;
  private final EventLifecycleTransitionMapper transitions;
  private final EventLifecycleTransitionQueryMapper transitionQueries;

  public EventRepository(
      EventMapper events,
      EventQueryMapper eventQueries,
      EventLifecycleTransitionMapper transitions,
      EventLifecycleTransitionQueryMapper transitionQueries) {
    this.events = events;
    this.eventQueries = eventQueries;
    this.transitions = transitions;
    this.transitionQueries = transitionQueries;
  }

  public Optional<EventRow> find(UUID spaceId, UUID eventId) {
    return Optional.ofNullable(events.find(EventKey.of(spaceId, eventId)));
  }

  /** Resolves {@code spaceId} from {@code eventId}. Missing events are empty, not a cross-check. */
  public Optional<EventLocation> findLocation(UUID eventId) {
    return Optional.ofNullable(events.findLocation(eventId));
  }

  /** Detail columns, including period, place, and type. Missing events are empty. */
  public Optional<EventProfile> findProfile(UUID eventId) {
    return Optional.ofNullable(eventQueries.findProfile(eventId));
  }

  /**
   * The event's zone (DEC-131) for a caller that holds only the ids. A missing event is Seoul; the
   * caller has already resolved the event.
   */
  public ZoneId zone(UUID spaceId, UUID eventId) {
    return EventZone.of(events.findTimeZone(EventKey.of(spaceId, eventId)));
  }

  public Optional<EventRow> findForUpdate(UUID spaceId, UUID eventId) {
    return Optional.ofNullable(events.findForUpdate(EventKey.of(spaceId, eventId)));
  }

  public EventRow getForUpdate(UUID spaceId, UUID eventId) {
    return findForUpdate(spaceId, eventId)
        .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
  }

  public Optional<LifecycleTransitionView> findLatestTransition(UUID spaceId, UUID eventId) {
    return Optional.ofNullable(transitionQueries.findLatest(EventKey.of(spaceId, eventId)));
  }

  public long countTransitions(UUID spaceId, UUID eventId) {
    return transitionQueries.count(EventKey.of(spaceId, eventId));
  }

  /**
   * Events in the space. {@code operatorUserId} limits the rows to events that person operates. A
   * null value returns every event in the space.
   */
  public long countInSpace(UUID spaceId, UUID operatorUserId) {
    return eventQueries.count(EventListQuery.of(spaceId, operatorUserId, null));
  }

  public List<EventListRow> listInSpace(UUID spaceId, UUID operatorUserId, PageRequest request) {
    long offset = request.offset();
    if (offset > Integer.MAX_VALUE) {
      throw new IllegalArgumentException("page offset does not fit an int");
    }
    return eventQueries.findPage(
        EventListQuery.of(
            spaceId, operatorUserId, PageParam.of((int) offset, request.size(), LIST_ORDER)));
  }

  /** Events the person operates in any space, through an {@code event_users} row (#387). */
  public long countOperated(UUID userId) {
    return eventQueries.countOperated(OperatedEventListQuery.of(userId, null));
  }

  public List<OperatedEventRow> listOperated(UUID userId, PageRequest request) {
    long offset = request.offset();
    if (offset > Integer.MAX_VALUE) {
      throw new IllegalArgumentException("page offset does not fit an int");
    }
    return eventQueries.findOperatedPage(
        OperatedEventListQuery.of(
            userId, PageParam.of((int) offset, request.size(), OPERATED_ORDER)));
  }

  @Transactional
  public int save(
      UUID id,
      UUID spaceId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      String place,
      String eventType,
      String timeZone) {
    return events.save(
        EventInsert.of(
            id, spaceId, name, startDate, endDate, eventDates, place, eventType, timeZone));
  }

  /** The event's words (#1302), {@link EventWords#DEFAULT} for an event that is gone. */
  public EventWords findWords(UUID spaceId, UUID eventId) {
    EventWordColumns row = events.findWords(EventKey.of(spaceId, eventId));
    return row == null ? EventWords.DEFAULT : row.words();
  }

  @Transactional
  public int updateWords(UUID spaceId, UUID eventId, EventWords words) {
    return events.updateWords(EventWordsUpdate.of(spaceId, eventId, words));
  }

  /** Name, period, place, and time zone together, as the operator patch merged them (#252). */
  @Transactional
  public int updateDetails(
      UUID spaceId,
      UUID eventId,
      String name,
      LocalDate startDate,
      LocalDate endDate,
      String eventDates,
      String place,
      String timeZone) {
    return events.updateDetails(
        EventDetailsUpdate.of(
            spaceId, eventId, name, startDate, endDate, eventDates, place, timeZone));
  }

  /** 행사 종류 (#1343): the caller checked that no application is in. */
  @Transactional
  public int updateEventType(UUID spaceId, UUID eventId, String eventType) {
    return events.updateEventType(spaceId, eventId, eventType);
  }

  /** 날마다 도착·귀가 (#1305). */
  @Transactional
  public int updateCheckInDaily(UUID spaceId, UUID eventId, boolean checkInDaily) {
    return events.updateCheckInDaily(spaceId, eventId, checkInDaily);
  }

  public List<LifecycleTransitionRow> findTransitions(
      UUID spaceId, UUID eventId, PageRequest request, String orderByClause) {
    long offset = request.offset();
    if (offset > Integer.MAX_VALUE) {
      throw new IllegalArgumentException("page offset does not fit an int");
    }
    return transitionQueries.findPage(
        LifecycleTransitionListQuery.of(
            spaceId, eventId, PageParam.of((int) offset, request.size(), orderByClause)));
  }

  @Transactional
  public int updateStatus(UUID spaceId, UUID eventId, int expectedVersion, String status) {
    return events.updateStatus(EventStatusUpdate.of(spaceId, eventId, expectedVersion, status));
  }

  @Transactional
  public void saveTransition(
      UUID spaceId,
      UUID eventId,
      String command,
      String fromStatus,
      String toStatus,
      UUID actorUserId,
      String actedAs,
      String reason,
      String warningsSnapshot,
      Instant occurredAt) {
    transitions.save(
        LifecycleTransitionInsert.of(
            UUID.randomUUID(),
            spaceId,
            eventId,
            command,
            fromStatus,
            toStatus,
            actorUserId,
            actedAs,
            reason,
            warningsSnapshot,
            occurredAt));
  }
}
