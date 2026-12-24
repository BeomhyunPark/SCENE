package app.scene.identity.access;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** 낯선 로그인 알림 (DEC-161): which sign-ins tell the operator, and 다른 기기 모두 로그아웃. */
@SpringBootTest
@Import(PostgresTestcontainer.class)
@RecordApplicationEvents
class KnownDevicesHttpIT {

  private static final String CSRF = "csrf-token";
  private static final String PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0";
  private static final String PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1) Safari/604.1";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired ApplicationEvents events;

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
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", user, "김기기");
  }

  @Test
  void theFirstSignInAndTheSameBrowserStayQuietAndANewBrowserTellsOnce() throws Exception {
    MockHttpServletResponse first = login(PC, null);
    Cookie device = first.getCookie(KnownDevices.COOKIE);
    assertThat(device).isNotNull();
    assertThat(device.isHttpOnly()).isTrue();
    assertThat(device.getMaxAge()).isEqualTo((int) KnownDevices.COOKIE_AGE.toSeconds());
    assertThat(told()).isEmpty();

    login(PC, device);
    assertThat(told()).isEmpty();

    MockHttpServletResponse phone = login(PHONE, null);
    assertThat(told())
        .singleElement()
        .satisfies(
            event -> {
              assertThat(event.userId()).isEqualTo(user);
              assertThat(event.email()).isEqualTo("kim@example.com");
              assertThat(event.device()).isEqualTo("iPhone · Safari");
            });

    login(PHONE, phone.getCookie(KnownDevices.COOKIE));
    login(PC, device);
    assertThat(told()).hasSize(1);
    assertThat(devices()).isEqualTo(2);
  }

  @Test
  void aBrowserThatSignedInBeforeBrowsersWereRememberedStaysQuietOnce() throws Exception {
    jdbc.update(
        "INSERT INTO operator_access_logs (id, user_id, action, user_agent, occurred_at)"
            + " VALUES (?, ?, 'SIGN_IN', ?, ?)",
        UUID.randomUUID(),
        user,
        PC,
        Timestamp.from(Instant.parse("2020-01-01T00:00:00Z")));

    login(PC, null);
    assertThat(told()).isEmpty();

    login(PHONE, null);
    assertThat(told()).hasSize(1);
  }

  @Test
  void signingOtherBrowsersOutEndsTheirSessionsAndForgetsThem() throws Exception {
    MockHttpServletResponse pc = login(PC, null);
    MockHttpServletResponse phone = login(PHONE, null);
    subscribe("https://push.example/pc");
    subscribe("https://push.example/phone");

    mvc.perform(
            post("/api/v1/operator/sessions/sign-out-others")
                .cookie(
                    pc.getCookie("SCENE_SESSION"),
                    pc.getCookie(KnownDevices.COOKIE),
                    new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"keepEndpoint\":\"https://push.example/pc\"}"))
        .andExpect(status().isNoContent());

    mvc.perform(get("/api/v1/operator/me").cookie(phone.getCookie("SCENE_SESSION")))
        .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/operator/me").cookie(pc.getCookie("SCENE_SESSION")))
        .andExpect(status().isOk());
    assertThat(devices()).isEqualTo(1);
    assertThat(
            jdbc.queryForList(
                "SELECT endpoint FROM operator_push_subscriptions WHERE user_id = ?",
                String.class,
                user))
        .containsExactly("https://push.example/pc");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM operator_access_logs"
                    + " WHERE user_id = ? AND action = 'SIGN_OUT' AND reason = 'OTHER_DEVICES'",
                Long.class,
                user))
        .isEqualTo(1);

    login(PHONE, phone.getCookie(KnownDevices.COOKIE));
    assertThat(told()).hasSize(2);
  }

  @Test
  void signingOthersOutNeedsASignedInOperator() throws Exception {
    mvc.perform(
            post("/api/v1/operator/sessions/sign-out-others")
                .cookie(new Cookie("XSRF-TOKEN", CSRF))
                .header("X-XSRF-TOKEN", CSRF))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void labelsNameTheSystemAndTheBrowser() {
    assertThat(DeviceLabel.of(PC)).isEqualTo("Windows · Chrome");
    assertThat(DeviceLabel.of("Mozilla/5.0 (Linux; Android 14) KAKAOTALK 10.8.0"))
        .isEqualTo("Android · 카카오톡");
    assertThat(DeviceLabel.of("Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15"))
        .isEqualTo("Mac · Safari");
    assertThat(DeviceLabel.of(null)).isEqualTo(DeviceLabel.UNKNOWN);
  }

  private List<NewDeviceSignedIn> told() {
    return events.stream(NewDeviceSignedIn.class).filter(e -> e.userId().equals(user)).toList();
  }

  private long devices() {
    return jdbc.queryForObject(
        "SELECT count(*) FROM operator_known_devices WHERE user_id = ?", Long.class, user);
  }

  private void subscribe(String endpoint) {
    jdbc.update(
        "INSERT INTO operator_push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)"
            + " VALUES (?, ?, ?, 'k', 'a', now())",
        UUID.randomUUID(),
        user,
        endpoint);
  }

  private MockHttpServletResponse login(String userAgent, Cookie device) throws Exception {
    Cookie csrf = new Cookie("XSRF-TOKEN", CSRF);
    return mvc.perform(
            post("/api/v1/operator/auth/login")
                .cookie(device == null ? new Cookie[] {csrf} : new Cookie[] {csrf, device})
                .header("X-XSRF-TOKEN", CSRF)
                .header("User-Agent", userAgent)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userId\":\"" + user + "\",\"email\":\"kim@example.com\"}"))
        .andExpect(status().isOk())
        .andReturn()
        .getResponse();
  }
}
