package app.scene.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.event.participant.ParticipantSessionRepository;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Each event's time zone (DEC-131, #1227): stored and validated on create, patch and copy, Seoul by
 * default, and the event days, registration close, next steps and participant session end follow
 * it. Phnom Penh is two hours behind Seoul, so between 00:00 and 02:00 Seoul time the two zones are
 * on different days.
 */
@SpringBootTest
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class EventTimeZoneHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  private static final String PHNOM_PENH = "Asia/Phnom_Penh";
  private static final LocalDate START = LocalDate.parse("2027-03-10");
  private static final LocalDate END = LocalDate.parse("2027-03-12");

  /** 2027-03-10 00:30 in Seoul, still 2027-03-09 22:30 in Phnom Penh. */
  private static final Instant SEOUL_FIRST_DAY = Instant.parse("2027-03-09T15:30:00Z");

  /** 2027-03-10 00:00 in Phnom Penh. */
  private static final Instant LOCAL_FIRST_DAY = Instant.parse("2027-03-09T17:00:00Z");

  /** 2027-03-13 00:30 in Seoul (past the last day), 2027-03-12 22:30 in Phnom Penh. */
  private static final Instant SEOUL_AFTER_END = Instant.parse("2027-03-12T15:30:00Z");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired MovableClock clock;
  @Autowired ParticipantSessionRepository sessions;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @AfterEach
  void resetClock() {
    clock.reset();
  }

  @Test
  void anEventIsInSeoulUnlessTheOperatorChoosesAnIanaZone() throws Exception {
    World seoul = world(null);
    assertThat(detail(seoul).get("timeZone").asString()).isEqualTo("Asia/Seoul");
    assertThat(stored(seoul)).isEqualTo("Asia/Seoul");

    // A row written without the column (every event before V66) is Seoul.
    UUID legacy = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version)"
            + " VALUES (?, ?, '2월 수련회', 'DRAFT', 0)",
        legacy,
        seoul.spaceId);
    assertThat(
            jdbc.queryForObject("SELECT time_zone FROM events WHERE id = ?", String.class, legacy))
        .isEqualTo("Asia/Seoul");

    World abroad = world(PHNOM_PENH);
    assertThat(detail(abroad).get("timeZone").asString()).isEqualTo(PHNOM_PENH);

    for (String bad :
        List.of("\"+09:00\"", "\"KST\"", "\"UTC+9\"", "\"Asia/Atlantis\"", "\"\"", "9", "null")) {
      mvc.perform(
              write(
                  post("/api/v1/operator/spaces/" + seoul.spaceId + "/events"),
                  seoul.owner,
                  "{\"name\":\"행사\",\"timeZone\":" + bad + "}"))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("timeZone"));
      mvc.perform(write(patchEvent(seoul), seoul.owner, "{\"timeZone\":" + bad + "}"))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("timeZone"));
    }
    assertThat(stored(seoul)).isEqualTo("Asia/Seoul");

    // The zone alone is a patch; the other details stay.
    JsonNode moved =
        json.readTree(
            ok(write(patchEvent(seoul), seoul.owner, "{\"timeZone\":\"America/Los_Angeles\"}")));
    assertThat(moved.get("timeZone").asString()).isEqualTo("America/Los_Angeles");
    assertThat(moved.get("startDate").asString()).isEqualTo(START.toString());
    assertThat(moved.get("name").asString()).isEqualTo("비전트립");
    assertThat(stored(seoul)).isEqualTo("America/Los_Angeles");
    // A patch without the key keeps the zone.
    ok(write(patchEvent(seoul), seoul.owner, "{\"name\":\"미국 비전트립\"}"));
    assertThat(stored(seoul)).isEqualTo("America/Los_Angeles");
  }

  @Test
  void aCopyKeepsTheSourceZone() throws Exception {
    World abroad = world(PHNOM_PENH);
    JsonNode copy =
        json.readTree(
            mvc.perform(
                    write(
                        post("/api/v1/operator/events/" + abroad.eventId + "/copies"),
                        abroad.owner,
                        "{\"name\":\"내년 비전트립\",\"startDate\":\"2028-03-08\","
                            + "\"endDate\":\"2028-03-10\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(copy.get("timeZone").asString()).isEqualTo(PHNOM_PENH);
    assertThat(
            jdbc.queryForObject(
                "SELECT time_zone FROM events WHERE id = ?",
                String.class,
                UUID.fromString(copy.get("eventId").asString())))
        .isEqualTo(PHNOM_PENH);
  }

  /** #1411: what an event abroad does in Korea keeps Korea's clock, and its instant follows it. */
  @Test
  void aKoreaTimeItemIsOnKoreasClock() throws Exception {
    World abroad = world(PHNOM_PENH);
    String items = "/api/v1/operator/events/" + abroad.eventId + "/schedule/items";
    JsonNode leave =
        json.readTree(
            mvc.perform(
                    write(
                        post(items),
                        abroad.owner,
                        "{\"day\":1,\"startTime\":\"05:00\",\"endTime\":\"06:00\","
                            + "\"title\":\"인천 출발\",\"category\":\"MOVE\","
                            + "\"audience\":[{\"type\":\"ALL\"}],\"koreaTime\":true}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
    JsonNode item = leave.get("item");
    assertThat(item.get("koreaTime").asBoolean()).isTrue();
    assertThat(item.get("startTime").asString()).isEqualTo("05:00");
    assertThat(item.get("startsAt").asString()).isEqualTo("2027-03-10T05:00:00+09:00");
    assertThat(item.get("endsAt").asString()).isEqualTo("2027-03-10T06:00:00+09:00");

    JsonNode arrive =
        json.readTree(
                mvc.perform(
                        write(
                            post(items),
                            abroad.owner,
                            "{\"day\":1,\"startTime\":\"12:00\",\"title\":\"프놈펜 도착\","
                                + "\"category\":\"MOVE\",\"audience\":[{\"type\":\"ALL\"}]}"))
                    .andExpect(status().isCreated())
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .get("item");
    assertThat(arrive.get("koreaTime").asBoolean()).isFalse();
    assertThat(arrive.get("startsAt").asString()).isEqualTo("2027-03-10T12:00:00+07:00");

    mvc.perform(
            write(
                post(items),
                abroad.owner,
                "{\"day\":1,\"startTime\":\"07:00\",\"title\":\"집합\",\"category\":\"MOVE\","
                    + "\"audience\":[{\"type\":\"ALL\"}],\"koreaTime\":\"yes\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("koreaTime"));

    // Switching to the local clock keeps the numbers and moves the instant.
    String id = item.get("itemId").asString();
    JsonNode local =
        json.readTree(
                ok(
                    write(
                        patch(items + "/" + id),
                        abroad.owner,
                        "{\"koreaTime\":false,\"expectedVersion\":"
                            + item.get("version").asInt()
                            + "}")))
            .get("item");
    assertThat(local.get("startTime").asString()).isEqualTo("05:00");
    assertThat(local.get("startsAt").asString()).isEqualTo("2027-03-10T05:00:00+07:00");
    assertThat(
            jdbc.queryForObject(
                "SELECT korea_time FROM schedule_items WHERE id = ?",
                Boolean.class,
                UUID.fromString(id)))
        .isFalse();
  }

  @Test
  void theFirstEventDayComesAtMidnightInTheEventZone() throws Exception {
    World seoul = world(null);
    World abroad = world(PHNOM_PENH);
    clock.now = SEOUL_FIRST_DAY;

    // 다음 할 일: "행사 운영 시작" is offered once the first day has come where the event is.
    assertThat(actions(seoul)).contains("START_EVENT");
    assertThat(actions(abroad)).doesNotContain("START_EVENT");

    mvc.perform(activate(seoul)).andExpect(status().isOk());
    mvc.perform(activate(abroad))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.reason").value("BEFORE_START_DATE"));

    clock.now = LOCAL_FIRST_DAY;
    assertThat(actions(abroad)).contains("START_EVENT");
    mvc.perform(activate(abroad)).andExpect(status().isOk());
  }

  @Test
  void applicationsCloseAtMidnightAfterTheLastDayInTheEventZone() throws Exception {
    World seoul = world(null);
    World abroad = world(PHNOM_PENH);
    String seoulForm = openForm(seoul);
    String abroadForm = openForm(abroad);

    // The period goes out with the event's offset; the instant is the same either way.
    ok(
        write(
            patch(abroad.path("/forms/" + abroadForm)),
            abroad.owner,
            "{\"opensAt\":null,\"closesAt\":\"2027-03-12T21:00:00+07:00\"}"));
    JsonNode form = json.readTree(ok(read(abroad.path("/forms/" + abroadForm), abroad.owner)));
    assertThat(form.get("closesAt").asString()).isEqualTo("2027-03-12T21:00:00+07:00");
    ok(
        write(
            patch(seoul.path("/forms/" + seoulForm)),
            seoul.owner,
            "{\"opensAt\":null,\"closesAt\":\"2027-03-12T21:00:00+07:00\"}"));
    assertThat(
            json.readTree(ok(read(seoul.path("/forms/" + seoulForm), seoul.owner)))
                .get("closesAt")
                .asString())
        .isEqualTo("2027-03-12T23:00:00+09:00");
    ok(
        write(
            patch(abroad.path("/forms/" + abroadForm)),
            abroad.owner,
            "{\"opensAt\":null,\"closesAt\":null}"));
    ok(
        write(
            patch(seoul.path("/forms/" + seoulForm)),
            seoul.owner,
            "{\"opensAt\":null,\"closesAt\":null}"));

    clock.now = SEOUL_AFTER_END;
    assertThat(registration(seoul, seoulForm)).isEqualTo("CLOSED");
    assertThat(registration(abroad, abroadForm)).isEqualTo("OPEN");
    mvc.perform(get("/api/v1/public/events/" + seoul.eventId + "/forms/" + seoulForm))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("FORM_CLOSED"));
    mvc.perform(get("/api/v1/public/events/" + abroad.eventId + "/forms/" + abroadForm))
        .andExpect(status().isOk());

    clock.now = Instant.parse("2027-03-12T17:00:00Z");
    assertThat(registration(abroad, abroadForm)).isEqualTo("CLOSED");
  }

  @Test
  void participantSessionsEndAtMidnightInTheEventZone() throws Exception {
    World seoul = world(null);
    World abroad = world(PHNOM_PENH);
    // End date + 1 + 7 days, at midnight: 2027-03-20 00:00 where the event is.
    Instant between = Instant.parse("2027-03-19T16:00:00Z");
    assertThat(sessions.isWithinSessionWindow(seoul.spaceId, seoul.eventId, between)).isFalse();
    assertThat(sessions.isWithinSessionWindow(abroad.spaceId, abroad.eventId, between)).isTrue();
    assertThat(
            sessions.isWithinSessionWindow(
                abroad.spaceId, abroad.eventId, Instant.parse("2027-03-19T17:00:00Z")))
        .isFalse();
  }

  // ------------------------------------------------------------------ helpers

  private List<String> actions(World w) throws Exception {
    List<String> actions = new ArrayList<>();
    json.readTree(ok(read(w.path("/next-steps"), w.owner)))
        .get("steps")
        .forEach(step -> actions.add(step.get("action").asString()));
    return actions;
  }

  private MockHttpServletRequestBuilder activate(World w) {
    return write(post(w.path("/activate")), w.owner, "{\"expectedLifecycleVersion\":0}");
  }

  /** The event's form with applications on; returns its id. */
  private String openForm(World w) throws Exception {
    String created =
        mvc.perform(write(post(w.path("/forms")), w.owner, "{\"customLabel\":\"식사\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    String formId = json.readTree(created).get("formId").asString();
    ok(write(patch(w.path("/forms/" + formId)), w.owner, "{\"acceptingApplications\":true}"));
    return formId;
  }

  private String registration(World w, String formId) throws Exception {
    return json.readTree(ok(read(w.path("/forms/" + formId), w.owner)))
        .get("registration")
        .asString();
  }

  private JsonNode detail(World w) throws Exception {
    return json.readTree(ok(read(w.path(""), w.owner)));
  }

  private String stored(World w) {
    return jdbc.queryForObject(
        "SELECT time_zone FROM events WHERE id = ?", String.class, w.eventId);
  }

  private MockHttpServletRequestBuilder patchEvent(World w) {
    return patch(w.path(""));
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder read(String path, Cookie session) {
    return get(path).cookie(session);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", "req-" + UUID.randomUUID())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  /** A space whose owner created a DRAFT 비전트립 from START to END, in {@code zone} when given. */
  private World world(String zone) throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String body =
        "{\"name\":\"비전트립\",\"eventType\":\"VISION_TRIP\",\"startDate\":\""
            + START
            + "\",\"endDate\":\""
            + END
            + "\""
            + (zone == null ? "" : ",\"timeZone\":\"" + zone + "\"")
            + "}";
    String created =
        mvc.perform(write(post("/api/v1/operator/spaces/" + spaceId + "/events"), owner, body))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    return new World(spaceId, eventId, owner);
  }

  private record World(UUID spaceId, UUID eventId, Cookie owner) {
    String path(String suffix) {
      return "/api/v1/operator/events/" + eventId + suffix;
    }
  }
}
