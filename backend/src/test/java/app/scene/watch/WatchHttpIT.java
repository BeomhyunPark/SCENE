package app.scene.watch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** The app owner's overview (#1390): who it opens for, what it shows and what it never shows. */
@SpringBootTest(
    properties = {
      "scene.watch.email=Watcher@Example.com",
      "scene.watch.key=" + WatchHttpIT.KEY,
    })
@Import(PostgresTestcontainer.class)
class WatchHttpIT {

  static final String KEY = "0123456789abcdef0123456789abcdef";
  private static final String PATH = "/api/v1/operator/watch";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

  private MockMvc mvc;
  private UUID watcher;

  @BeforeEach
  void setUp() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    watcher = user("만든 사람");
  }

  @Test
  void opensOnlyForTheAccountAtTheAddress() throws Exception {
    mvc.perform(get(PATH).header("X-Watch-Key", KEY).cookie(login(watcher, "watcher@example.com")))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"));
  }

  @Test
  void everyoneElseGetsTheAnswerOfAPathThatDoesNotExist() throws Exception {
    Cookie right = login(watcher, "watcher@example.com");
    Cookie other = login(user("다른 사람"), "someone@example.com");
    Cookie noEmail = login(watcher, null);

    Map<String, Object> missing = notFound("/api/v1/operator/no-such-path", KEY, other);
    assertThat(notFound(PATH, KEY, other)).isEqualTo(missing);
    assertThat(notFound(PATH, KEY, noEmail)).isEqualTo(missing);
    assertThat(notFound(PATH, "wrong", right)).isEqualTo(missing);
    assertThat(notFound(PATH, KEY + "0", right)).isEqualTo(missing);

    mvc.perform(get(PATH).cookie(right)).andExpect(status().isNotFound());

    // Signed out, both answer 401 before any controller.
    mvc.perform(get(PATH).header("X-Watch-Key", KEY)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/operator/no-such-path")).andExpect(status().isUnauthorized());
  }

  @Test
  void showsHowFarEachOrganizationGot() throws Exception {
    UUID owner = user("김대표");
    UUID space = space("사랑교회 청년부", owner);
    UUID left = user("떠난 사람");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role, status) VALUES (?, ?, 'ADMIN', 'LEFT')",
        space,
        left);
    jdbc.update("UPDATE users SET last_active_at = '2026-12-20T01:00:00Z' WHERE id = ?", owner);
    jdbc.update("UPDATE users SET last_active_at = '2026-12-23T01:00:00Z' WHERE id = ?", left);

    event(space, "이름만 만든 행사");
    UUID made = event(space, "신청서 만든 행사");
    form(space, made, false);
    UUID closed = event(space, "닫은 행사");
    UUID form = form(space, closed, false);
    apply(space, closed, form, "SUBMITTED");
    apply(space, closed, form, "WITHDRAWN");
    publishSchedule(space, closed, owner);
    UUID trashed = event(space, "지운 행사");
    jdbc.update(
        "UPDATE events SET deleted_at = now(), deleted_by = ? WHERE id = ?", owner, trashed);

    // Opus 5.5: 100,000 in at 4 USD and 10,000 out at 20 USD per million. The free call counts too.
    usage(space, 100_000, 10_000, 150, "now()");
    usage(space, 100_000, 10_000, 0, "now()");
    usage(space, 9_000_000, 0, 9000, "now() - interval '32 days'");

    Map<String, Object> seen = space(space);
    assertThat(seen)
        .containsEntry("name", "사랑교회 청년부")
        .containsEntry("ownerNames", List.of("김대표"))
        .containsEntry("memberCount", 1)
        .containsEntry("lastActiveAt", "2026-12-20T01:00:00Z")
        .containsEntry("aiCalls", 2)
        .containsEntry("aiCostUsd", 1.2);
    assertThat(steps(seen, "이름만 만든 행사")).containsExactly(false, false, false, 0, false);
    assertThat(steps(seen, "신청서 만든 행사")).containsExactly(true, false, false, 0, false);
    assertThat(steps(seen, "닫은 행사")).containsExactly(true, true, true, 1, true);
    assertThat(events(seen)).hasSize(3);
  }

  @Test
  void neverShowsAParticipant() throws Exception {
    UUID owner = user("대표");
    UUID space = space("은혜교회", owner);
    UUID event = event(space, "수련회");
    apply(space, event, form(space, event, true), "SUBMITTED");

    mvc.perform(get(PATH).header("X-Watch-Key", KEY).cookie(login(watcher, "watcher@example.com")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.spaces").isNotEmpty())
        .andExpect(
            result ->
                assertThat(result.getResponse().getContentAsString())
                    .contains("은혜교회")
                    .doesNotContain("비밀참가자", "01055556666", "6666"));
  }

  private Map<String, Object> notFound(String path, String key, Cookie session) throws Exception {
    MvcResult result =
        mvc.perform(get(path).header("X-Watch-Key", key).cookie(session))
            .andExpect(status().isNotFound())
            .andReturn();
    Map<String, Object> body = JsonPath.read(result.getResponse().getContentAsString(), "$");
    body.remove("traceId");
    // The address the caller asked for, echoed back.
    body.remove("instance");
    return body;
  }

  private Map<String, Object> space(UUID id) throws Exception {
    MvcResult result =
        mvc.perform(
                get(PATH).header("X-Watch-Key", KEY).cookie(login(watcher, "watcher@example.com")))
            .andReturn();
    List<Map<String, Object>> found =
        JsonPath.read(
            result.getResponse().getContentAsString(), "$.spaces[?(@.spaceId == '" + id + "')]");
    return found.getFirst();
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> events(Map<String, Object> space) {
    return (List<Map<String, Object>>) space.get("events");
  }

  private static List<Object> steps(Map<String, Object> space, String name) {
    Map<String, Object> event =
        events(space).stream().filter(item -> name.equals(item.get("name"))).findFirst().get();
    return List.of(
        event.get("formMade"),
        event.get("formOpened"),
        event.get("applied"),
        event.get("applications"),
        event.get("schedulePublished"));
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private UUID space(String name, UUID owner) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", id, name);
    jdbc.update("INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", id, owner);
    return id;
  }

  private UUID event(UUID space, String name) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status) VALUES (?, ?, ?, 'DRAFT')",
        id,
        space,
        name);
    return id;
  }

  private UUID form(UUID space, UUID event, boolean accepting) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO forms (id, space_id, event_id, accepting_applications) VALUES (?, ?, ?, ?)",
        id,
        space,
        event,
        accepting);
    return id;
  }

  private void apply(UUID space, UUID event, UUID form, String status) {
    UUID participant = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO participants (id, space_id, event_id, name, phone, phone_hash, phone_last4,"
            + " created_at, updated_at) VALUES (?, ?, ?, '비밀참가자', '01055556666', ?, '6666',"
            + " now(), now())",
        participant,
        space,
        event,
        participant.toString());
    jdbc.update(
        "INSERT INTO applications (id, space_id, event_id, form_id, participant_id, status,"
            + " submitted_at) VALUES (?, ?, ?, ?, ?, ?, now())",
        UUID.randomUUID(),
        space,
        event,
        form,
        participant,
        status);
  }

  private void publishSchedule(UUID space, UUID event, UUID by) {
    jdbc.update(
        "INSERT INTO schedule_publications (id, space_id, event_id, board_version, snapshot,"
            + " changes, published_by, published_at)"
            + " VALUES (?, ?, ?, 1, '{}'::jsonb, '{}'::jsonb, ?, now())",
        UUID.randomUUID(),
        space,
        event,
        by);
  }

  private void usage(UUID space, long input, long output, long credits, String at) {
    jdbc.update(
        "INSERT INTO ai_usage (space_id, feature, model, input_tokens, output_tokens, credits,"
            + " month, created_at) VALUES (?, 'TASK_SUGGEST', 'claude-opus-5-5', ?, ?, ?,"
            + " date_trunc('month', now())::date, "
            + at
            + ")",
        space,
        input,
        output,
        credits);
  }

  private Cookie login(UUID userId, String email) throws Exception {
    String body =
        email == null
            ? "{\"userId\":\"" + userId + "\"}"
            : "{\"userId\":\"" + userId + "\",\"email\":\"" + email + "\"}";
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }
}
