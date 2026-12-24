package app.scene.identity.passkey;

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
import java.util.Base64;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 운영자 패스키와 30분 잠금 (#1406, 제6조 ②·④): the passkey step from first sign-in to unlock. */
@SpringBootTest(
    properties = {
      "scene.passkey.required=true",
      "scene.passkey.rp-id=localhost",
      "scene.passkey.origins=http://localhost:5173"
    })
@Import({PostgresTestcontainer.class, MovableClock.Config.class})
class PasskeyHttpIT {

  private static final String CSRF = "csrf-token";
  private static final String ORIGIN = "http://localhost:5173";
  private static final String GATED = "/api/v1/operator/spaces";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired MovableClock clock;

  private final JsonMapper json = JsonMapper.builder().build();
  private MockMvc mvc;
  private UUID user;
  private Cookie session;

  @BeforeEach
  void setUp() throws Exception {
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
    user = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", user, "김패스");
    session = login();
  }

  @AfterEach
  void resetClock() {
    clock.reset();
  }

  @Test
  void aNewAccountRegistersAPasskeyBeforeAnythingElse() throws Exception {
    mvc.perform(get(GATED).cookie(session))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PASSKEY_REQUIRED"));
    mvc.perform(get("/api/v1/operator/passkeys").cookie(session))
        .andExpect(jsonPath("$.state").value("SETUP"))
        .andExpect(jsonPath("$.idleMinutes").value(30));

    SoftPasskey key = register("iPhone");

    mvc.perform(get(GATED).cookie(session)).andExpect(status().isOk());
    mvc.perform(get("/api/v1/operator/passkeys").cookie(session))
        .andExpect(jsonPath("$.state").value("OK"))
        .andExpect(jsonPath("$.passkeys[0].id").value(key.id()))
        .andExpect(jsonPath("$.passkeys[0].label").value("iPhone"));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE actor_user_id = ? AND action = 'PASSKEY_ADDED'",
                Long.class,
                user))
        .isEqualTo(1);
  }

  @Test
  void thirtyMinutesWithoutInputLockUntilThePasskeyIsUsed() throws Exception {
    SoftPasskey key = register(null);
    Instant start = Instant.now();

    // A screen that refreshes by itself does not keep the session open.
    clock.travelTo(start.plus(Duration.ofMinutes(20)));
    mvc.perform(get(GATED).cookie(session)).andExpect(status().isOk());
    clock.travelTo(start.plus(Duration.ofMinutes(31)));
    mvc.perform(get(GATED).cookie(session))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PASSKEY_REQUIRED"));
    mvc.perform(get("/api/v1/operator/passkeys").cookie(session))
        .andExpect(jsonPath("$.state").value("CONFIRM"));

    confirm(key);
    mvc.perform(get(GATED).cookie(session)).andExpect(status().isOk());

    // Input starts the 30 minutes again.
    clock.travelTo(start.plus(Duration.ofMinutes(55)));
    mvc.perform(get(GATED).cookie(session).header("X-Scene-Input", "1")).andExpect(status().isOk());
    clock.travelTo(start.plus(Duration.ofMinutes(80)));
    mvc.perform(get(GATED).cookie(session)).andExpect(status().isOk());
  }

  @Test
  void aLockedSessionCannotAddOrRemoveKeys() throws Exception {
    SoftPasskey key = register(null);
    clock.travelTo(Instant.now().plus(Duration.ofMinutes(31)));

    mvc.perform(mutating(post("/api/v1/operator/passkeys/registration/options")))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PASSKEY_REQUIRED"));
    mvc.perform(mutating(delete("/api/v1/operator/passkeys/" + key.id())))
        .andExpect(status().isForbidden());
  }

  @Test
  void anotherAccountsKeyDoesNotUnlock() throws Exception {
    SoftPasskey mine = register(null);
    clock.travelTo(Instant.now().plus(Duration.ofMinutes(31)));
    JsonNode options = options("/api/v1/operator/passkeys/confirmation/options");
    String challenge = options.get("publicKey").get("challenge").asString();
    SoftPasskey stranger = new SoftPasskey("localhost", ORIGIN);

    mvc.perform(
            mutating(post("/api/v1/operator/passkeys/confirmation"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"credential\":" + stranger.get(challenge, handle(UUID.randomUUID())) + "}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("PASSKEY_FAILED"));
    mvc.perform(get(GATED).cookie(session)).andExpect(status().isForbidden());
    assertThat(mine.id()).isNotEmpty();
  }

  private SoftPasskey register(String label) throws Exception {
    JsonNode options = options("/api/v1/operator/passkeys/registration/options");
    JsonNode publicKey = options.get("publicKey");
    assertThat(publicKey.get("authenticatorSelection").get("userVerification").asString())
        .isEqualTo("required");
    assertThat(publicKey.get("user").get("id").asString())
        .isEqualTo(Base64.getUrlEncoder().withoutPadding().encodeToString(handle(user)));
    SoftPasskey key = new SoftPasskey("localhost", ORIGIN);
    String body =
        "{\"credential\":"
            + key.create(publicKey.get("challenge").asString())
            + (label == null ? "" : ",\"label\":\"" + label + "\"")
            + "}";
    mvc.perform(
            mutating(post("/api/v1/operator/passkeys/registration"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.state").value("OK"));
    return key;
  }

  private void confirm(SoftPasskey key) throws Exception {
    JsonNode options = options("/api/v1/operator/passkeys/confirmation/options");
    String challenge = options.get("publicKey").get("challenge").asString();
    mvc.perform(
            mutating(post("/api/v1/operator/passkeys/confirmation"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"credential\":" + key.get(challenge, handle(user)) + "}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.state").value("OK"));
  }

  private JsonNode options(String path) throws Exception {
    String body =
        mvc.perform(mutating(post(path)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return json.readTree(body);
  }

  private MockHttpServletRequestBuilder mutating(MockHttpServletRequestBuilder request) {
    return request.cookie(session, new Cookie("XSRF-TOKEN", CSRF)).header("X-XSRF-TOKEN", CSRF);
  }

  private static byte[] handle(UUID id) {
    return PasskeyCredentials.handle(id).getBytes();
  }

  private Cookie login() throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header("X-XSRF-TOKEN", CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + user + "\",\"email\":\"pass@example.com\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    assertThat(cookie).isNotNull();
    return cookie;
  }
}
