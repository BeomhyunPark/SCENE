package app.scene.event.fee;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.ProtectedSheets;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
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
 * 회비 (#1228, DEC-132). Each test names the 시험 조건 of api.md "회비" it covers. The event runs
 * 2027-01-22 to 01-24 and has the 회비 feature on unless a test turns it off.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class FeeHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String MY_FEE = "/api/v1/participant/fee";
  private static final String HOME = "/api/v1/participant/home";
  private static final String UPDATES = "/api/v1/participant/updates";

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

  /** 시험 조건 1: settings save, validation, version, and the same values storing nothing. */
  @Test
  void settingsAreSavedWithVersion() throws Exception {
    World w = world();
    JsonNode empty = board(w, w.owner);
    assertThat(empty.get("settings").toString())
        .isEqualTo("{\"amount\":null,\"guide\":null,\"dueDate\":null,\"version\":0}");

    JsonNode saved =
        json.readTree(
            ok(
                write(
                    put(feesPath(w) + "/settings"),
                    w.owner,
                    "{\"amount\":150000,\"guide\":\" 국민 123-45 홍길동 \","
                        + "\"dueDate\":\"2027-01-15\",\"expectedVersion\":0}")));
    assertThat(saved.propertyNames()).containsExactly("amount", "guide", "dueDate", "version");
    assertThat(saved.get("amount").asInt()).isEqualTo(150000);
    assertThat(saved.get("guide").asString()).isEqualTo("국민 123-45 홍길동");
    assertThat(saved.get("dueDate").asString()).isEqualTo("2027-01-15");
    assertThat(saved.get("version").asInt()).isEqualTo(1);
    assertThat(auditCount(w, "FEE_SETTINGS_UPDATED")).isEqualTo(1);

    // Same values: nothing stored, no audit.
    ok(
        write(
            put(feesPath(w) + "/settings"),
            w.owner,
            "{\"amount\":150000,\"guide\":\"국민 123-45 홍길동\","
                + "\"dueDate\":\"2027-01-15\",\"expectedVersion\":1}"));
    assertThat(auditCount(w, "FEE_SETTINGS_UPDATED")).isEqualTo(1);

    problem(
            write(
                put(feesPath(w) + "/settings"), w.owner, "{\"amount\":1000,\"expectedVersion\":0}"),
            409,
            "CONCURRENT_MODIFICATION")
        .andExpect(jsonPath("$.version").value(1));
    problem(
            write(put(feesPath(w) + "/settings"), w.owner, "{\"amount\":-1,\"expectedVersion\":1}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("amount"));
    problem(
            write(
                put(feesPath(w) + "/settings"), w.owner, "{\"amount\":1.5,\"expectedVersion\":1}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("amount"));
    problem(
            write(
                put(feesPath(w) + "/settings"),
                w.owner,
                "{\"dueDate\":\"2027-02-30\",\"expectedVersion\":1}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("dueDate"));
    problem(
            write(
                put(feesPath(w) + "/settings"),
                w.owner,
                "{\"guide\":\"" + "가".repeat(301) + "\",\"expectedVersion\":1}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("guide"));

    // A key left out clears it.
    JsonNode cleared =
        json.readTree(
            ok(
                write(
                    put(feesPath(w) + "/settings"),
                    w.owner,
                    "{\"amount\":150000,\"expectedVersion\":1}")));
    assertThat(cleared.get("guide").isNull()).isTrue();
    assertThat(cleared.get("dueDate").isNull()).isTrue();
    assertThat(cleared.get("version").asInt()).isEqualTo(2);
  }

  /**
   * 시험 조건 2, 3: the list holds SUBMITTED people only, 입금 확인 toggles with who and when, a person's
   * own amount and memo, version conflicts, and the audit and history lines.
   */
  @Test
  void peopleAreConfirmedWithAmountAndMemo() throws Exception {
    World w = world();
    saveAmount(w, 100000);
    Person ga = w.participant("가", "010-7300-0001");
    Person na = w.participant("나", "010-7300-0002");
    Person gone = w.participant("다", "010-7300-0003");
    jdbc.update("UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?", gone.id);

    JsonNode board = board(w, w.owner);
    assertThat(names(board.get("people"))).containsExactly("가", "나");
    JsonNode first = board.get("people").get(0);
    assertThat(first.propertyNames())
        .containsExactly(
            "participantId",
            "applicationId",
            "name",
            "cohort",
            "amount",
            "customAmount",
            "paid",
            "paidAt",
            "confirmedByName",
            "memo",
            "version");
    assertThat(first.get("amount").asInt()).isEqualTo(100000);
    assertThat(first.get("paid").asBoolean()).isFalse();
    assertThat(first.get("version").asInt()).isZero();
    assertThat(first.get("applicationId").asString())
        .isEqualTo(w.applications.get(ga.id).toString());

    JsonNode paid =
        json.readTree(
            ok(write(patch(personPath(w, ga)), w.owner, "{\"paid\":true,\"expectedVersion\":0}")));
    assertThat(paid.get("paid").asBoolean()).isTrue();
    assertThat(paid.get("paidAt").isNull()).isFalse();
    assertThat(paid.get("confirmedByName").asString()).isEqualTo("Owner");
    assertThat(paid.get("version").asInt()).isEqualTo(1);
    assertThat(auditCount(w, "FEE_CONFIRMED")).isEqualTo(1);

    // A memo edit keeps who and when.
    JsonNode memo =
        json.readTree(
            ok(
                write(
                    patch(personPath(w, ga)),
                    w.owner,
                    "{\"memo\":\" 형제 할인 \",\"customAmount\":80000,\"expectedVersion\":1}")));
    assertThat(memo.get("memo").asString()).isEqualTo("형제 할인");
    assertThat(memo.get("amount").asInt()).isEqualTo(80000);
    assertThat(memo.get("customAmount").asInt()).isEqualTo(80000);
    assertThat(memo.get("paidAt").asString()).isEqualTo(paid.get("paidAt").asString());
    assertThat(memo.get("confirmedByName").asString()).isEqualTo("Owner");
    assertThat(auditCount(w, "FEE_AMOUNT_CHANGED")).isEqualTo(1);
    String audits =
        String.join(
            "|",
            jdbc.queryForList(
                "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action LIKE 'FEE_%'",
                String.class, w.eventId));
    assertThat(audits).doesNotContain("형제").doesNotContain("80000");

    problem(
            write(patch(personPath(w, ga)), w.owner, "{\"paid\":false,\"expectedVersion\":1}"),
            409,
            "CONCURRENT_MODIFICATION")
        .andExpect(jsonPath("$.version").value(2));
    problem(
            write(patch(personPath(w, ga)), w.owner, "{\"paid\":\"yes\",\"expectedVersion\":2}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("paid"));
    problem(
            write(
                patch(personPath(w, ga)),
                w.owner,
                "{\"memo\":\"" + "가".repeat(101) + "\",\"expectedVersion\":2}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("memo"));
    problem(
        write(patch(personPath(w, gone)), w.owner, "{\"paid\":true,\"expectedVersion\":0}"),
        404,
        "RESOURCE_NOT_FOUND");

    JsonNode undone =
        json.readTree(
            ok(
                write(
                    patch(personPath(w, ga)),
                    w.owner,
                    "{\"paid\":false,\"customAmount\":null,\"expectedVersion\":2}")));
    assertThat(undone.get("paid").asBoolean()).isFalse();
    assertThat(undone.get("paidAt").isNull()).isTrue();
    assertThat(undone.get("confirmedByName").isNull()).isTrue();
    assertThat(undone.get("amount").asInt()).isEqualTo(100000);
    assertThat(undone.get("memo").asString()).isEqualTo("형제 할인");
    assertThat(auditCount(w, "FEE_UNCONFIRMED")).isEqualTo(1);

    // History: 입금 확인 lines for a reader with FINANCE_READ, under 신청.
    JsonNode history =
        json.readTree(ok(get(eventPath(w) + "/history?category=APPLICATION").cookie(w.owner)));
    List<String> kinds = new ArrayList<>();
    history.get("items").forEach(item -> kinds.add(item.get("kind").asString()));
    assertThat(kinds).contains("FEE_CONFIRMED", "FEE_UNCONFIRMED");
    JsonNode line = null;
    for (JsonNode item : history.get("items")) {
      if (item.get("kind").asString().equals("FEE_CONFIRMED")) {
        line = item;
      }
    }
    assertThat(line).isNotNull();
    assertThat(line.get("category").asString()).isEqualTo("APPLICATION");
    assertThat(line.get("participant").get("name").asString()).isEqualTo("가");
    assertThat(line.get("actor").get("name").asString()).isEqualTo("Owner");
    assertThat(na).isNotNull();
  }

  /**
   * 시험 조건 4: FINANCE_READ reads and FINANCE_WRITE writes. STAFF and a space ADMIN without an event
   * role get 403; a MANAGER without FINANCE_READ sees no 입금 확인 lines in the history.
   */
  @Test
  void financeKeysGateEverything() throws Exception {
    World w = world();
    Person ga = w.participant("가", "010-7400-0001");
    UUID staffId = w.operator("Staff", "STAFF");
    Cookie staff = login(staffId);
    UUID managerId = w.operator("Manager", "MANAGER");
    Cookie manager = login(managerId);
    UUID adminId = user("Admin");
    member(w.spaceId, adminId, "ADMIN");
    Cookie admin = login(adminId);

    problem(get(feesPath(w)).cookie(staff), 403, "FORBIDDEN");
    problem(get(feesPath(w)).cookie(admin), 403, "FORBIDDEN");
    problem(
        write(put(feesPath(w) + "/settings"), staff, "{\"amount\":1,\"expectedVersion\":0}"),
        403,
        "FORBIDDEN");
    board(w, manager);
    ok(write(patch(personPath(w, ga)), manager, "{\"paid\":true,\"expectedVersion\":0}"));

    // A personal GRANT of FINANCE_READ lets STAFF read, not write.
    grant(w, staffId, "FINANCE_READ", "GRANT");
    assertThat(board(w, staff).get("people").get(0).get("paid").asBoolean()).isTrue();
    problem(
        write(patch(personPath(w, ga)), staff, "{\"paid\":false,\"expectedVersion\":1}"),
        403,
        "FORBIDDEN");

    // A MANAGER whose FINANCE_READ is revoked: no fee list and no fee lines in the history.
    grant(w, managerId, "FINANCE_READ", "REVOKE");
    problem(get(feesPath(w)).cookie(manager), 403, "FORBIDDEN");
    JsonNode history = json.readTree(ok(get(eventPath(w) + "/history").cookie(manager)));
    history
        .get("items")
        .forEach(item -> assertThat(item.get("kind").asString()).doesNotStartWith("FEE_"));
    JsonNode ownerHistory = json.readTree(ok(get(eventPath(w) + "/history").cookie(w.owner)));
    List<String> kinds = new ArrayList<>();
    ownerHistory.get("items").forEach(item -> kinds.add(item.get("kind").asString()));
    assertThat(kinds).contains("FEE_CONFIRMED");

    // ARCHIVED stops writes; ENDED still takes late payments.
    lifecycle(w.eventId, "ENDED");
    ok(write(patch(personPath(w, ga)), w.owner, "{\"paid\":false,\"expectedVersion\":1}"));
    lifecycle(w.eventId, "ARCHIVED");
    problem(
        write(patch(personPath(w, ga)), w.owner, "{\"paid\":true,\"expectedVersion\":2}"),
        409,
        "EVENT_ARCHIVED");
    board(w, w.owner);
  }

  /**
   * 시험 조건 5: the participant card. Off or no amount is OFF and no {@code features.fees}; on with an
   * amount shows their own amount, the guide and the status, and {@code updates.fee} moves on a
   * confirm.
   */
  @Test
  void participantSeesOwnFee() throws Exception {
    World w = world();
    Person ga = w.participant("가", "010-7500-0001");
    Person na = w.participant("나", "010-7500-0002");

    JsonNode home = read(HOME, ga.session());
    assertThat(home.get("features").has("fees")).isFalse();
    assertThat(home.get("updates").has("fee")).isFalse();
    assertThat(read(MY_FEE, ga.session()).get("status").asString()).isEqualTo("OFF");

    ok(
        write(
            put(feesPath(w) + "/settings"),
            w.owner,
            "{\"amount\":120000,\"guide\":\"국민 123-45 홍길동\",\"expectedVersion\":0}"));
    home = read(HOME, ga.session());
    assertThat(home.get("features").get("fees").asBoolean()).isTrue();
    long before = read(UPDATES, ga.session()).get("fee").asLong();
    JsonNode mine = read(MY_FEE, ga.session());
    assertThat(mine.propertyNames())
        .containsExactly("status", "amount", "guide", "dueDate", "paidAt");
    assertThat(mine.get("status").asString()).isEqualTo("UNPAID");
    assertThat(mine.get("amount").asInt()).isEqualTo(120000);
    assertThat(mine.get("guide").asString()).isEqualTo("국민 123-45 홍길동");

    ok(
        write(
            patch(personPath(w, ga)),
            w.owner,
            "{\"paid\":true,\"customAmount\":60000,\"memo\":\"메모\",\"expectedVersion\":0}"));
    assertThat(read(UPDATES, ga.session()).get("fee").asLong()).isGreaterThan(before);
    long other = read(UPDATES, na.session()).get("fee").asLong();
    mine = read(MY_FEE, ga.session());
    assertThat(mine.get("status").asString()).isEqualTo("PAID");
    assertThat(mine.get("amount").asInt()).isEqualTo(60000);
    assertThat(mine.toString()).doesNotContain("메모");
    assertThat(read(MY_FEE, na.session()).get("status").asString()).isEqualTo("UNPAID");
    assertThat(read(UPDATES, na.session()).get("fee").asLong()).isEqualTo(other);

    // The feature off hides everything from the participant, data kept.
    jdbc.update("DELETE FROM event_features WHERE event_id = ? AND feature = 'fees'", w.eventId);
    assertThat(read(HOME, ga.session()).get("features").has("fees")).isFalse();
    assertThat(read(MY_FEE, ga.session()).get("status").asString()).isEqualTo("OFF");
    assertThat(board(w, w.owner).get("people").get(0).get("paid").asBoolean()).isTrue();
  }

  /** 시험 조건 6: the CSV gets 회비 확인 only while the feature is on and the reader has FINANCE_READ. */
  @Test
  void csvHasFeeColumnWhenOn() throws Exception {
    World w = world();
    Person ga = w.participant("가", "010-7600-0001");
    w.participant("나", "010-7600-0002");
    ok(write(patch(personPath(w, ga)), w.owner, "{\"paid\":true,\"expectedVersion\":0}"));
    String[] lines = csv(w, w.owner).split("\r?\n");
    assertThat(lines[0]).endsWith(",회비 확인");
    assertThat(String.join("\n", lines)).contains(",확인");

    UUID managerId = w.operator("Manager", "MANAGER");
    grant(w, managerId, "FINANCE_READ", "REVOKE");
    assertThat(csv(w, login(managerId)).split("\r?\n")[0]).doesNotContain("회비");

    jdbc.update("DELETE FROM event_features WHERE event_id = ? AND feature = 'fees'", w.eventId);
    assertThat(csv(w, w.owner).split("\r?\n")[0]).doesNotContain("회비");
  }

  /** The migration: an event without the feature has no row, and 'fees' is an allowed key. */
  @Test
  void featureKeyIsAllowedAndOffByDefault() throws Exception {
    World w = world();
    JsonNode features =
        json.readTree(ok(get(eventPath(w) + "/features").cookie(w.owner))).get("features");
    List<String> keys = new ArrayList<>();
    features.forEach(item -> keys.add(item.asString()));
    assertThat(keys).contains("fees");
    jdbc.update("DELETE FROM event_features WHERE event_id = ? AND feature = 'fees'", w.eventId);
    ok(write(put(eventPath(w) + "/features/fees"), w.owner, null));
    keys.clear();
    json.readTree(ok(get(eventPath(w) + "/features").cookie(w.owner)))
        .get("features")
        .forEach(item -> keys.add(item.asString()));
    assertThat(keys).containsExactly("tasks", "fees");
  }

  /** DEC-115: a copy keeps the feature and the 입금 안내; amount and deadline are set again. */
  @Test
  void copyKeepsGuideOnly() throws Exception {
    World w = world();
    ok(
        write(
            put(feesPath(w) + "/settings"),
            w.owner,
            "{\"amount\":90000,\"guide\":\"국민 123\",\"dueDate\":\"2027-01-10\","
                + "\"expectedVersion\":0}"));
    JsonNode copy =
        json.readTree(
            created(
                write(
                    post(eventPath(w) + "/copies"),
                    w.owner,
                    "{\"name\":\"수련회 2\",\"startDate\":\"2028-01-21\","
                        + "\"endDate\":\"2028-01-23\"}")));
    assertThat(copy.get("features").toString()).contains("fees");
    JsonNode settings =
        json.readTree(
                ok(
                    get("/api/v1/operator/events/" + copy.get("eventId").asString() + "/fees")
                        .cookie(w.owner)))
            .get("settings");
    assertThat(settings.get("guide").asString()).isEqualTo("국민 123");
    assertThat(settings.get("amount").isNull()).isTrue();
    assertThat(settings.get("dueDate").isNull()).isTrue();
  }

  // ---- helpers ----

  private JsonNode board(World w, Cookie session) throws Exception {
    return json.readTree(ok(get(feesPath(w)).cookie(session)));
  }

  private void saveAmount(World w, int amount) throws Exception {
    ok(
        write(
            put(feesPath(w) + "/settings"),
            w.owner,
            "{\"amount\":" + amount + ",\"expectedVersion\":0}"));
  }

  private JsonNode read(String path, Cookie session) throws Exception {
    return json.readTree(ok(get(path).cookie(session)));
  }

  private String csv(World w, Cookie session) throws Exception {
    return ProtectedSheets.csv(bytes(w, session));
  }

  private byte[] bytes(World w, Cookie session) throws Exception {
    return mvc.perform(
            write(post(eventPath(w) + "/applications/export"), session, ProtectedSheets.BODY))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsByteArray();
  }

  private void grant(World w, UUID userId, String permission, String effect) {
    jdbc.update(
        """
        INSERT INTO event_user_permissions (
          space_id, event_id, user_id, permission, effect, granted_by, granted_at)
        VALUES (?, ?, ?, ?, ?, ?, now())
        """,
        w.spaceId,
        w.eventId,
        userId,
        permission,
        effect,
        w.ownerId);
  }

  private static List<String> names(JsonNode list) {
    List<String> out = new ArrayList<>();
    list.forEach(item -> out.add(item.get("name").asString()));
    return out;
  }

  private int auditCount(World w, String action) {
    return count(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?", w.eventId, action);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    request.cookie(session, csrf()).header(CSRF_HEADER, CSRF);
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    return request;
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
  }

  private ResultActions problem(MockHttpServletRequestBuilder request, int httpStatus, String code)
      throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code));
  }

  private int count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Integer.class, args);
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

  private void lifecycle(UUID eventId, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }

  private static String eventPath(World w) {
    return "/api/v1/operator/events/" + w.eventId;
  }

  private static String feesPath(World w) {
    return eventPath(w) + "/fees";
  }

  private static String personPath(World w, Person p) {
    return feesPath(w) + "/people/" + p.id;
  }

  private record Person(UUID id, Cookie session) {}

  /** A space with an ACTIVE 3-day event created by its owner, its form, and 회비 on. */
  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = user("Owner");
    member(spaceId, ownerId, "OWNER");
    Cookie owner = login(ownerId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"수련회\"}"));
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    lifecycle(eventId, "ACTIVE");
    jdbc.update(
        "UPDATE events SET start_date = DATE '2027-01-22', end_date = DATE '2027-01-24' WHERE id = ?",
        eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_at)"
            + " VALUES (?, ?, 'fees', now())",
        spaceId,
        eventId);
    return new World(spaceId, eventId, formId, owner, ownerId);
  }

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final Cookie owner;
    final UUID ownerId;
    final java.util.Map<UUID, UUID> applications = new java.util.LinkedHashMap<>();

    World(UUID spaceId, UUID eventId, UUID formId, Cookie owner, UUID ownerId) {
      this.ownerId = ownerId;
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.owner = owner;
    }

    UUID operator(String name, String role) {
      UUID id = user(name);
      member(spaceId, id, "MEMBER");
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    /** A participant with one SUBMITTED application and a session. */
    Person participant(String name, String phone) {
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
      UUID applicationId = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id)
          VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
          """,
          applicationId,
          spaceId,
          eventId,
          formId,
          id);
      applications.put(id, applicationId);
      return new Person(id, ParticipantSessions.open(jdbc, spaceId, eventId, id));
    }
  }
}
