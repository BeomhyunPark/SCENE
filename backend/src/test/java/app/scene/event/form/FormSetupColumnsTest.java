package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.SceneException;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 소속 단위 이름과 운영자가 정한 식사·예배 칸 (#1320). */
class FormSetupColumnsTest {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final LocalDate FRIDAY = LocalDate.of(2027, 1, 22);

  /** 간식(식사)·오전 예배를 더하고 아침·저녁을 뺀 성경학교 하루. */
  private static final String COLUMNS =
      "[{\"key\":\"lunch\",\"label\":null,\"kind\":\"LUNCH\",\"start\":\"12:00\"},"
          + "{\"key\":\"csnack1\",\"label\":\"간식\",\"kind\":\"MEAL\",\"start\":\"15:00\"},"
          + "{\"key\":\"cam1\",\"label\":\"오전 예배\",\"kind\":\"WORSHIP\",\"start\":\"09:30\"}]";

  private final Map<String, UUID> ids = new HashMap<>();

  @Test
  void aSetupWithoutNewKeysKeepsTheUsualColumnsAndWritesTheSameJson() {
    JsonNode body = body(usualDay(), usualDay());
    FormSetup setup = parse(body, 2);
    assertThat(setup.columns()).isEqualTo(FormSetup.DEFAULT_COLUMNS);
    assertThat(setup.middleGroupName()).isEqualTo("중그룹");
    assertThat(setup.cellName()).isEqualTo("셀");
    ObjectNode json = setup.toJson(FRIDAY, FRIDAY.plusDays(1));
    assertThat(json.has("columns")).isFalse();
    assertThat(json.has("middleGroupWord")).isFalse();
    assertThat(json.has("cellWord")).isFalse();
    assertThat(json.get("schedule").get(0).propertyNames())
        .containsExactly("breakfast", "lunch", "dinner", "worship");
  }

  @Test
  void theUsualWorshipColumnTakesTheEventWordWithoutAMealsLabel() {
    ObjectNode stored = parse(body(usualDay(), usualDay()), 2).toJson(FRIDAY, FRIDAY.plusDays(1));
    // Full audit 12/22, 5: a 성경학교 calls it 예배, and a form without MEALS has no label to read.
    assertThat(MealSlots.days(stored, id -> null, "예배").getFirst().slots().getLast().label())
        .isEqualTo("예배");
    assertThat(
            MealSlots.days(stored, id -> "opt_d1_worship".equals(id) ? "저녁 집회" : null, "예배")
                .getFirst()
                .slots()
                .getLast()
                .label())
        .isEqualTo("저녁 집회");
  }

  @Test
  void columnsAreSortedByTimeAndGiveTheSlotsTheirNamesAndKinds() {
    ObjectNode body = body("{\"lunch\":true,\"csnack1\":true,\"cam1\":true}", "{\"cam1\":true}");
    body.set("columns", JSON.readTree(COLUMNS));
    FormSetup setup = parse(body, 2);
    assertThat(setup.columns().stream().map(FormSetup.Column::key))
        .containsExactly("cam1", "lunch", "csnack1");

    ObjectNode stored = setup.toJson(FRIDAY, FRIDAY.plusDays(1));
    List<MealSlots.Day> days = MealSlots.days(stored, id -> null, "집회");
    assertThat(days.getFirst().slots())
        .extracting(MealSlots.Slot::optionId, MealSlots.Slot::meal, MealSlots.Slot::label)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("opt_d1_cam1", "WORSHIP", "오전 예배"),
            org.assertj.core.groups.Tuple.tuple("opt_d1_lunch", "LUNCH", "점심"),
            org.assertj.core.groups.Tuple.tuple("opt_d1_csnack1", "MEAL", "간식"));
    assertThat(days.getFirst().slots().get(2).start()).isEqualTo("15:00");
    assertThat(MealSlots.order(days, "opt_d1_csnack1"))
        .isLessThan(MealSlots.order(days, "opt_d2_cam1"));
    // 둘째 날에 없는 칸도 다른 날에 있으면 순서를 가져요: 체크를 뺀 뒤에도 받은 답이 자리를 지켜요.
    assertThat(MealSlots.order(days, "opt_d2_lunch"))
        .isGreaterThan(MealSlots.order(days, "opt_d2_cam1"));

    // A stored setup reads back the same columns, and a new day of the period gets them all.
    assertThat(FormSetup.columns(stored)).isEqualTo(setup.columns());
    JsonNode fitted = FormSetup.fitSchedule(stored, 3);
    assertThat(parse(fitted, 3).columns()).isEqualTo(setup.columns());
  }

  @Test
  void generatedQuestionsUseTheColumnsAndTheUnitWords() {
    ObjectNode body = body("{\"lunch\":true,\"csnack1\":true,\"cam1\":true}", "{\"cam1\":true}");
    body.set("columns", JSON.readTree(COLUMNS));
    body.put("middleGroup", true);
    body.put("cell", true);
    body.putArray("middleGroups").add("1목장");
    body.put("middleGroupWord", "목장");
    body.put("cellWord", " 순 ");
    ((ObjectNode) body.get("attendance")).put("worshipOnly", true);
    FormSetup setup = parse(body, 2);

    List<FormPreset.Question> questions =
        FormPreset.generate(
            setup,
            FRIDAY,
            FRIDAY.plusDays(1),
            PresetWording.RETREAT,
            "예배",
            key -> ids.computeIfAbsent(key, missing -> UUID.randomUUID()));
    FormPreset.Question middle = find(questions, "MIDDLE_GROUP");
    assertThat(middle.label()).isEqualTo("목장");
    assertThat(middle.description()).isEqualTo("소속 목장을 골라 주세요. 아직 목장이 없으면 '새가족'을 골라 주세요.");
    assertThat(middle.config().get("options").get(1).get("label").asString()).isEqualTo("새가족");
    FormPreset.Question cell = find(questions, "CELL");
    assertThat(cell.label()).isEqualTo("순");
    assertThat(cell.description()).isEqualTo("소속 순이 있으면 적어 주세요.");

    // RANGE mode: arrival options follow the columns; a worship-only attendee sees only 오전 예배.
    assertThat(labels(find(questions, "ARRIVAL_SLOT")))
        .containsExactly(
            "1월 22일 (금) 오전 예배부터", "1월 22일 (금) 점심부터", "1월 22일 (금) 간식부터", "1월 23일 (토) 오전 예배부터");
    JsonNode meals = find(questions, "MEALS").config().get("options");
    assertThat(meals).hasSize(4);
    assertThat(meals.get(0).get("hidden").booleanValue()).isFalse();
    assertThat(meals.get(1).get("hidden").booleanValue()).isTrue();
    assertThat(meals.get(2).get("hidden").booleanValue()).isTrue();
  }

  @Test
  void theNewcomerOptionCanBeTurnedOffAndIsOnForASetupWithoutTheKey() {
    ObjectNode body = body(usualDay());
    body.put("middleGroup", true);
    body.put("cell", true);
    body.putArray("middleGroups").add("1반");
    body.putArray("cells").add("믿음");
    assertThat(parse(body, 1).newcomerOption()).isTrue();
    assertThat(parse(body, 1).toJson(FRIDAY, FRIDAY).has("newcomerOption")).isFalse();

    body.put("newcomerOption", false);
    FormSetup setup = parse(body, 1);
    assertThat(setup.toJson(FRIDAY, FRIDAY).get("newcomerOption").booleanValue()).isFalse();
    List<FormPreset.Question> questions =
        FormPreset.generate(
            setup,
            FRIDAY,
            FRIDAY,
            PresetWording.RETREAT,
            key -> ids.computeIfAbsent(key, missing -> UUID.randomUUID()));
    FormPreset.Question middle = find(questions, "MIDDLE_GROUP");
    assertThat(labels(middle)).containsExactly("1반");
    assertThat(middle.description()).isEqualTo("소속 중그룹을 골라 주세요.");
    body.put("middleGroup", false);
    FormPreset.Question cell =
        find(
            FormPreset.generate(
                parse(body, 1),
                FRIDAY,
                FRIDAY,
                PresetWording.RETREAT,
                key -> ids.computeIfAbsent(key, missing -> UUID.randomUUID())),
            "CELL");
    assertThat(labels(cell)).containsExactly("믿음");
  }

  @Test
  void badColumnsAreRefused() {
    String[] bad = {
      "[]",
      "[{\"key\":\"breakfast\",\"label\":null,\"kind\":\"MEAL\",\"start\":\"08:00\"}]",
      "[{\"key\":\"c1\",\"label\":null,\"kind\":\"MEAL\",\"start\":\"08:00\"}]",
      "[{\"key\":\"c1\",\"label\":\"간식\",\"kind\":\"PROGRAM\",\"start\":\"08:00\"}]",
      "[{\"key\":\"x1\",\"label\":\"간식\",\"kind\":\"MEAL\",\"start\":\"08:00\"}]",
      "[{\"key\":\"c1\",\"label\":\"간식\",\"kind\":\"MEAL\",\"start\":\"25:00\"}]",
      "[{\"key\":\"c1\",\"label\":\"간식\",\"kind\":\"MEAL\",\"start\":\"08:00\"},"
          + "{\"key\":\"c1\",\"label\":\"간식\",\"kind\":\"MEAL\",\"start\":\"09:00\"}]",
    };
    for (String columns : bad) {
      ObjectNode body = body("{}");
      body.set("columns", JSON.readTree(columns));
      assertThatThrownBy(() -> parse(body, 1)).as(columns).isInstanceOf(SceneException.class);
    }
    // A day may not check a column the setup does not have.
    ObjectNode unknown = body("{\"csnack1\":true}");
    assertThatThrownBy(() -> parse(unknown, 1)).isInstanceOf(SceneException.class);
    ObjectNode longWord = body(usualDay());
    longWord.put("middleGroupWord", "가".repeat(FormSetup.WORD_MAX + 1));
    assertThatThrownBy(() -> parse(longWord, 1)).isInstanceOf(SceneException.class);
  }

  private static FormSetup parse(JsonNode body, int days) {
    return FormSetup.parse(body, days, FormSetup.Mode.RANGE, false, false, false);
  }

  private static String usualDay() {
    return "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true}";
  }

  private static ObjectNode body(String... days) {
    return (ObjectNode)
        JSON.readTree(
            "{\"gender\":false,\"middleGroup\":false,\"cell\":false,\"middleGroups\":[],"
                + "\"cells\":[],"
                + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,\"mode\":\"RANGE\"},"
                + "\"schedule\":["
                + String.join(",", days)
                + "],\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,\"car\":false,"
                + "\"publicTransit\":false,\"support\":false}}");
  }

  private static FormPreset.Question find(List<FormPreset.Question> questions, String key) {
    return questions.stream().filter(q -> q.key().equals(key)).findFirst().orElseThrow();
  }

  private static List<String> labels(FormPreset.Question question) {
    List<String> out = new java.util.ArrayList<>();
    for (JsonNode option : question.config().get("options")) {
      out.add(option.get("label").asString());
    }
    return out;
  }
}
