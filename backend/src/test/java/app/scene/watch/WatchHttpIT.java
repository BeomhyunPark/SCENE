package app.scene.watch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestIdFilter;
import app.scene.event.notification.push.PushTestClient;
import app.scene.event.notification.push.PushTransport;
import app.scene.support.PostgresTestcontainer;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;

/** The app owner's overview (#1390): who it opens for, what it shows and what it never shows. */
@SpringBootTest(
    properties = {
      "scene.watch.email=Watcher@Example.com",
      "scene.watch.key=" + WatchHttpIT.KEY,
      // Test-only P-256 pair.
      "scene.push.vapid-public-key="
          + "BPpROKqr1pZN7efd4L8oxXUDZFJqXe0dK0BzeGPxDVj9fr-RyXGSl67APidRrShs9waDi51yA5HNhU6Kvqx7_2Q",
      "scene.push.vapid-private-key=1RZ9RjXuEBA3DDXeObEOIz8n_mq0P7dxNnl3_lvlWlY",
      "scene.push.subject=mailto:test@example.com",
    })
@Import({PostgresTestcontainer.class, WatchHttpIT.Broken.class})
class WatchHttpIT {

  static final String KEY = "0123456789abcdef0123456789abcdef";
  private static final String PATH = "/api/v1/operator/watch";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired Broken broken;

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
        .containsEntry("ownerNames", List.of("김*표"))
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

  @Test
  void theActivityOpensNoWiderThanTheOverview() throws Exception {
    Cookie other = login(user("다른 사람"), "someone@example.com");
    String path = PATH + "/spaces/" + UUID.randomUUID() + "/activity";
    Map<String, Object> missing = notFound("/api/v1/operator/no-such-path", KEY, other);
    assertThat(notFound(path, KEY, other)).isEqualTo(missing);
    assertThat(notFound(path, "wrong", login(watcher, "watcher@example.com"))).isEqualTo(missing);
    // Not even the shape of the address is told apart.
    assertThat(notFound(PATH + "/spaces/x/activity", KEY, other)).isEqualTo(missing);
  }

  @Test
  void listsWhoSignedInAndStoppedBeforeAnOrganization() throws Exception {
    google(user("김하늘"), "sky@example.com", "2026-12-24T05:00:00Z");
    UUID owner = user("박대표");
    google(owner, "owner@example.com", "2026-12-24T05:00:00Z");
    space("소망교회", owner);

    String body = overview();
    assertThat(JsonPath.<List<String>>read(body, "$.newcomers[*].name")).containsExactly("김*늘");
    assertThat(JsonPath.<List<String>>read(body, "$.newcomers[*].signedUpAt"))
        .containsExactly("2026-12-24T05:00:00Z");
    assertThat(body).doesNotContain("김하늘", "박대표", "sky@example.com", "owner@example.com");
    jdbc.update("DELETE FROM user_google_identities");
  }

  @Test
  void showsWhatAnOrganizationDidInOrderWithoutPeople() throws Exception {
    UUID owner = user("박대표");
    UUID space = space("소망교회", owner);
    UUID event = event(space, "겨울 캠프");
    jdbc.update("UPDATE events SET created_at = '2026-12-24T05:10:00Z' WHERE id = ?", event);
    UUID form = form(space, event, true);
    jdbc.update(
        "UPDATE forms SET created_at = '2026-12-24T05:31:00Z',"
            + " first_opened_at = '2026-12-24T05:40:00Z' WHERE id = ?",
        form);
    apply(space, event, form, "SUBMITTED");
    audit(space, null, owner, "SPACE_CREATED", "{}", "2026-12-24T05:00:00Z");
    audit(
        space,
        event,
        owner,
        "EVENT_FEATURE_ENABLED",
        "{\"feature\":\"rooms\"}",
        "2026-12-24T05:20:00Z");
    // Not in the list, and its detail names a participant's row.
    audit(
        space,
        event,
        owner,
        "CHECKIN_CREATED",
        "{\"participantId\":\"비밀번호표\"}",
        "2026-12-24T05:21:00Z");

    String body =
        mvc.perform(
                get(PATH + "/spaces/" + space + "/activity")
                    .header("X-Watch-Key", KEY)
                    .cookie(login(watcher, "watcher@example.com")))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(JsonPath.<List<String>>read(body, "$.steps[*].kind"))
        .containsExactly(
            "SPACE_CREATED",
            "EVENT_CREATED",
            "EVENT_FEATURE_ENABLED",
            "FORM_CREATED",
            "FORM_OPENED",
            "FIRST_APPLICATION");
    assertThat(JsonPath.<String>read(body, "$.steps[2].detail")).isEqualTo("rooms");
    assertThat(JsonPath.<String>read(body, "$.steps[1].eventName")).isEqualTo("겨울 캠프");
    assertThat(body).doesNotContain("비밀", "박대표", owner.toString());
  }

  @Test
  void countsWhatPeopleTurnedOnAndWhatAiTheyUsed() throws Exception {
    UUID owner = user("최대표");
    UUID space = space("평화교회", owner);
    UUID event = event(space, "캠프");
    long roomsBefore = featureCount("rooms");
    feature(space, event, "rooms", owner);
    feature(space, event, "meals", null);
    feature(space, event, "tasks", owner);
    usage(space, 100_000, 10_000, 150, "now()");

    String body = overview();
    assertThat(featureCount("rooms")).isEqualTo(roomsBefore + 1);
    assertThat(JsonPath.<List<String>>read(body, "$.features[*].feature"))
        .contains("rooms")
        .doesNotContain("meals", "tasks");
    assertThat(JsonPath.<List<Integer>>read(body, "$.ai[?(@.feature == 'TASK_SUGGEST')].calls"))
        .hasSize(1)
        .allMatch(calls -> calls >= 1);
  }

  @Test
  void keepsWhereTheServerFailedAndNeverWhatItSaid() throws Exception {
    UUID space = space("기쁨교회", user("정대표"));
    UUID event = event(space, "부활절 행사");
    Cookie session = login(watcher, "watcher@example.com");
    for (int i = 0; i < 2; i++) {
      mvc.perform(get("/api/v1/operator/events/" + event + "/__broken").cookie(session))
          .andExpect(status().isInternalServerError());
    }
    // A refusal is not a failure.
    mvc.perform(get("/api/v1/operator/events/" + event + "/__refused").cookie(session))
        .andExpect(status().isConflict());
    for (int i = 0; i < 100 && errorTimes(event) < 2; i++) {
      Thread.sleep(50);
    }

    String body = overview();
    List<Map<String, Object>> errors =
        JsonPath.read(body, "$.errors[?(@.spaceId == '" + space + "')]");
    assertThat(errors).hasSize(1);
    assertThat(errors.getFirst())
        .containsEntry("spaceName", "기쁨교회")
        .containsEntry("eventName", "부활절 행사")
        .containsEntry("method", "GET")
        .containsEntry("route", "/api/v1/operator/events/{eventId}/__broken")
        .containsEntry("error", "IllegalStateException")
        .containsEntry("times", 2);
    assertThat((String) errors.getFirst().get("place")).startsWith("WatchHttpIT$Broken.fail:");
    assertThat(body).doesNotContain("비밀참가자");
    assertThat(jdbc.queryForList("SELECT * FROM app_errors WHERE event_id = ?", event).toString())
        .doesNotContain("비밀참가자");
  }

  @Test
  void aNewOrganizationReachesTheOwnersPhone() throws Exception {
    google(watcher, "watcher@example.com", "2026-12-01T00:00:00Z");
    PushTestClient phone =
        PushTestClient.create("https://fcm.googleapis.com/fcm/send/" + UUID.randomUUID());
    mvc.perform(
            put("/api/v1/operator/push-subscription")
                .cookie(login(watcher, "watcher@example.com"), new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content(phone.json()))
        .andExpect(status().isNoContent());

    Cookie founder = login(user("한대표"), "founder@example.com");
    createSpace(founder, "새싹교회").andExpect(status().isCreated());
    byte[] sent = broken.sent.poll(10, TimeUnit.SECONDS);
    assertThat(sent).isNotNull();
    String message = phone.decrypt(sent);
    assertThat(JsonPath.<String>read(message, "$.title")).isEqualTo("새 조직");
    assertThat(JsonPath.<String>read(message, "$.body")).isEqualTo("새싹교회");
    assertThat(JsonPath.<String>read(message, "$.url")).isEqualTo("/x/" + KEY);
    assertThat(message).doesNotContain("한대표", "founder@example.com");

    // Refused (already in an organization): nothing was made, so nothing is sent.
    createSpace(founder, "둘째교회").andExpect(status().isConflict());
    assertThat(broken.sent.poll(300, TimeUnit.MILLISECONDS)).isNull();
    jdbc.update("DELETE FROM user_google_identities");
  }

  private ResultActions createSpace(Cookie session, String name) throws Exception {
    return mvc.perform(
        post("/api/v1/operator/spaces")
            .cookie(session, new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                "{\"name\":\""
                    + name
                    + "\",\"region\":\"서울\",\"contactPhone\":\"02-123-4567\","
                    + "\"leaderName\":\"한대표\",\"authorityConfirmed\":true,\"termsAgreed\":true}"));
  }

  private String overview() throws Exception {
    return mvc.perform(
            get(PATH).header("X-Watch-Key", KEY).cookie(login(watcher, "watcher@example.com")))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private long featureCount(String feature) throws Exception {
    List<Integer> found =
        JsonPath.read(overview(), "$.features[?(@.feature == '" + feature + "')].events");
    return found.isEmpty() ? 0 : found.getFirst();
  }

  private int errorTimes(UUID event) {
    return jdbc.queryForObject(
        "SELECT coalesce(sum(times), 0) FROM app_errors WHERE event_id = ?", Integer.class, event);
  }

  private void google(UUID user, String email, String at) {
    jdbc.update(
        "INSERT INTO user_google_identities (subject, user_id, email, created_at,"
            + " last_signed_in_at) VALUES (?, ?, ?, ?::timestamptz, ?::timestamptz)",
        user.toString(),
        user,
        email,
        at,
        at);
  }

  private void feature(UUID space, UUID event, String feature, UUID by) {
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_by, enabled_at)"
            + " VALUES (?, ?, ?, ?, now())",
        space,
        event,
        feature,
        by);
  }

  private void audit(UUID space, UUID event, UUID by, String action, String detail, String at) {
    jdbc.update(
        "INSERT INTO audit_logs (id, space_id, event_id, actor_user_id, action, detail,"
            + " occurred_at) VALUES (?, ?, ?, ?, ?, ?::jsonb, ?::timestamptz)",
        UUID.randomUUID(),
        space,
        event,
        by,
        action,
        detail,
        at);
  }

  /** Two addresses that fail, and a push service that only remembers. */
  @RestController
  @Primary
  static class Broken implements PushTransport {

    final BlockingQueue<byte[]> sent = new LinkedBlockingQueue<>();

    @GetMapping("/api/v1/operator/events/{eventId}/__broken")
    void fail() {
      throw new IllegalStateException("비밀참가자 010-5555-6666");
    }

    @GetMapping("/api/v1/operator/events/{eventId}/__refused")
    void refuse() {
      throw new SceneException(ErrorCode.CONFLICT);
    }

    @Override
    public int post(URI endpoint, Map<String, String> headers, byte[] body) {
      sent.add(body);
      return 201;
    }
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
