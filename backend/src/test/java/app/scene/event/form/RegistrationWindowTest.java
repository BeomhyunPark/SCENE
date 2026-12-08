package app.scene.event.form;

import static app.scene.event.form.RegistrationWindow.State.CLOSED;
import static app.scene.event.form.RegistrationWindow.State.OPEN;
import static app.scene.event.form.RegistrationWindow.State.SCHEDULED;
import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventLocation;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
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

  /** DEC-109: the end date closes from midnight in Seoul after the last day. */
  @Test
  void endDatePassesAtSeoulMidnightAfterTheLastDay() {
    LocalDate last = LocalDate.parse("2027-01-31");
    Instant midnight = Instant.parse("2027-01-31T15:00:00Z");
    assertThat(RegistrationWindow.pastEndDate(last, midnight.minusMillis(1))).isFalse();
    assertThat(RegistrationWindow.pastEndDate(last, midnight)).isTrue();
    assertThat(RegistrationWindow.pastEndDate(null, midnight)).isFalse();
  }

  @Test
  void anEventThatEndedOrPassedItsEndDateClosesWhateverTheSwitches() {
    Instant now = Instant.parse("2027-02-01T00:00:00Z");
    EventLocation passed = event("ACTIVE", LocalDate.parse("2027-01-31"));
    EventLocation running = event("ACTIVE", LocalDate.parse("2027-02-01"));
    EventLocation ended = event("ENDED", LocalDate.parse("2027-02-01"));
    assertThat(RegistrationWindow.state(OPEN, passed, now)).isEqualTo(CLOSED);
    assertThat(RegistrationWindow.state(SCHEDULED, ended, now)).isEqualTo(CLOSED);
    assertThat(RegistrationWindow.state(OPEN, running, now)).isEqualTo(OPEN);
    assertThat(RegistrationWindow.editsOpen(running, true, now)).isTrue();
    assertThat(RegistrationWindow.editsOpen(running, false, now)).isFalse();
    assertThat(RegistrationWindow.editsOpen(passed, true, now)).isFalse();
    assertThat(RegistrationWindow.editsOpen(ended, true, now)).isFalse();
    assertThat(RegistrationWindow.editsOpen(event("ACTIVE", null), true, now)).isTrue();
  }

  private static EventLocation event(String status, LocalDate endDate) {
    return new EventLocation(UUID.randomUUID(), UUID.randomUUID(), "행사", status, 1, endDate);
  }

  @Test
  void wireTimesAreSeoulWithOffset() {
    assertThat(RegistrationWindow.wire(OPENS)).isEqualTo("2026-12-15T09:00:00+09:00");
    assertThat(RegistrationWindow.wire(CLOSES)).isEqualTo("2027-02-01T00:00:00+09:00");
    assertThat(RegistrationWindow.wire(null)).isNull();
  }
}
