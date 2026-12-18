package app.scene.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** An operator's own name: event name, else organization name, else Google name. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class OwnDisplayNameIT {

  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;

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
  void eventNameThenOrganizationNameThenGoogleName() throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID eventId = UUID.randomUUID();
    UUID me = UUID.randomUUID();
    UUID other = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Green Grove')", spaceId);
    jdbc.update(
        "INSERT INTO events (id, space_id, name, lifecycle_status, lifecycle_version)"
            + " VALUES (?, ?, 'Retreat', 'ACTIVE', 0)",
        eventId,
        spaceId);
    for (UUID user : new UUID[] {me, other}) {
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", user, "Google " + user);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, user);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, 'STAFF')",
          spaceId,
          eventId,
          user);
    }
    Cookie session = login(me);
    String spaceName = "/api/v1/operator/spaces/" + spaceId + "/me/name";
    String eventName = "/api/v1/operator/events/" + eventId + "/me/name";

    // Nothing set: the Google name shows.
    mvc.perform(get(eventName).cookie(session))
        .andExpect(jsonPath("$.displayName").value("Google " + me))
        .andExpect(jsonPath("$.customName").doesNotExist());

    // Organization name set: it shows in the event too.
    rename(session, spaceName, "{\"displayName\":\" 총무_박범현 \"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("총무_박범현"));
    mvc.perform(get(eventName).cookie(session))
        .andExpect(jsonPath("$.displayName").value("총무_박범현"))
        .andExpect(jsonPath("$.customName").doesNotExist());
    mvc.perform(get("/api/v1/operator/events/" + eventId + "/operators").cookie(session))
        .andExpect(jsonPath("$.items[?(@.userId=='" + me + "')].displayName").value("총무_박범현"))
        .andExpect(
            jsonPath("$.items[?(@.userId=='" + other + "')].displayName").value("Google " + other));

    // Event name set: it wins.
    rename(session, eventName, "{\"displayName\":\"박범현_찬양\"}")
        .andExpect(jsonPath("$.displayName").value("박범현_찬양"));
    mvc.perform(get("/api/v1/operator/events/" + eventId + "/operators").cookie(session))
        .andExpect(jsonPath("$.items[?(@.userId=='" + me + "')].displayName").value("박범현_찬양"));
    mvc.perform(get("/api/v1/operator/spaces/" + spaceId + "/members").cookie(session))
        .andExpect(jsonPath("$.items[?(@.userId=='" + me + "')].displayName").value("총무_박범현"));

    // Blank clears the event name: back to the organization name. The name stays after signing in
    // again.
    rename(session, eventName, "{\"displayName\":\"  \"}")
        .andExpect(jsonPath("$.displayName").value("총무_박범현"));
    Cookie again = login(me);
    mvc.perform(get(eventName).cookie(again)).andExpect(jsonPath("$.displayName").value("총무_박범현"));
    assertThat(jdbc.queryForObject("SELECT display_name FROM users WHERE id = ?", String.class, me))
        .isEqualTo("Google " + me);
  }

  @Test
  void tooLongOrNotMyEventIsRefused() throws Exception {
    UUID me = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Me')", me);
    Cookie session = login(me);
    rename(
            session,
            "/api/v1/operator/events/" + UUID.randomUUID() + "/me/name",
            "{\"displayName\":\"x\"}")
        .andExpect(status().isNotFound());
    rename(
            session,
            "/api/v1/operator/spaces/" + UUID.randomUUID() + "/me/name",
            "{\"displayName\":\"" + "가".repeat(51) + "\"}")
        .andExpect(status().isBadRequest());
  }

  private ResultActions rename(Cookie session, String path, String json) throws Exception {
    return mvc.perform(
        put(path)
            .cookie(session, new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(json));
  }

  private Cookie login(UUID userId) throws Exception {
    return mvc.perform(
            post("/api/v1/operator/auth/login")
                .cookie(new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"" + userId + "\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("SCENE_SESSION");
  }
}
