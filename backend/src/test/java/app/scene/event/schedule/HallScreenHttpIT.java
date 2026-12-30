package app.scene.event.schedule;

import static app.scene.event.schedule.ScheduleFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.schedule.ScheduleFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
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

/** 집회장 큰 화면 (DEC-186): what the projector reads, and the design it is drawn with. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class HallScreenHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ScheduleFixture f;

  @BeforeEach
  void setUp() {
    f = new ScheduleFixture(context, jdbc, json);
  }

  @Test
  void readsTheItemsNameAndTime() throws Exception {
    World w = f.world();
    String item = w.create(1, "19:30", "저녁 집회", "ALL").get("itemId").asString();
    JsonNode screen = f.read(screen(w, item), w.owner);
    assertThat(screen.get("title").asString()).isEqualTo("저녁 집회");
    assertThat(screen.get("startTime").asString()).isEqualTo("19:30");
    assertThat(screen.get("startsAt").asString()).contains("T19:30").endsWith("+09:00");
    assertThat(screen.get("designVersion").asInt()).isZero();
    assertThat(screen.get("serverTime").isNull()).isFalse();
    assertThat(screen.has("place")).isFalse();
    f.mvc
        .perform(get(screen(w, UUID.randomUUID().toString())).cookie(w.owner))
        .andExpect(status().isNotFound());
  }

  @Test
  void keepsOneDesignPerEvent() throws Exception {
    World w = f.world();
    String item = w.create(1, "19:30", "저녁 집회", "ALL").get("itemId").asString();
    JsonNode empty = f.read(design(w), w.owner);
    assertThat(empty.get("document").isNull()).isTrue();
    assertThat(empty.get("version").asInt()).isZero();

    save(w, w.owner, 0, 160, "{남은 시간}").andExpect(status().isOk());
    JsonNode stored = f.read(design(w), w.owner);
    assertThat(stored.get("version").asInt()).isEqualTo(1);
    assertThat(stored.at("/document/front/elements/0/text").asString()).isEqualTo("{남은 시간}");
    assertThat(f.read(screen(w, item), w.owner).get("designVersion").asInt()).isEqualTo(1);

    // Someone else saved first.
    save(w, w.owner, 0, 160, "{남은 시간}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("CONCURRENT_MODIFICATION"));
    save(w, w.owner, 1, 160, "{집회 이름}").andExpect(status().isOk());

    // A name tag's variable, another card and an unknown kind are refused.
    save(w, w.owner, 2, 160, "{이름}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("document.front.elements[0].text"));
    save(w, w.owner, 2, 105, "{남은 시간}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("document.card.widthMm"));
    f.mvc.perform(get(w.path("/designs/none")).cookie(w.owner)).andExpect(status().isNotFound());
  }

  @Test
  void onlyWhoWritesTheTimetableSavesIt() throws Exception {
    World w = f.world();
    Cookie staff = w.operator("STAFF");
    f.read(design(w), staff);
    save(w, staff, 0, 160, "{남은 시간}").andExpect(status().isForbidden());
  }

  private ResultActions save(World w, Cookie who, int version, int width, String text)
      throws Exception {
    String body =
        """
        {"expectedVersion": %d, "document": {"schema": 1, "card": {"widthMm": %d, "heightMm": 90},
         "front": {"background": "#051116", "elements": [{"id": "a", "type": "text", "x": 5, "y": 5,
          "w": 90, "h": 40, "text": "%s", "font": "gothic", "size": 60, "weight": 700,
          "color": "#e6eeef", "letterSpacing": 0, "lineHeight": 1.1, "align": "center",
          "fit": false}]},
         "back": {"background": "#051116", "elements": []}}}
        """
            .formatted(version, width, text);
    return f.mvc.perform(write(put(design(w)), who).content(body));
  }

  private static String screen(World w, String item) {
    return w.path("/schedule/items/" + item + "/hall-screen");
  }

  private static String design(World w) {
    return w.path("/designs/hall-screen");
  }
}
