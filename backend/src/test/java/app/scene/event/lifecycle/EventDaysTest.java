package app.scene.event.lifecycle;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 띄엄띄엄 날짜 (#1324): day n is the nth date, and an event on every day stays a plain period. */
class EventDaysTest {

  private static final LocalDate JAN_9 = LocalDate.parse("2027-01-09");
  private static final LocalDate JAN_10 = LocalDate.parse("2027-01-10");
  private static final LocalDate JAN_17 = LocalDate.parse("2027-01-17");

  @Test
  void daysApartCountOnlyTheirDates() {
    EventDays days = EventDays.of(List.of(JAN_17, JAN_9, JAN_10, JAN_9));

    assertThat(days.apart()).isTrue();
    assertThat(days.count()).isEqualTo(3);
    assertThat(days.start()).isEqualTo(JAN_9);
    assertThat(days.end()).isEqualTo(JAN_17);
    assertThat(days.date(3)).isEqualTo(JAN_17);
    assertThat(days.date(4)).isEqualTo(LocalDate.parse("2027-01-18"));
    assertThat(days.dayOf(JAN_17)).isEqualTo(3);
    assertThat(days.dayOf(LocalDate.parse("2027-01-12"))).isZero();
    assertThat(days.nightAfter(1)).isTrue();
    assertThat(days.nightAfter(2)).isFalse();
    assertThat(days.nextOnOrAfter(LocalDate.parse("2027-01-12"))).isEqualTo(JAN_17);
    assertThat(days.stored()).isEqualTo("{2027-01-09,2027-01-10,2027-01-17}");
    assertThat(EventDays.of(JAN_9, JAN_17, "2027-01-09,2027-01-10,2027-01-17")).isEqualTo(days);
    assertThat(days.shift(7).all())
        .containsExactly(
            LocalDate.parse("2027-01-16"),
            LocalDate.parse("2027-01-17"),
            LocalDate.parse("2027-01-24"));
  }

  @Test
  void everyDayOfAPeriodStoresNoDates() {
    EventDays retreat =
        EventDays.of(LocalDate.parse("2027-02-25"), LocalDate.parse("2027-02-27"), null);
    EventDays listed =
        EventDays.of(
            List.of(
                LocalDate.parse("2027-02-25"),
                LocalDate.parse("2027-02-26"),
                LocalDate.parse("2027-02-27")));

    assertThat(listed).isEqualTo(retreat);
    assertThat(retreat.apart()).isFalse();
    assertThat(retreat.stored()).isNull();
    assertThat(retreat.apartDates()).isNull();
    assertThat(retreat.count()).isEqualTo(3);
    assertThat(retreat.date(2)).isEqualTo(LocalDate.parse("2027-02-26"));
    assertThat(retreat.nightAfter(1)).isTrue();
    assertThat(retreat.nightAfter(2)).isTrue();
    assertThat(retreat.nightAfter(3)).isFalse();
    assertThat(EventDays.range(null, null).count()).isZero();
    assertThat(EventDays.range(JAN_9, null).count()).isEqualTo(1);
  }
}
