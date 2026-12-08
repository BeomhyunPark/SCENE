package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Registration questions, form setup, and event info are event data (#802): an ENDED event refuses
 * them with {@code EVENT_ENDED}, an ARCHIVED one with {@code EVENT_ARCHIVED}, and nothing is
 * stored. An ACTIVE event still takes them.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventWriteGuardHttpIT {

  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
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
  void formQuestionsAndSetupAreClosedOnceTheEventIsEndedOrArchived() throws Exception {
    Held event = openEvent();
    String created = body(mvc.perform(write(post(forms(event.eventId)), event.owner, "{}")));
    UUID formId = UUID.fromString(json.readTree(created).get("formId").asString());
    String added =
        body(
            mvc.perform(
                write(post(fields(event.eventId, formId)), event.owner, "{\"label\":\"식사\"}")));
    JsonNode fieldList = json.readTree(added).get("fields");
    UUID fieldId = UUID.fromString(fieldList.get(fieldList.size() - 1).get("fieldId").asString());
    int fieldsBefore = fieldCount(formId);

    for (String[] stage :
        new String[][] {{"ENDED", "EVENT_ENDED"}, {"ARCHIVED", "EVENT_ARCHIVED"}}) {
      lifecycle(event.eventId, stage[0]);
      String code = stage[1];
      problem(write(post(fields(event.eventId, formId)), event.owner, "{\"label\":\"x\"}"), code);
      problem(
          write(
              patch(fields(event.eventId, formId) + "/" + fieldId),
              event.owner,
              "{\"label\":\"바꿈\"}"),
          code);
      problem(
          write(put(fields(event.eventId, formId) + "/order"), event.owner, "{\"fieldIds\":[]}"),
          code);
      problem(write(delete(fields(event.eventId, formId) + "/" + fieldId), event.owner, ""), code);
      problem(write(put(forms(event.eventId) + "/" + formId + "/setup"), event.owner, "{}"), code);
      problem(
          write(
              put(forms(event.eventId) + "/" + formId + "/completion-notice"),
              event.owner,
              "{\"text\":\"끝\"}"),
          code);
    }
    assertThat(fieldCount(formId)).isEqualTo(fieldsBefore);
    assertThat(label(fieldId)).isEqualTo("식사");

    lifecycle(event.eventId, "ACTIVE");
    mvc.perform(
            write(
                patch(fields(event.eventId, formId) + "/" + fieldId),
                event.owner,
                "{\"label\":\"바꿈\"}"))
        .andExpect(status().isOk());
    assertThat(label(fieldId)).isEqualTo("바꿈");
  }

  @Test
  void eventInfoIsClosedOnceTheEventIsEndedOrArchived() throws Exception {
    Held event = openEvent();
    for (String[] stage :
        new String[][] {{"ENDED", "EVENT_ENDED"}, {"ARCHIVED", "EVENT_ARCHIVED"}}) {
      lifecycle(event.eventId, stage[0]);
      problem(write(patch(eventPath(event.eventId)), event.owner, "{\"name\":\"새 이름\"}"), stage[1]);
      problem(
          write(
              patch(eventPath(event.eventId)),
              event.owner,
              "{\"startDate\":\"2027-01-15\",\"endDate\":\"2027-01-17\"}"),
          stage[1]);
      assertThat(eventName(event.eventId)).isEqualTo("행사");
    }
    lifecycle(event.eventId, "ACTIVE");
    mvc.perform(write(patch(eventPath(event.eventId)), event.owner, "{\"name\":\"새 이름\"}"))
        .andExpect(status().isOk());
    assertThat(eventName(event.eventId)).isEqualTo("새 이름");
  }

  private void problem(MockHttpServletRequestBuilder request, String code) throws Exception {
    mvc.perform(request)
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value(code))
        .andExpect(header().exists("X-Request-Id"));
  }

  private static String body(org.springframework.test.web.servlet.ResultActions actions)
      throws Exception {
    return actions
        .andExpect(status().is2xxSuccessful())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, new Cookie("XSRF-TOKEN", CSRF))
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", "req-guard")
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private Held openEvent() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID userId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Guard owner')", userId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, userId);
    Cookie owner =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(new Cookie("XSRF-TOKEN", CSRF))
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie("SCENE_SESSION");
    String created =
        body(
            mvc.perform(
                write(
                    post("/api/v1/operator/spaces/" + spaceId + "/events"),
                    owner,
                    "{\"name\":\"행사\"}")));
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    lifecycle(eventId, "ACTIVE");
    return new Held(eventId, owner);
  }

  private void lifecycle(UUID eventId, String status) {
    jdbc.update("UPDATE events SET lifecycle_status = ? WHERE id = ?", status, eventId);
  }

  private String eventName(UUID eventId) {
    return jdbc.queryForObject("SELECT name FROM events WHERE id = ?", String.class, eventId);
  }

  private String label(UUID fieldId) {
    return jdbc.queryForObject("SELECT label FROM fields WHERE id = ?", String.class, fieldId);
  }

  private int fieldCount(UUID formId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM fields WHERE form_id = ?", Integer.class, formId);
  }

  private static String eventPath(UUID eventId) {
    return "/api/v1/operator/events/" + eventId;
  }

  private static String forms(UUID eventId) {
    return eventPath(eventId) + "/forms";
  }

  private static String fields(UUID eventId, UUID formId) {
    return forms(eventId) + "/" + formId + "/fields";
  }

  private record Held(UUID eventId, Cookie owner) {}
}
