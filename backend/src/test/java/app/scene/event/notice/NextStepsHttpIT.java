package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.nextstep.NextStepModel;
import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.support.PostgresTestcontainer;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 다음 할 일 (DEC-122, #1076) with a key set and a fake model: the code rules on a new retreat with
 * every feature off, numbers that are the other screens' numbers, who gets which step, then the AI
 * ask (what goes out, keys outside the candidates dropped, nothing saved). No test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, NextStepsHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class NextStepsHttpIT {

  static final String EVENT_NAME = "은혜교회 청년부 겨울수련회";

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  NoticeFixture f;
  World w;
  LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new NoticeFixture(context, jdbc, json);
    w = f.world();
    // A new retreat: preparing, every feature off (DEC-120 §8), no date or place yet.
    jdbc.update(
        "UPDATE events SET lifecycle_status = 'DRAFT', name = ? WHERE id = ?",
        EVENT_NAME,
        w.eventId);
    jdbc.update("DELETE FROM event_features WHERE event_id = ?", w.eventId);
  }

  JsonNode steps(Operator by) throws Exception {
    return f.read(w.path("/next-steps"), by.session());
  }

  List<String> actions(Operator by) throws Exception {
    List<String> actions = new ArrayList<>();
    steps(by).get("steps").forEach(step -> actions.add(step.get("action").asString()));
    return actions;
  }

  JsonNode step(Operator by, String action) throws Exception {
    for (JsonNode step : steps(by).get("steps")) {
      if (step.get("action").asString().equals(action)) {
        return step;
      }
    }
    return null;
  }

  void dated(int fromToday, int days, String place) {
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ?, place = ? WHERE id = ?",
        today.plusDays(fromToday),
        today.plusDays(fromToday + days - 1),
        place,
        w.eventId);
  }

  void startAttendanceCheck() throws Exception {
    f.mvc
        .perform(
            write(put(w.path("/attendance-check")), w.owner.session())
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"closesOn\":\"" + today.plusDays(3) + "\"}"))
        .andExpect(status().isOk());
  }

  void turnOn(String feature) throws Exception {
    f.mvc
        .perform(write(put(w.path("/features/" + feature)), w.owner.session()))
        .andExpect(status().isOk());
  }

  /** An open task due {@code fromToday} days from today, assigned to {@code assignee} or nobody. */
  void task(int fromToday, java.util.UUID assignee, String status) {
    java.util.UUID id = java.util.UUID.randomUUID();
    jdbc.update(
        "INSERT INTO tasks (id, space_id, event_id, title, status, due_date)"
            + " VALUES (?, ?, ?, '할 일', ?, ?)",
        id,
        w.spaceId,
        w.eventId,
        status,
        today.plusDays(fromToday));
    if (assignee != null) {
      jdbc.update(
          "INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)"
              + " VALUES (?, ?, ?, ?, true)",
          w.spaceId,
          w.eventId,
          id,
          assignee);
    }
  }

  /** A published notice to {@code audience} (ALL, LEADERS or STAFF). */
  void publishNotice(String audience) throws Exception {
    f.mvc
        .perform(
            write(post(w.path("/notices")), w.owner.session())
                .content(
                    "{\"title\":\"안내\",\"body\":\"집결 장소\",\"publish\":true,"
                        + "\"audience\":[{\"type\":\""
                        + audience
                        + "\"}]}"))
        .andExpect(status().is2xxSuccessful());
  }

  ResultActions ask(Operator by) throws Exception {
    return f.mvc.perform(write(post(w.path("/next-steps/ask")), by.session()));
  }

  @Test
  void aNewRetreatWithEverythingOffGivesTheOwnerAFirstStep() throws Exception {
    JsonNode body = steps(w.owner);
    assertThat(body.get("eventStatus").asString()).isEqualTo("DRAFT");
    assertThat(body.get("askAvailable").asBoolean()).isTrue();
    assertThat(body.get("askAllowed").asBoolean()).isTrue();
    assertThat(actions(w.owner)).containsExactly("EVENT_INFO", "SET_UP_FORM", "ADD_SCHEDULE");
    assertThat(body.get("steps").get(0).get("count").isNull()).isTrue();
    assertThat(body.get("steps").get(0).get("feature").isNull()).isTrue();

    // A staff member cannot do any of them, so has none: not "미완료", just nothing (DEC-025).
    assertThat(actions(w.operator("STAFF"))).isEmpty();
  }

  @Test
  void offFeaturesAreOfferedToTheOwnerOnlyWithTheSameNumbersAsTheirScreens() throws Exception {
    dated(30, 3, "가평 수양관");
    List<NoticeFixture.Person> people = new ArrayList<>();
    for (int i = 0; i < 5; i++) {
      people.add(w.participant("참가자" + i, "010-0000-000" + i, false));
    }
    long total = f.read(w.path("/applications/summary"), w.owner.session()).get("total").asLong();
    assertThat(total).isEqualTo(5);

    JsonNode groups = step(w.owner, "ASSIGN_GROUPS");
    assertThat(groups.get("feature").asString()).isEqualTo("groups");
    assertThat(groups.get("count").asLong()).isEqualTo(total);
    Operator manager = w.operator("MANAGER");
    assertThat(actions(manager)).doesNotContain("ASSIGN_GROUPS");

    turnOn("groups");
    w.publishGroup(people.getFirst());
    long unassigned =
        f.read(w.path("/group-board"), w.owner.session())
            .get("publication")
            .get("unassignedCount")
            .asLong();
    assertThat(unassigned).isEqualTo(4);
    for (Operator by : List.of(w.owner, manager)) {
      JsonNode on = step(by, "ASSIGN_GROUPS");
      assertThat(on.get("feature").isNull()).isTrue();
      assertThat(on.get("count").asLong()).isEqualTo(unassigned);
    }
  }

  /** GET shows three; the candidates the model is told are every step the rules produced. */
  List<String> candidates() throws Exception {
    model.answer =
        r -> new NextStepModel.Reply(List.of(new NextStepModel.Pick("ADD_SCHEDULE", "먼저")), 1, 1);
    ask(w.owner).andExpect(status().isOk());
    return model.requests.getLast().candidates().stream()
        .map(NextStepModel.Candidate::action)
        .toList();
  }

  // Each ask counts toward the event's daily limit (3), so every test asks at most that.

  /**
   * #1187: open tasks past due, or due within 3 days, that are the reader's own or nobody's (for
   * one who can write tasks). Past due is the one line while there is any; done tasks never count.
   */
  @Test
  void dueTasksAreTheReadersOwnOrNobodysAndPastDueComesFirst() throws Exception {
    dated(30, 3, "가평 수양관");
    Operator staff = w.operator("STAFF");
    turnOn("tasks");
    task(-1, staff.id(), "TODO");
    task(-2, null, "DONE");
    task(2, null, "DOING");
    task(3, w.owner.id(), "TODO");
    task(4, w.owner.id(), "TODO");

    // The owner: their own due in 3 days and the unassigned one in 2, not staff's past due one.
    JsonNode owner = steps(w.owner).get("steps").get(0);
    assertThat(owner.get("action").asString()).isEqualTo("TASKS_DUE");
    assertThat(owner.get("count").asLong()).isEqualTo(2);
    assertThat(owner.get("feature").isNull()).isTrue();
    assertThat(actions(w.owner)).doesNotContain("TASKS_OVERDUE");

    // Staff: their own past due task is the line, and the due-soon one waits behind it.
    JsonNode mine = step(staff, "TASKS_OVERDUE");
    assertThat(mine.get("count").asLong()).isEqualTo(1);
    assertThat(actions(staff)).doesNotContain("TASKS_DUE");

    // With 준비 업무 off, no task line at all.
    jdbc.update("DELETE FROM event_features WHERE event_id = ? AND feature = 'tasks'", w.eventId);
    assertThat(actions(w.owner)).doesNotContain("TASKS_DUE", "TASKS_OVERDUE");
    assertThat(actions(staff)).doesNotContain("TASKS_DUE", "TASKS_OVERDUE");
  }

  /** #1187: the owner preparing alone is told to invite, until someone joins or is invited. */
  @Test
  void anOwnerAloneIsToldToInviteUntilAnInvitationIsSent() throws Exception {
    dated(30, 3, "가평 수양관");
    assertThat(actions(w.owner)).containsExactly("SET_UP_FORM", "ADD_SCHEDULE", "INVITE_OPERATORS");

    f.mvc
        .perform(
            write(post(w.path("/invitations")), w.owner.session())
                .content("{\"email\":\"helper@example.com\",\"role\":\"STAFF\"}"))
        .andExpect(status().is2xxSuccessful());
    assertThat(actions(w.owner)).doesNotContain("INVITE_OPERATORS");

    jdbc.update("DELETE FROM event_invitations WHERE event_id = ?", w.eventId);
    Operator manager = w.operator("MANAGER");
    assertThat(actions(w.owner)).doesNotContain("INVITE_OPERATORS");
    assertThat(actions(manager)).doesNotContain("INVITE_OPERATORS");
  }

  /**
   * #1187: from 7 days before the start, up to the day before, with applicants and no notice to
   * everyone published since that day. Its number is the applicant total, and it comes after groups
   * (what participants see), before check-in.
   */
  @Test
  void aNoticeIsOfferedInTheLastWeekUntilOneToEveryoneIsPublished() throws Exception {
    w.operator("STAFF");
    w.participant("가람", "010-1111-0001", false);
    w.participant("나래", "010-1111-0002", false);
    dated(8, 2, "가평 수양관");
    assertThat(candidates()).doesNotContain("SEND_NOTICE");

    dated(7, 2, "가평 수양관");
    List<String> week = candidates();
    assertThat(week).contains("SEND_NOTICE");
    assertThat(week.indexOf("SEND_NOTICE")).isGreaterThan(week.indexOf("ASSIGN_GROUPS"));
    assertThat(week.indexOf("SEND_NOTICE")).isLessThan(week.indexOf("CHECK_IN"));
    assertThat(
            model.requests.getLast().candidates().stream()
                .filter(c -> c.action().equals("SEND_NOTICE"))
                .findFirst()
                .orElseThrow()
                .count())
        .isEqualTo(2L);

    // A notice only staff see does not count; one to everyone does.
    publishNotice("STAFF");
    publishNotice("LEADERS");
    dated(3, 2, "가평 수양관");
    assertThat(candidates()).contains("SEND_NOTICE");
    publishNotice("ALL");
    assertThat(actions(w.owner)).doesNotContain("SEND_NOTICE");
    assertThat(actions(w.operator("STAFF"))).doesNotContain("SEND_NOTICE");
  }

  /** 참석 확인 (DEC-180): the last week before the start, until it is started. */
  @Test
  void theAttendanceCheckIsOfferedInTheLastWeekUntilItStarts() throws Exception {
    w.participant("가람", "010-1111-0001", false);
    dated(8, 2, "가평 수양관");
    assertThat(candidates()).doesNotContain("CHECK_ATTENDANCE");
    dated(7, 2, "가평 수양관");
    List<String> week = candidates();
    assertThat(week).contains("CHECK_ATTENDANCE");
    assertThat(week.indexOf("CHECK_ATTENDANCE")).isLessThan(week.indexOf("ASSIGN_GROUPS"));
    assertThat(actions(w.operator("STAFF"))).doesNotContain("CHECK_ATTENDANCE");
    startAttendanceCheck();
    assertThat(candidates()).doesNotContain("CHECK_ATTENDANCE");
  }

  /** #1187: a notice published before the last week does not count as the one before the event. */
  @Test
  void aNoticePublishedBeforeTheLastWeekDoesNotCount() throws Exception {
    w.operator("STAFF");
    w.participant("가람", "010-1111-0001", false);
    dated(5, 2, "가평 수양관");
    publishNotice("ALL");
    jdbc.update(
        "UPDATE notices SET published_at = now() - interval '1 day' WHERE event_id = ?", w.eventId);
    assertThat(actions(w.owner)).doesNotContain("SEND_NOTICE");
    // The window opened two days ago (7 before a start 5 days ahead): three days ago is before it.
    jdbc.update(
        "UPDATE notices SET published_at = now() - interval '3 days' WHERE event_id = ?",
        w.eventId);
    assertThat(candidates()).contains("SEND_NOTICE");
  }

  /** 명찰: not before 14 days ahead, and not once the event starts. */
  @Test
  void nameTagsAreNotOfferedBeforeTwoWeeksOrOnceItHasStarted() throws Exception {
    w.participant("가람", "010-1111-0001", false);
    for (int days : new int[] {15, 0}) {
      dated(days, 2, "가평 수양관");
      assertThat(candidates()).doesNotContain("PRINT_NAME_TAGS", "PRINT_SHEETS");
    }
  }

  /** 명찰 from 14 days before; 인쇄본 is still only for the day before. */
  @Test
  void nameTagsAreOfferedFromTwoWeeksBeforeWithoutTheSheets() throws Exception {
    w.participant("가람", "010-1111-0001", false);
    for (int days : new int[] {14, 2}) {
      dated(days, 2, "가평 수양관");
      assertThat(candidates()).contains("PRINT_NAME_TAGS").doesNotContain("PRINT_SHEETS");
    }
  }

  @Test
  void nameTagsComeAfterWhatParticipantsSeeAndCheckIn() throws Exception {
    w.participant("가람", "010-1111-0001", false);
    dated(1, 2, "가평 수양관");
    List<String> eve = candidates();
    assertThat(eve).contains("PRINT_NAME_TAGS");
    assertThat(eve.indexOf("PRINT_NAME_TAGS")).isGreaterThan(eve.indexOf("ADD_SCHEDULE"));
    assertThat(eve.indexOf("PRINT_NAME_TAGS")).isGreaterThan(eve.indexOf("CHECK_IN"));
  }

  @Test
  void nameTagsAreHiddenWithoutApplicants() throws Exception {
    dated(7, 2, "가평 수양관");
    assertThat(candidates()).doesNotContain("PRINT_NAME_TAGS");
  }

  @Test
  void checkInIsOfferedNearTheEventAndItsNumberIsTheFieldScreens() throws Exception {
    dated(5, 2, "가평 수양관");
    w.participant("가람", "010-1111-0001", false);
    w.participant("나래", "010-1111-0002", false);
    // Not preparing alone, and the participants have their notice (#1187).
    Operator staff = w.operator("STAFF");
    publishNotice("ALL");
    startAttendanceCheck();
    // What participants see comes before the on-site preparation (user decision 2026-12-11).
    assertThat(actions(w.owner)).containsExactly("ADD_SCHEDULE", "ASSIGN_GROUPS", "CHECK_IN");
    JsonNode near = step(w.owner, "CHECK_IN");
    assertThat(near.get("feature").asString()).isEqualTo("checkin");
    assertThat(near.get("count").asLong()).isEqualTo(2);

    turnOn("checkin");
    dated(0, 2, "가평 수양관");
    assertThat(actions(w.owner)).first().isEqualTo("START_EVENT");
    w.setEventStatus("ACTIVE");
    JsonNode summary = f.read(w.path("/check-ins/summary"), w.owner.session());
    long coming =
        summary.get("arrival").isNull() ? 0 : summary.get("arrival").get("coming").asLong();
    long absent = summary.get("notCheckedIn").asLong() - coming;
    for (Operator by : List.of(w.owner, staff)) {
      JsonNode step = step(by, "CHECK_IN");
      assertThat(step.get("count").asLong()).isEqualTo(absent);
      assertThat(step.get("feature").isNull()).isTrue();
    }
  }

  /** 설문·회고 off: offered once, and only as a suggestion, so it does not hold the cleanup back. */
  @Test
  void anEndedEventGoesSurveyThenRetrospectiveThenPersonalData() throws Exception {
    dated(-3, 2, "가평 수양관");
    w.participant("가람", "010-1111-0001");
    w.setEventStatus("ENDED");
    JsonNode body = steps(w.owner);
    // 설문·회고 is off: one line offers to turn it on (one feature, one line).
    assertThat(actions(w.owner)).containsExactly("OPEN_SURVEY", "CLEAN_UP_PRIVACY");
    assertThat(body.get("steps").get(0).get("feature").asString()).isEqualTo("wrapup");
    assertThat(body.get("steps").get(1).get("count").asLong())
        .isEqualTo(
            f.read(w.path("/privacy-cleanup"), w.owner.session()).get("participants").asLong());
    // A manager cannot turn 설문·회고 on or delete personal data.
    assertThat(actions(w.operator("MANAGER"))).isEmpty();

    w.setEventStatus("ARCHIVED");
    assertThat(actions(w.owner)).isEmpty();
  }

  @Test
  void withSurveyAndRetrospectiveOnPersonalDataWaitsUntilBothAreDone() throws Exception {
    dated(-3, 2, "가평 수양관");
    w.participant("가람", "010-1111-0001");
    w.setEventStatus("ENDED");
    turnOn("wrapup");
    assertThat(actions(w.owner)).containsExactly("OPEN_SURVEY", "WRITE_RETROSPECTIVE");

    f.mvc
        .perform(write(post(w.path("/survey/open")), w.owner.session()))
        .andExpect(status().isOk());
    f.mvc
        .perform(
            write(put(w.path("/retrospective")), w.owner.session())
                .content("{\"text\":\"잘 끝났다\",\"expectedVersion\":0}"))
        .andExpect(status().isOk());
    // The survey is open: still nothing to delete yet.
    assertThat(actions(w.owner)).isEmpty();

    f.mvc
        .perform(write(post(w.path("/survey/close")), w.owner.session()))
        .andExpect(status().isOk());
    assertThat(actions(w.owner)).containsExactly("CLEAN_UP_PRIVACY");
  }

  @Test
  void mealCountsIsOfferedOnlyWhileItIsOff() throws Exception {
    dated(30, 3, "가평 수양관");
    f.mvc
        .perform(
            write(put(w.path("/forms/" + w.formId + "/setup")), w.owner.session())
                .content(
                    "{\"gender\":true,\"middleGroup\":false,\"cell\":false,"
                        + "\"attendance\":{\"partial\":true,\"worshipOnly\":true,"
                        + "\"mode\":\"RANGE\"},\"schedule\":"
                        + "[{\"breakfast\":false,\"lunch\":false,\"dinner\":true,"
                        + "\"worship\":true},{\"breakfast\":true,\"lunch\":true,"
                        + "\"dinner\":true,\"worship\":true},{\"breakfast\":true,"
                        + "\"lunch\":false,\"dinner\":false,\"worship\":false}],"
                        + "\"transport\":{\"groupBus\":false,\"worshipShuttle\":false,"
                        + "\"car\":false,\"publicTransit\":false,\"support\":false}}"))
        .andExpect(status().isOk());
    w.participant("가람", "010-1111-0001", false);
    assertThat(f.read(w.path("/applications/summary"), w.owner.session()).get("meals").isNull())
        .isFalse();
    // GET shows three; every candidate is what the model is told, so read them from there.
    model.answer =
        r -> new NextStepModel.Reply(List.of(new NextStepModel.Pick("ASSIGN_GROUPS", "먼저")), 1, 1);
    ask(w.owner).andExpect(status().isOk());
    assertThat(model.requests.getLast().candidates())
        .extracting(NextStepModel.Candidate::action)
        .contains("MEAL_COUNTS");

    turnOn("meals");
    ask(w.owner).andExpect(status().isOk());
    assertThat(model.requests.getLast().candidates())
        .extracting(NextStepModel.Candidate::action)
        .doesNotContain("MEAL_COUNTS");
  }

  @Test
  void aSurveyThatCanNoLongerOpenNeitherShowsNorHoldsTheCleanupBack() throws Exception {
    // Long past the end: participant sessions are gone, so the survey cannot open (EVENT_ENDED).
    dated(-120, 2, "가평 수양관");
    w.participant("가람", "010-1111-0001");
    w.setEventStatus("ENDED");
    turnOn("wrapup");
    f.mvc
        .perform(write(post(w.path("/survey/open")), w.owner.session()))
        .andExpect(status().isConflict());
    assertThat(actions(w.owner)).containsExactly("WRITE_RETROSPECTIVE");
    f.mvc
        .perform(
            write(put(w.path("/retrospective")), w.owner.session())
                .content("{\"text\":\"잘 끝났다\",\"expectedVersion\":0}"))
        .andExpect(status().isOk());
    assertThat(actions(w.owner)).containsExactly("CLEAN_UP_PRIVACY");
  }

  @Test
  void aSpaceAdminWithoutAnEventRoleReadsAnEmptyList() throws Exception {
    java.util.UUID admin = java.util.UUID.randomUUID();
    jdbc.update("INSERT INTO users (id, display_name) VALUES (?, '관리자')", admin);
    jdbc.update(
        "INSERT INTO members (space_id, user_id, role) VALUES (?, ?, 'ADMIN')", w.spaceId, admin);
    JsonNode body = f.read(w.path("/next-steps"), f.login(admin));
    assertThat(body.get("steps").size()).isZero();
    assertThat(body.get("askAllowed").asBoolean()).isFalse();
  }

  @Test
  void askOrdersTheCandidatesAndDropsKeysThatAreNotAmongThem(CapturedOutput output)
      throws Exception {
    w.operator("STAFF"); // not preparing alone (#1187), so 조 편성 stays among the three
    jdbc.update(
        "UPDATE events SET place = ? , event_type = 'RETREAT' WHERE id = ?",
        "가평 010-9999-8888",
        w.eventId);
    w.participant("김가람", "010-1234-5678", false);
    model.answer =
        r ->
            new NextStepModel.Reply(
                List.of(
                    new NextStepModel.Pick("DELETE_EVERYTHING", "모두 지워요"),
                    new NextStepModel.Pick("ASSIGN_GROUPS", "신청한 분들을 먼저 조로 나눠요"),
                    new NextStepModel.Pick("ASSIGN_GROUPS", "한 번 더"),
                    new NextStepModel.Pick("EVENT_INFO", " "),
                    new NextStepModel.Pick(" EVENT_INFO ", "날짜가 있어야 다른 일이 정해져요"),
                    new NextStepModel.Pick("ADD_SCHEDULE", "일정표를 채워요")),
                700,
                120);

    ask(w.owner)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.steps.length()").value(3))
        .andExpect(jsonPath("$.steps[0].action").value("ASSIGN_GROUPS"))
        .andExpect(jsonPath("$.steps[0].count").value(1))
        .andExpect(jsonPath("$.steps[0].feature").value("groups"))
        .andExpect(jsonPath("$.steps[0].reason").value("신청한 분들을 먼저 조로 나눠요"))
        .andExpect(jsonPath("$.steps[1].action").value("EVENT_INFO"))
        .andExpect(jsonPath("$.steps[2].action").value("ADD_SCHEDULE"));

    NextStepModel.Request sent = model.requests.getFirst();
    assertThat(sent.eventType()).isEqualTo("수련회");
    assertThat(sent.status()).isEqualTo("준비 중");
    assertThat(sent.applicants()).isEqualTo(1);
    assertThat(sent.urgentTasks()).isEmpty();
    assertThat(sent.candidates())
        .extracting(NextStepModel.Candidate::action)
        .contains("EVENT_INFO");
    String out = sent.toString();
    assertThat(out)
        .doesNotContain(EVENT_NAME)
        .doesNotContain("김가람")
        .doesNotContain("010")
        .doesNotContain("가평");
    assertThat(output.getAll()).contains("next steps ask ok").doesNotContain("조로 나눠요");
    // Nothing changed: the feature is still off.
    assertThat(step(w.owner, "ASSIGN_GROUPS").get("feature").asString()).isEqualTo("groups");
  }

  @Test
  void openTasksThatAreLateOrDueSoonGoOutByTitle() throws Exception {
    // DEC-163
    turnOn("tasks");
    task(-2, null, "TODO");
    task(-3, null, "DONE");
    task(60, null, "TODO");
    model.answer =
        r -> new NextStepModel.Reply(List.of(new NextStepModel.Pick("EVENT_INFO", "먼저 정해요")), 1, 1);

    ask(w.owner).andExpect(status().isOk());

    assertThat(model.requests.getFirst().urgentTasks()).containsExactly("할 일 (마감 2일 지남)");
  }

  @Test
  void onlyTheEventOwnerMayAskOthersSeeItNotAllowed() throws Exception {
    for (String role : List.of("STAFF", "MANAGER")) {
      Operator by = w.operator(role);
      JsonNode body = steps(by);
      assertThat(body.get("askAvailable").asBoolean()).isTrue();
      assertThat(body.get("askAllowed").asBoolean()).isFalse();
      ask(by).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
    assertThat(model.requests).isEmpty();
  }

  @Test
  void askWithNoCandidateDoesNotCallAndFailuresAre502() throws Exception {
    // An ended event with every step done: nothing to order, so no call and no count.
    dated(-3, 2, "가평 수양관");
    w.setEventStatus("ENDED");
    jdbc.update(
        "INSERT INTO event_features (space_id, event_id, feature, enabled_by, enabled_at)"
            + " SELECT space_id, id, 'wrapup', ?, now() FROM events WHERE id = ?",
        w.owner.id(),
        w.eventId);
    f.mvc
        .perform(
            write(put(w.path("/retrospective")), w.owner.session())
                .content("{\"text\":\"잘 끝났다\",\"expectedVersion\":0}"))
        .andExpect(status().isOk());
    ask(w.owner).andExpect(status().isOk()).andExpect(jsonPath("$.steps.length()").value(0));
    assertThat(model.requests).isEmpty();
    jdbc.update("UPDATE events SET lifecycle_status = 'DRAFT' WHERE id = ?", w.eventId);

    model.answer =
        r -> new NextStepModel.Reply(List.of(new NextStepModel.Pick("NOPE", "없는 키")), 1, 1);
    ask(w.owner)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer =
        r -> {
          throw new IllegalStateException();
        };
    ask(w.owner).andExpect(status().isBadGateway());
    ask(w.owner).andExpect(status().isBadGateway());
    ask(w.owner)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(3);

    w.setEventStatus("ARCHIVED");
    ask(w.owner)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakeModel implements NextStepModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> new Reply(List.of(), 0, 0);

    @Override
    public Reply pick(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> new Reply(List.of(), 0, 0);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeNextStepModel() {
      return new FakeModel();
    }
  }
}
