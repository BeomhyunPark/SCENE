package app.scene.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.ParticipantSessions;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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
 * Each event's words (#1302, DEC-142): 또래·집회·조 unless the create body or a patch names others. An
 * event that never chose keeps NULL columns and reads exactly as before. The 또래 question asks what
 * the word says and is locked with the first application; the generated questions and the default
 * group names follow a new word.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventWordsHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  /** Friday to Sunday: dinner and worship, three meals and worship, breakfast. */
  private static final String SETUP =
      "{\"gender\":false,\"middleGroup\":false,\"cell\":false,"
          + "\"attendance\":{\"partial\":true,\"worshipOnly\":true,\"mode\":\"SLOTS\"},"
          + "\"schedule\":["
          + "{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}],"
          + "\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,\"car\":false,"
          + "\"publicTransit\":false,\"support\":false}}";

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
  void anEventThatNamesNoWordsReadsAsBeforeAndStoresNull() throws Exception {
    World w = world(null);
    JsonNode words = detail(w).get("words");
    assertThat(words.get("cohort").asString()).isEqualTo("COHORT");
    assertThat(words.get("meeting").asString()).isEqualTo("GATHERING");
    assertThat(words.get("group").asString()).isEqualTo("GROUP");
    assertThat(columns(w)).containsExactly(null, null, null);

    // The 또래 question is the one every event had.
    JsonNode cohort = cohortField(w, openForm(w));
    assertThat(cohort.get("label").asString()).isEqualTo("또래");
    assertThat(cohort.get("description").asString()).isEqualTo("출생연도 뒤 두 자리를 적어 주세요.");
    assertThat(cohort.get("config").get("maxLength").asInt()).isEqualTo(2);
    assertThat(cohort.get("config").get("format").asString()).isEqualTo("DIGITS");
    assertThat(cohort.get("config").get("placeholder").asString()).isEqualTo("예: 94");
    assertThat(cohort.get("config").has("minLength")).isFalse();

    // Naming the first values stores NULL too.
    ok(
        write(
            patch(w.path("")),
            w.owner,
            "{\"words\":{\"cohort\":\"COHORT\",\"meeting\":\"GATHERING\",\"group\":\"GROUP\"}}"));
    assertThat(columns(w)).containsExactly(null, null, null);
  }

  @Test
  void theCreateBodyNamesTheWordsAndTheFormAsksThem() throws Exception {
    World w = world("{\"cohort\":\"AGE\",\"meeting\":\"WORSHIP\",\"group\":\"CLASS\"}");
    JsonNode words = detail(w).get("words");
    assertThat(words.get("cohort").asString()).isEqualTo("AGE");
    assertThat(words.get("meeting").asString()).isEqualTo("WORSHIP");
    assertThat(words.get("group").asString()).isEqualTo("CLASS");
    assertThat(columns(w)).containsExactly("AGE", "WORSHIP", "CLASS");

    String formId = openForm(w);
    JsonNode cohort = cohortField(w, formId);
    assertThat(cohort.get("label").asString()).isEqualTo("나이");
    assertThat(cohort.get("config").get("placeholder").asString()).isEqualTo("예: 6");
    assertThat(cohort.get("config").get("minLength").asInt()).isEqualTo(1);

    ok(write(put(w.path("/forms/" + formId + "/setup")), w.owner, SETUP));
    String fields = form(w, formId).get("fields").toString();
    assertThat(fields).contains("예배만 참석").contains("예배").doesNotContain("집회");

    // Default group names say 반: any "N반" is the next number, and "N조" is an own name.
    assertThat(group(w, "3반").get("name").asString()).isEqualTo("1반");
    assertThat(group(w, "5조").get("name").asString()).isEqualTo("5조");
  }

  @Test
  void aPatchRewordsTheQuestionsAndRenamesDefaultGroups() throws Exception {
    World w = world(null);
    String formId = openForm(w);
    ok(write(put(w.path("/forms/" + formId + "/setup")), w.owner, SETUP));
    group(w, "1조");
    group(w, "찬양팀");

    JsonNode patched =
        json.readTree(
            ok(
                write(
                    patch(w.path("")),
                    w.owner,
                    "{\"words\":{\"cohort\":\"GRADE\",\"meeting\":\"SESSION\",\"group\":\"TEAM\"}}")));
    assertThat(patched.get("words").get("group").asString()).isEqualTo("TEAM");
    assertThat(patched.get("name").asString()).isEqualTo("행사");

    JsonNode cohort = cohortField(w, formId);
    assertThat(cohort.get("label").asString()).isEqualTo("학년");
    assertThat(cohort.get("config").get("format").asString()).isEqualTo("NONE");
    assertThat(cohort.get("config").get("placeholder").asString()).isEqualTo("예: 초3");
    String fields = form(w, formId).get("fields").toString();
    assertThat(fields).contains("세션만 참석").doesNotContain("집회");

    List<String> names = new ArrayList<>();
    for (JsonNode group : json.readTree(ok(read(w.path("/group-board"), w.owner))).get("groups")) {
      names.add(group.get("name").asString());
    }
    assertThat(names).containsExactly("1팀", "찬양팀");

    // A key left out keeps its value.
    ok(write(patch(w.path("")), w.owner, "{\"words\":{\"meeting\":\"MEETING\"}}"));
    assertThat(columns(w)).containsExactly("GRADE", "MEETING", "TEAM");
  }

  @Test
  void theCohortWordIsLockedOnceAnApplicationArrives() throws Exception {
    World w = world(null);
    String formId = openForm(w);
    submitted(w, formId);

    mvc.perform(write(patch(w.path("")), w.owner, "{\"words\":{\"cohort\":\"AGE\"}}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("FIELD_LOCKED"));
    assertThat(columns(w)).containsExactly(null, null, null);
    assertThat(cohortField(w, formId).get("label").asString()).isEqualTo("또래");

    // The other words still change.
    ok(
        write(
            patch(w.path("")),
            w.owner,
            "{\"words\":{\"meeting\":\"WORSHIP\",\"group\":\"CLASS\"}}"));
    assertThat(columns(w)).containsExactly(null, "WORSHIP", "CLASS");
  }

  /**
   * A kind picked by mistake (#1343): it changes until the first application and the generated
   * questions name the new kind's place; then it is locked as the 또래 word is.
   */
  @Test
  void theKindChangesUntilTheFirstApplication() throws Exception {
    World w = world(null);
    String formId = openForm(w);
    ok(write(put(w.path("/forms/" + formId + "/setup")), w.owner, SETUP));
    assertThat(form(w, formId).get("fields").toString()).contains("수련회장");

    JsonNode patched =
        json.readTree(ok(write(patch(w.path("")), w.owner, "{\"eventType\":\"CAMP\"}")));
    assertThat(patched.get("eventType").asString()).isEqualTo("CAMP");
    assertThat(storedType(w)).isEqualTo("CAMP");
    assertThat(form(w, formId).get("fields").toString()).contains("캠프장").doesNotContain("수련회장");

    ok(write(patch(w.path("")), w.owner, "{\"eventType\":\"BIBLE_SCHOOL\"}"));
    assertThat(form(w, formId).get("fields").toString()).doesNotContain("캠프장");

    for (String bad : List.of("null", "\"bible_school\"", "\"\"", "3")) {
      mvc.perform(write(patch(w.path("")), w.owner, "{\"eventType\":" + bad + "}"))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("eventType"));
    }

    submitted(w, formId);
    mvc.perform(write(patch(w.path("")), w.owner, "{\"eventType\":\"RETREAT\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("FIELD_LOCKED"));
    assertThat(storedType(w)).isEqualTo("BIBLE_SCHOOL");
    // The same kind again changes nothing and is no conflict.
    ok(write(patch(w.path("")), w.owner, "{\"eventType\":\"BIBLE_SCHOOL\",\"name\":\"새 이름\"}"));
  }

  @Test
  void unknownWordsAreRejected() throws Exception {
    World w = world(null);
    for (Map.Entry<String, String> bad :
        Map.of(
                "{\"cohort\":\"YEAR\"}", "words.cohort",
                "{\"meeting\":\"집회\"}", "words.meeting",
                "{\"group\":null}", "words.group",
                "{\"leader\":\"교사\"}", "words.leader",
                "{}", "words",
                "\"CLASS\"", "words")
            .entrySet()) {
      mvc.perform(write(patch(w.path("")), w.owner, "{\"words\":" + bad.getKey() + "}"))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value(bad.getValue()));
      mvc.perform(
              write(
                  post("/api/v1/operator/spaces/" + w.spaceId + "/events"),
                  w.owner,
                  "{\"name\":\"행사\",\"words\":" + bad.getKey() + "}"))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value(bad.getValue()));
    }
  }

  @Test
  void theParticipantHomeCarriesTheWords() throws Exception {
    World w = world("{\"group\":\"CLASS\"}");
    String formId = openForm(w);
    Cookie session = submitted(w, formId);
    JsonNode home = json.readTree(ok(get("/api/v1/participant/home").cookie(session)));
    JsonNode words = home.get("event").get("words");
    assertThat(words.get("cohort").asString()).isEqualTo("COHORT");
    assertThat(words.get("group").asString()).isEqualTo("CLASS");
  }

  @Test
  void aCopyKeepsTheSourceWords() throws Exception {
    World w = world("{\"cohort\":\"AFFILIATION\",\"meeting\":\"SESSION\"}");
    String copied =
        ok(
            write(
                post(w.path("/copies")),
                w.owner,
                "{\"name\":\"다음 워크숍\",\"startDate\":\"2027-05-07\",\"endDate\":\"2027-05-08\"}"));
    UUID copy = UUID.fromString(json.readTree(copied).get("eventId").asString());
    assertThat(json.readTree(copied).get("words").get("cohort").asString())
        .isEqualTo("AFFILIATION");
    assertThat(
            jdbc.queryForObject("SELECT meeting_word FROM events WHERE id = ?", String.class, copy))
        .isEqualTo("SESSION");
  }

  // ------------------------------------------------------------------ helpers

  private String storedType(World w) {
    return jdbc.queryForObject(
        "SELECT event_type FROM events WHERE id = ?", String.class, w.eventId);
  }

  private List<String> columns(World w) {
    return jdbc.queryForObject(
        "SELECT cohort_word, meeting_word, group_word FROM events WHERE id = ?",
        (rs, i) -> {
          List<String> out = new ArrayList<>();
          out.add(rs.getString(1));
          out.add(rs.getString(2));
          out.add(rs.getString(3));
          return out;
        },
        w.eventId);
  }

  /** A participant with a SUBMITTED application; returns their session. */
  private Cookie submitted(World w, String formId) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO participants (
          id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
        VALUES (?, ?, ?, '가람', '010-0000-0000', ?, '0000', now(), now())
        """,
        id,
        w.spaceId,
        w.eventId,
        "h".repeat(64));
    jdbc.update(
        """
        INSERT INTO applications (
          id, space_id, event_id, form_id, status, submitted_at, participant_id)
        VALUES (?, ?, ?, ?, 'SUBMITTED', now(), ?)
        """,
        UUID.randomUUID(),
        w.spaceId,
        w.eventId,
        UUID.fromString(formId),
        id);
    return ParticipantSessions.open(jdbc, w.spaceId, w.eventId, id);
  }

  private JsonNode group(World w, String name) throws Exception {
    return json.readTree(
            mvc.perform(write(post(w.path("/groups")), w.owner, "{\"name\":\"" + name + "\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString())
        .get("group");
  }

  private String openForm(World w) throws Exception {
    String created =
        mvc.perform(write(post(w.path("/forms")), w.owner, "{}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return json.readTree(created).get("formId").asString();
  }

  private JsonNode form(World w, String formId) throws Exception {
    return json.readTree(ok(read(w.path("/forms/" + formId), w.owner)));
  }

  private JsonNode cohortField(World w, String formId) throws Exception {
    for (JsonNode field : form(w, formId).get("fields")) {
      if ("COHORT".equals(field.path("systemKey").asString(null))) {
        return field;
      }
    }
    throw new AssertionError("no 또래 question");
  }

  private JsonNode detail(World w) throws Exception {
    return json.readTree(ok(read(w.path(""), w.owner)));
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().is2xxSuccessful())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private static MockHttpServletRequestBuilder read(String path, Cookie session) {
    return get(path).cookie(session);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .header("X-Request-Id", "req-" + UUID.randomUUID())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private Cookie login(UUID userId) throws Exception {
    Cookie cookie =
        mvc.perform(
                post("/api/v1/operator/auth/login")
                    .cookie(csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"userId\":\"" + userId + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getCookie(OPERATOR_COOKIE);
    assertThat(cookie).isNotNull();
    return cookie;
  }

  /** A space whose owner created a DRAFT event 2027-01-22–24 with {@code words} when given. */
  private World world(String words) throws Exception {
    UUID spaceId = UUID.randomUUID();
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String body =
        "{\"name\":\"행사\",\"startDate\":\"2027-01-22\",\"endDate\":\"2027-01-24\""
            + (words == null ? "" : ",\"words\":" + words)
            + "}";
    String created =
        mvc.perform(write(post("/api/v1/operator/spaces/" + spaceId + "/events"), owner, body))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_by, enabled_at)"
            + " VALUES (?, ?, 'groups', NULL, now())",
        spaceId,
        eventId);
    return new World(spaceId, eventId, owner);
  }

  private record World(UUID spaceId, UUID eventId, Cookie owner) {
    String path(String suffix) {
      return "/api/v1/operator/events/" + eventId + suffix;
    }
  }
}
