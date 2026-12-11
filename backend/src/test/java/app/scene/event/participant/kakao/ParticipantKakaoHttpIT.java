package app.scene.event.participant.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.ratelimit.FailureLockout;
import app.scene.common.ratelimit.InMemoryRateLimiter;
import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Participant Kakao sign-in through the fake Kakao of the {@code test} profile (DEC-121). The fake
 * signs a real ID token that goes through the same check as Kakao's, so state, nonce, issuer and
 * audience are exercised on every trip. Covers: Kakao → apply form → submit with the ticket; the
 * same Kakao again → home; one Kakao account and one phone are one participant; a withdrawn Kakao
 * person comes back through the form; cancel, forged state and reused state; closed applications.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class ParticipantKakaoHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String PARTICIPANT_COOKIE = "SCENE_PSESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /**
   * The member number of the test that checks it shows up nowhere. Not all digits like a real one:
   * cookies and bodies carry random hex tokens, ids and timestamps, and those can hold a short
   * number such as 1001 by chance.
   */
  private static final String MEMBER = "member-zq1001";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FailureLockout lockout;
  @Autowired InMemoryRateLimiter limiter;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
    lockout.clear();
    limiter.clear();
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @Test
  void kakaoThenTheFormThenHomeWithTheSameAccount() throws Exception {
    Opened form = acceptingForm("Kakao owner");

    // Start: off to the (fake) Kakao with state and nonce, and the browser-binding cookie.
    MockHttpServletResponse start = mvc.perform(get(startPath(form))).andReturn().getResponse();
    assertThat(start.getStatus()).isEqualTo(302);
    assertThat(start.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    URI kakao = URI.create(start.getRedirectedUrl());
    assertThat(kakao.getPath()).isEqualTo("/api/v1/public/dev-kakao/authorize");
    Map<String, String> query = query(kakao);
    assertThat(query.get("state")).hasSize(64);
    assertThat(query.get("nonce")).hasSize(64).isNotEqualTo(query.get("state"));
    String stateCookie = setCookie(start, KakaoCookies.STATE);
    assertThat(stateCookie)
        .startsWith(KakaoCookies.STATE + "=" + form.eventId + "." + query.get("state") + ";")
        .contains("Path=/api/v1/public/kakao", "HttpOnly", "Secure", "SameSite=Lax", "Max-Age=600");

    // The fake consent page, then the callback: no application yet → the form with a ticket.
    mvc.perform(get(kakao.toString())).andExpect(status().isOk());
    MockHttpServletResponse back = trip(form, MEMBER);
    assertThat(back.getRedirectedUrl())
        .isEqualTo("/apply/" + form.eventId + "/" + form.formId + "?kakao=1");
    assertThat(setCookie(back, KakaoCookies.STATE)).contains("Max-Age=0");
    assertThat(cookieNames(back)).doesNotContain(PARTICIPANT_COOKIE);
    String ticketHeader = setCookie(back, KakaoCookies.TICKET);
    assertThat(ticketHeader)
        .contains("Path=/api/v1/public", "HttpOnly", "Secure", "SameSite=Lax", "Max-Age=3600")
        .doesNotContain(MEMBER);
    Cookie ticket = cookie(ticketHeader);

    // Submit as the Kakao account: no birth date, a session, the ticket cookie cleared.
    MockHttpServletResponse created =
        mvc.perform(submit(form, "김카카오", "010-5100-0001", "\"kakao\":true", ticket))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    assertThat(setCookie(created, KakaoCookies.TICKET)).contains("Max-Age=0");
    Cookie session = cookie(setCookie(created, PARTICIPANT_COOKIE));
    UUID participantId =
        UUID.fromString(
            json.readTree(created.getContentAsString()).get("participantId").asString());
    Map<String, Object> stored =
        jdbc.queryForMap(
            "SELECT kakao_user_id, birth_date_hash, pin_hash FROM participants WHERE id = ?",
            participantId);
    assertThat(stored.get("kakao_user_id")).isEqualTo(MEMBER);
    assertThat(stored.get("birth_date_hash")).isNull();
    assertThat(stored.get("pin_hash")).isNull();
    assertThat(created.getContentAsString()).doesNotContain(MEMBER, "kakao");
    mvc.perform(get("/api/v1/participant/me").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("김카카오"));
    String me =
        mvc.perform(get("/api/v1/participant/me").cookie(session))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(me).doesNotContain(MEMBER, "kakao");

    // The ticket is used up.
    mvc.perform(submit(form, "김카카오", "010-5100-0001", "\"kakao\":true", ticket))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("AUTHENTICATION_REQUIRED"));

    // Another day, another browser: the same Kakao goes straight home with a new session.
    MockHttpServletResponse home = trip(form, MEMBER);
    assertThat(home.getRedirectedUrl()).isEqualTo("/participate/" + form.eventId);
    assertThat(cookieNames(home)).doesNotContain(KakaoCookies.TICKET);
    Cookie second = cookie(setCookie(home, PARTICIPANT_COOKIE));
    mvc.perform(get("/api/v1/participant/me").cookie(second))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participantId").value(participantId.toString()));

    // The exception path does not open a Kakao person: no birth date is stored for them.
    mvc.perform(signIn(form, "김카카오", "010-5100-0001", "20050315"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("PARTICIPANT_LOGIN_FAILED"));

    // No audit for participant sign-in or apply; nothing from Kakao in the audit.
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE event_id = ? AND detail::text LIKE ?",
                Integer.class,
                form.eventId,
                "%" + MEMBER + "%"))
        .isZero();
  }

  @Test
  void oneKakaoAccountAndOnePhoneAreOneParticipant() throws Exception {
    Opened form = acceptingForm("One owner");
    Cookie first = cookie(setCookie(trip(form, "2001"), KakaoCookies.TICKET));
    mvc.perform(submit(form, "가", "010-5200-0001", "\"kakao\":true", first))
        .andExpect(status().isCreated());
    // A birth-date applicant takes another phone.
    mvc.perform(submit(form, "나", "010-5200-0002", "\"birthDate\":\"20050315\"", null))
        .andExpect(status().isCreated());

    // Another Kakao account with a phone that already applied (by Kakao or by birth date): 409.
    Cookie other = cookie(setCookie(trip(form, "2002"), KakaoCookies.TICKET));
    for (String phone : List.of("010-5200-0001", "010-5200-0002")) {
      mvc.perform(submit(form, "다", phone, "\"kakao\":true", other))
          .andExpect(status().isConflict())
          .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
    }
    // The birth-date path cannot take over the Kakao person's phone either.
    mvc.perform(submit(form, "가", "010-5200-0001", "\"birthDate\":\"20050315\"", null))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
    // The same birth-date person again is an edit.
    mvc.perform(submit(form, "나나", "010-5200-0002", "\"birthDate\":\"20050315\"", null))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.revised").value(true));
    // A ticket of another event does not count here.
    Opened elsewhere = acceptingForm("Elsewhere owner");
    Cookie foreign = cookie(setCookie(trip(elsewhere, "2003"), KakaoCookies.TICKET));
    mvc.perform(submit(form, "라", "010-5200-0003", "\"kakao\":true", foreign))
        .andExpect(status().isUnauthorized());
    // No ticket at all.
    mvc.perform(submit(form, "라", "010-5200-0003", "\"kakao\":true", null))
        .andExpect(status().isUnauthorized());
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM participants WHERE event_id = ?",
                Integer.class,
                form.eventId))
        .isEqualTo(2);
  }

  @Test
  void aWithdrawnKakaoPersonComesBackThroughTheForm() throws Exception {
    Opened form = acceptingForm("Back owner");
    Cookie ticket = cookie(setCookie(trip(form, "3001"), KakaoCookies.TICKET));
    MockHttpServletResponse created =
        mvc.perform(submit(form, "마", "010-5300-0001", "\"kakao\":true", ticket))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    Cookie session = cookie(setCookie(created, PARTICIPANT_COOKIE));
    mvc.perform(
            post("/api/v1/participant/application/withdraw")
                .cookie(session, csrf())
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isNoContent());

    // No SUBMITTED application: Kakao leads to the form again, and submitting restores.
    MockHttpServletResponse back = trip(form, "3001");
    assertThat(back.getRedirectedUrl()).startsWith("/apply/");
    Cookie again = cookie(setCookie(back, KakaoCookies.TICKET));
    mvc.perform(submit(form, "마", "010-5300-0001", "\"kakao\":true", again))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.restored").value(true));

    // "다시 신청 막기" clears the Kakao link: the same account is a stranger to this event.
    String applicationId =
        jdbc.queryForObject(
            "SELECT id::text FROM applications WHERE event_id = ? AND status = 'SUBMITTED'",
            String.class,
            form.eventId);
    mvc.perform(
            write(
                post(
                    "/api/v1/operator/events/"
                        + form.eventId
                        + "/applications/"
                        + applicationId
                        + "/withdraw"),
                form.owner,
                "{\"blockReapply\":true}"))
        .andExpect(status().isOk());
    assertThat(
            jdbc.queryForObject(
                "SELECT kakao_user_id FROM participants WHERE event_id = ?",
                String.class,
                form.eventId))
        .isNull();
    Cookie blocked = cookie(setCookie(trip(form, "3001"), KakaoCookies.TICKET));
    mvc.perform(submit(form, "마", "010-5300-0001", "\"kakao\":true", blocked))
        .andExpect(status().isConflict());
  }

  @Test
  void cancelForgedOrReusedStateAndClosedApplications() throws Exception {
    Opened form = acceptingForm("Fail owner");

    // Cancel on the consent page.
    MockHttpServletResponse start = mvc.perform(get(startPath(form))).andReturn().getResponse();
    String state = query(URI.create(start.getRedirectedUrl())).get("state");
    Cookie stateCookie = cookie(setCookie(start, KakaoCookies.STATE));
    assertThat(callback("error=access_denied&state=" + state, stateCookie).getRedirectedUrl())
        .isEqualTo("/participate/" + form.eventId + "?kakao=cancelled");

    // A state used once never works again.
    assertThat(callback("error=access_denied&state=" + state, stateCookie).getRedirectedUrl())
        .isEqualTo("/participate/" + form.eventId + "?kakao=failed");

    // Without the cookie of the browser that started (login CSRF), or with another state.
    start = mvc.perform(get(startPath(form))).andReturn().getResponse();
    URI kakao = URI.create(start.getRedirectedUrl());
    Map<String, String> q = query(kakao);
    String code = codeFrom(approve(q.get("state"), q.get("nonce"), "4001"));
    assertThat(callback("code=" + code + "&state=" + q.get("state"), null).getRedirectedUrl())
        .isEqualTo("/participate?kakao=failed");
    Cookie wrong = new Cookie(KakaoCookies.STATE, form.eventId + "." + "f".repeat(64));
    assertThat(callback("code=" + code + "&state=" + q.get("state"), wrong).getRedirectedUrl())
        .isEqualTo("/participate/" + form.eventId + "?kakao=failed");
    // A code made for another nonce fails the ID token check.
    start = mvc.perform(get(startPath(form))).andReturn().getResponse();
    Map<String, String> q2 = query(URI.create(start.getRedirectedUrl()));
    String otherNonce = codeFrom(approve(q2.get("state"), "n".repeat(64), "4001"));
    assertThat(
            callback(
                    "code=" + otherNonce + "&state=" + q2.get("state"),
                    cookie(setCookie(start, KakaoCookies.STATE)))
                .getRedirectedUrl())
        .isEqualTo("/participate/" + form.eventId + "?kakao=failed");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM participant_sessions WHERE event_id = ?",
                Integer.class,
                form.eventId))
        .isZero();

    // Applications closed: a Kakao account with no application gets the sign-in notice.
    mvc.perform(
            write(
                patch("/api/v1/operator/events/" + form.eventId + "/forms/" + form.formId),
                form.owner,
                "{\"acceptingApplications\":false}"))
        .andExpect(status().isOk());
    assertThat(trip(form, "4002").getRedirectedUrl())
        .isEqualTo("/participate/" + form.eventId + "?kakao=not_found");

    // An unknown event goes to the sign-in screen as a failure, without telling more.
    UUID unknown = UUID.randomUUID();
    assertThat(
            mvc.perform(get("/api/v1/public/events/" + unknown + "/kakao"))
                .andReturn()
                .getResponse()
                .getRedirectedUrl())
        .isEqualTo("/participate/" + unknown + "?kakao=failed");
  }

  /** Start → fake consent with this member number → callback, as one browser. */
  private MockHttpServletResponse trip(Opened form, String member) throws Exception {
    MockHttpServletResponse start = mvc.perform(get(startPath(form))).andReturn().getResponse();
    Map<String, String> q = query(URI.create(start.getRedirectedUrl()));
    String code = codeFrom(approve(q.get("state"), q.get("nonce"), member));
    return callback(
        "code=" + code + "&state=" + q.get("state"), cookie(setCookie(start, KakaoCookies.STATE)));
  }

  private MockHttpServletResponse approve(String state, String nonce, String member)
      throws Exception {
    return mvc.perform(
            get("/api/v1/public/dev-kakao/authorize/approve")
                .param("state", state)
                .param("nonce", nonce)
                .param("member", member))
        .andExpect(status().isFound())
        .andReturn()
        .getResponse();
  }

  private static String codeFrom(MockHttpServletResponse approved) {
    URI back = URI.create(approved.getRedirectedUrl());
    assertThat(back.getPath()).isEqualTo("/api/v1/public/kakao/callback");
    return query(back).get("code");
  }

  private MockHttpServletResponse callback(String query, Cookie stateCookie) throws Exception {
    MockHttpServletRequestBuilder request = get("/api/v1/public/kakao/callback?" + query);
    if (stateCookie != null) {
      request.cookie(stateCookie);
    }
    MockHttpServletResponse response = mvc.perform(request).andReturn().getResponse();
    assertThat(response.getStatus()).isEqualTo(302);
    assertThat(response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    return response;
  }

  private static String startPath(Opened form) {
    return "/api/v1/public/events/" + form.eventId + "/kakao";
  }

  private MockHttpServletRequestBuilder submit(
      Opened form, String name, String phone, String signIn, Cookie ticket) {
    String body =
        "{"
            + signIn
            + ",\"answers\":[{\"fieldId\":\""
            + form.nameId
            + "\",\"text\":\""
            + name
            + "\"},{\"fieldId\":\""
            + form.phoneId
            + "\",\"text\":\""
            + phone
            + "\"}]}";
    MockHttpServletRequestBuilder request =
        post("/api/v1/public/events/" + form.eventId + "/forms/" + form.formId + "/applications")
            .cookie(csrf())
            .header(CSRF_HEADER, CSRF)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    if (ticket != null) {
      request.cookie(ticket);
    }
    return request;
  }

  private static MockHttpServletRequestBuilder signIn(
      Opened form, String name, String phone, String birthDate) {
    return post("/api/v1/public/events/" + form.eventId + "/participant-sessions")
        .cookie(csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"name\":\""
                + name
                + "\",\"phone\":\""
                + phone
                + "\",\"birthDate\":\""
                + birthDate
                + "\"}");
  }

  private static Map<String, String> query(URI uri) {
    return UriComponentsBuilder.fromUri(uri).build().getQueryParams().toSingleValueMap();
  }

  private static String setCookie(MockHttpServletResponse response, String name) {
    List<String> found = new ArrayList<>();
    for (String header : response.getHeaders(HttpHeaders.SET_COOKIE)) {
      if (header.startsWith(name + "=")) {
        found.add(header);
      }
    }
    assertThat(found).as(name).hasSize(1);
    return found.get(0);
  }

  private static List<String> cookieNames(MockHttpServletResponse response) {
    List<String> names = new ArrayList<>();
    for (String header : response.getHeaders(HttpHeaders.SET_COOKIE)) {
      names.add(header.substring(0, header.indexOf('=')));
    }
    return names;
  }

  private static Cookie cookie(String header) {
    int eq = header.indexOf('=');
    return new Cookie(header.substring(0, eq), header.substring(eq + 1, header.indexOf(';')));
  }

  private Opened acceptingForm(String ownerName) throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID memberId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home");
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", memberId, ownerName);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, memberId);
    Cookie owner =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + memberId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    UUID eventId =
        UUID.fromString(
            json.readTree(
                    mvc.perform(
                            write(
                                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                                owner,
                                "{\"name\":\"행사\",\"startDate\":\"2060-03-01\",\"endDate\":\"2060-03-03\"}"))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("eventId")
                .asString());
    JsonNode form =
        json.readTree(
            mvc.perform(
                    write(
                        post("/api/v1/operator/events/" + eventId + "/forms"),
                        owner,
                        "{\"customLabel\":\"식사\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
    UUID formId = UUID.fromString(form.get("formId").asString());
    // 또래 off so these cases answer only the two always-on questions (DEC-070).
    mvc.perform(
            write(
                patch(
                    "/api/v1/operator/events/"
                        + eventId
                        + "/forms/"
                        + formId
                        + "/fields/"
                        + form.get("fields").get(2).get("fieldId").asString()),
                owner,
                "{\"hidden\":true}"))
        .andExpect(status().isOk());
    // Applications open in a DRAFT event (DEC-111 §2); the event is not started.
    mvc.perform(
            write(
                patch("/api/v1/operator/events/" + eventId + "/forms/" + formId),
                owner,
                "{\"acceptingApplications\":true}"))
        .andExpect(status().isOk());
    return new Opened(
        eventId,
        formId,
        UUID.fromString(form.get("fields").get(0).get("fieldId").asString()),
        UUID.fromString(form.get("fields").get(1).get("fieldId").asString()),
        owner);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private record Opened(UUID eventId, UUID formId, UUID nameId, UUID phoneId, Cookie owner) {}
}
