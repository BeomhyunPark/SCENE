package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 띄엄띄엄 날짜로 행사 일정 정하기 (#1324). 1월 9·10일과 17일처럼 정한 행사는 그 사흘만 행사 날이다: 일정표, 신청서 설정의 식사·예배 칸과 질문, 숙박 밤이
 * 그 날짜만 따른다. 날짜가 이어지는 행사는 저장도 응답도 전과 같다.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventDatesApartHttpIT {

  private static final String APART =
      "{\"startDate\":\"2027-01-09\",\"endDate\":\"2027-01-17\","
          + "\"dates\":[\"2027-01-09\",\"2027-01-10\",\"2027-01-17\"]}";

  private static final String SCHEDULE =
      "[{\"breakfast\":false,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":false,\"worship\":false},"
          + "{\"breakfast\":false,\"lunch\":true,\"dinner\":false,\"worship\":false}]";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void daysApartAreTheOnlyEventDays() throws Exception {
    World w = f.world();
    saveSetup(w, SCHEDULE);

    JsonNode event = ok(w, APART);

    assertThat(texts(event.get("dates"))).containsExactly("2027-01-09", "2027-01-10", "2027-01-17");
    assertThat(storedDates(w)).isEqualTo("{2027-01-09,2027-01-10,2027-01-17}");

    JsonNode board = w.board();
    assertThat(texts(board.get("days"), "date"))
        .containsExactly("2027-01-09", "2027-01-10", "2027-01-17");
    JsonNode lunch = slot(board, "opt_d3_lunch");
    assertThat(lunch.get("date").asString()).isEqualTo("2027-01-17");

    JsonNode form = form(w);
    JsonNode setup = form.get("setup");
    assertThat(setup.get("schedule")).hasSize(3);
    assertThat(texts(setup.get("generatedFor").get("dates")))
        .containsExactly("2027-01-09", "2027-01-10", "2027-01-17");
    String fields = form.get("fields").toString();
    assertThat(fields).contains("1월 17일").doesNotContain("1월 11일");
  }

  @Test
  void noNightIsOfferedBeforeAGap() throws Exception {
    World w = f.world();
    ok(w, APART);
    saveSetup(w, SCHEDULE);

    JsonNode lodging = field(form(w), "LODGING");
    assertThat(texts(lodging.get("config").get("options"), "optionId")).containsExactly("opt_n1");
  }

  @Test
  void aPeriodAloneIsEveryDayAgainAndAFullListIsAPlainPeriod() throws Exception {
    World w = f.world();
    ok(w, APART);

    JsonNode again = ok(w, "{\"startDate\":\"2027-01-09\",\"endDate\":\"2027-01-17\"}");
    assertThat(again.get("dates").isNull()).isTrue();
    assertThat(storedDates(w)).isNull();
    assertThat(w.board().get("days")).hasSize(9);

    JsonNode listed =
        ok(
            w,
            "{\"startDate\":\"2027-01-22\",\"endDate\":\"2027-01-24\","
                + "\"dates\":[\"2027-01-24\",\"2027-01-22\",\"2027-01-23\"]}");
    assertThat(listed.get("dates").isNull()).isTrue();
    assertThat(storedDates(w)).isNull();
  }

  @Test
  void datesMustFitThePeriod() throws Exception {
    World w = f.world();
    for (String body :
        List.of(
            "{\"dates\":[\"2027-01-09\",\"2027-01-17\"]}",
            "{\"startDate\":\"2027-01-09\",\"endDate\":\"2027-01-17\","
                + "\"dates\":[\"2027-01-10\",\"2027-01-17\"]}",
            "{\"startDate\":\"2027-01-09\",\"endDate\":\"2027-01-17\","
                + "\"dates\":[\"2027-01-09\",\"2027-01-18\"]}",
            "{\"startDate\":\"2027-01-09\",\"endDate\":\"2027-01-17\",\"dates\":\"2027-01-09\"}")) {
      JsonNode problem = f.body(patchRaw(w, body).andExpect(status().isBadRequest()));
      assertThat(problem.get("errors").get(0).get("field").asString()).as(body).isEqualTo("dates");
    }
    assertThat(storedDates(w)).isNull();
  }

  // ------------------------------------------------------------------ helpers

  private ResultActions patchRaw(World w, String body) throws Exception {
    return f.mvc.perform(write(patch(w.path("")), w.owner).content(body));
  }

  private JsonNode ok(World w, String body) throws Exception {
    return f.body(patchRaw(w, body).andExpect(status().isOk()));
  }

  private JsonNode form(World w) throws Exception {
    return f.read(w.path("/forms/" + w.formId), w.owner);
  }

  private String storedDates(World w) {
    return jdbc.queryForObject(
        "SELECT event_dates::text FROM events WHERE id = ?", String.class, w.eventId);
  }

  private void saveSetup(World w, String schedule) throws Exception {
    f.mvc
        .perform(
            write(put(w.path("/forms/" + w.formId + "/setup")), w.owner)
                .content(
                    "{\"gender\":false,\"middleGroup\":false,\"cell\":false,"
                        + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,"
                        + "\"mode\":\"SLOTS\"},\"schedule\":"
                        + schedule
                        + ",\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,"
                        + "\"car\":false,\"publicTransit\":false,\"support\":false}}"))
        .andExpect(status().isOk());
  }

  private static JsonNode slot(JsonNode board, String slotId) {
    for (JsonNode item : board.get("items")) {
      if (slotId.equals(item.path("slotId").asString(null))) {
        return item;
      }
    }
    throw new AssertionError("no slot " + slotId);
  }

  private static JsonNode field(JsonNode form, String presetKey) {
    for (JsonNode field : form.get("fields")) {
      if (presetKey.equals(field.path("presetKey").asString(null))) {
        return field;
      }
    }
    throw new AssertionError("no field " + presetKey + " in " + form.get("fields"));
  }

  private static List<String> texts(JsonNode array) {
    List<String> out = new ArrayList<>();
    array.forEach(node -> out.add(node.asString()));
    return out;
  }

  private static List<String> texts(JsonNode array, String key) {
    List<String> out = new ArrayList<>();
    array.forEach(node -> out.add(node.get(key).asString()));
    return out;
  }
}
