package app.scene.event.copy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.common.web.RequestIdFilter;
import app.scene.support.PostgresTestcontainer;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 지난 행사에서 설정을 가져와 새 행사를 만든다 (#965, DEC-115). 신청서 설정·질문(조건부 포함)·완료 안내, 일정표 작업본, 준비 업무와 체크 항목은 새 기간으로
 * 넘어오고, 참가자·신청·답·체크인·배정·공지·알림·회고·기록·운영 멤버는 넘어오지 않는다.
 */
@SpringBootTest
@Import(PostgresTestcontainer.class)
class EventCopyHttpIT {

  private static final String OPERATOR_COOKIE = "SCENE_SESSION";
  private static final String CSRF_COOKIE = "XSRF-TOKEN";
  private static final String CSRF_HEADER = "X-XSRF-TOKEN";
  private static final String CSRF = "csrf-token";

  private static final String SCHEDULE =
      "[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":true,\"dinner\":true,\"worship\":true},"
          + "{\"breakfast\":true,\"lunch\":false,\"dinner\":false,\"worship\":false}]";

  private static final String SETUP =
      "{\"gender\":true,\"middleGroup\":false,\"cell\":false,"
          + "\"attendance\":{\"partial\":true,\"worshipOnly\":false,\"mode\":\"SLOTS\"},"
          + "\"schedule\":"
          + SCHEDULE
          + ",\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,\"car\":false,"
          + "\"publicTransit\":false,\"support\":false}}";

  /** Tables that hold people or what happened, never settings. Each must stay empty. */
  private static final List<String> NOT_COPIED =
      List.of(
          "participants",
          "participant_access",
          "participant_sessions",
          "applications",
          "answers",
          "checkins",
          "checkin_logs",
          "group_assignments",
          "group_assignment_logs",
          "group_publications",
          "room_assignments",
          "room_assignment_logs",
          "room_publications",
          "schedule_publications",
          "notices",
          "notifications",
          "event_retrospectives",
          "event_invitations",
          "event_lifecycle_transitions",
          "task_assignees",
          "event_roster_sheets",
          "event_entry_codes",
          "application_operations",
          // Added in the 2026-12-10 integration: rides and survey questions are not copied (no
          // option), and a person's survey answer, departure or ride seat never is.
          "event_surveys",
          "event_survey_responses",
          "departures",
          "departure_logs",
          "ride_boards",
          "rides",
          "ride_assignments",
          "ride_assignment_logs",
          "ride_publications",
          "event_privacy_cleanups");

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
  void copyBringsTheSettingsToTheNewPeriodAndLeavesEveryPersonBehind() throws Exception {
    Source s = pastRetreat("Copy owner");

    JsonNode created =
        copy(
            s.event,
            s.event.owner,
            "{\"name\":\"2028 겨울 수련회\",\"startDate\":\"2028-01-21\","
                + "\"endDate\":\"2028-01-23\",\"place\":\"새 수련원\","
                + "\"groups\":true,\"rooms\":true}",
            201);

    UUID eventId = UUID.fromString(created.get("eventId").asString());
    assertThat(eventId).isNotEqualTo(s.event.eventId);
    assertThat(created.get("name").asString()).isEqualTo("2028 겨울 수련회");
    assertThat(created.get("lifecycleStatus").asString()).isEqualTo("DRAFT");
    assertThat(created.get("startDate").asString()).isEqualTo("2028-01-21");
    assertThat(created.get("place").asString()).isEqualTo("새 수련원");
    assertThat(created.get("spaceId").asString()).isEqualTo(s.event.spaceId.toString());

    // The form: same questions, conditions pointing at the copied question, new dates, closed.
    JsonNode forms = read(eventId, "/forms", s.event.owner).get("items");
    assertThat(forms).hasSize(1);
    JsonNode formItem = forms.get(0);
    assertThat(formItem.get("acceptingApplications").booleanValue()).isFalse();
    assertThat(formItem.get("opensAt").isNull()).isTrue();
    String formId = formItem.get("formId").asString();
    JsonNode form = read(eventId, "/forms/" + formId, s.event.owner);
    JsonNode sourceForm = read(s.event.eventId, "/forms/" + s.formId, s.event.owner);
    assertThat(form.get("locked").booleanValue()).isFalse();
    assertThat(form.get("startNotice").asString()).isEqualTo("신청은 1월 10일까지 받아요.");
    assertThat(form.get("completionNotice").asString()).isEqualTo("참가비는 현장에서 받아요.");
    assertThat(labels(form)).isEqualTo(labels(sourceForm));
    assertThat(form.get("setup").get("schedule")).isEqualTo(json.readTree(SCHEDULE));
    assertThat(form.get("setup").get("generatedFor").get("startDate").asString())
        .isEqualTo("2028-01-21");
    assertThat(form.get("fields").toString()).doesNotContain("2027-01-", "1월 24일");
    JsonNode car = byLabel(form, "차량이 있나요?");
    JsonNode plate = byLabel(form, "차량 번호");
    assertThat(car.get("fieldId").asString()).isNotEqualTo(s.carFieldId);
    assertThat(plate.get("showWhen").get("fieldId").asString())
        .isEqualTo(car.get("fieldId").asString());
    assertThat(form.toString()).doesNotContain(s.carFieldId);

    // The schedule working copy: the same items by day, none published.
    List<Map<String, Object>> items =
        jdbc.queryForList(
            "SELECT day, title, slot_id, version FROM schedule_items WHERE event_id = ?"
                + " ORDER BY day, start_time, title",
            eventId);
    List<Map<String, Object>> sourceItems =
        jdbc.queryForList(
            "SELECT day, title, slot_id FROM schedule_items WHERE event_id = ?"
                + " ORDER BY day, start_time, title",
            s.event.eventId);
    assertThat(items).hasSameSizeAs(sourceItems);
    assertThat(items).extracting(row -> row.get("title")).contains("조별 모임");
    // Its 큐시트 comes along without 담당 or the times it ran (DEC-177).
    Map<String, Object> cueSheet =
        jdbc.queryForMap(
            "SELECT si.title, cs.cues::text AS cues, cs.started::text AS started, cs.version"
                + " FROM schedule_cue_sheets cs JOIN schedule_items si ON si.id = cs.item_id"
                + " AND si.event_id = cs.event_id WHERE cs.event_id = ?",
            eventId);
    assertThat(cueSheet.get("title")).isEqualTo("조별 모임");
    assertThat(cueSheet.get("started")).isEqualTo("{}");
    JsonNode copiedCues = json.readTree((String) cueSheet.get("cues"));
    assertThat(copiedCues).hasSize(2);
    assertThat(copiedCues.get(0).get("title").asString()).isEqualTo("찬양");
    assertThat(copiedCues.get(0).get("minutes").asInt()).isEqualTo(20);
    assertThat(copiedCues.toString()).doesNotContain("김담당");
    // Its 선택 특강 too, closed, without the speakers or who picked (DEC-189).
    Map<String, Object> classes =
        jdbc.queryForMap(
            "SELECT sc.open, sc.version, sc.choices::text AS choices FROM schedule_choices sc"
                + " JOIN schedule_items si ON si.id = sc.item_id AND si.event_id = sc.event_id"
                + " WHERE sc.event_id = ?",
            eventId);
    assertThat(classes.get("open")).isEqualTo(false);
    assertThat(classes.get("version")).isEqualTo(1);
    JsonNode copiedClasses = json.readTree((String) classes.get("choices"));
    assertThat(copiedClasses).hasSize(1);
    assertThat(copiedClasses.get(0).get("title").asString()).isEqualTo("기도의 기초");
    assertThat(copiedClasses.get(0).get("capacity").asInt()).isEqualTo(30);
    assertThat(copiedClasses.toString()).doesNotContain("김강사");

    // Tasks: title, description, star (#1138) and checklist; dates move by the start-date
    // difference (364
    // days); no assignee, not done, the checklist unchecked; the cancelled task stays behind.
    Map<String, Object> task =
        jdbc.queryForMap(
            "SELECT id, status, description, start_date, due_date, due_time, completed_at,"
                + " starred FROM tasks WHERE event_id = ?",
            eventId);
    assertThat(task.get("status")).isEqualTo("TODO");
    assertThat(task.get("description")).isEqualTo("견적 세 곳");
    assertThat(task.get("starred")).isEqualTo(true);
    assertThat(task.get("completed_at")).isNull();
    assertThat(((java.sql.Date) task.get("start_date")).toLocalDate())
        .isEqualTo(LocalDate.of(2027, 12, 1));
    assertThat(((java.sql.Date) task.get("due_date")).toLocalDate())
        .isEqualTo(LocalDate.of(2027, 12, 10));
    assertThat(((java.sql.Time) task.get("due_time")).toLocalTime()).isEqualTo(LocalTime.of(18, 0));
    assertThat(
            jdbc.queryForList(
                "SELECT checked, checked_by_user_id FROM task_checklist_items WHERE task_id = ?",
                task.get("id")))
        .hasSize(2)
        .allSatisfy(
            row -> {
              assertThat(row.get("checked")).isEqualTo(false);
              assertThat(row.get("checked_by_user_id")).isNull();
            });

    // Group names and rooms, no member.
    assertThat(
            jdbc.queryForList(
                "SELECT name FROM groups WHERE event_id = ? ORDER BY sort_order",
                String.class,
                eventId))
        .containsExactly("1조", "2조");
    assertThat(
            jdbc.queryForMap(
                "SELECT name, capacity, location_note FROM rooms WHERE event_id = ?", eventId))
        .containsEntry("name", "101호")
        .containsEntry("location_note", "본관");

    // Nothing about people or what happened crosses over.
    for (String table : NOT_COPIED) {
      assertThat(count(table, eventId)).as(table).isZero();
    }
    assertThat(count("participants", s.event.eventId)).isEqualTo(1);
    assertThat(count("event_survey_responses", s.event.eventId)).isEqualTo(1);
    assertThat(count("departures", s.event.eventId)).isEqualTo(1);
    assertThat(count("ride_assignments", s.event.eventId)).isEqualTo(1);
    assertThat(
            jdbc.queryForList(
                "SELECT user_id FROM event_users WHERE event_id = ?", UUID.class, eventId))
        .containsExactly(s.event.ownerId);
    assertThat(
            jdbc.queryForList(
                "SELECT action FROM audit_logs WHERE event_id = ?", String.class, eventId))
        .containsExactly("EVENT_COPIED");

    // The source is untouched.
    assertThat(read(s.event.eventId, "/forms/" + s.formId, s.event.owner)).isEqualTo(sourceForm);
    assertThat(count("group_assignments", s.event.eventId)).isEqualTo(1);
  }

  @Test
  void withoutTheOptionsNoGroupOrRoomComesAndAShorterPeriodDropsTheLaterDays() throws Exception {
    Source s = pastRetreat("Short owner");

    JsonNode created =
        copy(
            s.event,
            s.event.owner,
            "{\"name\":\"하루 모임\",\"startDate\":\"2028-03-04\",\"endDate\":\"2028-03-05\"}",
            201);
    UUID eventId = UUID.fromString(created.get("eventId").asString());

    assertThat(count("groups", eventId)).isZero();
    assertThat(count("rooms", eventId)).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT max(day) FROM schedule_items WHERE event_id = ?", Integer.class, eventId))
        .isEqualTo(2);
    String formId =
        read(eventId, "/forms", s.event.owner).get("items").get(0).get("formId").asString();
    assertThat(read(eventId, "/forms/" + formId, s.event.owner).get("setup").get("schedule"))
        .hasSize(2);
  }

  @Test
  void anAutoScheduleTheOperatorEditedSurvivesACopyThatTurnsItsMealOff() throws Exception {
    Source s = pastRetreat("Edited owner");
    // The 2nd-day dinner was filled from the setup, then the operator reworded it (version 2).
    UUID itemId =
        jdbc.queryForObject(
            "SELECT id FROM schedule_items WHERE event_id = ? AND day = 2 AND auto_filled"
                + " AND slot_id IS NOT NULL ORDER BY start_time DESC LIMIT 1",
            UUID.class,
            s.event.eventId);
    jdbc.update("UPDATE schedule_items SET title = '운영자가 고친 저녁', version = 2 WHERE id = ?", itemId);

    // Two days: the new last day follows the source's last day (breakfast only), so day 2's
    // dinner and worship slots are no longer in the setup.
    JsonNode created =
        copy(
            s.event,
            s.event.owner,
            "{\"name\":\"이틀 모임\",\"startDate\":\"2028-03-04\",\"endDate\":\"2028-03-05\"}",
            201);
    UUID eventId = UUID.fromString(created.get("eventId").asString());

    assertThat(
            jdbc.queryForList(
                "SELECT title FROM schedule_items WHERE event_id = ? AND day = 2",
                String.class,
                eventId))
        .contains("운영자가 고친 저녁");
  }

  @Test
  void aSourceWithoutDatesClearsTheTaskDatesAndAnArchivedSourceCanBeCopied() throws Exception {
    Held event = openEvent("Plain owner");
    UUID taskId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status, due_date) VALUES (?, ?, ?, ?,"
            + " 'DONE', ?)",
        taskId,
        event.spaceId,
        event.eventId,
        "현수막",
        LocalDate.of(2026, 5, 1));
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ARCHIVED', lifecycle_version = 3 WHERE id = ?",
        event.eventId);

    JsonNode created =
        copy(
            event,
            event.owner,
            "{\"name\":\"다시\",\"startDate\":\"2028-05-01\",\"endDate\":\"2028-05-01\"}",
            201);
    UUID eventId = UUID.fromString(created.get("eventId").asString());

    Map<String, Object> task =
        jdbc.queryForMap("SELECT status, due_date FROM tasks WHERE event_id = ?", eventId);
    assertThat(task.get("status")).isEqualTo("TODO");
    assertThat(task.get("due_date")).isNull();
    assertThat(count("forms", eventId)).isZero();
  }

  @Test
  void onlySomeoneWhoMayCreateEventsAndReadTheSourceMayCopy() throws Exception {
    Source s = pastRetreat("Guard owner");
    String body = "{\"name\":\"복사\",\"startDate\":\"2028-01-21\",\"endDate\":\"2028-01-23\"}";

    // An event operator who is a plain member reads the source but may not create events.
    Cookie staff = s.event.operator("STAFF");
    assertThat(copy(s.event, staff, body, 403).get("code").asString()).isEqualTo("FORBIDDEN");

    // An admin of another space does not see the source.
    Held other = openEvent("Other owner");
    copy(s.event, other.owner, body, 404);

    // The period is required: the copied dates move to it.
    assertThat(
            copy(s.event, s.event.owner, "{\"name\":\"복사\"}", 400)
                .get("errors")
                .get(0)
                .get("field")
                .asString())
        .isEqualTo("startDate");
    copy(s.event, s.event.owner, "{\"name\":\"복사\",\"startDate\":\"2028-01-21\"}", 400);
    copy(
        s.event,
        s.event.owner,
        "{\"name\":\"복사\",\"startDate\":\"2028-01-21\",\"endDate\":\"2028-01-23\","
            + "\"participants\":true}",
        400);
    long events =
        jdbc.queryForObject(
            "SELECT count(*) FROM events WHERE space_id = ?", Long.class, s.event.spaceId);
    assertThat(events).isEqualTo(1);
  }

  /**
   * A past retreat (2027-01-22..24) with its setup, a conditional question, a completion notice,
   * one application, a schedule item of its own, a done task with a checked checklist and an
   * assignee, two groups with a member, a room with an occupant, a notice and a retrospective.
   */
  private Source pastRetreat(String ownerName) throws Exception {
    Held event = openEvent(ownerName);
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ? WHERE id = ?",
        LocalDate.of(2027, 1, 22),
        LocalDate.of(2027, 1, 24),
        event.eventId);
    String forms = eventPath(event, "/forms");
    String formId =
        json.readTree(created(write(post(forms), event.owner, "{}"))).get("formId").asString();
    String form = forms + "/" + formId;
    ok(write(put(form + "/setup"), event.owner, SETUP));
    ok(write(put(form + "/start-notice"), event.owner, "{\"startNotice\":\"신청은 1월 10일까지 받아요.\"}"));
    ok(
        write(
            put(form + "/completion-notice"),
            event.owner,
            "{\"completionNotice\":\"참가비는 현장에서 받아요.\"}"));
    JsonNode withCar =
        json.readTree(
            created(
                write(
                    post(form + "/fields"),
                    event.owner,
                    "{\"label\":\"차량이 있나요?\",\"answerType\":\"YES_NO\"}")));
    String carFieldId = byLabel(withCar, "차량이 있나요?").get("fieldId").asString();
    created(
        write(
            post(form + "/fields"),
            event.owner,
            "{\"label\":\"차량 번호\",\"answerType\":\"SHORT_TEXT\",\"showWhen\":{\"fieldId\":\""
                + carFieldId
                + "\",\"equals\":true}}"));
    ok(write(patch(form), event.owner, "{\"acceptingApplications\":true}"));
    submit(event, formId);

    OffsetDateTime now = OffsetDateTime.now();
    UUID meetingId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO schedule_items (id, space_id, event_id, day, start_time, title, category,"
            + " audience, sort_order, version, created_by, created_at, updated_by, updated_at)"
            + " VALUES (?, ?, ?, 3, '10:00', '조별 모임', 'GROUP', '[{\"type\":\"ALL\"}]'::jsonb, 0,"
            + " 2, ?, ?, ?, ?)",
        meetingId,
        event.spaceId,
        event.eventId,
        event.ownerId,
        now,
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO schedule_cue_sheets (item_id, space_id, event_id, cues, started, version,"
            + " updated_by, updated_at) VALUES (?, ?, ?, ?::jsonb, ?::jsonb, 4, ?, ?)",
        meetingId,
        event.spaceId,
        event.eventId,
        "[{\"cueId\":\"00000000-0000-4000-8000-0000000000a1\",\"title\":\"찬양\",\"person\":\"김담당\","
            + "\"minutes\":20,\"note\":null},{\"cueId\":\"00000000-0000-4000-8000-0000000000a2\","
            + "\"title\":\"기도\",\"person\":null,\"minutes\":5,\"note\":\"핀 마이크\"}]",
        "{\"00000000-0000-4000-8000-0000000000a1\":\"2027-01-24T01:00:00Z\"}",
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO schedule_choices (item_id, space_id, event_id, open, choices, version,"
            + " updated_by, updated_at) VALUES (?, ?, ?, true, ?::jsonb, 3, ?, ?)",
        meetingId,
        event.spaceId,
        event.eventId,
        "[{\"choiceId\":\"00000000-0000-4000-8000-0000000000b1\",\"title\":\"기도의 기초\","
            + "\"speaker\":\"김강사\",\"place\":\"본당\",\"capacity\":30}]",
        event.ownerId,
        now);

    UUID taskId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status, description, start_date,"
            + " due_date, due_time, completed_by_user_id, completed_at, starred) VALUES (?, ?, ?,"
            + " '버스 예약', 'DONE', '견적 세 곳', ?, ?, '18:00', ?, ?, true)",
        taskId,
        event.spaceId,
        event.eventId,
        LocalDate.of(2026, 12, 2),
        LocalDate.of(2026, 12, 11),
        event.ownerId,
        now);
    for (int i = 0; i < 2; i++) {
      jdbc.update(
          "INSERT INTO task_checklist_items (id, space_id, event_id, task_id, label, checked,"
              + " position, checked_by_user_id, checked_at) VALUES (?, ?, ?, ?, ?, true, ?, ?, ?)",
          UUID.randomUUID(),
          event.spaceId,
          event.eventId,
          taskId,
          "항목 " + i,
          i,
          event.ownerId,
          now);
    }
    jdbc.update(
        "INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)"
            + " VALUES (?, ?, ?, ?, true)",
        event.spaceId,
        event.eventId,
        taskId,
        event.ownerId);
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status) VALUES (?, ?, ?, '취소한 일',"
            + " 'CANCELLED')",
        UUID.randomUUID(),
        event.spaceId,
        event.eventId);

    UUID participantId =
        jdbc.queryForObject(
            "SELECT id FROM participants WHERE event_id = ?", UUID.class, event.eventId);
    UUID firstGroup = UUID.randomUUID();
    for (int i = 0; i < 2; i++) {
      jdbc.update(
          "INSERT INTO groups (id, space_id, event_id, name, sort_order, version, created_by,"
              + " created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)",
          i == 0 ? firstGroup : UUID.randomUUID(),
          event.spaceId,
          event.eventId,
          (i + 1) + "조",
          i,
          event.ownerId,
          now,
          now);
    }
    jdbc.update(
        "INSERT INTO group_assignments (space_id, event_id, participant_id, group_id, leader,"
            + " position, updated_by, updated_at) VALUES (?, ?, ?, ?, true, 0, ?, ?)",
        event.spaceId,
        event.eventId,
        participantId,
        firstGroup,
        event.ownerId,
        now);
    UUID roomId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO rooms (id, space_id, event_id, name, location_note, capacity, sort_order,"
            + " version, created_by, created_at, updated_at) VALUES (?, ?, ?, '101호', '본관', 6, 0,"
            + " 0, ?, ?, ?)",
        roomId,
        event.spaceId,
        event.eventId,
        event.ownerId,
        now,
        now);
    jdbc.update(
        "INSERT INTO room_assignments (space_id, event_id, participant_id, room_id, basis,"
            + " basis_at, updated_by, updated_at) VALUES (?, ?, ?, ?, '{}'::jsonb, ?, ?, ?)",
        event.spaceId,
        event.eventId,
        participantId,
        roomId,
        now,
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO notices (id, space_id, event_id, title, body, audience, status, version,"
            + " created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, '공지', '본문',"
            + " '[{\"type\":\"ALL\"}]'::jsonb, 'DRAFT', 1, ?, ?, ?, ?)",
        UUID.randomUUID(),
        event.spaceId,
        event.eventId,
        event.ownerId,
        now,
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO event_retrospectives (event_id, space_id, body, version, updated_by,"
            + " updated_at) VALUES (?, ?, '좋았다', 1, ?, ?)",
        event.eventId,
        event.spaceId,
        event.ownerId,
        now);
    // A survey with an answer (DEC-116), a departure (DEC-117) and a published ride seat (DEC-118).
    jdbc.update(
        "INSERT INTO event_surveys (event_id, space_id, status, questions, version, opened_at,"
            + " updated_by, updated_at) VALUES (?, ?, 'OPEN', '[]'::jsonb, 1, ?, ?, ?)",
        event.eventId,
        event.spaceId,
        now,
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO event_survey_responses (id, space_id, event_id, participant_id, answers,"
            + " submitted_at, updated_at) VALUES (?, ?, ?, ?, '[]'::jsonb, ?, ?)",
        UUID.randomUUID(),
        event.spaceId,
        event.eventId,
        participantId,
        now,
        now);
    UUID departureId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO departures (id, space_id, event_id, participant_id, status, method,"
            + " departed_at, departed_by) VALUES (?, ?, ?, ?, 'DEPARTED', 'MANUAL', ?, ?)",
        departureId,
        event.spaceId,
        event.eventId,
        participantId,
        now,
        event.ownerId);
    jdbc.update(
        "INSERT INTO departure_logs (id, space_id, event_id, departure_id, participant_id, action,"
            + " method, actor_user_id, idempotency_key, created_at)"
            + " VALUES (?, ?, ?, ?, ?, 'DEPARTED', 'MANUAL', ?, 'copy-departure', ?)",
        UUID.randomUUID(),
        event.spaceId,
        event.eventId,
        departureId,
        participantId,
        event.ownerId,
        now);
    UUID rideId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO ride_boards (space_id, event_id, version, updated_at) VALUES (?, ?, 1, ?)",
        event.spaceId,
        event.eventId,
        now);
    jdbc.update(
        "INSERT INTO rides (id, space_id, event_id, name, sort_order, version, created_by,"
            + " created_at, updated_at) VALUES (?, ?, ?, '1호차', 0, 0, ?, ?, ?)",
        rideId,
        event.spaceId,
        event.eventId,
        event.ownerId,
        now,
        now);
    jdbc.update(
        "INSERT INTO ride_assignments (space_id, event_id, participant_id, ride_id, updated_by,"
            + " updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        event.spaceId,
        event.eventId,
        participantId,
        rideId,
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO ride_assignment_logs (id, space_id, event_id, participant_id, to_ride_id,"
            + " cause, actor_user_id, created_at) VALUES (?, ?, ?, ?, ?, 'MOVE', ?, ?)",
        UUID.randomUUID(),
        event.spaceId,
        event.eventId,
        participantId,
        rideId,
        event.ownerId,
        now);
    jdbc.update(
        "INSERT INTO ride_publications (id, space_id, event_id, board_version, snapshot,"
            + " published_by, published_at) VALUES (?, ?, ?, 1, '{\"rides\":[]}'::jsonb, ?, ?)",
        UUID.randomUUID(),
        event.spaceId,
        event.eventId,
        event.ownerId,
        now);
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'ENDED', lifecycle_version = 2 WHERE id = ?",
        event.eventId);
    return new Source(event, formId, carFieldId);
  }

  private void submit(Held event, String formId) throws Exception {
    JsonNode detail =
        json.readTree(ok(get(eventPath(event, "/forms/" + formId)).cookie(event.owner)));
    List<String> answers = new ArrayList<>();
    for (JsonNode field : detail.get("fields")) {
      String id = field.get("fieldId").asString();
      String key =
          field.get("systemKey").isNull()
              ? (field.get("presetKey").isNull() ? "" : field.get("presetKey").asString())
              : field.get("systemKey").asString();
      switch (key) {
        case "NAME" -> answers.add("{\"fieldId\":\"" + id + "\",\"text\":\"가람\"}");
        case "PHONE" -> answers.add("{\"fieldId\":\"" + id + "\",\"text\":\"010-5555-0001\"}");
        case "COHORT" -> answers.add("{\"fieldId\":\"" + id + "\",\"text\":\"94\"}");
        case "ATTENDANCE" ->
            answers.add("{\"fieldId\":\"" + id + "\",\"value\":{\"optionId\":\"opt_full\"}}");
        case "GENDER" -> {
          String option = field.get("config").get("options").get(0).get("optionId").asString();
          answers.add("{\"fieldId\":\"" + id + "\",\"value\":{\"optionId\":\"" + option + "\"}}");
        }
        case "CONSENT" -> answers.add("{\"fieldId\":\"" + id + "\",\"value\":{\"value\":true}}");
        default -> {}
      }
    }
    mvc.perform(
            post("/api/v1/public/events/" + event.eventId + "/forms/" + formId + "/applications")
                .cookie(csrf())
                .header(CSRF_HEADER, CSRF)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"birthDate\":\"20050315\",\"answers\":[" + String.join(",", answers) + "]}"))
        .andExpect(status().isCreated());
  }

  private JsonNode copy(Held source, Cookie session, String body, int expected) throws Exception {
    MvcResult result =
        mvc.perform(write(post(eventPath(source, "/copies")), session, body)).andReturn();
    assertThat(result.getResponse().getStatus())
        .as(result.getResponse().getContentAsString())
        .isEqualTo(expected);
    return json.readTree(result.getResponse().getContentAsString());
  }

  private JsonNode read(UUID eventId, String suffix, Cookie session) throws Exception {
    return json.readTree(ok(get("/api/v1/operator/events/" + eventId + suffix).cookie(session)));
  }

  private long count(String table, UUID eventId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE event_id = ?", Long.class, eventId);
  }

  private static List<String> labels(JsonNode form) {
    List<String> labels = new ArrayList<>();
    for (JsonNode field : form.get("fields")) {
      labels.add(field.get("answerType").asString() + ":" + field.get("position").asInt());
    }
    return labels;
  }

  private static JsonNode byLabel(JsonNode form, String label) {
    for (JsonNode field : form.get("fields")) {
      if (field.get("label").asString().equals(label)) {
        return field;
      }
    }
    throw new AssertionError("no " + label);
  }

  private static String eventPath(Held event, String suffix) {
    return "/api/v1/operator/events/" + event.eventId + suffix;
  }

  private record Source(Held event, String formId, String carFieldId) {}

  private static MockHttpServletRequestBuilder write(
      MockHttpServletRequestBuilder request, Cookie session, String body) {
    return request
        .cookie(session, csrf())
        .header(CSRF_HEADER, CSRF)
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private JsonNode body(ResultActions actions) throws Exception {
    return json.readTree(actions.andReturn().getResponse().getContentAsString());
  }

  private String created(MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request)
        .andExpect(status().isCreated())
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String ok(MockHttpServletRequestBuilder request) throws Exception {
    MvcResult result = mvc.perform(request).andReturn();
    assertThat(result.getResponse().getStatus())
        .as(result.getResponse().getContentAsString())
        .isEqualTo(200);
    return result.getResponse().getContentAsString();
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

  private Held openEvent(String ownerName) throws Exception {
    UUID spaceId = UUID.randomUUID();
    jdbc.update("INSERT INTO spaces (id, name) VALUES (?, ?)", spaceId, "Home " + ownerName);
    UUID ownerId = UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", ownerId, ownerName);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'OWNER')", spaceId, ownerId);
    Cookie owner = login(ownerId);
    String created =
        created(
            write(
                post("/api/v1/operator/spaces/" + spaceId + "/events"),
                owner,
                "{\"name\":\"겨울 수련회\"}"));
    return new Held(
        spaceId, UUID.fromString(json.readTree(created).get("eventId").asString()), ownerId, owner);
  }

  private final class Held {
    final UUID spaceId;
    final UUID eventId;
    final UUID ownerId;
    final Cookie owner;

    Held(UUID spaceId, UUID eventId, UUID ownerId, Cookie owner) {
      this.spaceId = spaceId;
      this.eventId = eventId;
      this.ownerId = ownerId;
      this.owner = owner;
    }

    /** A new operator of this event with {@code role}; returns the session cookie. */
    Cookie operator(String role) throws Exception {
      UUID userId = UUID.randomUUID();
      jdbc.update("INSERT INTO users (id, display_name) VALUES (?, ?)", userId, role);
      jdbc.update(
          "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'MEMBER')", spaceId, userId);
      jdbc.update(
          "INSERT INTO event_users (space_id, event_id, user_id, role) VALUES (?, ?, ?, ?)",
          spaceId,
          eventId,
          userId,
          role);
      return login(userId);
    }
  }
}
