package app.scene.watch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.event.erasure.ParticipantErasure;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** 삭제 요청 (#1394): finding who asked, and deleting an account, a participant or a space. */
@SpringBootTest(
    properties = {"scene.watch.email=watcher@example.com", "scene.watch.key=" + WatchHttpIT.KEY})
@Import(PostgresTestcontainer.class)
class WatchDeletionsHttpIT {

  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

  private MockMvc mvc;
  private UUID watcher;
  private Cookie watching;

  @BeforeEach
  void setUp() throws Exception {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    watcher = user("만든 사람", "watcher@example.com");
    watching = login(watcher, "watcher@example.com");
  }

  @Test
  void onlyTheWatcherReachesIt() throws Exception {
    UUID other = user("다른 사람", null);
    Cookie session = login(other, "other@example.com");
    mvc.perform(watch(post("/api/v1/operator/watch/deletions/find"), session).content("{}"))
        .andExpect(status().isNotFound());
    mvc.perform(watch(post("/api/v1/operator/watch/accounts/" + watcher + "/delete"), session))
        .andExpect(status().isNotFound());
    mvc.perform(post("/api/v1/operator/watch/deletions/find").cookie(watching).with(csrf()))
        .andExpect(status().isNotFound());
  }

  @Test
  void findsAnAccountByEmailAndDeletesItWithTheSpaceItIsAloneIn() throws Exception {
    UUID kim = user("김하늘", "Haneul@Example.com");
    Cookie kimSession = login(kim, "haneul@example.com");
    UUID alone = space("하늘교회 청년부", kim, "OWNER");
    UUID aloneEvent = event(alone, "겨울 수련회", "DRAFT");
    UUID shared = space("사랑교회", user("박대표", null), "OWNER");
    member(shared, kim, "ADMIN");
    UUID sharedEvent = event(shared, "새가족 모임", "DRAFT");
    operator(shared, sharedEvent, kim, "MANAGER");
    jdbc.update(
        "INSERT INTO space_invitations (id, space_id, email_normalized, role, status, token_hash,"
            + " invited_by, expires_at, created_at, updated_at) VALUES (?, ?, 'haneul@example.com',"
            + " 'MEMBER', 'PENDING', 'h', ?, now() + interval '1 day', now(), now())",
        UUID.randomUUID(),
        shared,
        watcher);

    find("HANEUL@example.com")
        .andExpect(jsonPath("$.participants.length()").value(0))
        .andExpect(jsonPath("$.accounts[0].name").value("김*늘"))
        .andExpect(jsonPath("$.accounts[0].spaces.length()").value(2))
        .andExpect(jsonPath("$.accounts[0].spaces[?(@.name == '하늘교회 청년부')].deleted").value(true))
        .andExpect(jsonPath("$.accounts[0].spaces[?(@.name == '사랑교회')].deleted").value(false))
        .andExpect(jsonPath("$.accounts[0].blocks.length()").value(0));

    mvc.perform(watch(post("/api/v1/operator/watch/accounts/" + kim + "/delete"), watching))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deletedSpaces").value(1));

    assertThat(count("SELECT count(*) FROM spaces WHERE id = ?", alone)).isZero();
    assertThat(count("SELECT count(*) FROM events WHERE id = ?", aloneEvent)).isZero();
    assertThat(
            jdbc.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, kim))
        .isEqualTo("삭제된 계정");
    assertThat(count("SELECT count(*) FROM user_google_identities WHERE user_id = ?", kim))
        .isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT status FROM members WHERE space_id = ? AND user_id = ?",
                String.class,
                shared,
                kim))
        .isEqualTo("LEFT");
    assertThat(count("SELECT count(*) FROM event_users WHERE user_id = ?", kim)).isZero();
    assertThat(count("SELECT count(*) FROM space_invitations WHERE space_id = ?", shared)).isZero();
    assertThat(count("SELECT count(*) FROM events WHERE id = ?", sharedEvent)).isOne();
    assertThat(
            count(
                "SELECT count(*) FROM audit_logs WHERE action = 'ACCOUNT_DELETED'"
                    + " AND detail ->> 'userId' = ?",
                kim.toString()))
        .isOne();
    // Signed out everywhere.
    mvc.perform(get("/api/v1/operator/me").cookie(kimSession)).andExpect(status().isUnauthorized());
    find("haneul@example.com").andExpect(jsonPath("$.accounts.length()").value(0));
  }

  @Test
  void anAccountThatWouldLeaveAnOrganizationWithoutAnOwnerWaits() throws Exception {
    UUID lee = user("이대표", "lee@example.com");
    UUID space = space("믿음교회", lee, "OWNER");
    member(space, user("다른 멤버", null), "MEMBER");
    UUID running = space("혼자 교회", lee, "OWNER");
    event(running, "진행 중 행사", "ACTIVE");

    find("lee@example.com")
        .andExpect(jsonPath("$.accounts[0].blocks.length()").value(2))
        .andExpect(jsonPath("$.accounts[0].blocks[0].kind").value("RUNNING"))
        .andExpect(jsonPath("$.accounts[0].blocks[1].kind").value("SPACE_OWNER"))
        .andExpect(jsonPath("$.accounts[0].blocks[1].spaceName").value("믿음교회"));
    mvc.perform(watch(post("/api/v1/operator/watch/accounts/" + lee + "/delete"), watching))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.blocks.length()").value(2));
    assertThat(
            jdbc.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, lee))
        .isEqualTo("이대표");

    find("watcher@example.com")
        .andExpect(
            jsonPath("$.accounts[?(@.userId == '" + watcher + "')].blocks[0].kind").value("SELF"));
    mvc.perform(watch(post("/api/v1/operator/watch/accounts/" + watcher + "/delete"), watching))
        .andExpect(status().isForbidden());
  }

  @Test
  void anOperatorDeletesTheirOwnAccount() throws Exception {
    UUID me = user("최운영", "choi@example.com");
    Cookie session = login(me, "choi@example.com");
    space("나 혼자 교회", me, "OWNER");

    mvc.perform(get("/api/v1/operator/me/deletion").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.spaces[0].deleted").value(true))
        .andExpect(jsonPath("$.blocks.length()").value(0));
    mvc.perform(post("/api/v1/operator/me/delete").cookie(session).with(csrf()))
        .andExpect(status().isNoContent());
    mvc.perform(get("/api/v1/operator/me").cookie(session)).andExpect(status().isUnauthorized());
    assertThat(jdbc.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, me))
        .isEqualTo("삭제된 계정");
  }

  @Test
  void findsEveryoneWithAPhoneAndDeletesOnePersonOnly() throws Exception {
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

    find("+82 10 1234 5678")
        .andExpect(jsonPath("$.accounts.length()").value(0))
        .andExpect(jsonPath("$.participants.length()").value(2))
        .andExpect(jsonPath("$.participants[?(@.name == '김*이')].eventName").value("여름 성경학교"))
        .andExpect(jsonPath("$.participants[0].spaceName").value("소망교회"));
    find("1234").andExpect(jsonPath("$.participants.length()").value(0));

    mvc.perform(watch(post("/api/v1/operator/watch/participants/" + child + "/delete"), watching))
        .andExpect(status().isNoContent());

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
    assertThat(count("SELECT count(*) FROM audit_logs WHERE action = 'PARTICIPANT_DELETED'"))
        .isOne();
    mvc.perform(watch(post("/api/v1/operator/watch/participants/" + child + "/delete"), watching))
        .andExpect(status().isNotFound());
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

  @Test
  void deletesAnOrganizationWhenItsNameIsTypedBack() throws Exception {
    UUID owner = user("정대표", null);
    UUID space = space("기쁨교회", owner, "OWNER");
    event(space, "행사", "DRAFT");
    jdbc.update(
        "INSERT INTO terms_agreements (id, space_id, user_id, version, agreed_at)"
            + " VALUES (?, ?, ?, '2026-12-24', now())",
        UUID.randomUUID(),
        space,
        owner);
    String path = "/api/v1/operator/watch/spaces/" + space + "/delete";
    mvc.perform(watch(post(path), watching).content("{\"name\":\"기쁨\"}"))
        .andExpect(status().isBadRequest());
    mvc.perform(watch(post(path), watching).content("{\"name\":\"기쁨교회\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.deletedEvents").value(1));
    assertThat(count("SELECT count(*) FROM spaces WHERE id = ?", space)).isZero();
    // The terms agreed to are a contract record: kept apart for five years (DEC-155).
    assertThat(count("SELECT count(*) FROM terms_agreements WHERE space_id = ?", space)).isZero();
    assertThat(
            count(
                "SELECT count(*) FROM retained_records WHERE kind = 'CONTRACT'"
                    + " AND source = 'terms_agreements' AND record ->> 'spaceId' = ?"
                    + " AND record ->> 'spaceName' = '기쁨교회'"
                    + " AND delete_after = retained_at + interval '5 years'",
                space.toString()))
        .isOne();
  }

  private ResultActions find(String query) throws Exception {
    return mvc.perform(
            watch(post("/api/v1/operator/watch/deletions/find"), watching)
                .content("{\"query\":\"" + query + "\"}"))
        .andExpect(status().isOk());
  }

  private MockHttpServletRequestBuilder watch(MockHttpServletRequestBuilder request, Cookie c) {
    return request
        .cookie(c, new Cookie("XSRF-TOKEN", CSRF))
        .header("X-XSRF-TOKEN", CSRF)
        .header("X-Watch-Key", WatchHttpIT.KEY)
        .contentType(MediaType.APPLICATION_JSON);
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
