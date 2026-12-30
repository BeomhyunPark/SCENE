package app.scene.event.sharecard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.ratelimit.InMemoryRateLimiter;
import app.scene.common.web.RequestIdFilter;
import app.scene.event.lifecycle.EventDays;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 링크 미리보기와 포스터 (DEC-174). Each test names the 시험 조건 of api.md it covers. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ShareCardHttpIT {

  private static final String CSRF = "csrf-token";
  private static final byte[] POSTER = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 1, 2};
  private static final byte[] CARD = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 3, 4, 5};

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired InMemoryRateLimiter limiter;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    limiter.clear();
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  /** 시험 조건 1: name, days and place; a poster gets a new id every time and can be taken away. */
  @Test
  void putsChangesAndRemovesThePoster() throws Exception {
    World w = world();
    JsonNode bare = read(w, w.owner);
    assertThat(bare.get("title").asString()).isEqualTo("겨울 수련회");
    assertThat(bare.get("description").asString()).isEqualTo(w.line);
    assertThat(bare.get("posterId").isNull()).isTrue();
    assertThat(bare.get("canEdit").asBoolean()).isTrue();

    String first = save(w, POSTER, CARD);
    MockHttpServletResponse poster = picture(first, "poster.jpg");
    assertThat(poster.getContentAsByteArray()).isEqualTo(POSTER);
    assertThat(poster.getContentType()).isEqualTo("image/jpeg");
    assertThat(poster.getHeader("Cache-Control")).contains("public");
    assertThat(picture(first, "card.jpg").getContentAsByteArray()).isEqualTo(CARD);

    String second = save(w, CARD, POSTER);
    assertThat(second).isNotEqualTo(first);
    mvc.perform(get("/api/v1/public/posters/" + first + "/card.jpg"))
        .andExpect(status().isNotFound());
    assertThat(publicForm(w).get("event").get("posterId").asString()).isEqualTo(second);

    mvc.perform(write(delete(path(w) + "/poster"), w.owner, null))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.posterId").isEmpty());
    mvc.perform(write(delete(path(w) + "/poster"), w.owner, null)).andExpect(status().isOk());
    assertThat(publicForm(w).get("event").get("posterId").isNull()).isTrue();
    assertThat(audits(w, "EVENT_POSTER_SAVED")).isEqualTo(2);
    assertThat(audits(w, "EVENT_POSTER_REMOVED")).isEqualTo(1);
  }

  /** 시험 조건 2: STAFF reads only; not a JPEG, too large or missing is 400; ARCHIVED takes none. */
  @Test
  void refuses() throws Exception {
    World w = world();
    UUID staffId = user("Staff");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')",
        w.spaceId,
        staffId);
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'STAFF')",
        w.spaceId,
        w.eventId,
        staffId);
    Cookie staff = login(staffId);
    assertThat(read(w, staff).get("canEdit").asBoolean()).isFalse();
    problem(write(put(path(w) + "/poster"), staff, body(POSTER, CARD)), 403, "FORBIDDEN");
    problem(write(delete(path(w) + "/poster"), staff, null), 403, "FORBIDDEN");
    problem(get(path(w)).cookie(login(user("Stranger"))), 404, "RESOURCE_NOT_FOUND");

    byte[] png = {(byte) 0x89, 'P', 'N', 'G'};
    byte[] large = new byte[ShareCardService.CARD_BYTES_MAX + 1];
    System.arraycopy(CARD, 0, large, 0, 3);
    for (String bad : new String[] {"{}", "[]", body(png, CARD), "{\"poster\":\"?\",\"card\":1}"}) {
      problem(write(put(path(w) + "/poster"), w.owner, bad), 400, "VALIDATION_FAILED")
          .andExpect(jsonPath("$.errors[0].field").value("poster"));
    }
    problem(write(put(path(w) + "/poster"), w.owner, body(POSTER, large)), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("card"));

    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    problem(write(put(path(w) + "/poster"), w.owner, body(POSTER, CARD)), 409, "EVENT_ARCHIVED");
    assertThat(read(w, w.owner).get("canEdit").asBoolean()).isFalse();
  }

  /** 시험 조건 3: the page for link readers on each of the event's addresses, and 404 otherwise. */
  @Test
  void linkReadersGetTheEventsCard() throws Exception {
    World w = world();
    String code =
        json.readTree(
                mvc.perform(get("/api/v1/operator/events/" + w.eventId + "/entry").cookie(w.owner))
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("code")
            .asString();
    for (String address :
        new String[] {
          "/e/" + code.toLowerCase(Locale.ROOT),
          "/apply/" + w.eventId + "/" + w.formId,
          "/participate/" + w.eventId,
          "/participate/" + w.eventId + "/schedule"
        }) {
      assertThat(preview(address))
          .contains("<meta property=\"og:title\" content=\"겨울 수련회\" />")
          .contains("content=\"" + w.line + "\"")
          .contains("/icons/share-1.jpg\"");
    }
    String posterId = save(w, POSTER, CARD);
    assertThat(preview("/e/" + code))
        .contains("/api/v1/public/posters/" + posterId + "/card.jpg\"")
        .doesNotContain("share-1.jpg");

    problem(get("/api/v1/public/link-preview/e/ZZZZZZ"), 404, "RESOURCE_NOT_FOUND");
    problem(
        get("/api/v1/public/link-preview/participate/" + UUID.randomUUID()),
        404,
        "RESOURCE_NOT_FOUND");
    jdbc.update(
        "UPDATE events SET deleted_at = now(), deleted_by = (SELECT user_id FROM event_users"
            + " WHERE event_id = events.id LIMIT 1) WHERE id = ?",
        w.eventId);
    problem(get("/api/v1/public/link-preview/e/" + code), 404, "RESOURCE_NOT_FOUND");
    problem(get("/api/v1/public/posters/" + posterId + "/poster.jpg"), 404, "RESOURCE_NOT_FOUND");
  }

  private String preview(String address) throws Exception {
    MockHttpServletResponse response =
        mvc.perform(get("/api/v1/public/link-preview" + address))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();
    assertThat(response.getContentType()).startsWith("text/html");
    return response.getContentAsString(StandardCharsets.UTF_8);
  }

  private MockHttpServletResponse picture(String id, String name) throws Exception {
    return mvc.perform(get("/api/v1/public/posters/" + id + "/" + name))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse();
  }

  private JsonNode publicForm(World w) throws Exception {
    return json.readTree(
        mvc.perform(get("/api/v1/public/events/" + w.eventId + "/forms/" + w.formId))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private String save(World w, byte[] poster, byte[] card) throws Exception {
    return json.readTree(
            mvc.perform(write(put(path(w) + "/poster"), w.owner, body(poster, card)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("posterId")
        .asString();
  }

  private JsonNode read(World w, Cookie session) throws Exception {
    return json.readTree(
        mvc.perform(get(path(w)).cookie(session))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private int audits(World w, String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        w.eventId,
        action);
  }

  private static String body(byte[] poster, byte[] card) {
    Base64.Encoder base64 = Base64.getEncoder();
    return "{\"poster\":\""
        + base64.encodeToString(poster)
        + "\",\"card\":\""
        + base64.encodeToString(card)
        + "\"}";
  }

  private static String path(World w) {
    return "/api/v1/operator/events/" + w.eventId + "/share-card";
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, csrf()).header("X-XSRF-TOKEN", CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  private ResultActions problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(jsonPath("$.code").value(code));
  }

  private Cookie login(UUID userId) throws Exception {
    return mvc.perform(
            post("/api/v1/operator/auth/login")
                .cookie(csrf())
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"" + userId + "\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("SCENE_SESSION");
  }

  private static Cookie csrf() {
    return new Cookie("XSRF-TOKEN", CSRF);
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  /** A three-day event next month whose form takes applications. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        mvc.perform(
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"겨울 수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    LocalDate start = LocalDate.now().plusDays(30);
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ACTIVE', start_date = ?, end_date = ?, place = ?"
            + " WHERE id = ?",
        start,
        start.plusDays(2),
        "원주 숲속수련원",
        eventId);
    jdbc.update("DELETE FROM forms WHERE event_id = ?", eventId);
    UUID formId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO forms (id, space_id, event_id, accepting_applications) VALUES (?, ?, ?, true)",
        formId,
        spaceId,
        eventId);
    String line = SharePeriod.text(EventDays.range(start, start.plusDays(2))) + " · 원주 숲속수련원";
    return new World(spaceId, eventId, formId, owner, line);
  }

  private record World(UUID spaceId, UUID eventId, UUID formId, Cookie owner, String line) {}
}
