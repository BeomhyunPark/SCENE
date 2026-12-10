package app.scene.identity;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.identity.mapper.UserMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** #955: activity is written at most once a minute per user, and a failed write is retried. */
class LastActivityRecorderTest {

  private final MovingClock clock = new MovingClock(Instant.parse("2026-12-10T00:00:00Z"));
  private final RecordingUsers users = new RecordingUsers();
  private final LastActivityRecorder recorder = new LastActivityRecorder(users, clock);

  @Test
  void writesOncePerMinutePerUser() {
    UUID kim = UUID.randomUUID();
    UUID lee = UUID.randomUUID();

    assertThat(recorder.touch(kim)).isTrue();
    clock.advance(Duration.ofSeconds(30));
    assertThat(recorder.touch(kim)).isFalse();
    assertThat(recorder.touch(lee)).isTrue();
    clock.advance(Duration.ofSeconds(30));
    assertThat(recorder.touch(kim)).isTrue();

    assertThat(users.writes)
        .containsExactly(
            kim + "@2026-12-10T00:00:00Z",
            lee + "@2026-12-10T00:00:30Z",
            kim + "@2026-12-10T00:01:00Z");
  }

  @Test
  void failedWriteDoesNotThrowAndIsRetriedOnTheNextRequest() {
    UUID kim = UUID.randomUUID();
    users.failNext = true;

    assertThat(recorder.touch(kim)).isFalse();
    assertThat(recorder.touch(kim)).isTrue();
    assertThat(users.writes).containsExactly(kim + "@2026-12-10T00:00:00Z");
  }

  private static final class RecordingUsers implements UserMapper {
    final List<String> writes = new ArrayList<>();
    boolean failNext;

    @Override
    public OperatorAccount findById(UUID id) {
      return null;
    }

    @Override
    public int touchLastActive(UUID id, Instant at) {
      if (failNext) {
        failNext = false;
        throw new IllegalStateException("database down");
      }
      writes.add(id + "@" + at);
      return 1;
    }
  }

  private static final class MovingClock extends Clock {
    private Instant now;

    MovingClock(Instant now) {
      this.now = now;
    }

    void advance(Duration duration) {
      now = now.plus(duration);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }
}
