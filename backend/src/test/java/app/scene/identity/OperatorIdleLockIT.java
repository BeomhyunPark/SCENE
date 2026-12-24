package app.scene.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.MovableClock;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * #1406 (제6조 ④): an hour without use locks the operator screen; reads alone do not count as use, a
 * change or the screen's activity ping does, and signing in again opens it. Sign-out, /me and the
 * push subscription stay open.
 */
@SpringBootTest(properties = "scene.operator.idle-lock=1h")
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class OperatorIdleLockIT {

  private static final String CSRF = "csrf-token";
  private static final Instant START = Instant.parse("2027-01-10T01:00:00Z");

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired MovableClock clock;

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
    clock.now = START;
  }

  @AfterEach
  void resetClock() {
    clock.reset();
  }

  @Test
  void anHourOfReadsAloneLocksAndSigningInAgainOpens() throws Exception {
    UUID user = user("Idle Kim");
    Cookie session = login(user);

    at(Duration.ofMinutes(59));
    mvc.perform(get("/api/v1/operator/spaces").cookie(session)).andExpect(status().isOk());

    at(Duration.ofMinutes(60));
    mvc.perform(get("/api/v1/operator/spaces").cookie(session))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("OPERATOR_LOCKED"));
    mvc.perform(write(post("/api/v1/operator/activity"), session))
        .andExpect(jsonPath("$.code").value("OPERATOR_LOCKED"));
    mvc.perform(get("/api/v1/operator/me").cookie(session)).andExpect(status().isOk());
    int push =
        mvc.perform(write(delete("/api/v1/operator/push-subscription"), session))
            .andReturn()
            .getResponse()
            .getStatus();
    assertThat(push).isNotEqualTo(403);

    Cookie again = login(user, session);
    mvc.perform(get("/api/v1/operator/spaces").cookie(again)).andExpect(status().isOk());
  }

  @Test
  void aChangeOrTheActivityPingKeepsItOpen() throws Exception {
    Cookie session = login(user("Busy Lee"));

    at(Duration.ofMinutes(50));
    mvc.perform(write(post("/api/v1/operator/activity"), session))
        .andExpect(status().isNoContent());
    at(Duration.ofMinutes(100));
    mvc.perform(get("/api/v1/operator/spaces").cookie(session)).andExpect(status().isOk());
    // Any change counts, as a check-in scan does; this one is refused for its body.
    mvc.perform(
        write(post("/api/v1/operator/spaces"), session)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{}"));
    at(Duration.ofMinutes(159));
    mvc.perform(get("/api/v1/operator/spaces").cookie(session)).andExpect(status().isOk());
    at(Duration.ofMinutes(160));
    mvc.perform(get("/api/v1/operator/spaces").cookie(session))
        .andExpect(jsonPath("$.code").value("OPERATOR_LOCKED"));
  }

  private void at(Duration sinceStart) {
    clock.now = START.plus(sinceStart);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session) {
    return request.cookie(session, new Cookie("XSRF-TOKEN", CSRF)).header("X-XSRF-TOKEN", CSRF);
  }

  private Cookie login(UUID userId, Cookie... session) throws Exception {
    MockHttpServletRequestBuilder request =
        post("/api/v1/operator/auth/login")
            .cookie(new Cookie("XSRF-TOKEN", CSRF))
            .header("X-XSRF-TOKEN", CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"userId\":\"" + userId + "\"}");
    if (session.length > 0) {
      request.cookie(session);
    }
    Cookie cookie =
        mvc.perform(request)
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
