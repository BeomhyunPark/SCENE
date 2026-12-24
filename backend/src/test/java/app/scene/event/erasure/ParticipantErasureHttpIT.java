package app.scene.event.erasure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** 참가자 삭제 (#1394): the church's Owner deletes one person of their event. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ParticipantErasureHttpIT {

  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

  private MockMvc mvc;

  @BeforeEach
  void setUp() throws Exception {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @Test
  void theOwnerDeletesOnePersonOnly() throws Exception {
    UUID owner = user("박대표", null);
    UUID space = space("소망교회", owner, "OWNER");
    UUID event = event(space, "여름 성경학교", "ENDED");
    UUID form = form(space, event);
    UUID field = field(space, event, form);
    UUID child = participant(space, event, "김아이", "010-1234-5678");
    UUID sibling = participant(space, event, "김동생", "010-1234-5678");
    UUID stranger = participant(space, event, "남남", "010-9999-0000");
    UUID application = apply(space, event, form, field, child);
    apply(space, event, form, field, sibling);
    jdbc.update(
        "INSERT INTO checkins (id, space_id, event_id, participant_id, status, method,"
            + " checked_in_at, checked_in_by) VALUES (?, ?, ?, ?, 'CHECKED_IN', 'MANUAL', now(), ?)",
        UUID.randomUUID(),
        space,
        event,
        child,
        owner);
    jdbc.update(
        "INSERT INTO notifications (id, space_id, event_id, recipient_kind, recipient_user_id,"
            + " kind, target_type, target_id, title, created_at) VALUES (?, ?, ?, 'OPERATOR', ?,"
            + " 'APPLICATION_ADDED', 'APPLICATION', ?, '김아이님이 신청했어요', now())",
        UUID.randomUUID(),
        space,
        event,
        owner,
        application);
    jdbc.update(
        "INSERT INTO event_roster_sheets (event_id, space_id, doc, version, updated_by,"
            + " updated_at) VALUES (?, ?, ?::jsonb, 1, ?, now())",
        event,
        space,
        "{\"cells\":{\"p:"
            + child
            + "|c:1\":{\"v\":\"땅콩 알레르기\"},\"p:"
            + sibling
            + "|c:1\":{\"v\":\"없음\"}}}",
        owner);

    UUID manager = user("김매니저", null);
    operator(space, event, manager, "MANAGER");
    String path = "/api/v1/operator/events/" + event + "/participants/" + child + "/delete";
    mvc.perform(post(path).cookie(login(manager, "m@example.com")).with(csrf()))
        .andExpect(status().isForbidden());
    UUID other = event(space, "다른 행사", "DRAFT");
    Cookie ownerSession = login(owner, "owner@example.com");
    mvc.perform(
            post("/api/v1/operator/events/" + other + "/participants/" + child + "/delete")
                .cookie(ownerSession)
                .with(csrf()))
        .andExpect(status().isNotFound());

    mvc.perform(post(path).cookie(ownerSession).with(csrf())).andExpect(status().isNoContent());

    assertThat(count("SELECT count(*) FROM participants WHERE id = ?", child)).isZero();
    assertThat(count("SELECT count(*) FROM applications WHERE participant_id = ?", child)).isZero();
    assertThat(count("SELECT count(*) FROM answers WHERE application_id = ?", application))
        .isZero();
    assertThat(count("SELECT count(*) FROM checkins WHERE participant_id = ?", child)).isZero();
    assertThat(count("SELECT count(*) FROM notifications WHERE target_id = ?", application))
        .isZero();
    String doc =
        jdbc.queryForObject(
            "SELECT doc::text FROM event_roster_sheets WHERE event_id = ?", String.class, event);
    assertThat(doc).doesNotContain(child.toString()).contains(sibling.toString());
    assertThat(count("SELECT count(*) FROM participants WHERE id IN (?, ?)", sibling, stranger))
        .isEqualTo(2);
    assertThat(
            count(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action ="
                    + " 'PARTICIPANT_DELETED'",
                event))
        .isOne();
    mvc.perform(post(path).cookie(ownerSession).with(csrf())).andExpect(status().isNotFound());
  }

  /** A new column pointing at a participant or an application must be in the steps. */
  @Test
  void everyColumnPointingAtAParticipantIsCleared() {
    List<Map<String, Object>> rows =
        jdbc.queryForList(
            "SELECT c.conrelid::regclass::text AS tbl, a.attname AS col,"
                + " c.confrelid::regclass::text AS target"
                + " FROM pg_constraint c"
                + " JOIN pg_attribute a ON a.attrelid = c.conrelid"
                + "   AND a.attnum = c.conkey[array_length(c.conkey, 1)]"
                + " WHERE c.contype = 'f'"
                + "   AND c.confrelid IN ('participants'::regclass, 'applications'::regclass)");
    Set<String> covered = new HashSet<>(ParticipantErasure.clearedColumns());
    for (Map<String, Object> row : rows) {
      String key =
          "applications".equals(row.get("target"))
              ? row.get("tbl") + ".application"
              : row.get("tbl") + "." + row.get("col");
      if ("applications.previous_application_id".equals(row.get("tbl") + "." + row.get("col"))
          || "applications.application".equals(key)) {
        continue;
      }
      assertThat(covered).as("participant deletion clears %s", key).contains(key);
    }
  }

  private static org.springframework.test.web.servlet.request.RequestPostProcessor csrf() {
    return request -> {
      Cookie[] old = request.getCookies() == null ? new Cookie[0] : request.getCookies();
      Cookie[] cookies = java.util.Arrays.copyOf(old, old.length + 1);
      cookies[old.length] = new Cookie("XSRF-TOKEN", CSRF);
      request.setCookies(cookies);
      request.addHeader("X-XSRF-TOKEN", CSRF);
      return request;
    };
  }

  private long count(String sql, Object... args) {
    return jdbc.queryForObject(sql, Long.class, args);
  }

  private UUID user(String name, String email) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    if (email != null) {
      jdbc.update(
          "INSERT INTO user_google_identities (subject, user_id, email, created_at,"
              + " last_signed_in_at) VALUES (?, ?, ?, now(), now())",
          "sub-" + id,
          id,
          email);
    }
    return id;
  }

  private UUID space(String name, UUID owner, String role) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", id, name);
    member(id, owner, role);
    return id;
  }

  private void member(UUID space, UUID user, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", space, user, role);
  }

  private void operator(UUID space, UUID event, UUID user, String role) {
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
        space,
        event,
        user,
        role);
  }

  private UUID event(UUID space, String name, String status) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status) VALUES (?, ?, ?, ?)",
        id,
        space,
        name,
        status);
    return id;
  }

  private UUID form(UUID space, UUID event) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", id, space, event);
    return id;
  }

  private UUID field(UUID space, UUID event, UUID form) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO fields (id, space_id, event_id, form_id, kind, label, position)"
            + " VALUES (?, ?, ?, ?, 'CUSTOM', '알레르기', 0)",
        id,
        space,
        event,
        form);
    return id;
  }

  private UUID participant(UUID space, UUID event, String name, String phone) {
    UUID id = UUID.randomUUID();
    String digits = phone.replaceAll("[^0-9]", "");
    jdbc.update(
        "INSERT INTO participants (id, space_id, event_id, name, phone, phone_hash, phone_last4,"
            + " phone_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?,"
            + " encode(sha256(convert_to(?, 'UTF8')), 'hex'), now(), now())",
        id,
        space,
        event,
        name,
        phone,
        id.toString(),
        digits.substring(digits.length() - 4),
        digits);
    return id;
  }

  private UUID apply(UUID space, UUID event, UUID form, UUID field, UUID participant) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO applications (id, space_id, event_id, form_id, participant_id, status,"
            + " submitted_at) VALUES (?, ?, ?, ?, ?, 'SUBMITTED', now())",
        id,
        space,
        event,
        form,
        participant);
    jdbc.update(
        "INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)"
            + " VALUES (?, ?, ?, ?, ?, '\"땅콩\"'::jsonb)",
        UUID.randomUUID(),
        space,
        event,
        id,
        field);
    return id;
  }

  private Cookie login(UUID userId, String email) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\",\"email\":\"" + email + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }
}
