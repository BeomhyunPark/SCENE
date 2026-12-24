package app.scene.event.retrospective.draft;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/**
 * "초안 받기" (DEC-101) with a key set and a fake model: what goes out (counts only; no participant or
 * operator name, phone, answer, memo, schedule or task title), what comes back, who may ask, the
 * ENDED rule, the daily limit, failures, and that nothing is saved or logged. No test reaches the
 * API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, RetrospectiveDraftHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class RetrospectiveDraftHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  // Values that must never leave the server.
  private static final String PERSON = "홍길동참가자";
  private static final String PHONE = "010-4321-8765";
  private static final String ANSWER = "땅콩알레르기답변";
  private static final String MEMO = "운영메모비밀";
  private static final String OPERATOR = "김운영자이름";
  private static final String GROUP = "사랑조이름";
  private static final String TASK = "버스기사연락할 일";
  private static final String SCHEDULE = "박목사특강제목";
  private static final String PLACE = "본관대강당장소";
  private static final String NOTICE_PHONE = "010-9999-1234";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  MockMvc mvc;

  @BeforeEach
  void setUp() {
    model.reset();
    mvc =
        MockMvcBuilders.webAppContextSetup(context)
            .addFilters(
                context.getBean(RequestIdFilter.class),
                context.getBean(SessionRepositoryFilter.class))
            .apply(SecurityMockMvcConfigurers.springSecurity())
            .build();
  }

  @Test
  void countsGoOutNamesPhonesAnswersAndMemosDoNot(CapturedOutput output) throws Exception {
    World w = world();
    UUID managerId = w.operator(OPERATOR, "MANAGER");
    Person a = w.participant(PERSON, PHONE);
    w.participant("다른참가자", "010-1111-2222");
    Person c = w.participant("취소참가자", "010-3333-4444");
    jdbc.update("UPDATE applications SET status = 'WITHDRAWN' WHERE id = ?", c.applicationId);
    w.answer(a, ANSWER);
    w.memo(a, MEMO, managerId);
    w.checkIn(a, managerId);
    UUID group = w.group(GROUP);
    w.assign(a, group, true);
    w.groupPublication();
    w.task(TASK, "DONE");
    w.task("둘째 할 일", "TODO");
    w.notice("저녁 시간 변경 문의 " + NOTICE_PHONE, managerId);
    UUID item = UUID.randomUUID();
    w.publication(Instant.parse("2026-12-24T01:00:00Z"), item, "18:00", "{}");
    w.publication(
        Instant.parse("2026-12-26T09:10:00Z"),
        item,
        "18:30",
        """
        {"added":[],"changed":[{"itemId":"%s","title":"%s","fields":["startTime"]}],"removed":[]}
        """
            .formatted(item, SCHEDULE));
    w.end();
    model.answer =
        m ->
            new DraftModel.Reply(
                List.of("신청 2명 중 1명이 도착했어요."),
                List.of("- 저녁 식사 시각을 한 번 바꿨어요."),
                List.of("식사 시각을 미리 정해요."),
                900,
                300);

    draft(w, w.owner)
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.text")
                .value(
                    "잘된 점\n- 신청 2명 중 1명이 도착했어요.\n\n아쉬운 점\n- 저녁 식사 시각을 한 번 바꿨어요."
                        + "\n\n다음에는\n- 식사 시각을 미리 정해요."));

    String sent = model.materials.getFirst();
    assertThat(sent)
        .contains("행사 이름: 수련회")
        .contains("신청: 2명 (신청 취소 1명)")
        .contains("도착 체크인: 1명 (신청한 사람의 50%)")
        .contains("조 편성: 조 1개, 배정 1명, 조장 1명, 참가자에게 공개 1번")
        .contains("그 뒤 다시 공개 1번")
        .contains("변경 1건(1일차 18:30 식사의 시작 시각)")
        .contains("공지: 발행 1개")
        .contains("저녁 시간 변경 문의 [연락처1]")
        .contains("할 일: 2개 중 완료 1개");
    for (String secret :
        List.of(
            PERSON,
            PHONE,
            "4321",
            ANSWER,
            MEMO,
            OPERATOR,
            "Owner",
            GROUP,
            TASK,
            SCHEDULE,
            PLACE,
            NOTICE_PHONE,
            "다른참가자",
            "취소참가자")) {
      assertThat(sent).doesNotContain(secret);
    }
    // Nothing is saved, and neither the material nor the draft is logged.
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM event_retrospectives WHERE event_id = ?",
                Integer.class,
                w.eventId))
        .isZero();
    assertThat(output.getAll())
        .contains("retrospective draft ok")
        .doesNotContain("[연락처1]")
        .doesNotContain("도착했어요");
  }

  @Test
  void whatTheWrapUpScreensKnowGoesOutAndMoneyOnlyToWhoMaySeeIt() throws Exception {
    // DEC-163
    World w = world();
    UUID ownerId =
        jdbc.queryForObject(
            "SELECT user_id FROM members WHERE space_id = ?", UUID.class, w.spaceId);
    UUID managerId = w.operator(OPERATOR, "MANAGER");
    Person a = w.participant(PERSON, PHONE);
    w.task("간식 주문 " + NOTICE_PHONE, "TODO");
    w.task(TASK, "TODO");
    jdbc.update(
        "UPDATE tasks SET due_date = DATE '2026-01-05' WHERE event_id = ? AND title LIKE '간식%'",
        w.eventId);
    jdbc.update(
        "INSERT INTO event_surveys (event_id, space_id, status, questions, version, opened_at,"
            + " updated_by, updated_at) VALUES (?, ?, 'OPEN', '[]'::jsonb, 1, now(), ?, now())",
        w.eventId,
        w.spaceId,
        ownerId);
    jdbc.update(
        "INSERT INTO event_survey_responses (id, space_id, event_id, participant_id, answers,"
            + " submitted_at, updated_at) VALUES (?, ?, ?, ?, '[]'::jsonb, now(), now())",
        UUID.randomUUID(),
        w.spaceId,
        w.eventId,
        a.id);
    jdbc.update(
        "INSERT INTO event_expense_settings (space_id, event_id, budget, version, updated_by,"
            + " updated_at) VALUES (?, ?, 500000, 1, ?, now())",
        w.spaceId,
        w.eventId,
        ownerId);
    jdbc.update(
        "INSERT INTO event_expenses (space_id, event_id, id, client_id, store, amount, category,"
            + " payer, memo, version, created_by, created_at, updated_by, updated_at)"
            + " VALUES (?, ?, ?, ?, ?, 620000, '식비', ?, ?, 1, ?, now(), ?, now())",
        w.spaceId,
        w.eventId,
        UUID.randomUUID(),
        UUID.randomUUID(),
        PLACE,
        OPERATOR,
        MEMO,
        ownerId,
        ownerId);
    jdbc.update(
        "INSERT INTO event_faqs (id, space_id, event_id, question, answer, created_by, created_at,"
            + " updated_by, updated_at) VALUES (?, ?, ?, '주차 되나요?', ?, ?, now(), ?, now())",
        UUID.randomUUID(),
        w.spaceId,
        w.eventId,
        ANSWER,
        ownerId,
        ownerId);
    jdbc.update(
        "INSERT INTO event_user_permissions (space_id, event_id, user_id, permission, effect,"
            + " granted_by, granted_at) VALUES (?, ?, ?, 'FINANCE_READ', 'REVOKE', ?, now())",
        w.spaceId,
        w.eventId,
        managerId,
        ownerId);
    w.end();
    model.answer = m -> new DraftModel.Reply(List.of("좋았어요."), List.of(), List.of(), 1, 1);

    draft(w, w.owner).andExpect(status().isOk());
    draft(w, login(managerId)).andExpect(status().isOk());

    assertThat(model.materials.get(0))
        .contains("- 마감을 넘긴 일: 간식 주문 [연락처")
        .contains("설문: 1명 응답")
        .contains("지출: 모두 620,000원, 예산 500,000원보다 120,000원 많음\n- 식비 620,000원")
        .contains("자주 묻는 질문으로 올린 것: 1개\n- 주차 되나요?");
    assertThat(model.materials.get(1))
        .contains("설문: 1명 응답")
        .contains("- 주차 되나요?")
        .doesNotContain("지출")
        .doesNotContain("예산");
    for (String sent : model.materials) {
      for (String secret : List.of(PERSON, NOTICE_PHONE, TASK, PLACE, OPERATOR, MEMO, ANSWER)) {
        assertThat(sent).doesNotContain(secret);
      }
    }
  }

  @Test
  void afterPrivacyCleanupTheMaterialSaysNothingOfPeopleInsteadOfZeroes() throws Exception {
    World w = world();
    UUID managerId = w.operator(OPERATOR, "MANAGER");
    Person a = w.participant(PERSON, PHONE);
    w.checkIn(a, managerId);
    UUID group = w.group(GROUP);
    w.assign(a, group, true);
    w.groupPublication();
    w.end();
    mvc.perform(
            post("/api/v1/operator/events/" + w.eventId + "/privacy-cleanup")
                .cookie(w.owner, csrf())
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"eventName\":\"수련회\"}"))
        .andExpect(status().isOk());
    model.answer = m -> new DraftModel.Reply(List.of("좋아요"), List.of("아쉬워요"), List.of("다음에"), 1, 1);

    draft(w, w.owner).andExpect(status().isOk());

    String sent = model.materials.getFirst();
    assertThat(sent)
        .doesNotContain("신청: 0명")
        .doesNotContain("도착 체크인: 0명")
        .doesNotContain("배정 0명")
        .doesNotContain("공개 0번")
        .contains("개인정보 삭제 후라 인원 수 없음")
        .contains("조 편성: 조 1개");
  }

  @Test
  void onlyWhoMayWriteTheRetrospectiveAndOnlyWhenEnded() throws Exception {
    World w = world();
    UUID staffId = w.operator("Staff", "STAFF");
    model.answer = m -> new DraftModel.Reply(List.of("좋았어요."), List.of(), List.of(), 1, 1);

    draft(w, w.owner)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("INVALID_STATE_TRANSITION"));
    w.end();
    draft(w, login(staffId))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    draft(w, w.owner)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.text").value("잘된 점\n- 좋았어요."));
    jdbc.update("UPDATE events SET lifecycle_status = 'ARCHIVED' WHERE id = ?", w.eventId);
    draft(w, w.owner)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    assertThat(model.materials).hasSize(1);
  }

  @Test
  void dailyLimitAndFailuresKeepTheEditorAsItWas(CapturedOutput output) throws Exception {
    World w = world();
    w.end();
    assertThat(
            json.readTree(
                    mvc.perform(get("/api/v1/operator/retrospective-draft").cookie(w.owner))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("available")
                .asBoolean())
        .isTrue();

    model.answer =
        m -> {
          throw new IllegalStateException("boom");
        };
    draft(w, w.owner)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = m -> new DraftModel.Reply(List.of(" "), List.of(), null, 1, 1);
    draft(w, w.owner)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = m -> new DraftModel.Reply(List.of("좋았어요."), List.of(), List.of(), 1, 1);
    draft(w, w.owner).andExpect(status().isOk());
    // The fourth call of the day is over the event limit (3), and the model is not asked.
    draft(w, w.owner)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.materials).hasSize(3);
    assertThat(output.getAll()).contains("retrospective draft failed");
  }

  private ResultActions draft(World w, Cookie session) throws Exception {
    return mvc.perform(
        post("/api/v1/operator/events/" + w.eventId + "/retrospective-draft")
            .cookie(session, csrf())
            .header(CSRF_HEADER, CSRF));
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
    jdbc.update(
        """
        UPDATE events SET lifecycle_status = 'ACTIVE', event_type = 'RETREAT',
          start_date = DATE '2026-12-26', end_date = DATE '2026-12-28'
        WHERE id = ?
        """,
        eventId);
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

    void end() {
      jdbc.update("UPDATE events SET lifecycle_status = 'ENDED' WHERE id = ?", eventId);
    }

    UUID operator(String name, String role) {
      UUID id = UUID.randomUUID();
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", id, name);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, id);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          id,
          role);
      return id;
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

    void answer(Person person, String text) {
      UUID fieldId =
          jdbc.queryForList("SELECT id FROM fields WHERE form_id = ?", UUID.class, formId).stream()
              .findFirst()
              .orElseGet(
                  () -> {
                    UUID id = UUID.randomUUID();
                    jdbc.update(
                        """
                        INSERT INTO fields (
                          id, space_id, event_id, form_id, kind, system_key, label, position,
                          required)
                        VALUES (?, ?, ?, ?, 'SYSTEM', 'COHORT', '또래', 0, true)
                        """,
                        id,
                        spaceId,
                        eventId,
                        formId);
                    return id;
                  });
      jdbc.update(
          """
          INSERT INTO answers (id, space_id, event_id, application_id, field_id, value)
          VALUES (?, ?, ?, ?, ?, ?::jsonb)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          person.applicationId,
          fieldId,
          json.writeValueAsString(text));
    }

    void memo(Person person, String memo, UUID by) {
      jdbc.update(
          """
          INSERT INTO application_operations (
            application_id, space_id, event_id, memo, version, updated_by, updated_at)
          VALUES (?, ?, ?, ?, 1, ?, now())
          """,
          person.applicationId,
          spaceId,
          eventId,
          memo,
          by);
    }

    void checkIn(Person person, UUID by) {
      jdbc.update(
          """
          INSERT INTO checkins (
            id, space_id, event_id, participant_id, status, method, checked_in_at, checked_in_by)
          VALUES (?, ?, ?, ?, 'CHECKED_IN', 'MANUAL', now(), ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          person.id,
          by);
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

    void assign(Person person, UUID group, boolean leader) {
      jdbc.update(
          """
          INSERT INTO group_assignments (
            space_id, event_id, participant_id, group_id, leader, updated_by, updated_at, position)
          VALUES (?, ?, ?, ?, ?, ?, now(), 0)
          """,
          spaceId,
          eventId,
          person.id,
          group,
          leader,
          ownerId);
    }

    void groupPublication() {
      jdbc.update(
          """
          INSERT INTO group_publications (
            id, space_id, event_id, board_version, snapshot, published_by, published_at)
          VALUES (?, ?, ?, 1, ?::jsonb, ?, now())
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          "{\"groups\":[{\"name\":\"" + GROUP + "\",\"leader\":\"" + PERSON + "\"}]}",
          ownerId);
    }

    void task(String title, String status) {
      jdbc.update(
          "INSERT INTO tasks (id, space_id, event_id, title, status) VALUES (?, ?, ?, ?, ?)",
          UUID.randomUUID(),
          spaceId,
          eventId,
          title,
          status);
    }

    void notice(String title, UUID by) {
      jdbc.update(
          """
          INSERT INTO notices (
            id, space_id, event_id, title, body, audience, status, version, first_published_at,
            published_at, created_by, created_at, updated_by, updated_at)
          VALUES (?, ?, ?, ?, ?, '[{"type":"ALL"}]'::jsonb, 'PUBLISHED', 1,
            TIMESTAMPTZ '2026-12-25 09:00+09', TIMESTAMPTZ '2026-12-25 09:00+09', ?, now(), ?, now())
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          title,
          "본문에 " + PERSON + " 이름과 " + PHONE,
          by,
          by);
    }

    void publication(Instant at, UUID item, String start, String changes) {
      String snapshot =
          """
          {"items":[{"itemId":"%s","day":1,"startTime":"%s","endTime":null,"title":"%s",
            "place":"%s","description":"%s 문의 %s","category":"MEAL","audience":[{"type":"ALL"}],
            "slotId":null,"sortOrder":0,"change":null}],"removedItems":[]}
          """
              .formatted(item, start, SCHEDULE, PLACE, PERSON, PHONE);
      jdbc.update(
          """
          INSERT INTO schedule_publications (
            id, space_id, event_id, board_version, snapshot, changes, published_by, published_at)
          VALUES (?, ?, ?, 1, ?::jsonb, ?::jsonb, ?, ?)
          """,
          UUID.randomUUID(),
          spaceId,
          eventId,
          snapshot,
          changes,
          ownerId,
          Timestamp.from(at));
    }
  }

  /** Replaces the real model in this test's context. */
  @TestConfiguration
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeDraftModel() {
      return new FakeModel();
    }
  }

  static class FakeModel implements DraftModel {
    final List<String> materials = Collections.synchronizedList(new ArrayList<>());
    volatile Function<String, Reply> answer = m -> new Reply(List.of(), List.of(), List.of(), 0, 0);

    void reset() {
      materials.clear();
      answer = m -> new Reply(List.of(), List.of(), List.of(), 0, 0);
    }

    @Override
    public Reply draft(String material) throws Failure {
      materials.add(material);
      try {
        return answer.apply(material);
      } catch (RuntimeException e) {
        throw new Failure("fake " + e.getClass().getSimpleName(), e);
      }
    }
  }
}
