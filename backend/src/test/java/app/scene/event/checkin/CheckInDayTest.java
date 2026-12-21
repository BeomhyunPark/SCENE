package app.scene.event.checkin;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventRow;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 띄엄띄엄 날짜 (#1324): a day in a gap takes no check-in and names the next event day. */
class CheckInDayTest {

  private static final EventRow APART =
      new EventRow(
          UUID.randomUUID(),
          UUID.randomUUID(),
          "ACTIVE",
          1,
          LocalDate.parse("2027-01-09"),
          LocalDate.parse("2027-01-17"),
          "Asia/Seoul",
          true,
          "2027-01-09,2027-01-10,2027-01-17");

  private static final EventRow EVERY_DAY =
      new EventRow(
          UUID.randomUUID(),
          UUID.randomUUID(),
          "ACTIVE",
          1,
          LocalDate.parse("2027-01-09"),
          LocalDate.parse("2027-01-17"),
          "Asia/Seoul",
          true,
          null);

  /** Noon in Seoul on {@code date}. */
  private static Instant noon(String date) {
    return Instant.parse(date + "T03:00:00Z");
  }

  @Test
  void aDayInTheGapWaitsForTheNextEventDay() {
    assertThat(CheckInDay.block(APART, noon("2027-01-10"))).isNull();
    assertThat(CheckInDay.block(APART, noon("2027-01-12"))).isEqualTo(CheckInDay.BEFORE_START_DATE);
    assertThat(CheckInDay.opensOn(APART, noon("2027-01-12")))
        .isEqualTo(LocalDate.parse("2027-01-17"));
    assertThat(CheckInDay.block(APART, noon("2027-01-17"))).isNull();
    assertThat(CheckInDay.block(APART, noon("2027-01-18"))).isEqualTo(CheckInDay.AFTER_END_DATE);
  }

  @Test
  void anEventOnEveryDayIsAsBefore() {
    assertThat(CheckInDay.block(EVERY_DAY, noon("2027-01-12"))).isNull();
    assertThat(CheckInDay.opensOn(EVERY_DAY, noon("2027-01-08")))
        .isEqualTo(LocalDate.parse("2027-01-09"));
    assertThat(CheckInDay.block(EVERY_DAY, noon("2027-01-08")))
        .isEqualTo(CheckInDay.BEFORE_START_DATE);
  }
}
