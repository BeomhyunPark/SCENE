package app.scene.event.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.home.ParticipantFeedFixture.Person;
import app.scene.event.home.ParticipantFeedFixture.World;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Event features (DEC-120, #1003): stored per event, turned on and off by the OWNER, data kept, and
 * read by the participant home. Lives next to the participant home tests for their fixture.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventFeatureHttpIT {

  private static final List<String> ALL =
      List.of("groups", "rooms", "meals", "rides", "checkin", "tasks", "wrapup");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

  ParticipantFeedFixture f;

  @BeforeEach
  void setUp() {
    f = new ParticipantFeedFixture(context, jdbc, json);
  }

  /**
   * DEC-127 (#1186, changes DEC-120 §8): skeleton menus and 준비 업무 only, whatever the type; the type
   * only suggests on screen.
   */
  @Test
  void aNewEventStartsWithOnlyTasksOn() throws Exception {
    for (String type : List.of("RETREAT", "CAMP", "VISION_TRIP")) {
      World w = f.world(type, false);
      assertThat(keys(f.read(w.path(""), w.owner).get("features"))).containsExactly("tasks");
      assertThat(keys(f.read(w.path("/features"), w.owner).get("features")))
          .containsExactly("tasks");
    }
  }

  /** The owner turns on what the new event needs, one by one, and the participant home follows. */
  @Test
  void theOwnerTurnsOnWhatANewEventNeeds() throws Exception {
    World w = f.world("RETREAT", false);
    Person a = w.participant("가나다", "010-3100-0091");
    assertThat(f.read(HOME, a.session()).get("features").get("groups").asBoolean()).isFalse();
    toggle(put(w.path("/features/groups")), w.owner, 200);
    JsonNode on = toggle(put(w.path("/features/rooms")), w.owner, 200);
    assertThat(keys(on.get("features"))).containsExactly("groups", "rooms", "tasks");
    assertThat(f.read(HOME, a.session()).get("features").get("groups").asBoolean()).isTrue();
  }

  @Test
  void turningOffHidesTheAreaAndKeepsItsData() throws Exception {
    World w = f.world("RETREAT");
    Person a = w.participant("가나다", "010-3100-0001");
    String group = w.createGroup("1조");
    w.assign(a.id(), null, group);
    w.publish();
    long home = f.updates(a).get("home").asLong();
    assertThat(f.read(HOME, a.session()).get("features").get("groups").asBoolean()).isTrue();

    JsonNode off = toggle(delete(w.path("/features/groups")), w.owner, 200);
    assertThat(keys(off.get("features")))
        .containsExactly("rooms", "meals", "rides", "checkin", "tasks", "wrapup");
    assertThat(keys(f.read(w.path(""), w.owner).get("features"))).doesNotContain("groups");
    // The participant home reloads and the area is gone, though a publication exists.
    assertThat(f.updates(a).get("home").asLong()).isEqualTo(home + 1);
    assertThat(f.read(HOME, a.session()).get("features").get("groups").asBoolean()).isFalse();
    assertThat(f.read(HOME, a.session()).get("features").get("rooms").asBoolean()).isTrue();
    // Nothing of the feature's own data is deleted.
    assertThat(count("SELECT count(*) FROM groups WHERE event_id = ?", w.eventId)).isEqualTo(1);
    assertThat(count("SELECT count(*) FROM group_publications WHERE event_id = ?", w.eventId))
        .isEqualTo(1);
    assertThat(count("SELECT count(*) FROM group_assignments WHERE event_id = ?", w.eventId))
        .isEqualTo(1);

    // Off again changes nothing: no audit, no refresh.
    toggle(delete(w.path("/features/groups")), w.owner, 200);
    assertThat(f.updates(a).get("home").asLong()).isEqualTo(home + 1);

    // On again brings the same work back.
    JsonNode on = toggle(put(w.path("/features/groups")), w.owner, 200);
    assertThat(keys(on.get("features"))).isEqualTo(ALL);
    assertThat(f.read(HOME, a.session()).get("features").get("groups").asBoolean()).isTrue();
    assertThat(w.board().get("groups").size()).isEqualTo(1);
    assertThat(f.updates(a).get("home").asLong()).isEqualTo(home + 2);

    assertThat(
            jdbc.queryForList(
                "SELECT action || ' ' || detail::text FROM audit_logs WHERE event_id = ?"
                    + " AND action LIKE 'EVENT_FEATURE_%' ORDER BY occurred_at, id",
                String.class, w.eventId))
        .containsExactly(
            "EVENT_FEATURE_DISABLED {\"feature\": \"groups\"}",
            "EVENT_FEATURE_ENABLED {\"feature\": \"groups\"}");
  }

  /** #1028, DEC-120 §4: the arrival QR and the survey follow 체크인 and 설문·회고, like the areas. */
  @Test
  void checkInAndWrapUpFollowTheirFeatures() throws Exception {
    World w = f.world("RETREAT");
    Person a = w.participant("가나다", "010-3100-0003");
    assertThat(f.read(HOME, a.session()).get("features").get("checkin").asBoolean()).isTrue();
    assertThat(f.read(HOME, a.session()).get("features").get("wrapup").asBoolean()).isTrue();

    toggle(delete(w.path("/features/checkin")), w.owner, 200);
    toggle(delete(w.path("/features/wrapup")), w.owner, 200);
    assertThat(f.read(HOME, a.session()).get("features").get("checkin").asBoolean()).isFalse();
    assertThat(f.read(HOME, a.session()).get("features").get("wrapup").asBoolean()).isFalse();

    toggle(put(w.path("/features/checkin")), w.owner, 200);
    assertThat(f.read(HOME, a.session()).get("features").get("checkin").asBoolean()).isTrue();
    assertThat(f.read(HOME, a.session()).get("features").get("wrapup").asBoolean()).isFalse();
  }

  @Test
  void ridesNeedTheFeatureAndAPublication() throws Exception {
    World w = f.world(null);
    Person a = w.participant("가나다", "010-3100-0002");
    jdbc.update(
        "INSERT INTO participant_feed_versions (space_id, event_id, rides, updated_at)"
            + " VALUES (?, ?, 1, now())"
            + " ON CONFLICT (space_id, event_id) DO UPDATE SET rides = 1",
        w.spaceId,
        w.eventId);
    assertThat(f.read(HOME, a.session()).get("features").get("rides").asBoolean()).isTrue();
    toggle(delete(w.path("/features/rides")), w.owner, 200);
    assertThat(f.read(HOME, a.session()).get("features").has("rides")).isFalse();
  }

  @Test
  void onlyTheOwnerChangesFeatures() throws Exception {
    World w = f.world(null);
    UUID managerId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Manager')", managerId);
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'MANAGER')",
        w.spaceId,
        w.eventId,
        managerId);
    Cookie manager = f.login(managerId);
    assertThat(keys(f.read(w.path("/features"), manager).get("features"))).isEqualTo(ALL);
    f.mvc
        .perform(ParticipantFeedFixture.write(delete(w.path("/features/groups")), manager))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    assertThat(keys(f.read(w.path("/features"), manager).get("features"))).isEqualTo(ALL);
  }

  @Test
  void anUnknownFeatureIsRejected() throws Exception {
    World w = f.world(null);
    for (String key : List.of("schedule", "notices", "GROUPS", "nope")) {
      f.mvc
          .perform(ParticipantFeedFixture.write(put(w.path("/features/" + key)), w.owner))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("feature"));
    }
  }

  @Test
  void anEndedEventStillChangesFeaturesAndAnArchivedOneDoesNot() throws Exception {
    World w = f.world(null);
    jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", w.eventId);
    toggle(delete(w.path("/features/wrapup")), w.owner, 200);
    toggle(put(w.path("/features/wrapup")), w.owner, 200);
    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    f.mvc
        .perform(ParticipantFeedFixture.write(delete(w.path("/features/wrapup")), w.owner))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
  }

  @Test
  void aCopyStartsWithTheSourceFeatures() throws Exception {
    World w = f.world(null);
    toggle(delete(w.path("/features/rooms")), w.owner, 200);
    toggle(delete(w.path("/features/rides")), w.owner, 200);
    JsonNode copy =
        json.readTree(
            f.mvc
                .perform(
                    ParticipantFeedFixture.write(post(w.path("/copies")), w.owner)
                        .content(
                            "{\"name\":\"다음 행사\",\"startDate\":\"2028-01-21\","
                                + "\"endDate\":\"2028-01-23\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(keys(copy.get("features")))
        .containsExactly("groups", "meals", "checkin", "tasks", "wrapup");
  }

  private static final String HOME = "/api/v1/participant/home";

  private JsonNode toggle(MockHttpServletRequestBuilder request, Cookie session, int expected)
      throws Exception {
    return json.readTree(
        f.mvc
            .perform(ParticipantFeedFixture.write(request, session))
            .andExpect(status().is(expected))
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private int count(String sql, UUID eventId) {
    return jdbc.queryForObject(sql, Integer.class, eventId);
  }

  private static List<String> keys(JsonNode array) {
    List<String> keys = new ArrayList<>();
    array.forEach(node -> keys.add(node.asString()));
    return keys;
  }
}
