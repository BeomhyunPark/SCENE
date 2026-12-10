package app.scene.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * #955: an authenticated operator request records {@code users.last_active_at}, at most once a
 * minute, and the member list returns it. A request without an operator session records nothing.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class LastActivityIT {

  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;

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
  void operatorRequestsRecordActivityOncePerMinuteAndMemberListReturnsIt() throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID owner = user("Owner Kim");
    UUID quiet = user("Quiet Lee");
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'space')", spaceId);
    member(spaceId, owner, "OWNER");
    member(spaceId, quiet, "MEMBER");

    mvc.perform(get(members(spaceId))).andExpect(status().isUnauthorized());
    assertThat(lastActive(owner)).isNull();

    Cookie session = login(owner);
    String body =
        mvc.perform(get(members(spaceId)).cookie(session))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    Timestamp first = lastActive(owner);
    assertThat(first).isNotNull();
    assertThat(lastActive(quiet)).isNull();

    JsonNode items = json.readTree(body).get("items");
    for (JsonNode item : items) {
      if (item.get("userId").asString().equals(owner.toString())) {
        assertThat(item.get("lastActiveAt").isNull()).isFalse();
      } else {
        assertThat(item.get("lastActiveAt").isNull()).isTrue();
      }
    }

    // Within the minute the row is not written again, even though the column moved back.
    jdbc.update("UPDATE users SET last_active_at = now() - interval '1 hour' WHERE id = ?", owner);
    Timestamp moved = lastActive(owner);
    mvc.perform(get(members(spaceId)).cookie(session)).andExpect(status().isOk());
    assertThat(lastActive(owner)).isEqualTo(moved);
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

  private Timestamp lastActive(UUID userId) {
    return jdbc.queryForObject(
        "SELECT last_active_at FROM users WHERE id = ?", Timestamp.class, userId);
  }

  private UUID user(String name) {
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
    return id;
  }

  private void member(UUID spaceId, UUID userId, String role) {
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role, status) VALUES (?, ?, ?, 'ACTIVE')",
        spaceId,
        userId,
        role);
  }

  private static String members(UUID spaceId) {
    return "/api/v1/operator/spaces/" + spaceId + "/members";
  }
}
