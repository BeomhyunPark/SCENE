package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.feature.EventFeature;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventWords;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** What the 개인정보 동의 question says the answers are for (DEC-146). */
class ConsentWordingTest {

  @Test
  void aRetreatAndAnEventWithoutATypeKeepTheirSentence() {
    String before = "적은 정보는 신청 접수와 행사 운영(조 배정, 숙박·식사·이동 준비, 현장 확인)에만 사용해요.";
    assertThat(of("RETREAT", setup(false, false), Set.of())).isEqualTo(before);
    assertThat(of(null, setup(true, true), Set.of(EventFeature.GROUPS))).isEqualTo(before);
  }

  @Test
  void namesOnlyWhatTheEventDoes() {
    assertThat(of("WORKSHOP", setup(false, false), Set.of()))
        .isEqualTo("적은 정보는 신청 접수와 행사 운영(현장 확인 등)에만 사용해요.");
    assertThat(
            of(
                "BIBLE_SCHOOL",
                setup(false, false),
                Set.of(EventFeature.GROUPS, EventFeature.MEALS, EventFeature.CHECKIN)))
        .isEqualTo("적은 정보는 신청 접수와 행사 운영(반 배정, 식사 준비, 현장 확인 등)에만 사용해요.");
    assertThat(of("CAMP", setup(false, false), Set.of(EventFeature.ROOMS, EventFeature.RIDES)))
        .isEqualTo("적은 정보는 신청 접수와 행사 운영(숙박·이동 준비, 현장 확인 등)에만 사용해요.");
  }

  @Test
  void namesWhatTheFormAsksWithTheFeatureOff() {
    assertThat(of("OTHER", setup(true, true), Set.of()))
        .isEqualTo("적은 정보는 신청 접수와 행사 운영(숙박·이동 준비, 현장 확인 등)에만 사용해요.");
  }

  @Test
  void theConsentQuestionSaysIt() {
    LocalDate day = LocalDate.of(2027, 7, 21);
    FormPreset.Question consent =
        FormPreset.generate(
                setup(false, false),
                EventDays.range(day, day),
                PresetWording.of("WORKSHOP"),
                "세션",
                "적은 정보는 여기에만 써요.",
                key -> UUID.randomUUID())
            .getLast();
    assertThat(consent.key()).isEqualTo("CONSENT");
    assertThat(consent.description()).isEqualTo("적은 정보는 여기에만 써요.");
  }

  private static String of(String eventType, FormSetup setup, Set<EventFeature> features) {
    return ConsentWording.of(eventType, setup, features, EventWords.Group.CLASS);
  }

  private static FormSetup setup(boolean bus, boolean noLodging) {
    return new FormSetup(
        true,
        false,
        false,
        List.of(),
        List.of(),
        false,
        false,
        FormSetup.Mode.RANGE,
        List.of(new FormSetup.Day(false, true, false, false)),
        bus,
        false,
        false,
        false,
        false,
        false,
        noLodging,
        false);
  }
}
