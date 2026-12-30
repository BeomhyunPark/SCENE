package app.scene.space.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.common.web.RequestIdFilter;
import app.scene.space.terms.TermsAgreements;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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

/** DEC-097 (#584): someone who owns no organization makes one and becomes its first OWNER. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class SpaceCreateHttpIT {

  private static final String SPACES = "/api/v1/operator/spaces";
  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String BODY =
      """
      {"name":" 새빛교회 ","region":"서울 강남구","contactPhone":"02 123 4567",\
      "leaderName":"김목사","authorityConfirmed":true,"termsAgreed":true}\
      """;
  private static final String PROFILE =
      """
      {"name":"새빛교회","region":"서울 서초구","contactPhone":"010-0000-0000","leaderName":"이목사"}\
      """;

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired SpaceProfileService service;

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
  void creatorWithoutOrganizationBecomesOwnerAndSeesTheSpace() throws Exception {
    UUID userId = user("Creator");
    Cookie session = login(userId, "creator@example.com");

    String created =
        write(post(SPACES), session, BODY, "req-create")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("새빛교회"))
            .andExpect(jsonPath("$.role").value("OWNER"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode body = json.readTree(created);
    assertThat(body.propertyNames()).containsExactly("spaceId", "name", "role");
    UUID spaceId = UUID.fromString(body.get("spaceId").asString());

    assertThat(
            jdbc.queryForList(
                "SELECT name, region, contact_phone, leader_name FROM spaces WHERE id = ?",
                spaceId))
        .singleElement()
        .satisfies(
            row -> {
              assertThat(row.get("name")).isEqualTo("새빛교회");
              assertThat(row.get("region")).isEqualTo("서울 강남구");
              assertThat(row.get("contact_phone")).isEqualTo("02-123-4567");
              assertThat(row.get("leader_name")).isEqualTo("김목사");
            });
    assertThat(
            jdbc.queryForObject(
                "SELECT role || ':' || status FROM members WHERE space_id = ? AND user_id = ?",
                String.class,
                spaceId,
                userId))
        .isEqualTo("OWNER:ACTIVE");
    assertThat(
            jdbc.queryForObject(
                "SELECT action || ' ' || detail::text FROM audit_logs WHERE space_id = ?",
                String.class,
                spaceId))
        .isEqualTo(
            "SPACE_CREATED {\"termsVersion\": \""
                + TermsAgreements.CURRENT
                + "\", \"authorityConfirmed\": true}");
    assertThat(
            jdbc.queryForObject(
                "SELECT user_id::text || ' ' || version FROM terms_agreements WHERE space_id = ?",
                String.class,
                spaceId))
        .isEqualTo(userId + " " + TermsAgreements.CURRENT);

    mvc.perform(get(SPACES).cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].spaceId").value(spaceId.toString()))
        .andExpect(jsonPath("$.items[0].role").value("OWNER"))
        .andExpect(jsonPath("$.items[0].termsAgreed").value(true));
    // The new OWNER may create an event right away (DEC-077).
    write(post(SPACES + "/" + spaceId + "/events"), session, "{\"name\":\"첫 수련회\"}", "req-ev")
        .andExpect(status().isCreated());
  }

  @Test
  void aMemberOrAdminElsewhereCreatesOneOfTheirOwn() throws Exception {
    for (String role : List.of("MEMBER", "ADMIN")) {
      UUID userId = user(role);
      UUID existing = space("Existing " + role);
      member(existing, userId, role);
      Cookie session = login(userId, role.toLowerCase(Locale.ROOT) + "@example.com");

      write(post(SPACES), session, BODY, "req-own").andExpect(status().isCreated());
      assertThat(countOwnedBy(userId)).isEqualTo(1);
      // The membership they already had stays as it was.
      assertThat(
              jdbc.queryForObject(
                  "SELECT role || ':' || status FROM members WHERE space_id = ? AND user_id = ?",
                  String.class,
                  existing,
                  userId))
          .isEqualTo(role + ":ACTIVE");
      problem(write(post(SPACES), session, BODY, "req-own-2"), 409, "CONFLICT");
    }
  }

  @Test
  void anActiveOwnerCannotCreateAnother() throws Exception {
    UUID userId = user("Existing owner");
    member(space("Existing"), userId, "OWNER");
    Cookie session = login(userId, "existing-owner@example.com");

    problem(write(post(SPACES), session, BODY, "req-owner"), 409, "CONFLICT");
    // Ownership is judged before the body.
    problem(write(post(SPACES), session, "{}", "req-owner-empty"), 409, "CONFLICT");
    assertThat(countOwnedBy(userId)).isEqualTo(1);
  }

  @Test
  void someoneWhoLeftMayCreate() throws Exception {
    UUID userId = user("Left");
    UUID old = space("Old");
    member(old, userId, "OWNER");
    jdbc.update("UPDATE members SET status = 'LEFT' WHERE space_id = ?", old);
    Cookie session = login(userId, "left@example.com");

    write(post(SPACES), session, BODY, "req-left").andExpect(status().isCreated());
  }

  @Test
  void needsSessionAndVerifiedEmail() throws Exception {
    mvc.perform(
            post(SPACES)
                .cookie(new Cookie(CSRF_COOKIE, CSRF))
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content(BODY))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("AUTHENTICATION_REQUIRED"));

    UUID userId = user("No email");
    problem(write(post(SPACES), login(userId, null), BODY, "req-email"), 403, "EMAIL_NOT_VERIFIED");
    assertThat(countOwnedBy(userId)).isZero();
  }

  @Test
  void validatesEachField() throws Exception {
    Cookie session = login(user("Validator"), "validator@example.com");

    String[][] cases = {
      {"[]", "name"},
      {
        "{\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\",\"authorityConfirmed\":true}",
        "name"
      },
      {
        "{\"name\":\"  \",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true}",
        "name"
      },
      {
        "{\"name\":\""
            + "가".repeat(201)
            + "\",\"region\":\"r\",\"contactPhone\":\"0212345678\","
            + "\"leaderName\":\"l\",\"authorityConfirmed\":true}",
        "name"
      },
      {
        "{\"name\":\"n\",\"region\":1,\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true}",
        "region"
      },
      {
        "{\"name\":\"n\",\"region\":\""
            + "가".repeat(101)
            + "\",\"contactPhone\":\"0212345678\","
            + "\"leaderName\":\"l\",\"authorityConfirmed\":true}",
        "region"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"leaderName\":\"l\",\"authorityConfirmed\":true}",
        "contactPhone"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\""
            + "1".repeat(51)
            + "\","
            + "\"leaderName\":\"l\",\"authorityConfirmed\":true}",
        "contactPhone"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":null,"
            + "\"authorityConfirmed\":true}",
        "leaderName"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\"}",
        "authorityConfirmed"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":false}",
        "authorityConfirmed"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":\"true\"}",
        "authorityConfirmed"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true,\"role\":\"ADMIN\"}",
        "role"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true}",
        "termsAgreed"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"0212345678\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true,\"termsAgreed\":false}",
        "termsAgreed"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"1234\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true}",
        "contactPhone"
      },
      {
        "{\"name\":\"n\",\"region\":\"r\",\"contactPhone\":\"(02)123-4567\",\"leaderName\":\"l\","
            + "\"authorityConfirmed\":true}",
        "contactPhone"
      },
    };
    for (String[] item : cases) {
      String problem =
          problem(write(post(SPACES), session, item[0], "req-v"), 400, "VALIDATION_FAILED");
      assertThat(json.readTree(problem).get("errors").get(0).get("field").asString())
          .as(item[0])
          .isEqualTo(item[1]);
    }
    assertThat(jdbc.queryForObject("SELECT count(*) FROM spaces WHERE name = 'n'", Long.class))
        .isZero();
  }

  @Test
  void concurrentCreatesBySameUserMakeOneSpace() throws Exception {
    UUID userId = user("Twice");
    JsonNode body = json.readTree(BODY);
    int attempts = 4;
    ExecutorService pool = Executors.newFixedThreadPool(attempts);
    CountDownLatch start = new CountDownLatch(1);
    List<Future<String>> results = new ArrayList<>();
    try {
      for (int i = 0; i < attempts; i++) {
        Callable<String> call =
            () -> {
              start.await();
              try {
                service.create(userId, "twice@example.com", body);
                return "CREATED";
              } catch (SceneException exception) {
                return exception.code().name();
              }
            };
        results.add(pool.submit(call));
      }
      start.countDown();
      List<String> outcomes = new ArrayList<>();
      for (Future<String> result : results) {
        outcomes.add(result.get(30, TimeUnit.SECONDS));
      }
      assertThat(outcomes).containsOnlyOnce("CREATED");
      assertThat(outcomes.stream().filter(o -> o.equals(ErrorCode.CONFLICT.name())).count())
          .isEqualTo(attempts - 1);
    } finally {
      pool.shutdownNow();
    }
    assertThat(countOwnedBy(userId)).isEqualTo(1);
  }

  @Test
  void ownerReadsAndReplacesTheProfile() throws Exception {
    UUID owner = user("Owner");
    Cookie session = login(owner, "owner@example.com");
    UUID spaceId =
        UUID.fromString(
            json.readTree(
                    write(post(SPACES), session, BODY, "req-c")
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("spaceId")
                .asString());
    String path = SPACES + "/" + spaceId + "/profile";

    JsonNode read =
        json.readTree(
            mvc.perform(get(path).cookie(session))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(read.propertyNames())
        .containsExactly("spaceId", "name", "region", "contactPhone", "leaderName");
    assertThat(read.get("region").asString()).isEqualTo("서울 강남구");

    write(put(path), session, PROFILE, "req-put")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.region").value("서울 서초구"))
        .andExpect(jsonPath("$.contactPhone").value("010-0000-0000"))
        .andExpect(jsonPath("$.leaderName").value("이목사"));
    // The name is the same everywhere: the space list reads the same column.
    mvc.perform(get(SPACES).cookie(session)).andExpect(jsonPath("$.items[0].name").value("새빛교회"));
    write(put(path), session, PROFILE, "req-put-again").andExpect(status().isOk());
    assertThat(
            jdbc.queryForList(
                "SELECT detail::text FROM audit_logs WHERE space_id = ? AND action = ?",
                String.class,
                spaceId,
                "SPACE_PROFILE_UPDATED"))
        .containsExactly("{\"fields\": [\"region\", \"contactPhone\", \"leaderName\"]}");

    String problem =
        problem(
            write(put(path), session, "{\"name\":\"x\",\"region\":\"r\"}", "req-bad"),
            400,
            "VALIDATION_FAILED");
    assertThat(json.readTree(problem).get("errors").get(0).get("field").asString())
        .isEqualTo("contactPhone");
    problem(
        write(put(path), session, PROFILE.replace("}", ",\"authorityConfirmed\":true}"), "req-k"),
        400,
        "VALIDATION_FAILED");
  }

  @Test
  void bootstrapSpaceProfileStartsEmptyAndOwnerFillsIt() throws Exception {
    UUID owner = user("Bootstrap owner");
    UUID spaceId = space("Bootstrap");
    member(spaceId, owner, "OWNER");
    Cookie session = login(owner, null);
    String path = SPACES + "/" + spaceId + "/profile";

    mvc.perform(get(path).cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Bootstrap"))
        .andExpect(jsonPath("$.region").isEmpty())
        .andExpect(jsonPath("$.contactPhone").isEmpty())
        .andExpect(jsonPath("$.leaderName").isEmpty());
    write(put(path), session, PROFILE, "req-fill").andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT name FROM spaces WHERE id = ?", String.class, spaceId))
        .isEqualTo("새빛교회");
  }

  @Test
  void onlyAnActiveOwnerReachesTheProfile() throws Exception {
    UUID spaceId = space("Guarded");
    UUID admin = user("Admin");
    UUID memberId = user("Member");
    UUID left = user("Left");
    member(spaceId, admin, "ADMIN");
    member(spaceId, memberId, "MEMBER");
    member(spaceId, left, "OWNER");
    jdbc.update("UPDATE members SET status = 'LEFT' WHERE user_id = ?", left);
    String path = SPACES + "/" + spaceId + "/profile";

    for (UUID role : List.of(admin, memberId)) {
      Cookie session = login(role, null);
      problem(mvc.perform(get(path).cookie(session)), 403, "FORBIDDEN");
      problem(write(put(path), session, "{}", "req-f"), 403, "FORBIDDEN");
    }
    Cookie leftSession = login(left, null);
    problem(mvc.perform(get(path).cookie(leftSession)), 403, "NOT_A_MEMBER");
    problem(write(put(path), leftSession, PROFILE, "req-l"), 403, "NOT_A_MEMBER");
    Cookie stranger = login(user("Stranger"), null);
    problem(mvc.perform(get(path).cookie(stranger)), 404, "RESOURCE_NOT_FOUND");
    problem(write(put(path), stranger, PROFILE, "req-s"), 404, "RESOURCE_NOT_FOUND");
    assertThat(jdbc.queryForObject("SELECT name FROM spaces WHERE id = ?", String.class, spaceId))
        .isEqualTo("Guarded");
  }

  @Test
  void anOrganizationMadeBeforeTheTermsAgreesOnceAsItsOwner() throws Exception {
    UUID spaceId = space("Before terms");
    UUID owner = user("Owner before terms");
    UUID admin = user("Admin before terms");
    member(spaceId, owner, "OWNER");
    member(spaceId, admin, "ADMIN");
    String path = SPACES + "/" + spaceId + "/terms-agreement";
    String agree = "{\"version\":\"" + TermsAgreements.CURRENT + "\"}";

    Cookie adminSession = login(admin, null);
    mvc.perform(get(SPACES).cookie(adminSession))
        .andExpect(jsonPath("$.items[0].termsAgreed").value(false));
    problem(write(post(path), adminSession, agree, "req-admin"), 403, "FORBIDDEN");

    Cookie session = login(owner, null);
    for (String bad :
        List.of("{}", "{\"version\":\"2000-01-01\"}", agree.replace("}", ",\"x\":1}"))) {
      String problem =
          problem(write(post(path), session, bad, "req-bad"), 400, "VALIDATION_FAILED");
      assertThat(json.readTree(problem).get("errors").get(0).get("field").asString())
          .as(bad)
          .isEqualTo("version");
    }
    write(post(path), session, agree, "req-agree").andExpect(status().isNoContent());
    write(post(path), session, agree, "req-again").andExpect(status().isNoContent());

    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM terms_agreements WHERE space_id = ? AND user_id = ?",
                Integer.class,
                spaceId,
                owner))
        .isEqualTo(1);
    mvc.perform(get(SPACES).cookie(adminSession))
        .andExpect(jsonPath("$.items[0].termsAgreed").value(true));
    assertThat(
            jdbc.queryForList(
                "SELECT detail::text FROM audit_logs WHERE space_id = ? AND action = ?",
                String.class,
                spaceId,
                "TERMS_AGREED"))
        .containsExactly("{\"termsVersion\": \"" + TermsAgreements.CURRENT + "\"}");
  }

  private String problem(ResultActions actions, int status, String code) throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private ResultActions write(
      MockHttpServletRequestBuilder request, Cookie session, String body, String requestId)
      throws Exception {
    return mvc.perform(
        request
            .cookie(session, new Cookie(CSRF_COOKIE, CSRF))
            .header(CSRF_HEADER, CSRF)
            .header("X-Request-Id", requestId)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private Cookie login(UUID userId, String email) throws Exception {
    String content =
        email == null
            ? "{\"userId\":\"" + userId + "\"}"
            : "{\"userId\":\"" + userId + "\",\"email\":\"" + email + "\"}";
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie(CSRF_COOKIE, CSRF))
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(content))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private long countOwnedBy(UUID userId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM members WHERE user_id = ? AND role = 'OWNER'", Long.class, userId);
  }

  private UUID space(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", id, name);
    return id;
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
}
