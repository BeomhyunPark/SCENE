package app.scene.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * The application clock, moved by the test. {@code now} stops it at one instant; {@link #travelTo}
 * keeps it running from another instant, so rows written one after another keep their order. The
 * real clock when neither is set. Import {@link Config} and call {@link #reset} after each test,
 * since the context is shared.
 */
public class MovableClock extends Clock {

  /** The default event zone (DEC-131); an event that chose another zone passes its own. */
  public static final ZoneId EVENT_ZONE = ZoneId.of("Asia/Seoul");

  public volatile Instant now;

  private volatile Duration shift = Duration.ZERO;

  /** Runs on from {@code at}. */
  public void travelTo(Instant at) {
    now = null;
    shift = Duration.between(Instant.now(), at);
  }

  public void reset() {
    now = null;
    shift = Duration.ZERO;
  }

  /** Midnight (event zone) at the start of {@code day}. */
  public static Instant startOf(LocalDate day) {
    return day.atStartOfDay(EVENT_ZONE).toInstant();
  }

  @Override
  public ZoneId getZone() {
    return ZoneOffset.UTC;
  }

  @Override
  public Clock withZone(ZoneId zone) {
    MovableClock self = this;
    return new Clock() {
      @Override
      public ZoneId getZone() {
        return zone;
      }

      @Override
      public Clock withZone(ZoneId other) {
        return self.withZone(other);
      }

      @Override
      public Instant instant() {
        return self.instant();
      }
    };
  }

  @Override
  public Instant instant() {
    Instant current = now;
    return current == null ? Instant.now().plus(shift) : current;
  }

  @TestConfiguration(proxyBeanMethods = false)
  public static class Config {
    @Bean
    @Primary
    MovableClock movableClock() {
      return new MovableClock();
    }
  }
}
