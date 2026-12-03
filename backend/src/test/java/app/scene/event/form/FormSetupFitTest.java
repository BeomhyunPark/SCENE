package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 기간이 바뀔 때 저장된 일차 표를 새 일수에 맞춘다 (#252, DEC-092). */
class FormSetupFitTest {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final String ARRIVE =
      "{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true}";
  private static final String FULL =
      "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true}";
  private static final String MIDDLE =
      "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":false}";
  private static final String LEAVE =
      "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}";
  private static final String ONE_DAY =
      "{\"breakfast\":false,\"lunch\":true,\"dinner\":true,\"worship\":true}";

  @Test
  void sameDayCountKeepsTheTableAndDropsGeneratedFor() {
    ObjectNode fitted = FormSetup.fitSchedule(stored(ARRIVE, MIDDLE, LEAVE), 3);
    assertThat(fitted.get("schedule")).containsExactly(day(ARRIVE), day(MIDDLE), day(LEAVE));
    assertThat(fitted.has("generatedFor")).isFalse();
    assertThat(fitted.get("gender").asBoolean()).isTrue();
  }

  @Test
  void firstAndLastStayAndANewMiddleDayCopiesTheLastStoredMiddleDay() {
    assertThat(FormSetup.fitSchedule(stored(ARRIVE, MIDDLE, LEAVE), 5).get("schedule"))
        .containsExactly(day(ARRIVE), day(MIDDLE), day(MIDDLE), day(MIDDLE), day(LEAVE));
    assertThat(FormSetup.fitSchedule(stored(ARRIVE, MIDDLE, FULL, LEAVE), 3).get("schedule"))
        .containsExactly(day(ARRIVE), day(MIDDLE), day(LEAVE));
    assertThat(FormSetup.fitSchedule(stored(ARRIVE, LEAVE), 3).get("schedule"))
        .containsExactly(day(ARRIVE), day(FULL), day(LEAVE));
  }

  @Test
  void aOneDayTableStartsFromTheSuggestedDays() {
    assertThat(FormSetup.fitSchedule(stored(MIDDLE), 2).get("schedule"))
        .containsExactly(
            day(ARRIVE),
            day("{\"breakfast\":true,\"lunch\":true,\"dinner\":false,\"worship\":false}"));
    assertThat(FormSetup.fitSchedule(stored(ARRIVE, LEAVE), 1).get("schedule"))
        .containsExactly(day(ONE_DAY));
  }

  private static JsonNode stored(String... days) {
    return JSON.readTree(
        "{\"gender\":true,\"middleGroup\":false,\"cell\":false,\"middleGroups\":[],\"cells\":[],"
            + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,\"mode\":\"RANGE\"},"
            + "\"schedule\":["
            + String.join(",", days)
            + "],\"transport\":{\"groupBus\":true,\"worshipShuttle\":false,\"car\":true,"
            + "\"publicTransit\":true,\"support\":false},"
            + "\"generatedFor\":{\"startDate\":\"2027-01-22\",\"endDate\":\"2027-01-24\"}}");
  }

  private static JsonNode day(String json) {
    return JSON.readTree(json);
  }
}
