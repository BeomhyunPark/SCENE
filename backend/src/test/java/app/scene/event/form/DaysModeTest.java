package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.SceneException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** DAYS mode (#1328): a partial attendee of a day-by-day event chooses only the days they come. */
class DaysModeTest {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final LocalDate MONDAY = LocalDate.of(2027, 1, 18);

  private final Map<String, UUID> ids = new HashMap<>();

  @Test
  void partialAttendeesChooseDaysInMealsWithDayIdsThatAreNeverSlotIds() {
    List<FormPreset.Question> questions = generate(setup(true, true));

    assertThat(keys(questions))
        .containsExactly("ATTENDANCE", "MEALS", "NO_LODGING", "PARTIAL_NOTE", "CONSENT");
    FormPreset.Question days = find(questions, "MEALS");
    assertThat(days.label()).isEqualTo("참석하는 날짜를 모두 골라 주세요");
    assertThat(days.type()).isEqualTo(AnswerType.MULTI_CHOICE);
    assertThat(days.required()).isTrue();
    assertThat(days.showWhen().get("optionIds")).hasToString("[\"opt_partial\"]");
    JsonNode options = days.config().get("options");
    // Day 2 has no slot, so it is not offered.
    assertThat(options).hasSize(2);
    assertThat(options.get(0).get("optionId").asString()).isEqualTo("opt_d1");
    assertThat(options.get(0).get("label").asString()).isEqualTo("1월 18일 (월)");
    assertThat(options.get(1).get("optionId").asString()).isEqualTo("opt_d3");
    for (JsonNode option : options) {
      assertThat(MealSlots.day(option.get("optionId").asString())).isEqualTo(-1);
    }
    // 집회만 참석 is not offered, and a partial attendee sleeps at home already.
    JsonNode attendance = find(questions, "ATTENDANCE").config().get("options");
    assertThat(attendance.get(2).get("hidden").booleanValue()).isTrue();
    assertThat(find(questions, "NO_LODGING").showWhen().get("optionIds"))
        .hasToString("[\"opt_full\"]");
  }

  @Test
  void withoutPartialAttendanceNothingIsAsked() {
    assertThat(keys(generate(setup(false, false)))).containsExactly("CONSENT");
  }

  @Test
  void aPartialAttendeeAttendsEverySlotOfTheChosenDaysAndSleepsNoNight() {
    FormSetup setup = setup(true, false);
    JsonNode stored = setup.toJson(MONDAY, MONDAY.plusDays(2));
    assertThat(MealSlots.mode(stored)).isEqualTo(FormSetup.Mode.DAYS);
    List<MealSlots.Day> days = MealSlots.days(stored, id -> null, "집회");
    MealSlots.Answers third =
        new MealSlots.Answers(JSON.readTree("{\"optionIds\":[\"opt_d3\"]}"), null, null);

    assertThat(MealSlots.attended(stored, days, MealSlots.PARTIAL, third))
        .containsExactly("opt_d3_worship", "opt_d3_lunch");
    assertThat(MealSlots.attended(stored, days, MealSlots.FULL, third))
        .containsExactly("opt_d1_worship", "opt_d1_lunch", "opt_d3_worship", "opt_d3_lunch");
    // No answer is unknown, as in the other modes.
    assertThat(
            MealSlots.attended(
                stored, days, MealSlots.PARTIAL, new MealSlots.Answers(null, null, null)))
        .isNull();
    assertThat(
            MealSlots.lodgingNights(
                stored, MealSlots.PARTIAL, third, new MealSlots.LodgingAnswers(false, null, null)))
        .isEmpty();
  }

  /** DEC-147: the operator asks each day's slots, so only the chosen ones are attended. */
  @Test
  void daySlotsAsksTheSlotsOfEachDayAndSleepsNoNight() {
    ObjectNode body = setup(true, true).toJson(MONDAY, MONDAY.plusDays(2));
    ((ObjectNode) body.get("attendance")).put("mode", "DAY_SLOTS");
    FormSetup setup = FormSetup.parse(body, 3, FormSetup.Mode.RANGE, false, false, false);
    JsonNode stored = setup.toJson(MONDAY, MONDAY.plusDays(2));
    assertThat(MealSlots.mode(stored)).isEqualTo(FormSetup.Mode.DAY_SLOTS);

    List<FormPreset.Question> questions = generate(setup);
    assertThat(keys(questions))
        .contains("MEALS", "NO_LODGING", "PARTIAL_NOTE")
        .doesNotContain("ARRIVAL_AT", "DEPARTURE_AT", "LODGING", "ARRIVAL_SLOT", "DEPARTURE_SLOT");
    assertThat(find(questions, "MEALS").description()).isNull();
    List<String> options = new ArrayList<>();
    find(questions, "MEALS")
        .config()
        .get("options")
        .forEach(option -> options.add(option.get("optionId").asString()));
    assertThat(options)
        .containsExactly("opt_d1_worship", "opt_d1_lunch", "opt_d3_worship", "opt_d3_lunch");

    MealSlots.Answers lunch =
        new MealSlots.Answers(JSON.readTree("{\"optionIds\":[\"opt_d3_lunch\"]}"), null, null);
    List<MealSlots.Day> days = MealSlots.days(stored, id -> null, "집회");
    assertThat(MealSlots.attended(stored, days, MealSlots.PARTIAL, lunch))
        .containsExactly("opt_d3_lunch");
    assertThat(
            MealSlots.lodgingNights(
                stored, MealSlots.PARTIAL, lunch, new MealSlots.LodgingAnswers(false, null, null)))
        .isEmpty();

    ((ObjectNode) body.get("attendance")).put("worshipOnly", true);
    assertThatThrownBy(() -> FormSetup.parse(body, 3, FormSetup.Mode.RANGE, false, false, false))
        .isInstanceOf(SceneException.class);
  }

  @Test
  void daysModeHasNoWorshipOnlyAttendee() {
    JsonNode body = setup(true, false).toJson(MONDAY, MONDAY.plusDays(2));
    ((ObjectNode) body.get("attendance")).put("worshipOnly", true);

    assertThatThrownBy(() -> FormSetup.parse(body, 3, FormSetup.Mode.RANGE, false, false, false))
        .isInstanceOf(SceneException.class);
  }

  @Test
  void aStoredDaysSetupReadsBackAsDays() {
    JsonNode body = setup(true, false).toJson(MONDAY, MONDAY.plusDays(2));

    assertThat(FormSetup.parse(body, 3, FormSetup.Mode.RANGE, false, false, false).mode())
        .isEqualTo(FormSetup.Mode.DAYS);
  }

  @Test
  void theDayTableIsAskedWithPartialAttendanceOrMealCounts() {
    JsonNode full = JSON.readTree("{\"attendance\":{\"partial\":false,\"worshipOnly\":false}}");
    assertThat(MealSlots.dayTableAsked(full, false)).isFalse();
    assertThat(MealSlots.dayTableAsked(full, true)).isTrue();
    assertThat(MealSlots.dayTableAsked(null, false)).isFalse();
    assertThat(
            MealSlots.dayTableAsked(
                JSON.readTree("{\"attendance\":{\"partial\":true,\"worshipOnly\":false}}"), false))
        .isTrue();
    // A setup saved with 집회만 before #1328 still asks some slots.
    assertThat(
            MealSlots.dayTableAsked(
                JSON.readTree("{\"attendance\":{\"partial\":false,\"worshipOnly\":true}}"), false))
        .isTrue();
  }

  /** 예배 and 점심 on days 1 and 3, nothing on day 2. */
  private static FormSetup setup(boolean partial, boolean noLodging) {
    List<FormSetup.Day> days = new ArrayList<>();
    days.add(new FormSetup.Day(false, true, false, true));
    days.add(new FormSetup.Day(false, false, false, false));
    days.add(new FormSetup.Day(false, true, false, true));
    return new FormSetup(
        false,
        false,
        false,
        List.of(),
        List.of(),
        partial,
        false,
        FormSetup.Mode.DAYS,
        days,
        false,
        false,
        false,
        false,
        false,
        false,
        noLodging,
        false,
        null,
        null,
        List.of(
            new FormSetup.Column("worship", null, "WORSHIP", "10:00"),
            new FormSetup.Column("lunch", null, "LUNCH", "12:00")),
        false,
        1);
  }

  private List<FormPreset.Question> generate(FormSetup setup) {
    return FormPreset.generate(
        setup,
        MONDAY,
        MONDAY.plusDays(2),
        PresetWording.RETREAT,
        key -> ids.computeIfAbsent(key, missing -> UUID.randomUUID()));
  }

  private static List<String> keys(List<FormPreset.Question> questions) {
    return questions.stream().map(FormPreset.Question::key).toList();
  }

  private static FormPreset.Question find(List<FormPreset.Question> questions, String key) {
    return questions.stream().filter(q -> q.key().equals(key)).findFirst().orElseThrow();
  }
}
