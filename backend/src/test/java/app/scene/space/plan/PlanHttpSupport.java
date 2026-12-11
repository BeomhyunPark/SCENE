package app.scene.space.plan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** One organization with an OWNER, an ADMIN and an outsider, for the plan tests (#889). */
final class PlanHttpSupport {

  static final String CSRF = "csrf-token";

  final MockMvc mvc;
  final JdbcTemplate jdbc;
  final UUID space = UUID.randomUUID();
  final UUID owner;
  final UUID admin;
  final UUID outsider;

  PlanHttpSupport(WebApplicationContext context, JdbcTemplate jdbc) {
    this.jdbc = jdbc;
    this.mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, '드림공동체')", space);
    owner = user("오너");
    admin = user("관리자");
    outsider = user("바깥사람");
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", space, owner);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'ADMIN')", space, admin);
  }

  UUID event(String status) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status) VALUES (?, ?, ?, ?)",
        id,
        space,
        "행사 " + status,
        status);
    return id;
  }

  /** The user becomes the event's OWNER, who may reopen it (DEC-111). */
  void operate(UUID eventId, UUID userId) {
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'OWNER')",
        space,
        eventId,
        userId);
  }

  ResultActions reopen(UUID userId, UUID eventId) throws Exception {
    return mvc.perform(
        post("/api/v1/operator/events/" + eventId + "/reopen")
            .cookie(login(userId), new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"expectedLifecycleVersion\":0,\"reason\":\"다시 연다\"}"));
  }

  ResultActions plan(UUID userId) throws Exception {
    return mvc.perform(get("/api/v1/operator/spaces/" + space + "/plan").cookie(login(userId)));
  }

  ResultActions create(UUID userId, String name) throws Exception {
    return mvc.perform(
        post("/api/v1/operator/spaces/" + space + "/events")
            .cookie(login(userId), new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"" + name + "\"}"));
  }

  ResultActions trash(UUID userId, UUID eventId) throws Exception {
    return mvc.perform(
        delete("/api/v1/operator/events/" + eventId)
            .cookie(login(userId), new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF));
  }

  ResultActions restore(UUID userId, UUID eventId) throws Exception {
    return mvc.perform(
        post("/api/v1/operator/events/" + eventId + "/restore")
            .cookie(login(userId), new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF));
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }
}
