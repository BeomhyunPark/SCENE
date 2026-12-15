package app.scene.event.lifecycle;

import java.time.DateTimeException;
import java.time.ZoneId;
import java.time.ZoneOffset;

/**
 * The event's time zone (DEC-131, #1227): an IANA region id stored on {@code events.time_zone}.
 * Schedule times, the registration period, event days, meal slots, and the participant session end
 * are wall-clock values in it. Every event was in {@link #DEFAULT} before, and the column defaults
 * to it, so an event that never chose one behaves as before.
 */
public final class EventZone {

  public static final String DEFAULT_ID = "Asia/Seoul";
  public static final ZoneId DEFAULT = ZoneId.of(DEFAULT_ID);

  /** The column is {@code varchar(64)}. */
  public static final int ID_MAX = 64;

  private EventZone() {}

  /**
   * The stored id as a zone; a missing or unreadable one (never written by the server) is Seoul.
   */
  public static ZoneId of(String stored) {
    if (stored == null || stored.isBlank()) {
      return DEFAULT;
    }
    try {
      return ZoneId.of(stored);
    } catch (DateTimeException exception) {
      return DEFAULT;
    }
  }

  /**
   * True for an IANA region id the server knows, written exactly as the database stores it ({@code
   * Asia/Phnom_Penh}). Fixed offsets ({@code +09:00}, {@code UTC+9}) and legacy short ids ({@code
   * KST}) are not event zones.
   */
  public static boolean valid(String raw) {
    if (raw == null || raw.isEmpty() || raw.length() > ID_MAX) {
      return false;
    }
    if (!ZoneId.getAvailableZoneIds().contains(raw)) {
      return false;
    }
    try {
      return !(ZoneId.of(raw) instanceof ZoneOffset) && raw.contains("/");
    } catch (DateTimeException exception) {
      return false;
    }
  }
}
