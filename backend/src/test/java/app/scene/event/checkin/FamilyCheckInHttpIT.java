package app.scene.event.checkin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.CheckIns;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Family check-in QR and the batch routes (DEC-135, #1242, api.md "여러 명 한 번에"). A Kakao family here
 * is participants inserted with the same {@code kakao_user_id}, as DEC-130's sign-in leaves them
 * ({@code ParticipantKakaoHttpIT} covers getting there).
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class FamilyCheckInHttpIT {

  private static final String FAMILY_PATH = "/api/v1/participant/check-in/family";
  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String GUARDIAN = "guardian-zq77";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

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
  void oneFamilyQrChecksInEveryChildAndRecordsTheirDepartureWithOnePickup() throws Exception {
    World w = world();
    UUID first = w.participant("김첫째", "010-5400-0001", GUARDIAN);
    UUID second = w.participant("김둘째", "010-5400-0001", GUARDIAN);
    UUID stranger = w.participant("박남", "010-5400-0001", "stranger-zq1");
    UUID birthDate = w.participant("김생일", "010-5400-0001", null);

    JsonNode family = json.readTree(ok(get(FAMILY_PATH).cookie(w.session(first))));
    assertThat(family.propertyNames()).containsExactly("status", "code", "members");
    assertThat(family.get("status").asString()).isEqualTo("AVAILABLE");
    String code = family.get("code").asString();
    assertThat(code).startsWith("SCENE-CF1.").doesNotContain("=");
    assertThat(Base64.getUrlDecoder().decode(code.substring("SCENE-CF1.".length()))).hasSize(32);
    assertThat(ids(family.get("members"))).containsExactly(first.toString(), second.toString());
    assertThat(family.toString()).doesNotContain("김", GUARDIAN, "010-5400");
    assertThat(family.get("members").get(0).get("checkedIn").asBoolean()).isFalse();
    // The same family value on every read; the child's own session has its own anchor.
    assertThat(json.readTree(ok(get(FAMILY_PATH).cookie(w.session(first)))).get("code").asString())
        .isEqualTo(code);
    String secondsCode =
        json.readTree(ok(get(FAMILY_PATH).cookie(w.session(second)))).get("code").asString();
    assertThat(secondsCode).isNotEqualTo(code).startsWith("SCENE-CF1.");
    // ?participantId= is not read: the family value is the session's own.
    assertThat(
            json.readTree(
                    ok(
                        get(FAMILY_PATH)
                            .param("participantId", second.toString())
                            .cookie(w.session(first))))
                .get("code")
                .asString())
        .isEqualTo(code);
    // A birth-date session has no family value.
    problem(get(FAMILY_PATH).cookie(w.session(birthDate)), 404, "RESOURCE_NOT_FOUND");

    // One person's route never takes a family value.
    problem(w.send("/check-ins", qr(code), "single-1"), 404, "RESOURCE_NOT_FOUND");
    problem(w.send("/departures", qr(code), "single-2"), 404, "RESOURCE_NOT_FOUND");
    int audits = audits(w);

    JsonNode scanned = json.readTree(ok(w.send("/check-ins/batch", qr(code), "f-1")));
    assertThat(scanned.propertyNames()).containsExactly("items");
    JsonNode items = scanned.get("items");
    assertThat(participantIds(items)).containsExactly(first.toString(), second.toString());
    for (JsonNode item : items) {
      assertThat(item.propertyNames())
          .containsExactly("result", "participant", "checkIn", "room", "lodging");
      assertThat(item.get("result").asString()).isEqualTo("CHECKED_IN");
      assertThat(item.get("checkIn").get("method").asString()).isEqualTo("QR");
    }
    assertThat(items.get(0).get("participant").get("name").asString()).isEqualTo("김첫째");
    assertThat(checkedIn(w)).containsExactlyInAnyOrder(first, second);
    assertThat(checkedIn(w)).doesNotContain(stranger, birthDate);
    assertThat(audits(w)).isEqualTo(audits + 2);
    // One history row per person, each under its own key derived from the request's.
    List<String> keys =
        jdbc.queryForList(
            "SELECT idempotency_key FROM checkin_logs WHERE event_id = ?", String.class, w.eventId);
    assertThat(keys).hasSize(2).allMatch(key -> key.startsWith("B1:") && key.length() <= 100);
    assertThat(keys)
        .containsExactlyInAnyOrder(
            CheckInService.personKey("f-1", first), CheckInService.personKey("f-1", second));

    // The same key again is a replay for both; a new key finds them already checked in.
    JsonNode replay = json.readTree(ok(w.send("/check-ins/batch", qr(code), "f-1")));
    assertThat(results(replay.get("items"))).containsExactly("CHECKED_IN", "CHECKED_IN");
    assertThat(replay.get("items").get(0).get("checkIn").get("checkInId"))
        .isEqualTo(items.get(0).get("checkIn").get("checkInId"));
    JsonNode again = json.readTree(ok(w.send("/check-ins/batch", qr(secondsCode), "f-2")));
    assertThat(results(again.get("items")))
        .containsExactly("ALREADY_CHECKED_IN", "ALREADY_CHECKED_IN");
    assertThat(logs(w, "checkin_logs")).isEqualTo(2);
    assertThat(audits(w)).isEqualTo(audits + 2);

    JsonNode after = json.readTree(ok(get(FAMILY_PATH).cookie(w.session(first))));
    for (JsonNode member : after.get("members")) {
      assertThat(member.get("checkedIn").asBoolean()).isTrue();
      assertThat(member.get("checkedInAt").isNull()).isFalse();
    }

    // 떠남: the same value, one 데려간 사람 for both.
    JsonNode left =
        json.readTree(ok(w.send("/departures/batch", withPickup(qr(code), "\"  엄마 \""), "d-1")));
    for (JsonNode item : left.get("items")) {
      assertThat(item.propertyNames()).containsExactly("result", "participant", "departure");
      assertThat(item.get("result").asString()).isEqualTo("DEPARTED");
      assertThat(item.get("departure").get("pickedUpBy").asString()).isEqualTo("엄마");
      assertThat(item.get("departure").get("method").asString()).isEqualTo("QR");
    }
    assertThat(participantIds(left.get("items")))
        .containsExactly(first.toString(), second.toString());
    assertThat(
            jdbc.queryForList(
                "SELECT picked_up_by FROM departure_logs WHERE event_id = ?",
                String.class,
                w.eventId))
        .containsExactly("엄마", "엄마");
    // Again with another pickup: already left, the first value stays.
    JsonNode twice =
        json.readTree(ok(w.send("/departures/batch", withPickup(qr(code), "\"아빠\""), "d-2")));
    assertThat(results(twice.get("items"))).containsExactly("ALREADY_DEPARTED", "ALREADY_DEPARTED");
    assertThat(twice.get("items").get(1).get("departure").get("pickedUpBy").asString())
        .isEqualTo("엄마");
    assertThat(logs(w, "departure_logs")).isEqualTo(2);
  }

  @Test
  void aFamilyDepartureSaysWhoHasNotArrivedAndAWithdrawnChildIsLeftOut() throws Exception {
    World w = world();
    UUID first = w.participant("김첫째", "010-5500-0001", GUARDIAN);
    UUID second = w.participant("김둘째", "010-5500-0001", GUARDIAN);
    UUID withdrawn = w.participant("김셋째", "010-5500-0001", GUARDIAN);
    String code =
        json.readTree(ok(get(FAMILY_PATH).cookie(w.session(first)))).get("code").asString();
    jdbc.update("UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", withdrawn);
    CheckIns.arrive(jdbc, w.spaceId, w.eventId, first);

    JsonNode left = json.readTree(ok(w.send("/departures/batch", qr(code), "d-1")));
    JsonNode items = left.get("items");
    assertThat(participantIds(items)).containsExactly(first.toString(), second.toString());
    assertThat(results(items)).containsExactly("DEPARTED", "NOT_CHECKED_IN");
    assertThat(items.get(0).get("departure").get("pickedUpBy").isNull()).isTrue();
    assertThat(items.get(1).get("departure").isNull()).isTrue();
    assertThat(logs(w, "departure_logs")).isEqualTo(1);

    JsonNode arrived = json.readTree(ok(w.send("/check-ins/batch", qr(code), "a-1")));
    assertThat(results(arrived.get("items"))).containsExactly("ALREADY_CHECKED_IN", "CHECKED_IN");
    assertThat(checkedIn(w)).doesNotContain(withdrawn);
    JsonNode family = json.readTree(ok(get(FAMILY_PATH).cookie(w.session(first))));
    assertThat(ids(family.get("members"))).containsExactly(first.toString(), second.toString());
  }

  @Test
  void aForgedOrForeignFamilyValueChecksInNobody() throws Exception {
    World w = world();
    UUID first = w.participant("김첫째", "010-5600-0001", GUARDIAN);
    w.participant("김둘째", "010-5600-0001", GUARDIAN);
    UUID stranger = w.participant("박남", "010-5600-0002", "stranger-zq2");
    String code =
        json.readTree(ok(get(FAMILY_PATH).cookie(w.session(first)))).get("code").asString();
    String personCode =
        json.readTree(ok(get("/api/v1/participant/check-in").cookie(w.session(stranger))))
            .get("code")
            .asString();

    List<String> forged = new ArrayList<>();
    byte[] raw = Base64.getUrlDecoder().decode(code.substring("SCENE-CF1.".length()));
    raw[31] ^= 1;
    forged.add("SCENE-CF1." + Base64.getUrlEncoder().withoutPadding().encodeToString(raw));
    // The stranger's id with the family's tag: the tag is bound to the anchor and the account.
    byte[] swapped = Base64.getUrlDecoder().decode(code.substring("SCENE-CF1.".length()));
    byte[] strangerRaw = Base64.getUrlDecoder().decode(personCode.substring("SCENE-CI1.".length()));
    System.arraycopy(strangerRaw, 0, swapped, 0, 16);
    forged.add("SCENE-CF1." + Base64.getUrlEncoder().withoutPadding().encodeToString(swapped));
    // A person value relabelled as a family value: different signed input.
    forged.add("SCENE-CF1." + personCode.substring("SCENE-CI1.".length()));
    forged.add("SCENE-CF1.");
    forged.add("SCENE-CF1.not-base64!");
    forged.add(code + "AA");
    // Signed with another secret.
    forged.add(
        new CheckInCodes(new CheckInProperties("another-secret"))
            .issueFamily(w.eventId, first, GUARDIAN)
            .orElseThrow());
    // Another event's family with the same Kakao account.
    World elsewhere = world();
    UUID there = elsewhere.participant("김첫째", "010-5600-0001", GUARDIAN);
    forged.add(
        json.readTree(ok(get(FAMILY_PATH).cookie(elsewhere.session(there))))
            .get("code")
            .asString());
    int n = 0;
    for (String value : forged) {
      problem(w.send("/check-ins/batch", qr(value), "x-" + n++), 404, "RESOURCE_NOT_FOUND");
      problem(w.send("/departures/batch", qr(value), "x-" + n++), 404, "RESOURCE_NOT_FOUND");
    }
    assertThat(checkedIn(w)).isEmpty();

    // A person value still works in the batch route, for that person only.
    JsonNode one = json.readTree(ok(w.send("/check-ins/batch", qr(personCode), "p-1")));
    assertThat(participantIds(one.get("items"))).containsExactly(stranger.toString());

    // The anchor's Kakao link moves to the stranger's account, then is cleared (a birth date set):
    // the value shown before no longer verifies, so it never reaches the other account.
    jdbc.update("UPDATE participants SET kakao_user_id = 'stranger-zq2' WHERE id = ?", first);
    problem(w.send("/check-ins/batch", qr(code), "y-1"), 404, "RESOURCE_NOT_FOUND");
    jdbc.update("UPDATE participants SET kakao_user_id = NULL WHERE id = ?", first);
    problem(w.send("/check-ins/batch", qr(code), "y-2"), 404, "RESOURCE_NOT_FOUND");
    assertThat(checkedIn(w)).containsExactly(stranger);
  }

  @Test
  void theDeskSelectionFollowsTheOnePersonRules() throws Exception {
    World w = world();
    UUID a = w.participant("가람", "010-5700-0001", null);
    UUID b = w.participant("나래", "010-5700-0002", null);
    UUID cancelled = w.participant("다솜", "010-5700-0003", null);
    UUID untouched = w.participant("라온", "010-5700-0004", null);
    jdbc.update("UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", cancelled);

    // Body and key checks first.
    problem(
            w.send("/check-ins/batch", "{\"mode\":\"MANUAL\",\"participantIds\":[]}", "v-1"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(
            w.send(
                "/check-ins/batch",
                "{\"mode\":\"MANUAL\",\"participantIds\":\"" + a + "\"}",
                "v-2"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    problem(w.send("/check-ins/batch", manual("nope"), "v-3"), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("participantIds"));
    List<String> many = new ArrayList<>();
    for (int i = 0; i <= CheckInService.BATCH_MAX; i++) {
      many.add(UUID.randomUUID().toString());
    }
    problem(
        w.send("/check-ins/batch", manual(many.toArray(String[]::new)), "v-4"),
        400,
        "VALIDATION_FAILED");
    problem(w.send("/check-ins/batch", "{\"mode\":\"OTHER\"}", "v-5"), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("mode"));
    problem(
            write(post(base(w) + "/check-ins/batch"), w.owner, manual(a.toString())),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("Idempotency-Key"));
    problem(
            w.send(
                "/departures/batch",
                withPickup(manual(a.toString()), "\"" + "가".repeat(51) + "\""),
                "v-6"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("pickedUpBy"));
    // Someone not in the event: nothing is written for anyone.
    problem(
        w.send(
            "/check-ins/batch", manual(untouched.toString(), UUID.randomUUID().toString()), "v-7"),
        404,
        "RESOURCE_NOT_FOUND");
    assertThat(checkedIn(w)).isEmpty();

    // A repeat counts once; a cancelled applicant is a result, not an error.
    JsonNode batch =
        json.readTree(
            ok(
                w.send(
                    "/check-ins/batch",
                    manual(a.toString(), b.toString(), cancelled.toString(), a.toString()),
                    "m-1")));
    JsonNode items = batch.get("items");
    assertThat(participantIds(items))
        .containsExactly(a.toString(), b.toString(), cancelled.toString());
    assertThat(results(items))
        .containsExactly("CHECKED_IN", "CHECKED_IN", "APPLICATION_NOT_SUBMITTED");
    assertThat(items.get(0).get("checkIn").get("method").asString()).isEqualTo("MANUAL");
    assertThat(items.get(2).get("checkIn").isNull()).isTrue();
    assertThat(checkedIn(w)).containsExactlyInAnyOrder(a, b);

    // The same permission as one check-in: STAFF may, a revoked STAFF or a stranger may not.
    UUID staff = w.operator("Staff", "STAFF");
    JsonNode byStaff =
        json.readTree(
            ok(
                write(
                        post(base(w) + "/departures/batch"),
                        login(staff),
                        manual(a.toString(), b.toString(), untouched.toString()))
                    .header("Idempotency-Key", "s-1")));
    assertThat(results(byStaff.get("items")))
        .containsExactly("DEPARTED", "DEPARTED", "NOT_CHECKED_IN");
    assertThat(byStaff.get("items").get(0).get("departure").get("method").asString())
        .isEqualTo("MANUAL");
    UUID revoked = w.operator("Revoked", "STAFF");
    w.revoke(revoked, "CHECKIN_WRITE");
    Cookie revokedCookie = login(revoked);
    for (String path : List.of("/check-ins/batch", "/departures/batch")) {
      problem(
          write(post(base(w) + path), revokedCookie, manual(untouched.toString()))
              .header("Idempotency-Key", "r-" + path),
          403,
          "FORBIDDEN");
    }
    UUID outsider = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", outsider, "남");
    mvc.perform(
            write(post(base(w) + "/check-ins/batch"), login(outsider), manual(untouched.toString()))
                .header("Idempotency-Key", "o-1"))
        .andExpect(status().is4xxClientError());
    assertThat(checkedIn(w)).containsExactlyInAnyOrder(a, b);

    // The event state, as one check-in: ended and archived events take nothing.
    lifecycle(w, "ENDED");
    problem(w.send("/check-ins/batch", manual(untouched.toString()), "e-1"), 409, "EVENT_ENDED");
    lifecycle(w, "ARCHIVED");
    problem(w.send("/check-ins/batch", manual(untouched.toString()), "e-2"), 409, "EVENT_ARCHIVED");
    problem(w.send("/departures/batch", manual(a.toString()), "e-3"), 409, "EVENT_ARCHIVED");
    lifecycle(w, "DRAFT");
    problem(
        w.send("/check-ins/batch", manual(untouched.toString()), "e-4"),
        409,
        "INVALID_STATE_TRANSITION");
    assertThat(checkedIn(w)).containsExactlyInAnyOrder(a, b);
  }

  // --- helpers

  private ResultActions problem(MockHttpServletRequestBuilder request, int code, String error)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(code))
        .andExpect(jsonPath("$.code").value(error));
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static List<String> ids(JsonNode members) {
    List<String> out = new ArrayList<>();
    members.forEach(member -> out.add(member.get("participantId").asString()));
    return out;
  }

  private static List<String> participantIds(JsonNode items) {
    List<String> out = new ArrayList<>();
    items.forEach(item -> out.add(item.get("participant").get("participantId").asString()));
    return out;
  }

  private static List<String> results(JsonNode items) {
    List<String> out = new ArrayList<>();
    items.forEach(item -> out.add(item.get("result").asString()));
    return out;
  }

  private static String qr(String code) {
    return "{\"mode\":\"QR\",\"code\":\"" + code + "\"}";
  }

  private static String manual(String... ids) {
    return "{\"mode\":\"MANUAL\",\"participantIds\":[\"" + String.join("\",\"", ids) + "\"]}";
  }

  private static String withPickup(String body, String valueJson) {
    return body.substring(0, body.length() - 1) + ",\"pickedUpBy\":" + valueJson + "}";
  }

  private List<UUID> checkedIn(World w) {
    return jdbc.queryForList(
        "SELECT participant_id FROM checkins WHERE event_id = ? AND status = 'CHECKED_IN'",
        UUID.class,
        w.eventId);
  }

  private int logs(World w, String table) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE event_id = ?", Integer.class, w.eventId);
  }

  private int audits(World w) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ?", Integer.class, w.eventId);
  }

  private void lifecycle(World w, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, w.eventId);
  }

  private static String base(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie operator, String body) {
    return request
        .cookie(operator, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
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

  /** A space with an ACTIVE event on its first day, created by its owner. */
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
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"성경학교\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", eventId);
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
    return new World(spaceId, eventId, formId, owner, ownerId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;
    final UUID ownerId;

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner, UUID ownerId) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
      this.ownerId = ownerId;
    }

    /** A participant with one SUBMITTED application, linked to {@code kakao} when given. */
    UUID participant(String name, String phone, String kakao) {
      UUID id = UUID.randomUUID();
      String digits = phone.replaceAll("[^0-9]", "");
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, name_key, phone, phone_hash, phone_last4, kakao_user_id,
            created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, clock_timestamp(), clock_timestamp())
          """,
          id,
          spaceId,
          eventId,
          name,
          name,
          phone,
          "h".repeat(64),
          digits.substring(digits.length() - 4),
          kakao);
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
      return id;
    }

    Cookie session(UUID participantId) {
      return ParticipantSessions.open(jdbc, spaceId, eventId, participantId);
    }

    /** An owner's write to an operator route of this event with this key. */
    MockHttpServletRequestBuilder send(String path, String body, String key) {
      return write(post(base(this) + path), owner, body).header("Idempotency-Key", key);
    }

    UUID operator(String name, String role) {
      UUID id = UUID.randomUUID();
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, id);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    void revoke(UUID userId, String permission) {
      jdbc.update(
          """
          INSERT INTO event_user_permissions (
            space_id, event_id, user_id, permission, effect, granted_by, granted_at)
          VALUES (?, ?, ?, ?, 'REVOKE', ?, now())
          """,
          spaceId,
          eventId,
          userId,
          permission,
          ownerId);
    }
  }
}
