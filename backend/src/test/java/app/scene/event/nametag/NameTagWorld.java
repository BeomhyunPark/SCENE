package app.scene.event.nametag;

import static org.assertj.core.api.Assertions.assertThat;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/** A space with one event and its owner, for the name-tag template tests (#990). */
public final class NameTagWorld {

  static final String CSRF_COOKIE = "XSRF-TOKEN";
  static final String CSRF_HEADER = "X-XSRF-TOKEN";
  static final String CSRF = "csrf-token";

  public final MockMvc mvc;
  public final JdbcTemplate jdbc;
  public final UUID spaceId;
  public final UUID eventId;
  public final UUID ownerId;
  public final Cookie owner;

  public NameTagWorld(WebApplicationContext context, JdbcTemplate jdbc, JsonMapper json)
      throws Exception {
    this.jdbc = jdbc;
    this.mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, '드림교회')", spaceId);
    ownerId = user("Owner");
    member(ownerId, "OWNER");
    owner = login(ownerId);
    String created =
        mvc.perform(
                write(post("/api/v1/operator/spaces/" + spaceId + "/events"), owner)
                    .content("{\"name\":\"겨울수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
  }

  public String path(String rest) {
    return "/api/v1/operator/events/" + eventId + rest;
  }

  public static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie by) {
    return request
        .cookie(by, new Cookie(CSRF_COOKIE, CSRF))
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON);
  }

  public UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  public void member(UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
  }

  public Cookie operator(String name, String role) throws Exception {
    UUID id = user(name);
    member(id, "MEMBER");
    jdbc.update(
        "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
        spaceId,
        eventId,
        id,
        role);
    return login(id);
  }

  public Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie(CSRF_COOKIE, CSRF))
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }

  public int audits(String action) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM audit_logs WHERE event_id = ? AND action = ?",
        Integer.class,
        eventId,
        action);
  }
}
