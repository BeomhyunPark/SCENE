package app.scene.watch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.util.List;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** 접속 기록 on 조직 현황 (#1396): sign-ins and data views, names masked, closed like the rest. */
@SpringBootTest(
    properties = {
      "scene.watch.email=watcher@example.com",
      "scene.watch.key=" + WatchAccessHttpIT.KEY,
    })
@Import(PostgresTestcontainer.class)
class WatchAccessHttpIT {

  static final String KEY = "fedcba9876543210fedcba9876543210";
  private static final String PATH = "/api/v1/operator/watch/access";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

  private MockMvc mvc;

  @BeforeEach
  void setUp() {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @Test
  void showsSignInsAndDataViewsNewestFirst() throws Exception {
    UUID watcher = user("김지기");
    UUID operator = user("박운영");
    UUID space = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, '접속교회')", space);
    UUID event = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status) VALUES (?, ?, '겨울 행사', 'DRAFT')",
        event,
        space);
    jdbc.update(
        "INSERT INTO operator_access_logs (id, user_id, action, ip, occurred_at)"
            + " VALUES (?, ?, 'SIGN_IN', '203.0.113.5', now() - interval '2 hours')",
        UUID.randomUUID(),
        operator);
    jdbc.update(
        "INSERT INTO operator_access_logs (id, action, reason, ip, occurred_at)"
            + " VALUES (?, 'SIGN_IN_FAILED', 'GOOGLE_ERROR', '198.51.100.8',"
            + " now() - interval '90 minutes')",
        UUID.randomUUID());
    jdbc.update(
        "INSERT INTO audit_logs (id, space_id, event_id, actor_user_id, action, detail, occurred_at, ip)"
            + " VALUES (?, ?, ?, ?, 'APPLICATIONS_EXPORTED', '{\"count\":42}',"
            + " now() - interval '1 hour', '203.0.113.5')",
        UUID.randomUUID(),
        space,
        event,
        operator);
    // Not a data view, and too old.
    jdbc.update(
        "INSERT INTO audit_logs (id, space_id, actor_user_id, action, occurred_at)"
            + " VALUES (?, ?, ?, 'EVENT_ACTIVATE', now())",
        UUID.randomUUID(),
        space,
        operator);
    jdbc.update(
        "INSERT INTO operator_access_logs (id, user_id, action, occurred_at)"
            + " VALUES (?, ?, 'SIGN_IN', now() - interval '40 days')",
        UUID.randomUUID(),
        operator);

    String body =
        mvc.perform(
                get(PATH).header("X-Watch-Key", KEY).cookie(login(watcher, "watcher@example.com")))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<Map<String, Object>> rows = JsonPath.read(body, "$.rows");
    // The watcher's own sign-in just now comes first.
    assertThat(rows.get(0)).containsEntry("kind", "SIGN_IN").containsEntry("name", "김*기");
    // Other tests sign in too; these addresses are only this test's.
    assertThat(rows)
        .filteredOn(row -> List.of("203.0.113.5", "198.51.100.8").contains(row.get("ip")))
        .extracting(row -> row.get("kind") + " " + row.get("name") + " " + row.get("ip"))
        .startsWith(
            "APPLICATIONS_EXPORTED 박*영 203.0.113.5",
            "SIGN_IN_FAILED null 198.51.100.8",
            "SIGN_IN 박*영 203.0.113.5");
    assertThat(rows)
        .filteredOn(row -> "APPLICATIONS_EXPORTED".equals(row.get("kind")))
        .first()
        .satisfies(
            row ->
                assertThat(row)
                    .containsEntry("spaceName", "접속교회")
                    .containsEntry("eventName", "겨울 행사")
                    .containsEntry("count", 42));
    assertThat(body).doesNotContain("EVENT_ACTIVATE").doesNotContain("박운영");
    assertThat(rows).filteredOn(row -> "박*영".equals(row.get("name"))).hasSize(2);
  }

  @Test
  void anotherAccountGetsNotFound() throws Exception {
    mvc.perform(get(PATH).header("X-Watch-Key", KEY).cookie(login(user("남"), "other@example.com")))
        .andExpect(status().isNotFound());
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private Cookie login(UUID userId, String email) throws Exception {
    return mvc.perform(
            post("/api/v1/operator/auth/login")
                .cookie(new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"" + userId + "\",\"email\":\"" + email + "\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("SCENE_SESSION");
  }
}
