package app.scene.event.participant.kakao;

import app.scene.event.participant.Digests;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/**
 * Process memory for Kakao sign-in (DEC-121 §6), like the sign-in limits (DEC-078). A flow is the
 * {@code state} and {@code nonce} of one trip to Kakao (10 minutes, used once). A ticket is a
 * verified Kakao member number waiting for the apply form (60 minutes), found by the hash of a
 * random cookie value. A pick is a verified member number choosing among its events (10 minutes,
 * #1240). All are gone after a restart; the person presses the Kakao button again.
 */
@Component
public class KakaoParticipantStore {

  static final Duration FLOW_LIFETIME = Duration.ofMinutes(10);
  static final Duration TICKET_LIFETIME = Duration.ofMinutes(60);
  static final Duration PICK_LIFETIME = Duration.ofMinutes(10);
  private static final Duration SWEEP_INTERVAL = Duration.ofMinutes(1);

  /** A verified Kakao member number choosing among its events (#1240). */
  public record Pick(String memberNumber, Instant expiresAt) {}

  /** One trip to Kakao; {@code eventId} is null when it started without an event (#1240). */
  public record Flow(UUID eventId, String nonce, Instant expiresAt) {}

  /** A verified Kakao member number for one event's apply form. */
  public record Ticket(UUID eventId, String memberNumber, Instant expiresAt) {}

  private final Clock clock;
  private final SecureRandom random = new SecureRandom();
  private final Map<String, Flow> flows = new ConcurrentHashMap<>();
  private final Map<String, Ticket> tickets = new ConcurrentHashMap<>();
  private final Map<String, Pick> picks = new ConcurrentHashMap<>();
  private volatile Instant nextSweepAt = Instant.MIN;

  public KakaoParticipantStore(Clock clock) {
    this.clock = clock;
  }

  /** Starts a trip. Returns {@code state}; the nonce is in {@link #flow}. */
  public String startFlow(UUID eventId) {
    sweepIfDue();
    String state = randomValue();
    flows.put(state, new Flow(eventId, randomValue(), clock.instant().plus(FLOW_LIFETIME)));
    return state;
  }

  public Optional<Flow> flow(String state) {
    Flow flow = state == null ? null : flows.get(state);
    return flow == null || expired(flow.expiresAt()) ? Optional.empty() : Optional.of(flow);
  }

  /** Ends a trip; the same {@code state} never works twice. */
  public Optional<Flow> takeFlow(String state) {
    Flow flow = state == null ? null : flows.remove(state);
    return flow == null || expired(flow.expiresAt()) ? Optional.empty() : Optional.of(flow);
  }

  /** Returns the raw cookie value. Only its hash is a key here. */
  public String issueTicket(UUID eventId, String memberNumber) {
    sweepIfDue();
    String token = randomValue();
    tickets.put(
        Digests.sha256Hex(token),
        new Ticket(eventId, memberNumber, clock.instant().plus(TICKET_LIFETIME)));
    return token;
  }

  /** The member number of a live ticket for this event. */
  public Optional<String> ticket(String token, UUID eventId) {
    if (token == null || token.isBlank()) {
      return Optional.empty();
    }
    Ticket ticket = tickets.get(Digests.sha256Hex(token));
    if (ticket == null || expired(ticket.expiresAt()) || !ticket.eventId().equals(eventId)) {
      return Optional.empty();
    }
    return Optional.of(ticket.memberNumber());
  }

  public void consumeTicket(String token) {
    if (token != null && !token.isBlank()) {
      tickets.remove(Digests.sha256Hex(token));
    }
  }

  /** Returns the raw cookie value for choosing among the account's events (#1240). */
  public String issuePick(String memberNumber) {
    sweepIfDue();
    String token = randomValue();
    picks.put(
        Digests.sha256Hex(token), new Pick(memberNumber, clock.instant().plus(PICK_LIFETIME)));
    return token;
  }

  /** The member number of a live pick. */
  public Optional<String> pick(String token) {
    if (token == null || token.isBlank()) {
      return Optional.empty();
    }
    Pick pick = picks.get(Digests.sha256Hex(token));
    return pick == null || expired(pick.expiresAt())
        ? Optional.empty()
        : Optional.of(pick.memberNumber());
  }

  private boolean expired(Instant expiresAt) {
    return !clock.instant().isBefore(expiresAt);
  }

  private void sweepIfDue() {
    Instant now = clock.instant();
    if (now.isBefore(nextSweepAt)) {
      return;
    }
    nextSweepAt = now.plus(SWEEP_INTERVAL);
    flows.values().removeIf(flow -> !now.isBefore(flow.expiresAt()));
    tickets.values().removeIf(ticket -> !now.isBefore(ticket.expiresAt()));
    picks.values().removeIf(pick -> !now.isBefore(pick.expiresAt()));
  }

  private String randomValue() {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    return HexFormat.of().formatHex(bytes);
  }
}
