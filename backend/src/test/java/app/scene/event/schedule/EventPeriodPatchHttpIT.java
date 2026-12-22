package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.Person;
import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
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
 * 행사 기간·장소를 만든 뒤에도 고친다 (로드맵 A15, #252, DEC-092). 신청이 없을 때 기간을 고치면 신청서 설정 카드·자동 질문·일정표의 식사·집회 칸이
 * 따라오고, 신청이 들어온 뒤에는 기간만 {@code EVENT_PERIOD_LOCKED}로 막는다. 장소는 언제든 고친다.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventPeriodPatchHttpIT {

  /** Friday to Sunday: dinner and worship, three meals and worship, breakfast. */
  private static final String SCHEDULE =
      "[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}]";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void movingThePeriodMovesTheSetupQuestionsAndScheduleDatesAndKeepsEditedItems() throws Exception {
    World w = f.world();
    saveSetup(w, SCHEDULE);
    JsonNode dinner = bySlot(w.board()).get("opt_d1_dinner");
    w.update(dinner.get("itemId").asString(), Map.of("expectedVersion", 1, "startTime", "18:30"));
    long scheduleFeed = w.feed();

    JsonNode event =
        ok(w, "{\"startDate\":\"2027-02-26\",\"endDate\":\"2027-02-28\",\"place\":\"  양평 수양관 \"}");

    assertThat(event.get("startDate").asString()).isEqualTo("2027-02-26");
    assertThat(event.get("endDate").asString()).isEqualTo("2027-02-28");
    assertThat(event.get("place").asString()).isEqualTo("양평 수양관");
    assertThat(event.get("name").asString()).isEqualTo("수련회");

    JsonNode form = form(w);
    JsonNode setup = form.get("setup");
    assertThat(setup.get("generatedFor").get("startDate").asString()).isEqualTo("2027-02-26");
    assertThat(setup.get("generatedFor").get("endDate").asString()).isEqualTo("2027-02-28");
    assertThat(setup.get("schedule")).isEqualTo(json.readTree(SCHEDULE));
    String fields = form.get("fields").toString();
    assertThat(fields).contains("2027-02-26").doesNotContain("2027-01-22");

    JsonNode board = w.board();
    assertThat(board.get("startDate").asString()).isEqualTo("2027-02-26");
    Map<String, JsonNode> items = bySlot(board);
    assertThat(items).hasSize(7);
    JsonNode kept = items.get("opt_d1_dinner");
    assertThat(kept.get("itemId").asString()).isEqualTo(dinner.get("itemId").asString());
    assertThat(kept.get("startTime").asString()).isEqualTo("18:30");
    assertThat(kept.get("outOfPeriod").asBoolean()).isFalse();
    assertThat(w.feed()).isEqualTo(scheduleFeed + 1);
    assertThat(home(w)).isPositive();
  }

  @Test
  void aLongerOrShorterPeriodFitsTheDayTableAndTheSlotItems() throws Exception {
    World w = f.world();
    saveSetup(w, SCHEDULE);
    JsonNode program = w.create(3, "10:00", "폐회", "ALL");

    ok(w, "{\"startDate\":\"2027-02-25\",\"endDate\":\"2027-02-28\"}");

    // First day first, last day last, the new middle day copies the stored middle day.
    JsonNode longer = form(w).get("setup").get("schedule");
    JsonNode table = json.readTree(SCHEDULE);
    assertThat(longer).containsExactly(table.get(0), table.get(1), table.get(1), table.get(2));
    assertThat(bySlot(w.board()).keySet())
        .contains("opt_d3_lunch", "opt_d3_dinner", "opt_d3_worship", "opt_d4_breakfast")
        .hasSize(11);

    ok(w, "{\"startDate\":\"2027-02-27\",\"endDate\":\"2027-02-28\"}");

    JsonNode shorter = form(w).get("setup").get("schedule");
    assertThat(shorter).containsExactly(table.get(0), table.get(2));
    JsonNode board = w.board();
    // Untouched automatic items of the gone slots leave (DEC-090 §5).
    assertThat(bySlot(board).keySet())
        .containsExactlyInAnyOrder("opt_d1_dinner", "opt_d1_worship", "opt_d2_breakfast");
    // An operator's item past the new last day stays and shows as outside the period.
    JsonNode outside = item(board, program.get("itemId").asString());
    assertThat(outside.get("day").asInt()).isEqualTo(3);
    assertThat(outside.get("outOfPeriod").asBoolean()).isTrue();
  }

  @Test
  void aSubmittedApplicationLocksThePeriodButNotThePlace() throws Exception {
    World w = f.world();
    saveSetup(w, SCHEDULE);
    Person garam = w.participant("가람");
    String before = form(w).toString();

    JsonNode locked =
        f.body(
            patchRaw(w, "{\"startDate\":\"2027-02-26\",\"endDate\":\"2027-02-28\"}")
                .andExpect(status().isConflict()));
    assertThat(locked.get("code").asString()).isEqualTo("EVENT_PERIOD_LOCKED");
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-01-22"));
    assertThat(form(w).toString()).isEqualTo(before);

    // The same period, or the place alone, is not a period change.
    ok(w, "{\"startDate\":\"2027-01-22\",\"endDate\":\"2027-01-24\",\"place\":\"서울\"}");
    assertThat(ok(w, "{\"place\":null}").get("place").isNull()).isTrue();

    // A withdrawn application keeps its answers and may come back, as for the form lock.
    w.withdraw(garam);
    patchRaw(w, "{\"startDate\":\"2027-02-26\",\"endDate\":\"2027-02-28\"}")
        .andExpect(status().isConflict());
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-01-22"));
  }

  @Test
  void theFirstPeriodOfAnEventWithoutDatesIsStoredEvenWithApplicationsAndThenLocks()
      throws Exception {
    World w = f.world();
    clearPeriod(w);
    w.participant("가람");
    w.participant("나래");

    JsonNode event = ok(w, "{\"startDate\":\"2027-03-05\",\"endDate\":\"2027-03-07\"}");

    assertThat(event.get("startDate").asString()).isEqualTo("2027-03-05");
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-03-05"));
    // The schedule reads its days from the new period.
    assertThat(w.board().get("startDate").asString()).isEqualTo("2027-03-05");
    // From now on the dates are the ones the applications were taken under.
    JsonNode locked =
        f.body(
            patchRaw(w, "{\"startDate\":\"2027-03-12\",\"endDate\":\"2027-03-14\"}")
                .andExpect(status().isConflict()));
    assertThat(locked.get("code").asString()).isEqualTo("EVENT_PERIOD_LOCKED");
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-03-05"));
  }

  @Test
  void aPeriodWithOneDateOrAnExistingSetupStaysLockedOnceAnApplicationIsIn() throws Exception {
    World w = f.world();
    w.participant("가람");
    jdbc.update("UPDATE events SET end_date = NULL WHERE id = ?", w.eventId);

    // One date is not "no period": a stored start date may be what the applications went by.
    patchRaw(w, "{\"startDate\":\"2027-03-05\",\"endDate\":\"2027-03-07\"}")
        .andExpect(status().isConflict());
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-01-22"));

    // No dates but a setup (which only exists for a period) is the same.
    jdbc.update("UPDATE events SET end_date = DATE '2027-01-24' WHERE id = ?", w.eventId);
    saveSetup(w, SCHEDULE);
    clearPeriod(w);
    patchRaw(w, "{\"startDate\":\"2027-03-05\",\"endDate\":\"2027-03-07\"}")
        .andExpect(status().isConflict());
  }

  @Test
  void theFirstPeriodOfAnEventWithoutApplicationsIsStoredAsBefore() throws Exception {
    World w = f.world();
    clearPeriod(w);
    // No application and no setup: the same save as before this change.
    ok(w, "{\"startDate\":\"2027-03-05\",\"endDate\":\"2027-03-07\"}");
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-03-05"));
  }

  private void clearPeriod(World w) {
    jdbc.update("UPDATE events SET start_date = NULL, end_date = NULL WHERE id = ?", w.eventId);
  }

  @Test
  void aLongPeriodAsksPartialAttendeesTheirDaysAndAStaffMemberCannotChangeThePeriod()
      throws Exception {
    World w = f.world();
    ok(w, "{\"startDate\":\"2027-01-22\",\"endDate\":\"2027-01-24\"}");
    saveSetup(w, SCHEDULE);

    // #1336: 11 days fit: 39 slots, one by one.
    ok(w, "{\"startDate\":\"2027-02-01\",\"endDate\":\"2027-02-11\"}");
    JsonNode eleven = form(w).get("setup");
    assertThat(eleven.get("schedule")).hasSize(11);
    assertThat(eleven.get("attendance").get("mode").asString()).isEqualTo("SLOTS");

    // 15 days hold 55 slots, more than one question lists: partial attendees choose their days.
    ok(w, "{\"startDate\":\"2027-02-01\",\"endDate\":\"2027-02-15\"}");
    JsonNode fifteen = form(w).get("setup");
    assertThat(fifteen.get("schedule")).hasSize(15);
    assertThat(fifteen.get("attendance").get("mode").asString()).isEqualTo("DAYS");
    assertThat(fifteen.get("attendance").get("worshipOnly").asBoolean()).isFalse();

    // 60 days are more days than one question lists.
    JsonNode tooLong =
        f.body(
            patchRaw(w, "{\"startDate\":\"2027-02-01\",\"endDate\":\"2027-04-01\"}")
                .andExpect(status().isBadRequest()));
    assertThat(tooLong.get("errors").get(0).get("field").asString()).isEqualTo("endDate");
    assertThat(storedStart(w)).isEqualTo(LocalDate.parse("2027-02-01"));

    JsonNode forbidden =
        f.body(
            f.mvc
                .perform(
                    write(patch(w.path("")), w.operator("STAFF")).content("{\"place\":\"서울\"}"))
                .andExpect(status().isForbidden()));
    assertThat(forbidden.get("code").asString()).isEqualTo("FORBIDDEN");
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

  private LocalDate storedStart(World w) {
    return jdbc.queryForObject(
        "SELECT start_date FROM events WHERE id = ?", LocalDate.class, w.eventId);
  }

  private long home(World w) {
    Long value =
        jdbc.queryForObject(
            "SELECT coalesce((SELECT home FROM participant_feed_versions WHERE event_id = ?), 0)",
            Long.class,
            w.eventId);
    return value == null ? 0 : value;
  }

  private void saveSetup(World w, String schedule) throws Exception {
    f.mvc
        .perform(
            write(put(w.path("/forms/" + w.formId + "/setup")), w.owner).content(setup(schedule)))
        .andExpect(status().isOk());
  }

  private static String setup(String schedule) {
    return "{\"gender\":false,\"middleGroup\":false,\"cell\":false,"
        + "\"attendance\":{\"partial\":true,\"worshipOnly\":true,\"mode\":\"SLOTS\"},"
        + "\"schedule\":"
        + schedule
        + ",\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,\"car\":false,"
        + "\"publicTransit\":false,\"support\":false}}";
  }

  private static Map<String, JsonNode> bySlot(JsonNode board) {
    Map<String, JsonNode> out = new HashMap<>();
    for (JsonNode item : board.get("items")) {
      if (!item.get("slotId").isNull()) {
        out.put(item.get("slotId").asString(), item);
      }
    }
    return out;
  }

  private static JsonNode item(JsonNode board, String itemId) {
    List<String> seen = new ArrayList<>();
    for (JsonNode item : board.get("items")) {
      if (itemId.equals(item.get("itemId").asString())) {
        return item;
      }
      seen.add(item.get("itemId").asString());
    }
    throw new AssertionError("no item " + itemId + " in " + seen);
  }
}
