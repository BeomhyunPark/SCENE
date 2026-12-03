package app.scene.event.form;

import static app.scene.event.form.RegistrationWindow.State.CLOSED;
import static app.scene.event.form.RegistrationWindow.State.OPEN;
import static app.scene.event.form.RegistrationWindow.State.SCHEDULED;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

/** The one openness rule (DEC-095): the switch wins toward closed and the period narrows it. */
class RegistrationWindowTest {

  private static final Instant OPENS = Instant.parse("2026-12-15T00:00:00Z");
  private static final Instant CLOSES = Instant.parse("2027-01-31T15:00:00Z");

  @Test
  void switchOffIsClosedWhateverThePeriod() {
    assertThat(RegistrationWindow.state(false, null, null, OPENS)).isEqualTo(CLOSED);
    assertThat(RegistrationWindow.state(false, OPENS, CLOSES, OPENS.plusSeconds(60)))
        .isEqualTo(CLOSED);
  }

  @Test
  void switchOnFollowsThePeriodWithOpeningIncludedAndClosingExcluded() {
    assertThat(RegistrationWindow.state(true, null, null, OPENS)).isEqualTo(OPEN);
    assertThat(RegistrationWindow.state(true, OPENS, CLOSES, OPENS.minusMillis(1)))
        .isEqualTo(SCHEDULED);
    assertThat(RegistrationWindow.state(true, OPENS, CLOSES, OPENS)).isEqualTo(OPEN);
    assertThat(RegistrationWindow.state(true, OPENS, CLOSES, CLOSES.minusMillis(1)))
        .isEqualTo(OPEN);
    assertThat(RegistrationWindow.state(true, OPENS, CLOSES, CLOSES)).isEqualTo(CLOSED);
    assertThat(RegistrationWindow.state(true, null, CLOSES, CLOSES.plusSeconds(1)))
        .isEqualTo(CLOSED);
    assertThat(RegistrationWindow.state(true, OPENS, null, CLOSES)).isEqualTo(OPEN);
  }

  @Test
  void wireTimesAreSeoulWithOffset() {
    assertThat(RegistrationWindow.wire(OPENS)).isEqualTo("2026-12-15T09:00:00+09:00");
    assertThat(RegistrationWindow.wire(CLOSES)).isEqualTo("2027-02-01T00:00:00+09:00");
    assertThat(RegistrationWindow.wire(null)).isNull();
  }
}
