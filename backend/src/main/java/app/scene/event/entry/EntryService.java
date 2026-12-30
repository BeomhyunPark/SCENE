package app.scene.event.entry;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.ratelimit.InMemoryRateLimiter;
import app.scene.event.form.FormRepository;
import app.scene.event.form.FormRow;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.lifecycle.EventAccessGate;
import app.scene.event.lifecycle.EventRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * The event's short participant address (#555). An operator who may read the event gets its code,
 * made on the first read; the same code comes back every time after. The public read turns a code
 * into the event and the form taking applications, or waiting for its opening time. An address that
 * misses {@code scene.entry.miss-limit} times (default {@link #MISS_LIMIT}) inside {@link
 * #MISS_WINDOW} gets 429 until the window passes, so codes are not walked; hits are not counted, so
 * a retreat Wi-Fi full of people opening the same poster is not blocked (#1428).
 */
@Service
public class EntryService {

  /**
   * Default limit. One venue Wi-Fi is one address for everyone, so it leaves room for many people's
   * typos (#1428); against 887 million codes it still walks nothing.
   */
  static final int MISS_LIMIT = 100;

  static final Duration MISS_WINDOW = Duration.ofMinutes(10);

  /** Tries before giving up on a free code. With 887 million codes one try is almost always it. */
  private static final int CODE_TRIES = 5;

  private static final Logger log = LoggerFactory.getLogger(EntryService.class);

  private final EventAccessGate gate;
  private final EntryRepository entries;
  private final FormRepository forms;
  private final EventRepository events;
  private final InMemoryRateLimiter limiter;
  private final Clock clock;
  private final int missLimit;

  public EntryService(
      EventAccessGate gate,
      EntryRepository entries,
      FormRepository forms,
      EventRepository events,
      InMemoryRateLimiter limiter,
      Clock clock,
      @Value("${scene.entry.miss-limit:}") String missLimit) {
    this.gate = gate;
    this.entries = entries;
    this.forms = forms;
    this.events = events;
    this.limiter = limiter;
    this.clock = clock;
    // Blank (an empty .env line in deploy/home/compose.yaml) keeps the default.
    this.missLimit = missLimit.isBlank() ? MISS_LIMIT : Integer.parseInt(missLimit.strip());
  }

  /** 404 for an unknown event, 403 without {@code EVENT_READ}. */
  public EventEntry operator(UUID actorId, UUID eventId) {
    EventAccessGate.Opened opened = gate.open(actorId, eventId);
    if (!gate.mayRead(opened)) {
      throw new SceneException(ErrorCode.FORBIDDEN);
    }
    UUID spaceId = opened.location().spaceId();
    for (int i = 0; i < CODE_TRIES; i++) {
      Optional<EntryRow> stored = entries.findByEvent(eventId);
      if (stored.isPresent()) {
        return new EventEntry(stored.get().code());
      }
      entries.insert(eventId, spaceId, EntryCode.next(), clock.instant());
    }
    return entries
        .findByEvent(eventId)
        .map(row -> new EventEntry(row.code()))
        .orElseThrow(() -> new IllegalStateException("no free entry code"));
  }

  /** 404 {@code RESOURCE_NOT_FOUND} for a code no event has, 429 after too many misses. */
  public PublicEntry resolve(String typed, String address) {
    EntryRow row = find(typed, address);
    return new PublicEntry(row.eventId(), applyFormId(row));
  }

  /** The event of a code, for its link preview (DEC-174). Misses count the same as above. */
  public UUID eventOf(String typed, String address) {
    return find(typed, address).eventId();
  }

  private EntryRow find(String typed, String address) {
    String key = "entry-miss:" + address;
    int misses = limiter.count(key, MISS_WINDOW);
    if (misses >= missLimit) {
      log.warn("entry code address over limit misses={} window={}", misses, MISS_WINDOW);
      throw new SceneException(ErrorCode.RATE_LIMITED);
    }
    Optional<EntryRow> found = EntryCode.normalize(typed).flatMap(entries::findByCode);
    if (found.isEmpty()) {
      limiter.acquire(key, MISS_WINDOW);
      throw new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
    }
    return found.get();
  }

  /**
   * The form to send a stranger to, or null for the sign-in screen. Applications that are closed
   * (switch off or past the closing time, DEC-095) or an event that has ended or is past its end
   * date (DEC-109) lead to sign-in, where an applicant can still look at their own application.
   * Before the opening time the form still answers, so the applicant sees when it opens.
   */
  private UUID applyFormId(EntryRow row) {
    Instant now = clock.instant();
    boolean closed =
        events
            .findLocation(row.eventId())
            .map(event -> RegistrationWindow.eventClosed(event, now))
            .orElse(true);
    if (closed) {
      return null;
    }
    return forms
        .findByEvent(row.spaceId(), row.eventId())
        .filter(form -> RegistrationWindow.state(form, now) != RegistrationWindow.State.CLOSED)
        .map(FormRow::id)
        .orElse(null);
  }
}
