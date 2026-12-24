package app.scene.event.schedule.paste;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventZone;
import app.scene.event.schedule.ScheduleViews;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;

/** #1411: what the model is told about an event abroad, and Korea time only abroad. */
class SchedulePasteAbroadTest {

  private static final List<ScheduleViews.Day> DAYS =
      List.of(new ScheduleViews.Day(1, "2027-02-01", "2월 1일 (월)"));

  @Test
  void anEventAbroadSaysItsZoneAndHowFarFromKorea() {
    assertThat(SchedulePaste.abroad(EventZone.DEFAULT, DAYS)).isEmpty();
    assertThat(SchedulePaste.abroad(ZoneId.of("Asia/Phnom_Penh"), DAYS))
        .isEqualTo("Asia/Phnom_Penh, 한국보다 2시간 늦음");
    assertThat(SchedulePaste.abroad(ZoneId.of("Asia/Kolkata"), DAYS))
        .isEqualTo("Asia/Kolkata, 한국보다 3시간 30분 늦음");
    assertThat(SchedulePaste.abroad(ZoneId.of("Pacific/Auckland"), DAYS))
        .isEqualTo("Pacific/Auckland, 한국보다 4시간 빠름");
    assertThat(SchedulePaste.abroad(ZoneId.of("Asia/Tokyo"), DAYS))
        .isEqualTo("Asia/Tokyo, 한국과 같은 시각");
  }

  @Test
  void aKoreaTimeRowStaysOnlyAbroad() {
    PasteRows.Draft row =
        new PasteRows.Draft(
            1,
            "05:00",
            null,
            "인천 출발",
            null,
            "MOVE",
            List.of(),
            new PasteRows.Original("1", "05:00", ""),
            true);
    assertThat(SchedulePaste.inZone(row, ZoneId.of("Asia/Phnom_Penh")).koreaTime()).isTrue();
    assertThat(SchedulePaste.inZone(row, EventZone.DEFAULT).koreaTime()).isFalse();
  }
}
