package app.scene.identity.access;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Writes {@code personal_data_logs} rows: 개인정보 처리 기록 (안전성 확보조치 기준 제8조). Who worked on which event's
 * data, whose (participant or application ids, never a name or a number), when, from which address,
 * and what (the route). A read that repeats the same route with the same subjects within {@link
 * #READ_GATHER} is not written again, so polling screens add one row per ten minutes. A failed
 * write is logged and never stops the request.
 */
@Component
public class PersonalDataLog {

  /** 제8조 ①, with 민감정보 (health answers) processed. */
  public static final int KEPT_YEARS = 2;

  static final Duration READ_GATHER = Duration.ofMinutes(10);

  /** Reads remembered for gathering. Older entries fall out first. */
  static final int GATHER_ENTRIES = 5_000;

  /** A download names at most this many subjects; the count is still exact. */
  static final int SUBJECTS_MAX = 5_000;

  private static final Logger log = LoggerFactory.getLogger(PersonalDataLog.class);

  private final PersonalDataLogMapper rows;
  private final Clock clock;

  private final Map<ReadKey, Instant> lastReads =
      new LinkedHashMap<>(256, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<ReadKey, Instant> eldest) {
          return size() > GATHER_ENTRIES;
        }
      };

  /** The request attribute that holds {@link #subjects}'s people. */
  static final String SUBJECTS = "scene.personalData.subjects";

  /**
   * The people a request worked on that its path does not name, such as a check-in by QR or by a
   * participant id in the body (#1440). The request's 처리 기록 lists them with the path's.
   */
  @SuppressWarnings("unchecked")
  public static void subjects(Collection<UUID> ids) {
    if (ids.isEmpty()
        || !(RequestContextHolder.getRequestAttributes()
            instanceof ServletRequestAttributes attributes)) {
      return;
    }
    HttpServletRequest request = attributes.getRequest();
    Object held = request.getAttribute(SUBJECTS);
    List<UUID> list = held instanceof List<?> found ? (List<UUID>) found : new ArrayList<>();
    for (UUID id : ids) {
      if (id != null && !list.contains(id)) {
        list.add(id);
      }
    }
    request.setAttribute(SUBJECTS, list);
  }

  PersonalDataLog(PersonalDataLogMapper rows, Clock clock) {
    this.rows = rows;
    this.clock = clock;
  }

  /** One operator API request, written after it was answered. */
  void request(
      UUID actorUserId,
      UUID spaceId,
      UUID eventId,
      String route,
      boolean read,
      int status,
      List<UUID> subjectIds,
      HttpServletRequest request) {
    Instant now = clock.instant();
    if (read && gathered(new ReadKey(actorUserId, eventId, route, subjectIds), now)) {
      return;
    }
    write(
        actorUserId,
        spaceId,
        eventId,
        read ? "READ" : "WRITE",
        route,
        status,
        subjectIds,
        null,
        request,
        now);
  }

  /**
   * One file handed to an operator, from the request being served. {@code subjectIds} are the
   * people in it; {@code purpose} is what the operator said it is for.
   */
  public void downloaded(
      UUID actorUserId,
      UUID spaceId,
      UUID eventId,
      String route,
      List<UUID> subjectIds,
      String purpose) {
    HttpServletRequest request =
        RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
            ? attributes.getRequest()
            : null;
    write(
        actorUserId,
        spaceId,
        eventId,
        "DOWNLOAD",
        route,
        200,
        subjectIds,
        purpose,
        request,
        clock.instant());
  }

  /** Deletes the rows whose time is over. Returns how many. */
  int deleteExpired() {
    Instant before = clock.instant().atOffset(ZoneOffset.UTC).minusYears(KEPT_YEARS).toInstant();
    return rows.deleteBefore(before);
  }

  private synchronized boolean gathered(ReadKey key, Instant now) {
    Instant last = lastReads.get(key);
    if (last != null && now.isBefore(last.plus(READ_GATHER))) {
      return true;
    }
    lastReads.put(key, now);
    return false;
  }

  private void write(
      UUID actorUserId,
      UUID spaceId,
      UUID eventId,
      String action,
      String route,
      int status,
      List<UUID> subjectIds,
      String purpose,
      HttpServletRequest request,
      Instant at) {
    List<UUID> subjects =
        subjectIds.size() <= SUBJECTS_MAX ? subjectIds : subjectIds.subList(0, SUBJECTS_MAX);
    try {
      rows.save(
          UUID.randomUUID(),
          actorUserId,
          spaceId,
          eventId,
          action,
          route,
          status,
          subjects,
          subjectIds.size(),
          purpose,
          request == null ? null : request.getRemoteAddr(),
          request == null ? null : AccessLog.shorten(request.getHeader(HttpHeaders.USER_AGENT)),
          at);
    } catch (RuntimeException e) {
      log.warn("personal data log write failed: {} {}", action, route, e);
    }
  }

  private record ReadKey(UUID actor, UUID eventId, String route, List<UUID> subjects) {
    ReadKey {
      Objects.requireNonNull(actor);
      subjects = List.copyOf(subjects);
    }
  }
}
