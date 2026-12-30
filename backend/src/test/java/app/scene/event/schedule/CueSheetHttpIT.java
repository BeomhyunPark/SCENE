package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.Person;
import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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

/** 큐시트 (DEC-177): saving the order, running it, and who opens it. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class CueSheetHttpIT {

  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void savesTheOrderAndLeavesTheTimetableAlone() throws Exception {
    World w = f.world();
    String item = w.create(1, "19:30", "저녁 집회", "ALL").get("itemId").asString();
    w.publish();
    JsonNode empty = f.read(path(w, item), w.owner);
    assertThat(empty.get("version").asInt()).isZero();
    assertThat(empty.get("cues")).isEmpty();

    Map<String, Object> song = cue("  찬양  ", 25);
    song.put("person", "찬양팀");
    song.put("note", "  ");
    Map<String, Object> talk = cue("말씀", 40);
    JsonNode saved = f.body(save(w, w.owner, item, 0, song, talk).andExpect(status().isOk()));
    assertThat(saved.get("version").asInt()).isEqualTo(1);
    assertThat(saved.get("cues").get(0).get("title").asString()).isEqualTo("찬양");
    assertThat(saved.get("cues").get(0).get("person").asString()).isEqualTo("찬양팀");
    assertThat(saved.get("cues").get(0).get("note").isNull()).isTrue();
    assertThat(saved.get("cues").get(0).get("startedAt").isNull()).isTrue();

    // The same list again is no new version; an older one is refused.
    assertThat(
            f.body(save(w, w.owner, item, 1, song, talk).andExpect(status().isOk()))
                .get("version")
                .asInt())
        .isEqualTo(1);
    save(w, w.operator("MANAGER"), item, 1, talk, song).andExpect(status().isOk());
    save(w, w.owner, item, 1, song)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));
    JsonNode now = f.read(path(w, item), w.owner);
    assertThat(now.get("cues").get(0).get("title").asString()).isEqualTo("말씀");

    // Not a schedule change: nothing to publish, and participants never get it.
    JsonNode board = w.board();
    assertThat(board.get("items").get(0).get("cueCount").asInt()).isEqualTo(2);
    assertThat(board.get("publication").get("hasUnpublishedChanges").asBoolean()).isFalse();
    Person member = w.participant("조원");
    assertThat(w.schedule(member).toString()).doesNotContain("cue").doesNotContain("말씀");

    // The sheet goes with its item.
    w.deleteRaw(item, "expectedVersion=1").andExpect(status().isOk());
    f.mvc.perform(get(path(w, item)).cookie(w.owner)).andExpect(status().isNotFound());
    assertThat(w.count("SELECT count(*) FROM schedule_cue_sheets WHERE event_id = ?")).isZero();
  }

  @Test
  void rejectsInvalidCuesAndReadersWithoutTheRight() throws Exception {
    World w = f.world();
    String item = w.create(1, "19:30", "저녁 집회", "ALL").get("itemId").asString();
    List<Object[]> cases = new ArrayList<>();
    cases.add(new Object[] {"title", " "});
    cases.add(new Object[] {"title", "가".repeat(61)});
    cases.add(new Object[] {"person", "가".repeat(41)});
    cases.add(new Object[] {"note", "가".repeat(201)});
    cases.add(new Object[] {"minutes", -1});
    cases.add(new Object[] {"minutes", 301});
    cases.add(new Object[] {"minutes", 2.5});
    cases.add(new Object[] {"minutes", null});
    cases.add(new Object[] {"cueId", "1"});
    for (Object[] c : cases) {
      Map<String, Object> bad = cue("말씀", 40);
      bad.put((String) c[0], c[1]);
      save(w, w.owner, item, 0, cue("찬양", 5), bad)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value(c[0]));
    }
    Map<String, Object> twice = cue("찬양", 5);
    save(w, w.owner, item, 0, twice, twice).andExpect(status().isBadRequest());
    save(w, w.operator("STAFF"), item, 0, twice).andExpect(status().isForbidden());

    World other = f.world();
    f.mvc.perform(get(path(w, item)).cookie(other.owner)).andExpect(status().isNotFound());
    f.mvc.perform(get(path(other, item)).cookie(other.owner)).andExpect(status().isNotFound());
  }

  @Test
  void runsTheCuesOneStepAtATimeAndUndoes() throws Exception {
    World w = f.world();
    String item = today(w);
    Map<String, Object> song = cue("찬양", 25);
    Map<String, Object> prayer = cue("기도", 5);
    Map<String, Object> talk = cue("말씀", 40);
    save(w, w.owner, item, 0, song, prayer, talk).andExpect(status().isOk());
    String a = (String) song.get("cueId");
    String b = (String) prayer.get("cueId");

    JsonNode first = f.body(move(w, item, null, a).andExpect(status().isOk()));
    assertThat(first.get("cues").get(0).get("startedAt").isNull()).isFalse();
    assertThat(first.get("version").asInt()).isEqualTo(1);
    JsonNode second = f.body(move(w, item, a, b).andExpect(status().isOk()));
    // The second phone pressing the same 다음 changes nothing.
    JsonNode again = f.body(move(w, item, a, b).andExpect(status().isOk()));
    assertThat(again.get("cues")).isEqualTo(second.get("cues"));
    // A phone still on the first cue cannot jump past what is running.
    move(w, item, a, (String) talk.get("cueId"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));

    // Editing while it runs keeps the times of the cues that stay.
    prayer.put("minutes", 10);
    JsonNode edited = f.body(save(w, w.owner, item, 1, song, prayer).andExpect(status().isOk()));
    assertThat(edited.get("cues").get(1).get("startedAt"))
        .isEqualTo(second.get("cues").get(1).get("startedAt"));

    // Back one: the first runs again since its own start. Back to none: nothing has started.
    JsonNode back = f.body(move(w, item, b, a).andExpect(status().isOk()));
    assertThat(back.get("cues").get(0).get("startedAt"))
        .isEqualTo(first.get("cues").get(0).get("startedAt"));
    assertThat(back.get("cues").get(1).get("startedAt").isNull()).isTrue();
    JsonNode none = f.body(move(w, item, a, null).andExpect(status().isOk()));
    assertThat(none.get("cues").get(0).get("startedAt").isNull()).isTrue();

    // Times from another day do not count.
    move(w, item, null, a).andExpect(status().isOk());
    jdbc.update(
        "UPDATE schedule_cue_sheets SET started = jsonb_build_object(?::text, '2020-01-01T00:00:00Z')"
            + " WHERE event_id = ?",
        a,
        w.eventId);
    assertThat(f.read(path(w, item), w.owner).get("cues").get(0).get("startedAt").isNull())
        .isTrue();
    move(w, item, null, a).andExpect(status().isOk());

    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", w.eventId);
    move(w, item, a, b).andExpect(status().isConflict());
    assertThat(f.read(path(w, item), w.owner).get("cues")).hasSize(2);
  }

  /** An item that starts this minute, on day 1 of an event that starts today. */
  private String today(World w) throws Exception {
    LocalDate day = LocalDate.now(SEOUL);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        day,
        day.plusDays(1),
        w.eventId);
    String start = LocalTime.now(SEOUL).format(DateTimeFormatter.ofPattern("HH:mm"));
    return w.create(1, start, "저녁 집회", "ALL").get("itemId").asString();
  }

  private static Map<String, Object> cue(String title, int minutes) {
    Map<String, Object> out = new HashMap<>();
    out.put("cueId", UUID.randomUUID().toString());
    out.put("title", title);
    out.put("minutes", minutes);
    return out;
  }

  private static String path(World w, String item) {
    return w.path("/schedule/items/" + item + "/cues");
  }

  @SafeVarargs
  private ResultActions save(
      World w, Cookie actor, String item, int version, Map<String, Object>... cues)
      throws Exception {
    return f.mvc.perform(
        write(put(path(w, item)), actor)
            .content(
                json.writeValueAsString(
                    Map.of("expectedVersion", version, "cues", List.of(cues)))));
  }

  private ResultActions move(World w, String item, String from, String to) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("from", from);
    body.put("to", to);
    return f.mvc.perform(
        write(post(path(w, item) + "/current"), w.owner).content(json.writeValueAsString(body)));
  }
}
