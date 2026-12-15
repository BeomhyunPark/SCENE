package app.scene.event.participant;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventLocation;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.participant.param.ParticipantSessionInsert;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * Participant sessions (DEC-078 §3). Kakao sign-in opens one through {@link #open} (DEC-121). The
 * exception path signs in with name, phone and birth date (DEC-121 §5); the phone and the name pick
 * the person, since one phone may hold several people (DEC-130). Any wrong part, a phone with no
 * application, and a participant who applied with Kakao are the same {@code
 * PARTICIPANT_LOGIN_FAILED}. {@link ParticipantGuard} locks a phone after consecutive failures and
 * limits failing addresses. A session ends at logout, when an operator sets the birth date, at a
 * withdrawal, or after the event's end limit. The birth date never leaves this class except as a
 * bcrypt hash.
 */
@Service
public class ParticipantSessionService {

  private static final int TOKEN_BYTES = 32;
  private static final Set<String> SIGN_IN_KEYS = Set.of("name", "phone", "birthDate");

  private final EventRepository events;
  private final ParticipantRepository participants;
  private final ParticipantSessionRepository sessions;
  private final ParticipantSecrets secrets;
  private final ParticipantGuard guard;
  private final ParticipantProperties properties;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  public ParticipantSessionService(
      EventRepository events,
      ParticipantRepository participants,
      ParticipantSessionRepository sessions,
      ParticipantSecrets secrets,
      ParticipantGuard guard,
      ParticipantProperties properties,
      Clock clock) {
    this.properties = properties;
    this.events = events;
    this.participants = participants;
    this.sessions = sessions;
    this.secrets = secrets;
    this.guard = guard;
    this.clock = clock;
  }

  /**
   * A raw session token and how long its cookie should live: until the server-side end of the
   * session (DEC-078 §3), so a phone keeps the session after the browser closes. The caller sets
   * the cookie and does not log the token.
   */
  public record Issued(String token, Duration maxAge) {}

  /** Signs in. Returns the raw session token and the cookie lifetime. */
  @Transactional
  public Issued signIn(UUID eventId, JsonNode body, String address) {
    EventLocation location =
        events
            .findLocation(eventId)
            .orElseThrow(() -> new SceneException(ErrorCode.RESOURCE_NOT_FOUND));
    String name = text(body, "name", SIGN_IN_KEYS);
    String phone = text(body, "phone", SIGN_IN_KEYS);
    String birthDate =
        ParticipantSecrets.birthDate(
                text(body, "birthDate", SIGN_IN_KEYS),
                LocalDate.ofInstant(clock.instant(), location.zone()))
            .orElseThrow(() -> field("birthDate"));
    guard.requireAddressOpen(eventId, address);
    String phoneKey = ParticipantSecrets.phoneKey(phone);
    guard.requirePhoneOpen(eventId, phoneKey);
    // DEC-130: a phone may hold several people; the name picks the one, then the birth date checks.
    ParticipantIdentity participant =
        participants
            .findByPhoneKeyAndName(location.spaceId(), eventId, phoneKey, name)
            .orElse(null);
    boolean dateMatches =
        secrets.matches(birthDate, participant == null ? null : participant.birthDateHash());
    boolean ok = participant != null && dateMatches && participant.applicationId() != null;
    if (!ok) {
      guard.failed(eventId, phoneKey, address);
      throw new SceneException(ErrorCode.PARTICIPANT_LOGIN_FAILED);
    }
    guard.succeeded(eventId, phoneKey);
    // Only after the credentials are right, so a wrong guess never learns the event is past.
    if (!sessions.isWithinSessionWindow(location.spaceId(), eventId, clock.instant())) {
      throw new SceneException(ErrorCode.EVENT_ENDED);
    }
    return open(location.spaceId(), eventId, participant.id());
  }

  /** Opens a session for a participant already checked by the caller. */
  @Transactional
  public Issued open(UUID spaceId, UUID eventId, UUID participantId) {
    String token = newToken();
    sessions.save(
        ParticipantSessionInsert.of(
            UUID.randomUUID(),
            spaceId,
            eventId,
            participantId,
            null,
            Digests.sha256Hex(token),
            clock.instant()));
    return new Issued(token, cookieMaxAge(eventId));
  }

  /**
   * Until midnight (event zone, DEC-131) of end date + 1 + days; a fixed lifetime with no end date.
   */
  private Duration cookieMaxAge(UUID eventId) {
    EventLocation event = events.findLocation(eventId).orElse(null);
    if (event == null || event.endDate() == null) {
      return properties.cookieMaxAgeWithoutEnd();
    }
    Instant until =
        event
            .endDate()
            .plusDays(1L + properties.sessionDaysAfterEnd())
            .atStartOfDay(event.zone())
            .toInstant();
    Duration left = Duration.between(clock.instant(), until);
    return left.isNegative() ? Duration.ZERO : left;
  }

  public Optional<ParticipantSelf> current(String rawToken) {
    if (rawToken == null || rawToken.isBlank()) {
      return Optional.empty();
    }
    return sessions.findByTokenHash(Digests.sha256Hex(rawToken), clock.instant());
  }

  /** A missing or unknown cookie deletes nothing. */
  @Transactional
  public void logout(String rawToken) {
    if (rawToken == null || rawToken.isBlank()) {
      return;
    }
    sessions.deleteByTokenHash(Digests.sha256Hex(rawToken));
  }

  /** A required string from an object body with only {@code allowed} keys. */
  private static String text(JsonNode body, String name, Set<String> allowed) {
    if (body == null || !body.isObject()) {
      throw field(name);
    }
    for (String key : body.propertyNames()) {
      if (!allowed.contains(key)) {
        throw field(key);
      }
    }
    JsonNode value = body.get(name);
    if (value == null || !value.isString()) {
      throw field(name);
    }
    return value.asString().strip();
  }

  private String newToken() {
    byte[] bytes = new byte[TOKEN_BYTES];
    random.nextBytes(bytes);
    return HexFormat.of().formatHex(bytes);
  }

  private static SceneException field(String name) {
    return new SceneException(ErrorCode.VALIDATION_FAILED, Map.of("field", name));
  }
}
