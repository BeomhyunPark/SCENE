package app.scene.identity.access;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.audit.AuditLogRepository;
import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** 운영자 접속 기록 (#1396): what a sign-in and a sign-out leave, and that nobody can change it. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class AccessLogHttpIT {

  private static final String CSRF = "csrf-token";
  private static final String BROWSER = "Mozilla/5.0 (iPhone) Safari/604.1";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired AccessLog access;
  @Autowired AuditLogRepository audit;

  private MockMvc mvc;
  private UUID user;

  @BeforeEach
  void setUp() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    user = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", user, "김기록");
  }

  @AfterEach
  void clearRequest() {
    RequestContextHolder.resetRequestAttributes();
  }

  @Test
  void signInAndSignOutKeepWhoWhenAndWhere() throws Exception {
    Cookie session = login();
    mvc.perform(
            post("/api/v1/operator/auth/logout")
                .cookie(session, new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .header("User-Agent", BROWSER)
                .with(from("203.0.113.9")))
        .andExpect(status().isNoContent());

    List<Map<String, Object>> rows =
        jdbc.queryForList(
            "SELECT action, ip, user_agent FROM operator_access_logs"
                + " WHERE user_id = ? ORDER BY occurred_at, action",
            user);
    assertThat(rows)
        .containsExactly(
            Map.of("action", "SIGN_IN", "ip", "203.0.113.7", "user_agent", BROWSER),
            Map.of("action", "SIGN_OUT", "ip", "203.0.113.9", "user_agent", BROWSER));
  }

  @Test
  void aLogoutWithoutASessionLeavesNothing() throws Exception {
    long before = count();
    mvc.perform(
            post("/api/v1/operator/auth/logout")
                .cookie(new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF))
        .andExpect(status().isUnauthorized());
    assertThat(count()).isEqualTo(before);
  }

  @Test
  void aRecordCannotBeChangedOrDeletedBeforeItsTwoYears() throws Exception {
    login();
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "UPDATE operator_access_logs SET ip = '10.0.0.1' WHERE user_id = ?", user))
        .hasMessageContaining("cannot be changed");
    assertThatThrownBy(
            () -> jdbc.update("DELETE FROM operator_access_logs WHERE user_id = ?", user))
        .hasMessageContaining("kept two years");
    assertThatThrownBy(() -> jdbc.execute("TRUNCATE operator_access_logs"))
        .hasMessageContaining("cannot be truncated");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM operator_access_logs WHERE user_id = ?", Long.class, user))
        .isEqualTo(1);
  }

  @Test
  void onlyRecordsPastTwoYearsAreDeleted() {
    UUID old = row(Instant.now().minusSeconds(2L * 366 * 86_400));
    UUID young = row(Instant.now().minusSeconds(2L * 364 * 86_400));

    assertThat(access.deleteExpired()).isPositive();

    assertThat(exists(old)).isFalse();
    assertThat(exists(young)).isTrue();
  }

  @Test
  void anAuditRowKeepsTheAddressOfItsRequest() {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setRemoteAddr("198.51.100.4");
    RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    audit.save(null, null, user, "APPLICATIONS_EXPORTED", "{\"count\":3}", Instant.now());
    RequestContextHolder.resetRequestAttributes();
    audit.save(null, null, user, "APPLICATIONS_EXPORTED", "{\"count\":4}", Instant.now());

    assertThat(
            jdbc.queryForList(
                "SELECT ip FROM audit_logs WHERE actor_user_id = ? ORDER BY detail ->> 'count'",
                String.class,
                user))
        .containsExactly("198.51.100.4", null);
  }

  private Cookie login() throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .header("User-Agent", BROWSER)
                    .with(from("203.0.113.7"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + user + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private static org.springframework.test.web.servlet.request.RequestPostProcessor from(String ip) {
    return request -> {
      request.setRemoteAddr(ip);
      return request;
    };
  }

  private UUID row(Instant at) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO operator_access_logs (id, user_id, action, occurred_at)"
            + " VALUES (?, ?, 'SIGN_IN', ?)",
        id,
        user,
        java.sql.Timestamp.from(at));
    return id;
  }

  private boolean exists(UUID id) {
    return jdbc.queryForObject(
            "SELECT count(*) FROM operator_access_logs WHERE id = ?", Long.class, id)
        > 0;
  }

  private long count() {
    return jdbc.queryForObject("SELECT count(*) FROM operator_access_logs", Long.class);
  }
}
