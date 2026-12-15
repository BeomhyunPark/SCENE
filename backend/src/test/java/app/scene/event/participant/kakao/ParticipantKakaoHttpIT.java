package app.scene.event.participant.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
  void oneKakaoAccountOrOnePhoneWithOneNameIsOneParticipant() throws Exception {
    Opened form = acceptingForm("One owner");
    Cookie first = cookie(setCookie(trip(form, "2001"), KakaoCookies.TICKET));
    mvc.perform(submit(form, "가", "010-5200-0001", "\"kakao\":true", first))
        .andExpect(status().isCreated());
    // A birth-date applicant takes another phone.
    mvc.perform(submit(form, "나", "010-5200-0002", "\"birthDate\":\"20050315\"", null))
        .andExpect(status().isCreated());

    // Another Kakao account with a phone and name that already applied (by Kakao or by birth date).
    Cookie other = cookie(setCookie(trip(form, "2002"), KakaoCookies.TICKET));
    mvc.perform(submit(form, "가", "010-5200-0001", "\"kakao\":true", other))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
    mvc.perform(submit(form, " 나 ", "010-5200-0002", "\"kakao\":true", other))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
    // The birth-date path cannot take over the Kakao person either.
    mvc.perform(submit(form, "가", "010-5200-0001", "\"birthDate\":\"20050315\"", null))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
    // The same birth-date person again (spacing aside) is an edit.
    mvc.perform(submit(form, "나 ", "010-5200-0002", "\"birthDate\":\"20050315\"", null))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.revised").value(true));
    // The same Kakao person with another phone is refused (the phone is changed by an operator).
    Cookie again = cookie(setCookie(trip(form, "2009"), KakaoCookies.TICKET));
    Cookie ha =
        cookie(
            setCookie(
                mvc.perform(submit(form, "하", "010-5200-0009", "\"kakao\":true", again))
                    .andExpect(status().isCreated())
                    .andReturn()
                    .getResponse(),
                PARTICIPANT_COOKIE));
    Cookie moved =
        cookie(
            setCookie(
                mvc.perform(
                        post("/api/v1/participant/people/apply")
                            .cookie(ha, csrf())
                            .header(CSRF_HEADER, CSRF))
                    .andReturn()
                    .getResponse(),
                KakaoCookies.TICKET));
    mvc.perform(submit(form, "하", "010-5200-0010", "\"kakao\":true", moved))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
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
        .isEqualTo(3);
  }

  /**
   * DEC-130: a guardian applies for two children with one Kakao account and one phone. The Kakao
   * session covers both: each child's own data with {@code ?participantId=}, both names only to
   * that session. Another Kakao account sees neither and cannot read them by id.
   */
  @Test
  void aGuardianAppliesForTwoChildrenWithOneKakaoAndSeesBoth() throws Exception {
    Opened form = acceptingForm("Family owner");
    String guardian = "guardian-77";
    String phone = "010-5400-0001";
    Cookie ticket = cookie(setCookie(trip(form, guardian), KakaoCookies.TICKET));
    MockHttpServletResponse firstChild =
        mvc.perform(submit(form, "김첫째", phone, "\"kakao\":true", ticket))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    Cookie session = cookie(setCookie(firstChild, PARTICIPANT_COOKIE));
    String first = json.readTree(firstChild.getContentAsString()).get("participantId").asString();

    // One person: the same Kakao goes home as before, and the list has only that person.
    assertThat(trip(form, guardian).getRedirectedUrl()).isEqualTo("/participate/" + form.eventId);
    JsonNode one = people(session);
    assertThat(one.get("family")).hasSize(1);
    assertThat(one.get("applyFormId").asString()).isEqualTo(form.formId.toString());

    // "한 명 더 신청하기": a fresh ticket from the session, then the second child with the same phone.
    MockHttpServletResponse apply =
        mvc.perform(
                post("/api/v1/participant/people/apply")
                    .cookie(session, csrf())
                    .header(CSRF_HEADER, CSRF))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.formId").value(form.formId.toString()))
            .andExpect(jsonPath("$.kakao").value(true))
            .andReturn()
            .getResponse();
    String ticketHeader = setCookie(apply, KakaoCookies.TICKET);
    assertThat(ticketHeader).contains("Path=/api/v1/public", "HttpOnly", "Max-Age=3600");
    Cookie secondTicket = cookie(ticketHeader);
    // The same name again with that ticket is the same person (an edit), not a second one.
    mvc.perform(submit(form, "김 첫째", phone, "\"kakao\":true", secondTicket))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participantId").value(first));
    Cookie thirdTicket =
        cookie(
            setCookie(
                mvc.perform(
                        post("/api/v1/participant/people/apply")
                            .cookie(session, csrf())
                            .header(CSRF_HEADER, CSRF))
                    .andReturn()
                    .getResponse(),
                KakaoCookies.TICKET));
    MockHttpServletResponse secondChild =
        mvc.perform(submit(form, "김둘째", phone, "\"kakao\":true", thirdTicket))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    String second = json.readTree(secondChild.getContentAsString()).get("participantId").asString();
    assertThat(second).isNotEqualTo(first);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(DISTINCT phone_key) || '/' || count(*) FROM participants"
                    + " WHERE event_id = ? AND kakao_user_id = ?",
                String.class,
                form.eventId,
                guardian))
        .isEqualTo("1/2");

    // Two people: home as before; the session opens for the first one and covers both.
    MockHttpServletResponse back = trip(form, guardian);
    assertThat(back.getRedirectedUrl()).isEqualTo("/participate/" + form.eventId);
    Cookie family = cookie(setCookie(back, PARTICIPANT_COOKIE));
    mvc.perform(get("/api/v1/participant/me").cookie(family))
        .andExpect(jsonPath("$.participantId").value(first));
    JsonNode two = people(family);
    assertThat(two.get("family")).hasSize(2);
    assertThat(two.get("family").get(0).get("name").asString()).isEqualTo("김 첫째");
    assertThat(two.get("family").get(1).get("name").asString()).isEqualTo("김둘째");
    assertThat(two.get("family").toString()).doesNotContain(guardian, "010", "5400");

    // Each child's own data with ?participantId=; without it, the session's person as before.
    assertThat(applicationId(family, null)).isEqualTo(submittedApplication(first));
    assertThat(applicationId(family, first)).isEqualTo(submittedApplication(first));
    assertThat(applicationId(family, second)).isEqualTo(submittedApplication(second));
    String firstCode = checkInCode(family, null);
    String secondCode = checkInCode(family, second);
    assertThat(firstCode).isNotBlank();
    assertThat(secondCode).isNotBlank().isNotEqualTo(firstCode);
    // The poll's application value follows every child, so a change of either reloads the screen.
    long revisions =
        jdbc.queryForObject(
            "SELECT sum(r) FROM (SELECT max(revision) AS r FROM applications"
                + " WHERE participant_id IN (?::uuid, ?::uuid) GROUP BY participant_id) x",
            Long.class,
            first,
            second);
    mvc.perform(get("/api/v1/participant/updates").cookie(family))
        .andExpect(jsonPath("$.application").value(revisions));
    // `me` and `home` are the session's own and ignore the parameter.
    mvc.perform(get("/api/v1/participant/me").cookie(family).param("participantId", second))
        .andExpect(jsonPath("$.participantId").value(first));
    mvc.perform(get("/api/v1/participant/check-in").cookie(family).param("participantId", "nope"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

    // Another Kakao account (with its own child on the same phone) neither sees nor reads them.
    Cookie strangerTicket = cookie(setCookie(trip(form, "stranger-1"), KakaoCookies.TICKET));
    MockHttpServletResponse stranger =
        mvc.perform(submit(form, "박셋째", phone, "\"kakao\":true", strangerTicket))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    Cookie strangerSession = cookie(setCookie(stranger, PARTICIPANT_COOKIE));
    String strangerId =
        json.readTree(stranger.getContentAsString()).get("participantId").asString();
    JsonNode alone = people(strangerSession);
    assertThat(alone.get("family")).hasSize(1);
    assertThat(alone.get("family").toString()).doesNotContain("김");
    for (String path :
        List.of(
            "/api/v1/participant/application",
            "/api/v1/participant/check-in",
            "/api/v1/participant/group",
            "/api/v1/participant/rooms",
            "/api/v1/participant/rides")) {
      mvc.perform(get(path).cookie(strangerSession).param("participantId", first))
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }
    // Nor the other way round, nor someone of another event.
    mvc.perform(
            get("/api/v1/participant/application")
                .cookie(family)
                .param("participantId", strangerId))
        .andExpect(status().isNotFound());
    mvc.perform(
            get("/api/v1/participant/application")
                .cookie(family)
                .param("participantId", UUID.randomUUID().toString()))
        .andExpect(status().isNotFound());
    // No session: nothing.
    mvc.perform(get("/api/v1/participant/home")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/participant/check-in").param("participantId", first))
        .andExpect(status().isUnauthorized());

    // The guardian withdraws the second child: the session and its cookie stay, the child drops
    // out.
    MockHttpServletResponse withdrawn =
        mvc.perform(
                post("/api/v1/participant/application/withdraw")
                    .param("participantId", second)
                    .cookie(family, csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"))
            .andExpect(status().isNoContent())
            .andReturn()
            .getResponse();
    assertThat(cookieNames(withdrawn)).doesNotContain(PARTICIPANT_COOKIE);
    assertThat(people(family).get("family")).hasSize(1);
    mvc.perform(get("/api/v1/participant/check-in").cookie(family).param("participantId", second))
        .andExpect(status().isNotFound());
    Cookie firstAgain = family;

    // Applications closed: no form to add another person.
    mvc.perform(
            write(
                patch("/api/v1/operator/events/" + form.eventId + "/forms/" + form.formId),
                form.owner,
                "{\"acceptingApplications\":false}"))
        .andExpect(status().isOk());
    assertThat(people(firstAgain).get("applyFormId").isNull()).isTrue();
    mvc.perform(
            post("/api/v1/participant/people/apply")
                .cookie(firstAgain, csrf())
                .header(CSRF_HEADER, CSRF))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("FORM_CLOSED"));
  }

  /** A birth-date session sees only its own person and gets no Kakao ticket. */
  @Test
  void aBirthDateGuardianSignsInPerChildAndSeesNoOtherName() throws Exception {
    Opened form = acceptingForm("Birth owner");
    String phone = "010-5500-0001";
    MockHttpServletResponse first =
        mvc.perform(submit(form, "이첫째", phone, "\"birthDate\":\"20150301\"", null))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    Cookie session = cookie(setCookie(first, PARTICIPANT_COOKIE));
    MockHttpServletResponse apply =
        mvc.perform(
                post("/api/v1/participant/people/apply")
                    .cookie(session, csrf())
                    .header(CSRF_HEADER, CSRF))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.kakao").value(false))
            .andReturn()
            .getResponse();
    assertThat(cookieNames(apply)).doesNotContain(KakaoCookies.TICKET);
    // A second child on the same phone with their own birth date.
    mvc.perform(submit(form, "이둘째", phone, "\"birthDate\":\"20170505\"", null))
        .andExpect(status().isCreated());
    // The same child again with a wrong birth date is "already applied", not a new person.
    mvc.perform(submit(form, "이둘째", phone, "\"birthDate\":\"20170506\"", null))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));

    JsonNode list = people(session);
    assertThat(list.get("family")).hasSize(1);
    assertThat(list.get("family").toString()).doesNotContain("이둘째");

    // Sign-in picks the child by name; each birth date opens only its own child.
    Cookie a =
        cookie(
            setCookie(
                mvc.perform(signIn(form, "이첫째", phone, "20150301"))
                    .andExpect(status().isNoContent())
                    .andReturn()
                    .getResponse(),
                PARTICIPANT_COOKIE));
    mvc.perform(get("/api/v1/participant/me").cookie(a)).andExpect(jsonPath("$.name").value("이첫째"));
    Cookie b =
        cookie(
            setCookie(
                mvc.perform(signIn(form, "이 둘째", phone, "20170505"))
                    .andExpect(status().isNoContent())
                    .andReturn()
                    .getResponse(),
                PARTICIPANT_COOKIE));
    mvc.perform(get("/api/v1/participant/me").cookie(b)).andExpect(jsonPath("$.name").value("이둘째"));
    mvc.perform(signIn(form, "이첫째", phone, "20170505"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("PARTICIPANT_LOGIN_FAILED"));
    mvc.perform(signIn(form, "이셋째", phone, "20150301"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("PARTICIPANT_LOGIN_FAILED"));
    // A birth-date session cannot read the sibling it did not prove, on any personal path.
    String other =
        jdbc.queryForObject(
            "SELECT id::text FROM participants WHERE event_id = ? AND name = '이둘째'",
            String.class,
            form.eventId);
    for (String path :
        List.of(
            "/api/v1/participant/application",
            "/api/v1/participant/check-in",
            "/api/v1/participant/group",
            "/api/v1/participant/rooms",
            "/api/v1/participant/rides",
            "/api/v1/participant/survey")) {
      mvc.perform(get(path).cookie(a).param("participantId", other))
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }
    mvc.perform(
            post("/api/v1/participant/application/withdraw")
                .param("participantId", other)
                .cookie(a, csrf())
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isNotFound());
    assertThat(submittedApplication(other)).isNotNull();

    // The participant's own edit cannot rename into the sibling.
    JsonNode mine =
        json.readTree(
            mvc.perform(get("/api/v1/participant/application").cookie(a))
                .andReturn()
                .getResponse()
                .getContentAsString());
    mvc.perform(
            put("/api/v1/participant/application")
                .cookie(a, csrf())
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"expectedRevision\":"
                        + mine.get("revision").asInt()
                        + ",\"answers\":[{\"fieldId\":\""
                        + form.nameId
                        + "\",\"text\":\"이둘째\"},{\"fieldId\":\""
                        + form.phoneId
                        + "\",\"text\":\""
                        + phone
                        + "\"}]}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_EXISTS"));
  }

  /** {@code GET /participant/home}: {@code family} and {@code applyFormId} (DEC-130). */
  private JsonNode people(Cookie session) throws Exception {
    return json.readTree(
        mvc.perform(get("/api/v1/participant/home").cookie(session))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  /** The application id the session reads, for {@code participantId} or (null) its own person. */
  private String applicationId(Cookie session, String participantId) throws Exception {
    MockHttpServletRequestBuilder read = get("/api/v1/participant/application").cookie(session);
    if (participantId != null) {
      read.param("participantId", participantId);
    }
    return json.readTree(
            mvc.perform(read)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("applicationId")
        .asString();
  }

  private String checkInCode(Cookie session, String participantId) throws Exception {
    MockHttpServletRequestBuilder read = get("/api/v1/participant/check-in").cookie(session);
    if (participantId != null) {
      read.param("participantId", participantId);
    }
    return json.readTree(
            mvc.perform(read)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("code")
        .asString();
  }

  private String submittedApplication(String participantId) {
    return jdbc.queryForObject(
        "SELECT id::text FROM applications WHERE participant_id = ?::uuid AND status = 'SUBMITTED'",
        String.class,
        participantId);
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

  @Test
  void withoutAnEventTheKakaoAccountFindsItsEvents() throws Exception {
    String member = "mine-" + UUID.randomUUID();

    // Start without an event: the state cookie says so.
    MockHttpServletResponse start =
        mvc.perform(get("/api/v1/public/kakao")).andReturn().getResponse();
    assertThat(start.getStatus()).isEqualTo(302);
    assertThat(start.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    assertThat(setCookie(start, KakaoCookies.STATE)).startsWith(KakaoCookies.STATE + "=mine.");

    // Nothing applied yet.
    assertThat(mineTrip(member).getRedirectedUrl()).isEqualTo("/participate?kakao=not_found");

    // One event: straight home with a session, as the event's own Kakao sign-in.
    Opened first = acceptingForm("Mine first owner");
    String firstId = applyWithKakao(first, member, "김하나", "010-5700-0001");
    MockHttpServletResponse one = mineTrip(member);
    assertThat(one.getRedirectedUrl()).isEqualTo("/participate/" + first.eventId);
    assertThat(cookieNames(one)).doesNotContain(KakaoCookies.PICK);
    mvc.perform(get("/api/v1/participant/me").cookie(cookie(setCookie(one, PARTICIPANT_COOKIE))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participantId").value(firstId));

    // Two events: the chooser with a pick cookie, soonest first.
    Opened second = acceptingForm("Mine second owner");
    jdbc.update(
        "UPDATE events SET name = ?, start_date = DATE '2059-07-01', end_date = DATE '2059-07-02'"
            + " WHERE id = ?",
        "여름 성경학교",
        second.eventId);
    String secondId = applyWithKakao(second, member, "김하나", "010-5700-0001");
    MockHttpServletResponse two = mineTrip(member);
    assertThat(two.getRedirectedUrl()).isEqualTo("/participate?kakao=pick");
    assertThat(cookieNames(two)).doesNotContain(PARTICIPANT_COOKIE);
    String pickHeader = setCookie(two, KakaoCookies.PICK);
    assertThat(pickHeader)
        .contains("Path=/api/v1/public/kakao", "HttpOnly", "Secure", "Max-Age=600")
        .doesNotContain(member);
    Cookie pick = cookie(pickHeader);
    String listed =
        mvc.perform(get("/api/v1/public/kakao/events").cookie(pick))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].eventId").value(second.eventId.toString()))
            .andExpect(jsonPath("$[0].name").value("여름 성경학교"))
            .andExpect(jsonPath("$[0].startDate").value("2059-07-01"))
            .andExpect(jsonPath("$[1].eventId").value(first.eventId.toString()))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(listed).doesNotContain(member, firstId, secondId);

    MockHttpServletResponse entered =
        mvc.perform(
                post("/api/v1/public/kakao/events/" + second.eventId)
                    .cookie(pick, csrf())
                    .header(CSRF_HEADER, CSRF))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.location").value("/participate/" + second.eventId))
            .andReturn()
            .getResponse();
    mvc.perform(
            get("/api/v1/participant/me").cookie(cookie(setCookie(entered, PARTICIPANT_COOKIE))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participantId").value(secondId));

    // Another account's event, or no pick at all.
    Opened stranger = acceptingForm("Mine stranger owner");
    applyWithKakao(stranger, "mine-other-" + UUID.randomUUID(), "남", "010-5700-0009");
    mvc.perform(
            post("/api/v1/public/kakao/events/" + stranger.eventId)
                .cookie(pick, csrf())
                .header(CSRF_HEADER, CSRF))
        .andExpect(status().isNotFound());
    mvc.perform(
            post("/api/v1/public/kakao/events/" + second.eventId)
                .cookie(csrf())
                .header(CSRF_HEADER, CSRF))
        .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/public/kakao/events")).andExpect(status().isUnauthorized());

    // An event past its session window, or a withdrawn application, is not listed.
    jdbc.update(
        "UPDATE events SET start_date = DATE '2020-01-01', end_date = DATE '2020-01-02'"
            + " WHERE id = ?",
        first.eventId);
    assertThat(mineTrip(member).getRedirectedUrl()).isEqualTo("/participate/" + second.eventId);
    jdbc.update(
        "UPDATE applications SET status = 'WITHDRAWN' WHERE participant_id = ?",
        UUID.fromString(secondId));
    assertThat(mineTrip(member).getRedirectedUrl()).isEqualTo("/participate?kakao=not_found");
  }

  @Test
  void withoutAnEventAGuardianOpensTheFamilyAsTheEventSignInDoes() throws Exception {
    String member = "mine-family-" + UUID.randomUUID();
    Opened form = acceptingForm("Mine family owner");
    String phone = "010-5800-0001";
    Cookie ticket = cookie(setCookie(trip(form, member), KakaoCookies.TICKET));
    MockHttpServletResponse firstChild =
        mvc.perform(submit(form, "김첫째", phone, "\"kakao\":true", ticket))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse();
    String older = json.readTree(firstChild.getContentAsString()).get("participantId").asString();
    Cookie another =
        cookie(
            setCookie(
                mvc.perform(
                        post("/api/v1/participant/people/apply")
                            .cookie(cookie(setCookie(firstChild, PARTICIPANT_COOKIE)), csrf())
                            .header(CSRF_HEADER, CSRF))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse(),
                KakaoCookies.TICKET));
    mvc.perform(submit(form, "김둘째", phone, "\"kakao\":true", another))
        .andExpect(status().isCreated());

    // One event, two children: home with the session of the older child, which sees both.
    MockHttpServletResponse back = mineTrip(member);
    assertThat(back.getRedirectedUrl()).isEqualTo("/participate/" + form.eventId);
    Cookie session = cookie(setCookie(back, PARTICIPANT_COOKIE));
    mvc.perform(get("/api/v1/participant/me").cookie(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.participantId").value(older));
    assertThat(people(session).get("family")).hasSize(2);
  }

  @Test
  void withoutAnEventCancelAndForgedStateFail() throws Exception {
    MockHttpServletResponse start =
        mvc.perform(get("/api/v1/public/kakao")).andReturn().getResponse();
    Map<String, String> q = query(URI.create(start.getRedirectedUrl()));
    Cookie stateCookie = cookie(setCookie(start, KakaoCookies.STATE));
    assertThat(
            callback("error=access_denied&state=" + q.get("state"), stateCookie).getRedirectedUrl())
        .isEqualTo("/participate?kakao=cancelled");
    assertThat(
            callback("error=access_denied&state=" + q.get("state"), stateCookie).getRedirectedUrl())
        .isEqualTo("/participate?kakao=failed");

    // An event's state cannot be replayed as a start without an event, nor the other way.
    Opened form = acceptingForm("Mine forged owner");
    MockHttpServletResponse eventStart =
        mvc.perform(get(startPath(form))).andReturn().getResponse();
    Map<String, String> eq = query(URI.create(eventStart.getRedirectedUrl()));
    String code = codeFrom(approve(eq.get("state"), eq.get("nonce"), "mine-forged"));
    Cookie forged = new Cookie(KakaoCookies.STATE, "mine." + eq.get("state"));
    assertThat(callback("code=" + code + "&state=" + eq.get("state"), forged).getRedirectedUrl())
        .isEqualTo("/participate?kakao=failed");
  }

  /** Applies to the event's form as this Kakao account; returns the participant id. */
  private String applyWithKakao(Opened form, String member, String name, String phone)
      throws Exception {
    Cookie ticket = cookie(setCookie(trip(form, member), KakaoCookies.TICKET));
    return json.readTree(
            mvc.perform(submit(form, name, phone, "\"kakao\":true", ticket))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("participantId")
        .asString();
  }

  /** The landing's start without an event → fake consent → callback, as one browser. */
  private MockHttpServletResponse mineTrip(String member) throws Exception {
    MockHttpServletResponse start =
        mvc.perform(get("/api/v1/public/kakao")).andReturn().getResponse();
    Map<String, String> q = query(URI.create(start.getRedirectedUrl()));
    String code = codeFrom(approve(q.get("state"), q.get("nonce"), member));
    return callback(
        "code=" + code + "&state=" + q.get("state"), cookie(setCookie(start, KakaoCookies.STATE)));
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
