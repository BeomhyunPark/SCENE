package app.scene.event.checkin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestIdFilter;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.participant.ParticipantSelf;
import app.scene.support.CheckIns;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import jakarta.servlet.http.Cookie;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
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

/** Participant check-in QR value (#283, DEC-071, api.md "GET /api/v1/participant/check-in"). */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ParticipantCheckInHttpIT {

  private static final String PATH = "/api/v1/participant/check-in";
  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String PARTICIPANT_COOKIE = "SCENE_PSESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String NAME = "홍길동비밀이름";
  private static final String PHONE = "010-9876-5432";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired EventRepository events;
  @Autowired CheckInRepository checkIns;
  @Autowired DepartureRepository departures;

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

  @Test
  void sameParticipantGetsTheSameValueAndOperatorQrChecksItIn() throws Exception {
    World w = world();
    Held p = w.participant(NAME, PHONE);
    int audits = auditCount(w.eventId);

    String first = read(p.session);
    JsonNode body = json.readTree(first);
    assertThat(body.propertyNames())
        .containsExactly("status", "code", "checkedIn", "checkedInAt", "departedAt");
    assertThat(body.get("departedAt").isNull()).isTrue();
    assertThat(body.get("status").asString()).isEqualTo("AVAILABLE");
    assertThat(body.get("checkedIn").asBoolean()).isFalse();
    assertThat(body.get("checkedInAt").isNull()).isTrue();
    String code = body.get("code").asString();
    assertThat(code).startsWith("SCENE-CI1.").doesNotContain("=");
    // The value is the participant id and a signature, 32 bytes, with no room for anything else.
    // (No "5432" check here: base64 of random bytes can spell a phone tail by chance.)
    assertThat(Base64.getUrlDecoder().decode(code.substring("SCENE-CI1.".length()))).hasSize(32);
    assertThat(code)
        .doesNotContain(NAME)
        .doesNotContain(PHONE)
        .doesNotContain(p.accessKey)
        .doesNotContain(p.token);
    assertThat(first).doesNotContain(NAME).doesNotContain(PHONE).doesNotContain(p.accessKey);

    assertThat(json.readTree(read(p.session)).get("code").asString()).isEqualTo(code);
    Cookie again = w.session(p.participantId);
    assertThat(again.getValue()).isNotEqualTo(p.token);
    assertThat(json.readTree(read(again)).get("code").asString()).isEqualTo(code);
    assertThat(auditCount(w.eventId)).isEqualTo(audits);
    assertThat(checkInRows(w.eventId)).isZero();

    Held other = w.participant("다른 사람", "010-1111-2222");
    assertThat(json.readTree(read(other.session)).get("code").asString()).isNotEqualTo(code);

    JsonNode scanned = json.readTree(qr(w, code, "qr-1"));
    assertThat(scanned.get("result").asString()).isEqualTo("CHECKED_IN");
    assertThat(scanned.get("participant").get("participantId").asString())
        .isEqualTo(p.participantId.toString());
    assertThat(scanned.get("checkIn").get("method").asString()).isEqualTo("QR");

    JsonNode after = json.readTree(read(p.session));
    assertThat(after.get("status").asString()).isEqualTo("AVAILABLE");
    assertThat(after.get("code").asString()).isEqualTo(code);
    assertThat(after.get("checkedIn").asBoolean()).isTrue();
    assertThat(after.get("checkedInAt").asString())
        .isEqualTo(scanned.get("checkIn").get("checkedInAt").asString());

    assertThat(after.get("departedAt").isNull()).isTrue();

    // 귀가 with the same QR: the card shows its time until the departure is cancelled (참가홈-기타).
    long beforeLeaving = checkInUpdate(p.session);
    JsonNode left =
        json.readTree(
            mvc.perform(
                    post("/api/v1/operator/events/" + w.eventId + "/departures")
                        .cookie(w.owner, csrf())
                        .header(CSRF_HEADER, CSRF)
                        .header("Idempotency-Key", "dep-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("mode", "QR", "code", code))))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    JsonNode gone = json.readTree(read(p.session));
    assertThat(gone.get("checkedIn").asBoolean()).isTrue();
    assertThat(gone.get("departedAt").asString())
        .isEqualTo(left.get("departure").get("departedAt").asString());
    long afterLeaving = checkInUpdate(p.session);
    assertThat(afterLeaving).isGreaterThan(beforeLeaving);
    String departureId = left.get("departure").get("departureId").asString();
    mvc.perform(
            post("/api/v1/operator/events/" + w.eventId + "/departures/" + departureId + "/cancel")
                .cookie(w.owner, csrf())
                .header(CSRF_HEADER, CSRF)
                .header("Idempotency-Key", "dep-c1")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isOk());
    assertThat(json.readTree(read(p.session)).get("departedAt").isNull()).isTrue();
    assertThat(checkInUpdate(p.session)).isGreaterThan(afterLeaving);

    String checkInId = scanned.get("checkIn").get("checkInId").asString();
    mvc.perform(
            post("/api/v1/operator/events/" + w.eventId + "/check-ins/" + checkInId + "/cancel")
                .cookie(w.owner, csrf())
                .header(CSRF_HEADER, CSRF)
                .header("Idempotency-Key", "cancel-1"))
        .andExpect(status().isOk());
    JsonNode cancelled = json.readTree(read(p.session));
    assertThat(cancelled.get("checkedIn").asBoolean()).isFalse();
    assertThat(cancelled.get("checkedInAt").isNull()).isTrue();
    assertThat(cancelled.get("code").asString()).isEqualTo(code);
  }

  @Test
  void eventStateDecidesTheStatusAndAWithdrawnSessionIsUnauthenticated() throws Exception {
    World w = world();
    Held p = w.participant(NAME, PHONE);
    Held withdrawn = w.participant("철회한 사람", "010-2222-3333");
    jdbc.update(
        "UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?",
        withdrawn.participantId);

    // DEC-084 §4: a session counts only while the participant has a SUBMITTED application.
    unauthenticated(get(PATH).cookie(withdrawn.session));
    assertStatus(p.session, "AVAILABLE", false);
    qr(w, json.readTree(read(p.session)).get("code").asString(), "qr-state");
    assertStatus(p.session, "AVAILABLE", true);

    // DEC-111 §2: a DRAFT event shows the QR too; only the desk waits for the event to start.
    lifecycle(w.eventId, "DRAFT");
    assertStatus(p.session, "AVAILABLE", true);
    lifecycle(w.eventId, "ENDED");
    assertStatus(p.session, "ENDED", true);
    lifecycle(w.eventId, "ARCHIVED");
    assertStatus(p.session, "ENDED", true);
  }

  @Test
  void noSessionOrAnOperatorSessionIsUnauthenticated() throws Exception {
    World w = world();
    w.participant(NAME, PHONE);
    unauthenticated(get(PATH));
    unauthenticated(get(PATH).cookie(new Cookie(PARTICIPANT_COOKIE, "0".repeat(64))));
    unauthenticated(get(PATH).cookie(new Cookie(PARTICIPANT_COOKIE, "")));
    unauthenticated(get(PATH).cookie(w.owner));

    Held p = w.participant("로그아웃", "010-4444-5555");
    mvc.perform(
            post("/api/v1/participant/auth/logout")
                .cookie(p.session, csrf())
                .header(CSRF_HEADER, CSRF))
        .andExpect(status().isNoContent());
    unauthenticated(get(PATH).cookie(p.session));
  }

  @Test
  void anotherEventsValueIsNotFoundInThisEvent() throws Exception {
    World here = world();
    here.participant(NAME, PHONE);
    World elsewhere = world();
    Held stranger = elsewhere.participant("남", "010-3333-4444");
    String strangerCode = json.readTree(read(stranger.session)).get("code").asString();

    mvc.perform(qrRequest(here, strangerCode, "qr-elsewhere"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    assertThat(checkInRows(here.eventId)).isZero();
    assertThat(json.readTree(qr(elsewhere, strangerCode, "qr-home")).get("result").asString())
        .isEqualTo("CHECKED_IN");
  }

  @Test
  void aValueSignedWithAnotherSecretDoesNotCheckIn() throws Exception {
    World w = world();
    Held p = w.participant(NAME, PHONE);
    String code = json.readTree(read(p.session)).get("code").asString();
    String rotated =
        new CheckInCodes(new CheckInProperties("another-secret"))
            .issue(w.eventId, p.participantId)
            .orElseThrow();
    assertThat(rotated).isNotEqualTo(code);

    mvc.perform(qrRequest(w, rotated, "qr-rotated"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    assertThat(checkInRows(w.eventId)).isZero();
  }

  @Test
  void blankSecretAnswersNotFoundOnlyWhereAValueWouldBeShown() throws Exception {
    World w = world();
    Held p = w.participant(NAME, PHONE);
    ParticipantSelf self = new ParticipantSelf(p.participantId, w.eventId, w.spaceId, NAME);
    for (String blank : new String[] {null, "", "   "}) {
      ParticipantCheckInService unsigned =
          new ParticipantCheckInService(
              events,
              checkIns,
              new CheckInCodes(new CheckInProperties(blank)),
              departures,
              java.time.Clock.systemUTC());
      assertThatThrownBy(() -> unsigned.current(self))
          .isInstanceOfSatisfying(
              SceneException.class,
              thrown -> assertThat(thrown.code()).isEqualTo(ErrorCode.RESOURCE_NOT_FOUND));
      // A DRAFT event would show the value too (DEC-111 §2), so it is not found either.
      lifecycle(w.eventId, "DRAFT");
      assertThatThrownBy(() -> unsigned.current(self))
          .isInstanceOfSatisfying(
              SceneException.class,
              thrown -> assertThat(thrown.code()).isEqualTo(ErrorCode.RESOURCE_NOT_FOUND));
      lifecycle(w.eventId, "ENDED");
      ParticipantCheckIn ended = unsigned.current(self);
      assertThat(ended.status()).isEqualTo("ENDED");
      assertThat(ended.code()).isNull();
      lifecycle(w.eventId, "ACTIVE");
    }
  }

  @Test
  void theValueIsNeverLoggedOrAudited() throws Exception {
    ListAppender<ILoggingEvent> logs = new ListAppender<>();
    logs.start();
    Logger root = (Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
    root.addAppender(logs);
    try {
      World w = world();
      Held p = w.participant(NAME, PHONE);
      String code = json.readTree(read(p.session)).get("code").asString();
      read(p.session);
      qr(w, code, "qr-log");
      read(p.session);

      for (ILoggingEvent logged : logs.list) {
        assertThat(logged.getFormattedMessage()).doesNotContain(code);
      }
      String audit =
          String.join(
              "\n",
              jdbc.queryForList(
                  "SELECT row_to_json(a)::text FROM audit_logs a WHERE event_id = ?",
                  String.class,
                  w.eventId));
      assertThat(audit).doesNotContain(code);
    } finally {
      root.detachAppender(logs);
    }
  }

  private void assertStatus(Cookie session, String expected, boolean checkedIn) throws Exception {
    JsonNode body = json.readTree(read(session));
    assertThat(body.get("status").asString()).isEqualTo(expected);
    assertThat(body.get("checkedIn").asBoolean()).isEqualTo(checkedIn);
    assertThat(body.get("checkedInAt").isNull()).isEqualTo(!checkedIn);
    if ("AVAILABLE".equals(expected)) {
      assertThat(body.get("code").asString()).startsWith("SCENE-CI1.");
    } else {
      assertThat(body.get("code").isNull()).isTrue();
    }
  }

  private String read(Cookie session) throws Exception {
    return mvc.perform(get(PATH).cookie(session))
        .andExpect(status().isOk())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private void unauthenticated(MockHttpServletRequestBuilder request) throws Exception {
    mvc.perform(request)
        .andExpect(status().isUnauthorized())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("AUTHENTICATION_REQUIRED"));
  }

  /** {@code updates.checkIn} of the session (DEC-080 §4). */
  private long checkInUpdate(Cookie session) throws Exception {
    return json.readTree(
            mvc.perform(get("/api/v1/participant/updates").cookie(session))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("checkIn")
        .asLong();
  }

  private String qr(World w, String code, String key) throws Exception {
    return mvc.perform(qrRequest(w, code, key))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private MockHttpServletRequestBuilder qrRequest(World w, String code, String key) {
    return post("/api/v1/operator/events/" + w.eventId + "/check-ins")
        .cookie(w.owner, csrf())
        .header(CSRF_HEADER, CSRF)
        .header("Idempotency-Key", key)
        .contentType(MediaType.APPLICATION_JSON)
        .content(json.writeValueAsString(Map.of("mode", "QR", "code", code)));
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

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  /** A space with an ACTIVE event created by its owner. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        mvc.perform(
                post("/api/v1/operator/spaces/" + spaceId + "/events")
                    .cookie(owner, csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    lifecycle(eventId, "ACTIVE");
    CheckIns.dayReached(jdbc, eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    return new World(spaceId, eventId, formId, owner);
  }

  private void lifecycle(UUID eventId, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
  }

  private int checkInRows(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM checkins WHERE event_id = ?", Integer.class, eventId);
  }

  private int auditCount(UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ?", Integer.class, eventId);
  }

  private record Held(UUID participantId, String accessKey, Cookie session, String token) {}

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
    }

    /** A participant with one SUBMITTED application, an access key, and a signed-in session. */
    Held participant(String name, String phone) throws Exception {
      UUID id = UUID.randomUUID();
      String digits = phone.replaceAll("[^0-9]", "");
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          phone,
          "h".repeat(64),
          digits.substring(digits.length() - 4));
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id)
          VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          formId,
          id);
      String accessKey = "access-" + UUID.randomUUID();
      Cookie session = session(id);
      return new Held(id, accessKey, session, session.getValue());
    }

    /** Opens a participant session for an inserted participant (DEC-078 sign-in is elsewhere). */
    Cookie session(UUID participantId) {
      return ParticipantSessions.open(jdbc, spaceId, eventId, participantId);
    }
  }
}
