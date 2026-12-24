package app.scene.event.expense;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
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
 * 지출 (#1422, DEC-159). Each test names the 시험 조건 of api.md "지출" it covers. The event runs
 * 2027-02-25 to 02-27. The model is a fake; no test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, ExpenseHttpIT.Fake.class})
class ExpenseHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /** A JPEG as far as the first bytes go. */
  private static final byte[] JPEG = {
    (byte) 0xff, (byte) 0xd8, (byte) 0xff, (byte) 0xe0, 0, 16, 'J', 'F', 'I', 'F', 0, 1, 2, 3
  };

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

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
    model.calls = 0;
    model.answer =
        r -> new ReceiptModel.Reply("2027-02-26", "이마트 원주점", "284,300", "간식", true, 1500, 80);
  }

  /**
   * 시험 조건 1: a photo is stored and read; the same clientId again returns the same row and asks the
   * model nothing; the photo comes back as sent.
   */
  @Test
  void photoIsStoredAndRead() throws Exception {
    World w = world();
    String clientId = UUID.randomUUID().toString();
    JsonNode item = json.readTree(ok(write(post(path(w)), w.owner, photoBody(clientId))));
    assertThat(item.get("store").asString()).isEqualTo("이마트 원주점");
    assertThat(item.get("amount").asInt()).isEqualTo(284300);
    assertThat(item.get("spentOn").asString()).isEqualTo("2027-02-26");
    assertThat(item.get("category").asString()).isEqualTo("간식");
    assertThat(item.get("needsCheck").asBoolean()).isFalse();
    assertThat(item.get("hasPhoto").asBoolean()).isTrue();
    assertThat(item.get("payer").isNull()).isTrue();
    assertThat(model.calls).isEqualTo(1);
    assertThat(model.lastDays).containsExactly("2027-02-25", "2027-02-27");

    JsonNode again = json.readTree(ok(write(post(path(w)), w.owner, photoBody(clientId))));
    assertThat(again.get("id").asString()).isEqualTo(item.get("id").asString());
    assertThat(model.calls).isEqualTo(1);
    assertThat(board(w, w.owner).get("items")).hasSize(1);

    byte[] photo =
        mvc.perform(get(path(w) + "/" + item.get("id").asString() + "/photo").cookie(w.owner))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/jpeg"))
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
    assertThat(photo).isEqualTo(JPEG);
    assertThat(auditCount(w, "EXPENSE_ADDED")).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT detail::text FROM audit_logs WHERE event_id = ? AND action ="
                    + " 'EXPENSE_ADDED'",
                String.class,
                w.eventId))
        .doesNotContain("이마트")
        .doesNotContain("284300");
  }

  /**
   * 시험 조건 2: an unsure read, a failure and the daily limit all keep the row, to fill by hand
   * ({@code needsCheck}); the upload never fails for the model.
   */
  @Test
  void modelTroubleKeepsTheRow() throws Exception {
    World w = world();
    model.answer = r -> new ReceiptModel.Reply("", "흐린 가게", "abc", "모름", false, 10, 10);
    JsonNode unsure = json.readTree(ok(write(post(path(w)), w.owner, photoBody(uuid()))));
    assertThat(unsure.get("needsCheck").asBoolean()).isTrue();
    assertThat(unsure.get("amount").isNull()).isTrue();
    assertThat(unsure.get("category").asString()).isEqualTo("기타");
    assertThat(unsure.get("spentOn").isNull()).isFalse();

    model.answer =
        r -> {
          throw new IllegalStateException("boom");
        };
    JsonNode failed = json.readTree(ok(write(post(path(w)), w.owner, photoBody(uuid()))));
    assertThat(failed.get("needsCheck").asBoolean()).isTrue();
    assertThat(failed.get("store").isNull()).isTrue();

    // The limit is 3 a day: the fourth photo is stored and not read.
    ok(write(post(path(w)), w.owner, photoBody(uuid())));
    int before = model.calls;
    JsonNode skipped = json.readTree(ok(write(post(path(w)), w.owner, photoBody(uuid()))));
    assertThat(model.calls).isEqualTo(before);
    assertThat(skipped.get("needsCheck").asBoolean()).isTrue();
    assertThat(skipped.get("hasPhoto").asBoolean()).isTrue();
    assertThat(board(w, w.owner).get("items")).hasSize(4);
  }

  /** 시험 조건 3: typed in, changed with a version, paid back, deleted with its photo. */
  @Test
  void typedChangedAndDeleted() throws Exception {
    World w = world();
    JsonNode typed =
        json.readTree(
            ok(
                write(
                    post(path(w)),
                    w.owner,
                    "{\"clientId\":\""
                        + uuid()
                        + "\",\"spentOn\":\"2027-02-25\",\"store\":\"한솔관광버스\","
                        + "\"amount\":650000,\"category\":\"교통\"}")));
    assertThat(typed.get("needsCheck").asBoolean()).isFalse();
    assertThat(typed.get("hasPhoto").asBoolean()).isFalse();
    assertThat(model.calls).isZero();

    JsonNode photo = json.readTree(ok(write(post(path(w)), w.owner, photoBody(uuid()))));
    String id = photo.get("id").asString();
    JsonNode changed =
        json.readTree(
            ok(
                write(
                    patch(path(w) + "/" + id),
                    w.owner,
                    "{\"amount\":284000,\"payer\":\"김하은\",\"expectedVersion\":1}")));
    assertThat(changed.get("amount").asInt()).isEqualTo(284000);
    assertThat(changed.get("payer").asString()).isEqualTo("김하은");
    assertThat(changed.get("repaid").asBoolean()).isFalse();
    assertThat(changed.get("store").asString()).isEqualTo("이마트 원주점");
    assertThat(changed.get("version").asInt()).isEqualTo(2);
    problem(
            write(patch(path(w) + "/" + id), w.owner, "{\"repaid\":true,\"expectedVersion\":1}"),
            409,
            "CONCURRENT_MODIFICATION")
        .andExpect(jsonPath("$.version").value(2));
    JsonNode repaid =
        json.readTree(
            ok(
                write(
                    patch(path(w) + "/" + id),
                    w.owner,
                    "{\"repaid\":true,\"expectedVersion\":2}")));
    assertThat(repaid.get("repaid").asBoolean()).isTrue();
    problem(
            write(patch(path(w) + "/" + id), w.owner, "{\"amount\":-5,\"expectedVersion\":3}"),
            400,
            "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("amount"));

    mvc.perform(write(delete(path(w) + "/" + id), w.owner, null)).andExpect(status().isNoContent());
    assertThat(count("SELECT count(*) FROM event_expense_photos WHERE event_id = ?", w.eventId))
        .isZero();
    problem(get(path(w) + "/" + id + "/photo").cookie(w.owner), 404, "RESOURCE_NOT_FOUND");
    assertThat(board(w, w.owner).get("items")).hasSize(1);
  }

  /** 시험 조건 4: FINANCE_READ and FINANCE_WRITE, like 회비; ARCHIVED takes no write. */
  @Test
  void onlyMoneyKeysOpenIt() throws Exception {
    World w = world();
    UUID staffId = w.operator("Staff", "STAFF");
    Cookie staff = login(staffId);
    problem(get(path(w)).cookie(staff), 403, "FORBIDDEN");
    problem(write(post(path(w)), staff, photoBody(uuid())), 403, "FORBIDDEN");
    grant(w, staffId, "FINANCE_READ", "GRANT");
    grant(w, staffId, "FINANCE_WRITE", "GRANT");
    ok(write(post(path(w)), staff, photoBody(uuid())));

    UUID managerId = w.operator("Manager", "MANAGER");
    Cookie manager = login(managerId);
    board(w, manager);
    grant(w, managerId, "FINANCE_READ", "REVOKE");
    problem(get(path(w)).cookie(manager), 403, "FORBIDDEN");

    lifecycle(w.eventId, "ARCHIVED");
    problem(write(post(path(w)), w.owner, photoBody(uuid())), 409, "EVENT_ARCHIVED");
    board(w, w.owner);
  }

  /** 시험 조건 5: budget and incomes, 회비 income, and the two files. */
  @Test
  void settlementSumsAndFiles() throws Exception {
    World w = world();
    JsonNode empty = board(w, w.owner);
    assertThat(empty.get("settings").toString())
        .isEqualTo("{\"budget\":null,\"incomes\":[],\"version\":0}");
    assertThat(empty.get("fee").get("received").asLong()).isZero();
    assertThat(empty.get("aiAvailable").asBoolean()).isTrue();
    assertThat(empty.get("categories").get(0).asString()).isEqualTo("식비");

    JsonNode saved =
        json.readTree(
            ok(
                write(
                    put(path(w) + "/settings"),
                    w.owner,
                    "{\"budget\":3000000,\"incomes\":[{\"label\":\"교회 지원\","
                        + "\"amount\":1000000}],\"expectedVersion\":0}")));
    assertThat(saved.get("version").asInt()).isEqualTo(1);
    assertThat(saved.get("incomes").get(0).get("label").asString()).isEqualTo("교회 지원");
    problem(
        write(put(path(w) + "/settings"), w.owner, "{\"budget\":1,\"expectedVersion\":0}"),
        409,
        "CONCURRENT_MODIFICATION");
    problem(
        write(
            put(path(w) + "/settings"),
            w.owner,
            "{\"incomes\":[{\"label\":\"\",\"amount\":1}],\"expectedVersion\":1}"),
        400,
        "VALIDATION_FAILED");

    w.paidParticipant("가", 60000);
    w.paidParticipant("나", 60000);
    JsonNode fee = board(w, w.owner).get("fee");
    assertThat(fee.get("paidCount").asInt()).isEqualTo(2);
    assertThat(fee.get("received").asLong()).isEqualTo(120000);

    ok(write(post(path(w)), w.owner, photoBody(uuid())));
    byte[] sheet = bytes(get(path(w) + "/export").cookie(w.owner));
    assertThat(sheet).startsWith((byte) 'P', (byte) 'K');
    byte[] zip = bytes(get(path(w) + "/photos").cookie(w.owner));
    assertThat(new String(zip, java.nio.charset.StandardCharsets.UTF_8))
        .contains("2027-02-26_284300원");
  }

  /** The migration: 'expenses' is a feature key, off for an event until turned on. */
  @Test
  void featureKeyIsAllowed() throws Exception {
    World w = world();
    ok(write(put("/api/v1/operator/events/" + w.eventId + "/features/expenses"), w.owner, null));
    List<String> keys = new ArrayList<>();
    json.readTree(ok(get("/api/v1/operator/events/" + w.eventId + "/features").cookie(w.owner)))
        .get("features")
        .forEach(item -> keys.add(item.asString()));
    assertThat(keys).contains("expenses");
  }

  // ---- helpers ----

  private static String uuid() {
    return UUID.randomUUID().toString();
  }

  private static String photoBody(String clientId) {
    return "{\"clientId\":\""
        + clientId
        + "\",\"image\":{\"mediaType\":\"image/jpeg\",\"data\":\""
        + Base64.getEncoder().encodeToString(JPEG)
        + "\"}}";
  }

  private JsonNode board(World w, Cookie session) throws Exception {
    return json.readTree(ok(get(path(w)).cookie(session)));
  }

  private byte[] bytes(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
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

  private static String path(World w) {
    return "/api/v1/operator/events/" + w.eventId + "/expenses";
  }

  /** A space with an ACTIVE 3-day event created by its owner, and its form. */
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
        "UPDATE events SET start_date = DATE '2027-02-25', end_date = DATE '2027-02-27' WHERE id ="
            + " ?",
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

    /** A participant with a SUBMITTED application whose 회비 is confirmed at {@code amount}. */
    void paidParticipant(String name, int amount) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
          VALUES (?, ?, ?, ?, '010-0000-0000', ?, '0000', now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          "h".repeat(64));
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
      jdbc.update(
          """
          INSERT INTO event_fee_payments (
            space_id, event_id, participant_id, paid, custom_amount, paid_at, confirmed_by,
            version, updated_by, updated_at)
          VALUES (?, ?, ?, true, ?, now(), ?, 1, ?, now())
          """,
          spaceId,
          eventId,
          id,
          amount,
          ownerId,
          ownerId);
    }
  }

  static final class FakeModel implements ReceiptModel {
    volatile Function<Request, Reply> answer;
    volatile int calls;
    volatile List<String> lastDays = List.of();

    @Override
    public Reply read(Request request) throws Failure {
      calls++;
      lastDays = request.days();
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeReceiptModel() {
      return new FakeModel();
    }
  }
}
