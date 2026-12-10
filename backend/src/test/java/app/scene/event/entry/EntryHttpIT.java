package app.scene.event.entry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.ratelimit.InMemoryRateLimiter;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The event's short participant address (#555): one stable code per event for operators who may
 * read it, and a public read that names the form only while applications are open.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EntryHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired InMemoryRateLimiter limiter;

  MockMvc mvc;

  @BeforeEach
  void mockMvc() {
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
  void anOperatorGetsOneCodeThatStaysAndOthersDoNot() throws Exception {
    Held event = openEvent("Entry owner");
    String code = code(event);
    assertThat(code).matches("^[2-9A-HJKMNP-Z]{6}$");
    assertThat(code(event)).isEqualTo(code);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM event_entry_codes WHERE event_id = ?",
                Integer.class,
                event.eventId))
        .isEqualTo(1);

    Held other = openEvent("Other owner");
    assertThat(code(other)).isNotEqualTo(code);
    mvc.perform(entry(event.eventId).cookie(other.owner))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    mvc.perform(entry(UUID.randomUUID()).cookie(event.owner))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    mvc.perform(entry(event.eventId)).andExpect(status().isUnauthorized());
  }

  @Test
  void theCodeNamesTheFormOnlyWhileApplicationsAreOpen() throws Exception {
    Held event = openEvent("Entry form owner");
    String code = code(event);

    JsonNode before = resolve(code);
    assertThat(before.propertyNames()).containsExactly("eventId", "formId");
    assertThat(before.get("eventId").asString()).isEqualTo(event.eventId.toString());
    assertThat(before.get("formId").isNull()).isTrue();

    UUID formId = createForm(event);
    assertThat(resolve(code).get("formId").isNull()).isTrue();
    ok(
        write(
            post("/api/v1/operator/events/" + event.eventId + "/activate"),
            event.owner,
            "{\"expectedLifecycleVersion\":0}"));
    acceptApplications(event, formId, true);
    // Typed in lower case from a poster still opens it.
    assertThat(resolve(code.toLowerCase()).get("formId").asString()).isEqualTo(formId.toString());

    acceptApplications(event, formId, false);
    JsonNode closed = resolve(code);
    assertThat(closed.get("eventId").asString()).isEqualTo(event.eventId.toString());
    assertThat(closed.get("formId").isNull()).isTrue();
  }

  @Test
  void theCodeFollowsThePeriodAndTheEventStatusNotOnlyTheSwitch() throws Exception {
    Held event = openEvent("Entry period owner");
    String code = code(event);
    UUID formId = createForm(event);
    ok(
        write(
            post("/api/v1/operator/events/" + event.eventId + "/activate"),
            event.owner,
            "{\"expectedLifecycleVersion\":0}"));

    // Taking applications: the form.
    acceptApplications(event, formId, true);
    assertThat(resolve(code).get("formId").asString()).isEqualTo(formId.toString());

    // Closed by the switch: sign-in.
    acceptApplications(event, formId, false);
    assertThat(resolve(code).get("formId").isNull()).isTrue();

    // Switch on, closing time passed: sign-in, not a dead-end form.
    acceptApplications(event, formId, true);
    period(formId, "now() - interval '2 days'", "now() - interval '1 minute'");
    assertThat(resolve(code).get("formId").isNull()).isTrue();

    // Switch on, opening time ahead: still the form, which says when it opens.
    period(formId, "now() + interval '1 day'", "now() + interval '2 days'");
    assertThat(resolve(code).get("formId").asString()).isEqualTo(formId.toString());

    // Inside the period: the form.
    period(formId, "now() - interval '1 day'", "now() + interval '1 day'");
    assertThat(resolve(code).get("formId").asString()).isEqualTo(formId.toString());

    // Ended with the switch still on: sign-in.
    ok(
        write(
            post("/api/v1/operator/events/" + event.eventId + "/end"),
            event.owner,
            "{\"expectedLifecycleVersion\":1}"));
    assertThat(resolve(code).get("formId").isNull()).isTrue();
  }

  private void period(UUID formId, String opensAt, String closesAt) {
    jdbc.update(
        "UPDATE forms SET opens_at = " + opensAt + ", closes_at = " + closesAt + " WHERE id = ?",
        formId);
  }

  @Test
  void anAddressThatMissesTooOftenWaitsEvenForARealCode() throws Exception {
    Held event = openEvent("Entry limit owner");
    String code = code(event);
    mvc.perform(get("/api/v1/public/entries/not-a-code"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    for (int i = 2; i < EntryService.MISS_LIMIT; i++) {
      mvc.perform(get("/api/v1/public/entries/ZZZZZ" + (i % 8 + 2)))
          .andExpect(status().isNotFound());
    }
    // One miss short of the limit, and hits do not count toward it.
    resolve(code);
    resolve(code);
    mvc.perform(get("/api/v1/public/entries/ZZZZZZ")).andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/public/entries/" + code))
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
  }

  private String code(Held event) throws Exception {
    return json.readTree(ok(entry(event.eventId).cookie(event.owner))).get("code").asString();
  }

  private JsonNode resolve(String code) throws Exception {
    return json.readTree(ok(get("/api/v1/public/entries/" + code)));
  }

  private static MockHttpServletRequestBuilder entry(UUID eventId) {
    return get("/api/v1/operator/events/" + eventId + "/entry");
  }

  private void acceptApplications(Held event, UUID formId, boolean open) throws Exception {
    ok(
        write(
            patch("/api/v1/operator/events/" + event.eventId + "/forms/" + formId),
            event.owner,
            "{\"acceptingApplications\":" + open + "}"));
  }

  private UUID createForm(Held event) throws Exception {
    String created =
        mvc.perform(
                write(
                    post("/api/v1/operator/events/" + event.eventId + "/forms"), event.owner, "{}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(json.readTree(created).get("formId").asString());
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private Held openEvent(String memberName) throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID memberId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home");
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", memberId, memberName);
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
    assertThat(owner).isNotNull();
    String created =
        mvc.perform(
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"행사\",\"startDate\":\"2060-03-01\",\"endDate\":\"2060-03-03\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return new Held(UUID.fromString(json.readTree(created).get("eventId").asString()), owner);
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private record Held(UUID eventId, Cookie owner) {}
}
