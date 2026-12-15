package app.scene.event.form;

import static app.scene.event.form.RegistrationWindow.State.CLOSED;
import static app.scene.event.form.RegistrationWindow.State.OPEN;
import static app.scene.event.form.RegistrationWindow.State.SCHEDULED;
import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventLocation;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The one openness rule (DEC-095): the switch wins toward closed and the period narrows it. */
class RegistrationWindowTest {

  private static final Instant OPENS = Instant.parse("2026-12-15T00:00:00Z");
  private static final Instant CLOSES = Instant.parse("2027-01-31T15:00:00Z");
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
  private static final ZoneId PHNOM_PENH = ZoneId.of("Asia/Phnom_Penh");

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
    assertThat(RegistrationWindow.pastEndDate(last, SEOUL, midnight.minusMillis(1))).isFalse();
    assertThat(RegistrationWindow.pastEndDate(last, SEOUL, midnight)).isTrue();
    assertThat(RegistrationWindow.pastEndDate(null, SEOUL, midnight)).isFalse();
  }

  /** DEC-131: an event abroad closes at midnight in its own zone, two hours after Seoul's. */
  @Test
  void endDatePassesAtMidnightInTheEventZone() {
    LocalDate last = LocalDate.parse("2027-01-31");
    Instant seoulMidnight = Instant.parse("2027-01-31T15:00:00Z");
    Instant localMidnight = Instant.parse("2027-01-31T17:00:00Z");
    assertThat(RegistrationWindow.pastEndDate(last, PHNOM_PENH, seoulMidnight)).isFalse();
    assertThat(RegistrationWindow.pastEndDate(last, PHNOM_PENH, localMidnight.minusMillis(1)))
        .isFalse();
    assertThat(RegistrationWindow.pastEndDate(last, PHNOM_PENH, localMidnight)).isTrue();

    EventLocation abroad =
        new EventLocation(
            UUID.randomUUID(), UUID.randomUUID(), "비전트립", "ACTIVE", 1, last, "Asia/Phnom_Penh");
    assertThat(RegistrationWindow.state(OPEN, abroad, seoulMidnight)).isEqualTo(OPEN);
    assertThat(RegistrationWindow.editsOpen(abroad, true, seoulMidnight)).isTrue();
    assertThat(RegistrationWindow.state(OPEN, abroad, localMidnight)).isEqualTo(CLOSED);
    assertThat(RegistrationWindow.editsOpen(abroad, true, localMidnight)).isFalse();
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
    return new EventLocation(
        UUID.randomUUID(), UUID.randomUUID(), "행사", status, 1, endDate, "Asia/Seoul");
  }

  @Test
  void wireTimesAreSeoulWithOffset() {
    assertThat(RegistrationWindow.wire(OPENS, SEOUL)).isEqualTo("2026-12-15T09:00:00+09:00");
    assertThat(RegistrationWindow.wire(CLOSES, SEOUL)).isEqualTo("2027-02-01T00:00:00+09:00");
    assertThat(RegistrationWindow.wire(null, SEOUL)).isNull();
  }

  @Test
  void wireTimesCarryTheEventZoneOffset() {
    assertThat(RegistrationWindow.wire(OPENS, PHNOM_PENH)).isEqualTo("2026-12-15T07:00:00+07:00");
    assertThat(RegistrationWindow.wire(CLOSES, ZoneId.of("America/Los_Angeles")))
        .isEqualTo("2027-01-31T07:00:00-08:00");
  }
}
