package app.scene.identity.access;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.ProtectedSheets;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Instant;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * 개인정보 처리 기록 (제8조) and the kept audit trail (제5조 ③): what an operator request leaves, and that
 * nobody can change it.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class PersonalDataLogHttpIT {

  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired PersonalDataLog records;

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
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", user, "김처리");
  }

  @Test
  void aRequestKeepsWhoWhenWhereWhatAndWhose() throws Exception {
    Cookie session = login();
    UUID event = UUID.randomUUID();
    UUID application = UUID.randomUUID();
    mvc.perform(
        get("/api/v1/operator/events/" + event + "/applications/" + application)
            .cookie(session)
            .header("User-Agent", "Mozilla/5.0 (Windows)")
            .with(from("203.0.113.20")));

    Map<String, Object> row =
        jdbc.queryForMap(
            "SELECT event_id, action, route, ip, user_agent, subject_ids::text AS subjects,"
                + " subject_count FROM personal_data_logs WHERE actor_user_id = ?",
            user);
    assertThat(row)
        .containsEntry("event_id", event)
        .containsEntry("action", "READ")
        .containsEntry(
            "route", "GET /api/v1/operator/events/{eventId}/applications/{applicationId}")
        .containsEntry("ip", "203.0.113.20")
        .containsEntry("user_agent", "Mozilla/5.0 (Windows)")
        .containsEntry("subjects", "{" + application + "}")
        .containsEntry("subject_count", 1);
  }

  @Test
  void theSameReadWithinTenMinutesIsOneRowAndAWriteIsItsOwn() throws Exception {
    Cookie session = login();
    UUID event = UUID.randomUUID();
    for (int i = 0; i < 3; i++) {
      mvc.perform(get("/api/v1/operator/events/" + event + "/applications").cookie(session));
    }
    mvc.perform(
        ProtectedSheets.withPassword(
            post("/api/v1/operator/events/" + event + "/applications/export")
                .cookie(session, new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)));

    assertThat(
            jdbc.queryForList(
                "SELECT action FROM personal_data_logs WHERE actor_user_id = ? ORDER BY occurred_at",
                String.class,
                user))
        .containsExactly("READ", "WRITE");
  }

  /** #1440: the screen's 쓰는 중 signal names nobody, so it leaves no 처리 기록. */
  @Test
  void theActivitySignalLeavesNoRecord() throws Exception {
    Cookie session = login();
    mvc.perform(
            post("/api/v1/operator/activity")
                .cookie(session, new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF))
        .andExpect(status().isNoContent());

    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM personal_data_logs WHERE actor_user_id = ?",
                Integer.class,
                user))
        .isZero();
  }

  @Test
  void aRecordCannotBeChangedOrDeletedBeforeItsTwoYears() {
    UUID id = row(Instant.now());
    assertThatThrownBy(
            () -> jdbc.update("UPDATE personal_data_logs SET ip = '10.0.0.1' WHERE id = ?", id))
        .hasMessageContaining("cannot be changed");
    assertThatThrownBy(() -> jdbc.update("DELETE FROM personal_data_logs WHERE id = ?", id))
        .hasMessageContaining("kept two years");
    assertThatThrownBy(() -> jdbc.execute("TRUNCATE personal_data_logs"))
        .hasMessageContaining("cannot be truncated");
  }

  @Test
  void onlyRecordsPastTwoYearsAreDeleted() {
    UUID old = row(Instant.now().minusSeconds(2L * 366 * 86_400));
    UUID young = row(Instant.now().minusSeconds(2L * 364 * 86_400));

    assertThat(records.deleteExpired()).isPositive();

    assertThat(exists(old)).isFalse();
    assertThat(exists(young)).isTrue();
  }

  @Test
  void theAuditTrailIsKeptThreeYears() {
    UUID young = audit(Instant.now().minusSeconds(2L * 366 * 86_400));
    UUID old = audit(Instant.now().minusSeconds(3L * 366 * 86_400));

    assertThatThrownBy(() -> jdbc.update("UPDATE audit_logs SET action = 'X' WHERE id = ?", young))
        .hasMessageContaining("cannot be changed");
    assertThatThrownBy(() -> jdbc.update("DELETE FROM audit_logs WHERE id = ?", young))
        .hasMessageContaining("kept three years");
    assertThatThrownBy(() -> jdbc.execute("TRUNCATE audit_logs"))
        .hasMessageContaining("cannot be truncated");
    assertThat(jdbc.update("DELETE FROM audit_logs WHERE id = ?", old)).isEqualTo(1);
  }

  private Cookie login() throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + user + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private static RequestPostProcessor from(String ip) {
    return request -> {
      request.setRemoteAddr(ip);
      return request;
    };
  }

  private UUID row(Instant at) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO personal_data_logs (id, actor_user_id, action, route, status, occurred_at)"
            + " VALUES (?, ?, 'READ', 'GET /x', 200, ?)",
        id,
        user,
        Timestamp.from(at));
    return id;
  }

  private UUID audit(Instant at) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO audit_logs (id, actor_user_id, action, occurred_at) VALUES (?, ?, 'T', ?)",
        id,
        user,
        Timestamp.from(at));
    return id;
  }

  private boolean exists(UUID id) {
    return jdbc.queryForObject(
            "SELECT count(*) FROM personal_data_logs WHERE id = ?", Long.class, id)
        > 0;
  }
}
