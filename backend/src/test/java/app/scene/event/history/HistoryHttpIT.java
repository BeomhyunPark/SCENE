package app.scene.event.history;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.CheckIns;
import app.scene.support.PostgresTestcontainer;
import app.scene.support.StableText;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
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
 * Event history (I7 #280, DEC-094). The list reads the logs other commands already write: check-in
 * and cancel go through the real HTTP path here, the other logs are inserted as their writers store
 * them (those writers have their own tests). Nothing is written by reading.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class HistoryHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";
  private static final String PHONE = "010-4321-8765";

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
  void listsEveryKindNewestFirstWithWhoAndWhatOnly() throws Exception {
    World w = world();
    UUID manager = w.operator("박매니저", "MANAGER");
    Person kim = w.participant("김하나", PHONE);
    Person lee = w.participant("이둘", "010-2222-3333");

    // Real check-in and cancel (with a reason that must not show up).
    JsonNode checkedIn =
        json.readTree(
            ok(
                write(
                    post(w.path("/check-ins")),
                    w.owner,
                    "k-1",
                    "{\"mode\":\"MANUAL\",\"participantId\":\"" + kim.id + "\"}")));
    String checkInId = checkedIn.get("checkIn").get("checkInId").asString();
    ok(
        write(
            post(w.path("/check-ins/" + checkInId + "/cancel")),
            login(manager),
            "c-1",
            "{\"reason\":\"잘못 찍은 사유\"}"));

    Instant t = Instant.now().plusSeconds(60);
    UUID g1 = w.group("1조");
    UUID g2 = w.group("2조");
    UUID gone = UUID.randomUUID();
    w.groupLog(kim.id, null, g1, false, false, "MOVE", manager, t.plusSeconds(1));
    w.groupLog(kim.id, g1, g2, false, false, "MOVE", manager, t.plusSeconds(2));
    w.groupLog(kim.id, g2, g2, false, true, "LEADER", manager, t.plusSeconds(3));
    w.groupLog(lee.id, gone, null, false, false, "GROUP_DELETED", w.ownerId, t.plusSeconds(4));
    w.groupLog(lee.id, g1, null, false, false, "WITHDRAWN", w.ownerId, t.plusSeconds(5));
    UUID room = w.room("201호");
    w.roomLog(kim.id, null, room, "MOVE", manager, t.plusSeconds(6));
    w.roomLog(lee.id, room, null, "WITHDRAWN", null, t.plusSeconds(7));
    w.audit("GROUPS_PUBLISHED", "{}", manager, t.plusSeconds(8));
    UUID notice = w.notice("버스 시간 안내");
    w.audit("NOTICE_PUBLISHED", "{\"noticeId\":\"" + notice + "\"}", w.ownerId, t.plusSeconds(9));
    // Kept in their own logs, so the audit copies are not listed twice.
    w.audit("CHECKIN_CREATED", "{}", w.ownerId, t.plusSeconds(10));
    w.audit("APPLICATION_REVISED_BY_OPERATOR", "{}", w.ownerId, t.plusSeconds(10));
    w.audit("EVENT_USER_ROLE_CHANGED", "{}", w.ownerId, t.plusSeconds(10));
    UUID revised = w.revise(kim, 2, "PARTICIPANT", null, "[\"이동 수단\",\"식사\"]", t.plusSeconds(11));
    w.revise(kim, 3, "OPERATOR", manager, "[\"숙박\"]", t.plusSeconds(12));
    w.statusLog(lee, "WITHDRAWN", "OPERATOR", w.ownerId, t.plusSeconds(13));
    w.statusLog(lee, "RESTORED", "PARTICIPANT", null, t.plusSeconds(14));

    String body = ok(read(w.owner, w.path("/history")));
    assertThat(StableText.of(body)).doesNotContain(PHONE, "잘못 찍은 사유", "8765");
    JsonNode items = json.readTree(body).get("items");
    List<String> kinds = new ArrayList<>();
    items.forEach(item -> kinds.add(item.get("kind").asString()));
    assertThat(kinds)
        .containsExactly(
            "APPLICATION_RESTORED",
            "APPLICATION_WITHDRAWN",
            "APPLICATION_REVISED",
            "APPLICATION_REVISED",
            "NOTICE_PUBLISHED",
            "GROUPS_PUBLISHED",
            "ROOM_MOVED",
            "GROUP_DELETED",
            "GROUP_LEADER_SET",
            "GROUP_MOVED",
            "GROUP_MOVED",
            "CHECKIN_CANCELLED",
            "CHECKED_IN");
    assertThat(json.readTree(body).get("nextCursor").isNull()).isTrue();

    JsonNode restored = items.get(0);
    assertThat(restored.propertyNames())
        .containsExactly(
            "entryId",
            "kind",
            "category",
            "occurredAt",
            "actor",
            "participant",
            "from",
            "to",
            "notice",
            "changedFields",
            "changes");
    assertThat(restored.get("category").asString()).isEqualTo("APPLICATION");
    assertThat(restored.get("actor").get("type").asString()).isEqualTo("PARTICIPANT");
    assertThat(restored.get("actor").get("name").asString()).isEqualTo("이둘");
    assertThat(restored.get("participant").get("name").asString()).isEqualTo("이둘");
    assertThat(restored.get("participant").get("applicationId").asString())
        .isEqualTo(lee.applicationId.toString());

    JsonNode byOperator = items.get(2);
    assertThat(byOperator.get("actor").get("name").asString()).isEqualTo("박매니저");
    assertThat(byOperator.get("changedFields").get(0).asString()).isEqualTo("숙박");
    JsonNode byParticipant = items.get(3);
    assertThat(byParticipant.get("actor").get("type").asString()).isEqualTo("PARTICIPANT");
    assertThat(byParticipant.get("changedFields").toString()).isEqualTo("[\"이동 수단\",\"식사\"]");
    // Every line of a person opens their current application (revision 3 here).
    UUID current = w.currentApplication(kim.id);
    assertThat(current).isNotEqualTo(revised);
    assertThat(byParticipant.get("participant").get("applicationId").asString())
        .isEqualTo(current.toString());

    JsonNode published = items.get(4);
    assertThat(published.get("category").asString()).isEqualTo("PUBLICATION");
    assertThat(published.get("participant").isNull()).isTrue();
    assertThat(published.get("notice").get("noticeId").asString()).isEqualTo(notice.toString());
    assertThat(published.get("notice").get("title").asString()).isEqualTo("버스 시간 안내");
    assertThat(published.get("actor").get("name").asString()).isEqualTo("Owner");

    JsonNode roomMoved = items.get(6);
    assertThat(roomMoved.get("from").isNull()).isTrue();
    assertThat(roomMoved.get("to").asString()).isEqualTo("201호");
    JsonNode deleted = items.get(7);
    assertThat(deleted.get("from").isNull()).isTrue();
    assertThat(deleted.get("participant").get("name").asString()).isEqualTo("이둘");
    JsonNode leader = items.get(8);
    assertThat(leader.get("from").isNull()).isTrue();
    assertThat(leader.get("to").asString()).isEqualTo("2조");
    JsonNode moved = items.get(9);
    assertThat(moved.get("from").asString()).isEqualTo("1조");
    assertThat(moved.get("to").asString()).isEqualTo("2조");

    JsonNode cancelled = items.get(11);
    assertThat(cancelled.get("category").asString()).isEqualTo("CHECKIN");
    assertThat(cancelled.get("actor").get("type").asString()).isEqualTo("OPERATOR");
    assertThat(cancelled.get("actor").get("name").asString()).isEqualTo("박매니저");
    assertThat(cancelled.get("participant").get("name").asString()).isEqualTo("김하나");
    assertThat(items.get(12).get("actor").get("name").asString()).isEqualTo("Owner");

    // Filters keep only their own kinds.
    assertThat(kinds(w.owner, w.path("/history?category=GROUP")))
        .containsExactly("GROUP_DELETED", "GROUP_LEADER_SET", "GROUP_MOVED", "GROUP_MOVED");
    assertThat(kinds(w.owner, w.path("/history?category=CHECKIN")))
        .containsExactly("CHECKIN_CANCELLED", "CHECKED_IN");
    assertThat(kinds(w.owner, w.path("/history?category=ROOM"))).containsExactly("ROOM_MOVED");
    assertThat(kinds(w.owner, w.path("/history?category=PUBLICATION")))
        .containsExactly("NOTICE_PUBLISHED", "GROUPS_PUBLISHED");
    assertThat(kinds(w.owner, w.path("/history?category=APPLICATION")))
        .containsExactly(
            "APPLICATION_RESTORED",
            "APPLICATION_WITHDRAWN",
            "APPLICATION_REVISED",
            "APPLICATION_REVISED");

    // Another event's lines never show.
    World other = world();
    Person stranger = other.participant("남의 참가자", "010-9999-0000");
    other.groupLog(stranger.id, null, other.group("다른 조"), false, false, "MOVE", other.ownerId, t);
    assertThat(ok(read(w.owner, w.path("/history")))).doesNotContain("남의 참가자", "다른 조");
  }

  @Test
  void pagesWithAKeysetCursorThatNewLinesDoNotShift() throws Exception {
    World w = world();
    Person kim = w.participant("김하나", PHONE);
    UUID g = w.group("1조");
    Instant base = Instant.parse("2027-01-22T05:00:00Z");
    // 205 lines, some sharing the same instant across two sources.
    for (int i = 0; i < 200; i++) {
      w.groupLog(kim.id, null, g, false, false, "MOVE", w.ownerId, base.plusSeconds(i));
    }
    for (int i = 0; i < 5; i++) {
      w.audit("SCHEDULE_PUBLISHED", "{}", w.ownerId, base.plusSeconds(100));
    }

    Set<String> seen = new HashSet<>();
    String cursor = null;
    int pages = 0;
    Instant previous = Instant.MAX;
    do {
      String path = w.path("/history?limit=50" + (cursor == null ? "" : "&cursor=" + cursor));
      JsonNode page = json.readTree(ok(read(w.owner, path)));
      for (JsonNode item : page.get("items")) {
        assertThat(seen.add(item.get("entryId").asString())).isTrue();
        Instant at = Instant.parse(item.get("occurredAt").asString());
        assertThat(at).isBeforeOrEqualTo(previous);
        previous = at;
      }
      if (pages == 0) {
        // A line written after the first page is newer and never enters later pages.
        w.groupLog(kim.id, g, null, false, false, "MOVE", w.ownerId, base.plusSeconds(10_000));
      }
      cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asString();
      pages++;
    } while (cursor != null);
    assertThat(seen).hasSize(205);
    assertThat(pages).isEqualTo(5);
  }

  @Test
  void aRevisionShowsItsAnswersBeforeAndAfterToWhoMayReadApplicants() throws Exception {
    World w = world();
    Person kim = w.participant("김하나", PHONE);
    UUID stay =
        w.field(
            "숙박",
            "SINGLE_CHOICE",
            "{\"options\":[{\"optionId\":\"two\",\"label\":\"2박\"},"
                + "{\"optionId\":\"one\",\"label\":\"1박\"}]}");
    UUID memo = w.field("알레르기", "SHORT_TEXT", "{}");
    UUID phone = w.field("보호자 연락처", "SHORT_TEXT", "{\"format\":\"PHONE\"}");
    w.answer(kim.applicationId, stay, "{\"optionId\":\"two\"}");
    w.answer(kim.applicationId, phone, "{\"text\":\"010-1111-2222\"}");
    Instant t = Instant.parse("2027-01-22T05:00:00Z");
    UUID revised = w.revise(kim, 2, "PARTICIPANT", null, "[\"숙박\"]", t);
    jdbc.update(
        "UPDATE applications SET changes = ?::jsonb WHERE id = ?",
        "[{\"key\":\"FIELD\",\"fieldId\":\""
            + stay
            + "\",\"label\":\"숙박\"},{\"key\":\"FIELD\",\"fieldId\":\""
            + memo
            + "\",\"label\":\"알레르기\"},{\"key\":\"FIELD\",\"fieldId\":\""
            + phone
            + "\",\"label\":\"보호자 연락처\"}]",
        revised);
    w.answer(revised, stay, "{\"optionId\":\"one\"}");
    w.answer(revised, memo, "{\"text\":\"땅콩\"}");
    w.answer(revised, phone, "{\"text\":\"010-3333-4444\"}");

    String body = ok(read(w.owner, w.path("/history")));
    JsonNode line = json.readTree(body).get("items").get(0);
    assertThat(line.get("kind").asString()).isEqualTo("APPLICATION_REVISED");
    assertThat(line.get("changedFields").toString()).isEqualTo("[\"숙박\",\"알레르기\",\"보호자 연락처\"]");
    JsonNode changes = line.get("changes");
    assertThat(changes).hasSize(3);
    assertThat(changes.get(0).get("label").asString()).isEqualTo("숙박");
    assertThat(changes.get(0).get("from").asString()).isEqualTo("2박");
    assertThat(changes.get(0).get("to").asString()).isEqualTo("1박");
    // No answer before reads as an empty text.
    assertThat(changes.get(1).get("from").asString()).isEmpty();
    assertThat(changes.get(1).get("to").asString()).isEqualTo("땅콩");
    // A phone question keeps its label only: the history never shows a contact.
    assertThat(changes.get(2).get("label").asString()).isEqualTo("보호자 연락처");
    assertThat(changes.get(2).get("from").isNull()).isTrue();
    assertThat(changes.get(2).get("to").isNull()).isTrue();
    assertThat(StableText.of(body)).doesNotContain("1111", "2222", "3333", "4444");

    // Without PARTICIPANT_READ the line keeps the labels and carries no answers.
    UUID manager = w.operator("Manager", "MANAGER");
    w.effect(manager, "PARTICIPANT_READ", "REVOKE");
    String narrow = ok(read(login(manager), w.path("/history")));
    JsonNode same = json.readTree(narrow).get("items").get(0);
    assertThat(same.get("changedFields")).hasSize(3);
    assertThat(same.get("changes")).isEmpty();
    assertThat(narrow).doesNotContain("2박", "땅콩");
  }

  @Test
  void ownerAndManagerReadStaffDoesNotUnlessGranted() throws Exception {
    World w = world();
    UUID manager = w.operator("Manager", "MANAGER");
    UUID staff = w.operator("Staff", "STAFF");
    UUID granted = w.operator("Granted staff", "STAFF");
    w.effect(granted, "AUDIT_LOG_READ", "GRANT");
    UUID revoked = w.operator("Revoked manager", "MANAGER");
    w.effect(revoked, "AUDIT_LOG_READ", "REVOKE");
    UUID admin = w.user("Space admin");
    w.member(admin, "ADMIN");

    ok(read(w.owner, w.path("/history")));
    ok(read(login(manager), w.path("/history")));
    ok(read(login(granted), w.path("/history")));
    problem(read(login(staff), w.path("/history")), 403, "FORBIDDEN");
    problem(read(login(revoked), w.path("/history")), 403, "FORBIDDEN");
    problem(read(login(admin), w.path("/history")), 403, "FORBIDDEN");

    UUID outsider = w.user("Outsider");
    problem(read(login(outsider), w.path("/history")), 404, "RESOURCE_NOT_FOUND");
    problem(
        read(w.owner, "/api/v1/operator/events/" + UUID.randomUUID() + "/history"),
        404,
        "RESOURCE_NOT_FOUND");

    // Ended and archived events are still readable.
    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    ok(read(login(manager), w.path("/history")));

    int audits =
        jdbc.queryForObject(
            "SELECT count(*) FROM audit_logs WHERE event_id = ?", Integer.class, w.eventId);
    mvc.perform(read(w.owner, w.path("/history")))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"));
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE event_id = ?", Integer.class, w.eventId))
        .isEqualTo(audits);
  }

  @Test
  void rejectsBadQueryValues() throws Exception {
    World w = world();
    problem(read(w.owner, w.path("/history?category=NOPE")), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("category"));
    problem(read(w.owner, w.path("/history?limit=0")), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("limit"));
    problem(read(w.owner, w.path("/history?limit=101")), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("limit"));
    problem(read(w.owner, w.path("/history?cursor=%%%")), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("cursor"));
    problem(read(w.owner, w.path("/history?cursor=bm9wZQ")), 400, "VALIDATION_FAILED")
        .andExpect(jsonPath("$.errors[0].field").value("cursor"));
  }

  private List<String> kinds(Cookie session, String path) throws Exception {
    List<String> kinds = new ArrayList<>();
    json.readTree(ok(read(session, path)))
        .get("items")
        .forEach(item -> kinds.add(item.get("kind").asString()));
    return kinds;
  }

  private static MockHttpServletRequestBuilder read(Cookie session, String path) {
    return get(path).cookie(session);
  }

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String key, String body) {
    request.cookie(session, csrf()).header(CSRF_HEADER, CSRF);
    if (key != null) {
      request.header("Idempotency-Key", key);
    }
    return request.contentType(MediaType.APPLICATION_JSON).content(body);
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private org.springframework.test.web.servlet.ResultActions problem(
      MockHttpServletRequestBuilder request, int httpStatus, String code) throws Exception {
    return mvc.perform(request)
        .andExpect(status().is(httpStatus))
        .andExpect(jsonPath("$.code").value(code));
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

  private static Cookie csrf() {
    return new Cookie(CSRF_COOKIE, CSRF);
  }

  private World world() throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, 'Home')", spaceId);
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, 'Owner')", ownerId);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        mvc.perform(
                post("/api/v1/operator/spaces/" + spaceId + "/events")
                    .cookie(owner, csrf())
                    .header(CSRF_HEADER, CSRF)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"수련회\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID eventId = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update("UPDATE events SET lifecycle_status = 'ACTIVE' WHERE id = ?", eventId);
    CheckIns.dayReached(jdbc, eventId);
    UUID formId =
        jdbc.queryForList("SELECT id FROM forms WHERE event_id = ?", UUID.class, eventId).stream()
            .findFirst()
            .orElse(null);
    if (formId == null) {
      formId = UUID.randomUUID();
      jdbc.update(
          "INSERT INTO forms (id, space_id, event_id) VALUES (?, ?, ?)", formId, spaceId, eventId);
    }
    return new World(spaceId, eventId, formId, ownerId, owner);
  }

  private record Person(UUID id, UUID applicationId) {}

  private final class World {
    final UUID spaceId;
    final UUID eventId;
    final UUID formId;
    final UUID ownerId;
    final Cookie owner;

    World(UUID spaceId, UUID eventId, UUID formId, UUID ownerId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.formId = formId;
      this.ownerId = ownerId;
      this.owner = owner;
    }

    String path(String suffix) {
      return "/api/v1/operator/events/" + eventId + suffix;
    }

    UUID user(String name) {
      UUID id = UUID.randomUUID();
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
      return id;
    }

    void member(UUID userId, String role) {
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, ?)", spaceId, userId, role);
    }

    UUID operator(String name, String role) {
      UUID id = user(name);
      member(id, "MEMBER");
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
    }

    void effect(UUID userId, String permission, String effect) {
      jdbc.update(
          """
          INSERT INTO event_user_permissions (
            space_id, event_id, user_id, permission, effect, granted_by, granted_at)
          VALUES (?, ?, ?, ?, ?, ?, now())
          """,
          spaceId,
          eventId,
          userId,
          permission,
          effect,
          ownerId);
    }

    Person participant(String name, String phone) {
      UUID id = UUID.randomUUID();
      String digits = phone.replaceAll("[^0-9]", "");
      jdbc.update(
          """
          INSERT INTO participants (
            id, space_id, event_id, name, phone, phone_hash, phone_last4, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          phone,
          "h".repeat(64),
          digits.substring(digits.length() - 4));
      UUID applicationId = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id)
          VALUES (?, ?, ?, ?, 'SUBMITTED', now() - interval '1 day', ?)
          """,
          applicationId,
          spaceId,
          eventId,
          formId,
          id);
      return new Person(id, applicationId);
    }

    /** Stores revision {@code revision} the way an edit does: the previous one is superseded. */
    UUID revise(Person person, int revision, String by, UUID userId, String labels, Instant at) {
      UUID previous = currentApplication(person.id);
      jdbc.update("UPDATE applications SET status = 'SUPERSEDED' WHERE id = ?", previous);
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO applications (
            id, space_id, event_id, form_id, status, submitted_at, participant_id, revision,
            previous_application_id, revised_by, revised_by_user_id, changes)
          VALUES (?, ?, ?, ?, 'SUBMITTED', ?, ?, ?, ?, ?, ?,
            (SELECT jsonb_agg(jsonb_build_object('fieldId', gen_random_uuid(), 'label', l))
             FROM jsonb_array_elements_text(?::jsonb) l))
          """,
          id,
          spaceId,
          eventId,
          formId,
          Timestamp.from(at),
          person.id,
          revision,
          previous,
          by,
          userId,
          labels);
      return id;
    }

    UUID field(String label, String answerType, String config) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO fields (
            id, space_id, event_id, form_id, kind, label, position, answer_type, required, config)
          VALUES (?, ?, ?, ?, 'CUSTOM', ?,
            (SELECT coalesce(max(position), -1) + 1 FROM fields WHERE form_id = ?),
            ?, false, ?::jsonb)
          """,
          id,
          spaceId,
          eventId,
          formId,
          label,
          formId,
          answerType,
          config);
      return id;
    }

    void answer(UUID applicationId, UUID fieldId, String value) {
      jdbc.update(
          """
          INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES (?, ?, ?, ?, ?, ?::jsonb)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          applicationId,
          fieldId,
          value);
    }

    UUID currentApplication(UUID participantId) {
      return jdbc.queryForObject(
          "SELECT id FROM applications WHERE participant_id = ? ORDER BY revision DESC LIMIT 1",
          UUID.class,
          participantId);
    }

    void statusLog(Person person, String action, String kind, UUID userId, Instant at) {
      jdbc.update(
          """
          INSERT INTO application_status_logs (
            id, space_id, event_id, participant_id, application_id, action, reason, actor_kind,
            actor_user_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          person.id,
          currentApplication(person.id),
          action,
          "WITHDRAWN".equals(action) ? "개인 사정 사유" : null,
          kind,
          userId,
          Timestamp.from(at));
    }

    UUID group(String name) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO groups (
            id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, 0, 0, ?, now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          ownerId);
      return id;
    }

    void groupLog(
        UUID participantId,
        UUID from,
        UUID to,
        boolean leaderBefore,
        boolean leaderAfter,
        String cause,
        UUID actor,
        Instant at) {
      jdbc.update(
          """
          INSERT INTO group_assignment_logs (
            id, space_id, event_id, participant_id, from_group_id, to_group_id, leader_before,
            leader_after, cause, actor_user_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          participantId,
          from,
          to,
          leaderBefore,
          leaderAfter,
          cause,
          actor,
          Timestamp.from(at));
    }

    UUID room(String name) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO rooms (
            id, space_id, event_id, name, sort_order, version, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, 0, 0, ?, now(), now())
          """,
          id,
          spaceId,
          eventId,
          name,
          ownerId);
      return id;
    }

    void roomLog(UUID participantId, UUID from, UUID to, String cause, UUID actor, Instant at) {
      jdbc.update(
          """
          INSERT INTO room_assignment_logs (
            id, space_id, event_id, participant_id, from_room_id, to_room_id, cause,
            actor_user_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          participantId,
          from,
          to,
          cause,
          actor,
          Timestamp.from(at));
    }

    UUID notice(String title) {
      UUID id = UUID.randomUUID();
      jdbc.update(
          """
          INSERT INTO notices (
            id, space_id, event_id, title, body, audience, status, version, published_at,
            created_by, created_at, updated_by, updated_at)
          VALUES (?, ?, ?, ?, '본문', '[{"type":"ALL"}]'::jsonb, 'PUBLISHED', 1, now(),
            ?, now(), ?, now())
          """,
          id,
          spaceId,
          eventId,
          title,
          ownerId,
          ownerId);
      return id;
    }

    void audit(String action, String detail, UUID actor, Instant at) {
      jdbc.update(
          """
          INSERT INTO audit_logs (id, space_id, event_id, actor_user_id, action, detail, occurred_at)
          VALUES (?, ?, ?, ?, ?, ?::jsonb, ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          actor,
          action,
          detail,
          Timestamp.from(at));
    }
  }
}
