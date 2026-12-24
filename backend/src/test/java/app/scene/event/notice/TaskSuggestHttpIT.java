package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.event.task.suggest.TaskSuggestModel;
import app.scene.support.PostgresTestcontainer;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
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
import tools.jackson.databind.json.JsonMapper;

/**
 * "추천 받기" (DEC-100) with a key set and a fake model: what goes out, what comes back with dates made
 * by the server, who may ask, the daily limit, failures, that nothing is saved and that the text
 * stays out of the logs; then the task create that takes a checklist. No test reaches the API. It
 * sits beside {@link NoticeFixture}, which builds the event and operators.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, TaskSuggestHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class TaskSuggestHttpIT {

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
    jdbc.update(
        "UPDATE events SET start_date = ?, end_date = ?, place = ?, event_type = 'RETREAT'"
            + " WHERE id = ?",
        today.plusDays(30),
        today.plusDays(31),
        "가평 수양관 010-9999-8888",
        w.eventId);
  }

  ResultActions suggest(Operator by) throws Exception {
    return f.mvc.perform(write(post(w.path("/task-suggest")), by.session()));
  }

  int tasks() {
    return jdbc.queryForObject("SELECT count(*) FROM tasks", Integer.class);
  }

  ResultActions createTask(Operator by, String body) throws Exception {
    return f.mvc.perform(write(post(w.path("/tasks")), by.session()).content(body));
  }

  @Test
  void suggestionsComeBackWithDatesTheServerMade(CapturedOutput output) throws Exception {
    assertThat(
            f.read("/api/v1/operator/task-suggest", w.owner.session()).get("available").asBoolean())
        .isTrue();
    int before = tasks();
    createTask(w.owner, "{\"title\":\"차량 배차\"}").andExpect(status().isCreated());
    createTask(w.owner, "{\"title\":\"문의 010-1111-2222 정리\"}").andExpect(status().isCreated());
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(
                    new TaskSuggestModel.Candidate("회비 안내", List.of("금액 정하기", "계좌 안내", " "), 14),
                    new TaskSuggestModel.Candidate("차량배차", List.of("출발 시각"), 7),
                    new TaskSuggestModel.Candidate("당일 정리", List.of("쓰레기 처리"), -1),
                    new TaskSuggestModel.Candidate("너무 먼 기한", List.of(), 90),
                    new TaskSuggestModel.Candidate("", List.of("x"), 1)),
                900,
                400);

    suggest(w.owner)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.suggestions.length()").value(3))
        .andExpect(jsonPath("$.suggestions[0].title").value("회비 안내"))
        .andExpect(jsonPath("$.suggestions[0].checklist.length()").value(2))
        .andExpect(jsonPath("$.suggestions[0].dueDate").value(today.plusDays(16).toString()))
        .andExpect(jsonPath("$.suggestions[1].title").value("당일 정리"))
        .andExpect(jsonPath("$.suggestions[1].dueDate").doesNotExist())
        .andExpect(jsonPath("$.suggestions[2].dueDate").doesNotExist());

    TaskSuggestModel.Request sent = model.requests.getFirst();
    assertThat(sent.eventName())
        .isEqualTo(f.read(w.path(""), w.owner.session()).get("name").asString());
    assertThat(sent.eventType()).isEqualTo("수련회");
    assertThat(sent.period()).isEqualTo("2일간");
    assertThat(sent.timing()).isEqualTo("행사 시작까지 30일 남음");
    assertThat(sent.place()).isEqualTo("가평 수양관 [연락처1]");
    assertThat(sent.existingTitles()).contains("차량 배차", "문의 [연락처2] 정리");
    assertThat(sent.schedule()).isEmpty();
    assertThat(sent.applicants()).isZero();
    assertThat(tasks()).isEqualTo(before + 2);
    assertThat(output.getAll()).contains("task suggest ok").doesNotContain("회비 안내");
  }

  @Test
  void theFirstAnswerOnAnEventWithNoTasksIsFreeAndTheNextIsCharged() throws Exception {
    // #1185: a space with no credits left still gets the first plan for a new event.
    jdbc.update(
        "INSERT INTO ai_credit_limits (space_id, monthly_credits) VALUES (?, 0)", w.spaceId);
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("장소 확정", List.of(), 60)), 5000, 2000);

    suggest(w.owner).andExpect(status().isOk());
    assertThat(
            jdbc.queryForObject(
                "SELECT credits FROM ai_usage WHERE event_id = ? AND feature = 'TASK_SUGGEST'",
                Long.class,
                w.eventId))
        .isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM ai_credit_months WHERE space_id = ?",
                Integer.class,
                w.spaceId))
        .isZero();

    suggest(w.owner)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_CREDITS_EXHAUSTED"));
    assertThat(model.requests).hasSize(1);
  }

  ResultActions stream(Operator by) throws Exception {
    return f.mvc.perform(
        write(post(w.path("/task-suggest/stream")), by.session())
            .header("Accept", "text/event-stream, application/problem+json"));
  }

  int charged() {
    return jdbc.queryForObject(
        "SELECT count(*) FROM ai_usage WHERE event_id = ?", Integer.class, w.eventId);
  }

  @Test
  void theStreamSendsEachTaskAsItsOwnEvent(CapturedOutput output) throws Exception {
    // #1363
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(
                    new TaskSuggestModel.Candidate("회비 안내", List.of("금액 정하기"), 14),
                    new TaskSuggestModel.Candidate("회비안내", List.of(), 7),
                    new TaskSuggestModel.Candidate("당일 정리", List.of(), -1)),
                900,
                400);

    String body =
        stream(w.owner)
            .andExpect(status().isOk())
            .andExpect(header().string("X-Accel-Buffering", "no"))
            .andExpect(content().contentTypeCompatibleWith("text/event-stream"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(body)
        .isEqualTo(
            "event: task\ndata: {\"title\":\"회비 안내\",\"checklist\":[\"금액 정하기\"],\"dueDate\":\""
                + today.plusDays(16)
                + "\"}\n\n"
                + "event: task\ndata: {\"title\":\"당일 정리\",\"checklist\":[],\"dueDate\":null}\n\n"
                + "event: done\ndata: {}\n\n");
    assertThat(charged()).isEqualTo(1);
    assertThat(output.getAll()).contains("task suggest ok").contains("firstMs=");
  }

  @Test
  void aStreamCutOffMidwayKeepsItsTasksAndIsNotCharged() throws Exception {
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("회비 안내", List.of(), 14)), 1, 1);
    model.cutOff = true;

    String body =
        stream(w.owner).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

    assertThat(body)
        .contains("회비 안내")
        .endsWith("event: failed\ndata: {\"code\":\"AI_FAILED\"}\n\n")
        .doesNotContain("event: done");
    assertThat(charged()).isZero();
  }

  @Test
  void aStreamRefusedBeforeItsFirstTaskIsAnOrdinaryProblem() throws Exception {
    stream(w.operator("STAFF"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    model.cutOff = true;
    stream(w.owner)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
  }

  /** A finished event in the same space with a retrospective (#1202). */
  UUID pastEvent(String type, String status, LocalDate end, String retro) throws Exception {
    String created =
        f.mvc
            .perform(
                write(post("/api/v1/operator/spaces/" + w.spaceId + "/events"), w.owner.session())
                    .content("{\"name\":\"지난 행사\"}"))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    UUID id = UUID.fromString(json.readTree(created).get("eventId").asString());
    jdbc.update(
        "UPDATE events SET event_type = ?, lifecycle_status = ?, start_date = ?, end_date = ?"
            + " WHERE id = ?",
        type,
        status,
        end.minusDays(1),
        end,
        id);
    jdbc.update(
        "INSERT INTO event_retrospectives (event_id, space_id, body, version, updated_by,"
            + " updated_at) VALUES (?, ?, ?, 1, ?, now())",
        id,
        w.spaceId,
        retro,
        w.owner.id());
    return id;
  }

  @Test
  void theLatestFinishedRetreatsRetrospectiveGoesOutWithoutNamesOrContacts() throws Exception {
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("숙소 일찍 확정", List.of(), 90)), 1, 1);
    pastEvent("RETREAT", "ENDED", today.minusYears(1), "오래된 회고");
    UUID latest =
        pastEvent(
            "RETREAT",
            "ARCHIVED",
            today.minusMonths(2),
            "민수가 방 배정을 늦게 해서 방이 모자랐다. 소유자 확인. 문의 010-1234-5678");
    jdbc.update(
        "INSERT INTO participants (id, space_id, event_id, name, phone, phone_hash, phone_last4,"
            + " created_at, updated_at) VALUES (?, ?, ?, '김민수', '010-0000-0000', 'h', '0000',"
            + " now(), now())",
        UUID.randomUUID(),
        w.spaceId,
        latest);
    pastEvent("CAMP", "ENDED", today.minusDays(5), "캠프 회고");
    UUID trashed = pastEvent("RETREAT", "ENDED", today.minusDays(3), "지운 행사 회고");
    jdbc.update(
        "UPDATE events SET deleted_at = now(), deleted_by = ? WHERE id = ?", w.owner.id(), trashed);

    suggest(w.owner).andExpect(status().isOk());

    // Names go: the event's participant (given name too) and the space's member (#1202). One
    // contact mask for the whole request: the place's phone (set up above) is [연락처1].
    assertThat(model.requests.getFirst().lastRetrospective())
        .isEqualTo("[이름]가 방 배정을 늦게 해서 방이 모자랐다. [이름] 확인. 문의 [연락처2]");
    assertThat(model.requests.getFirst().lastEventName()).isEqualTo("지난 행사");
  }

  @Test
  void theTimetableAndTheNumberOfApplicantsGoOutWhenThereAreAny() throws Exception {
    // DEC-163
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("장작 준비", List.of(), 7)), 1, 1);
    w.participant("김가람", "010-1234-5678", false);
    f.mvc
        .perform(
            write(post(w.path("/schedule/items")), w.owner.session())
                .content(
                    "{\"day\":1,\"startTime\":\"20:00\",\"title\":\"캠프파이어 문의 010-1234-5678\",\"category\":\"PROGRAM\",\"audience\":[{\"type\":\"ALL\"}]}"))
        .andExpect(status().isCreated());

    suggest(w.owner).andExpect(status().isOk());

    TaskSuggestModel.Request sent = model.requests.getFirst();
    assertThat(sent.schedule()).containsExactly("1일차 20:00 캠프파이어 문의");
    assertThat(sent.applicants()).isEqualTo(1);
    assertThat(sent.toString()).doesNotContain("김가람").doesNotContain("5678");
  }

  @Test
  void noFinishedEventOfTheSameTypeSendsNoRetrospective() throws Exception {
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("안내문", List.of(), 3)), 1, 1);
    pastEvent("CAMP", "ENDED", today.minusDays(5), "캠프 회고");
    pastEvent("RETREAT", "ACTIVE", today.minusDays(1), "아직 진행 중");

    suggest(w.owner).andExpect(status().isOk());

    assertThat(model.requests.getFirst().lastRetrospective()).isEmpty();
    assertThat(model.requests.getFirst().lastEventName()).isEmpty();
  }

  @Test
  void theOverviewIsSavedAndGoesToThePlan() throws Exception {
    // #1208: an event never given an overview reads as empty.
    assertThat(f.read(w.path("/overview"), w.owner.session()).get("purpose").isNull()).isTrue();
    f.mvc
        .perform(
            write(put(w.path("/overview")), w.owner.session())
                .content(
                    "{\"purpose\":\" 청년부 결속 \",\"audience\":\"청년 40명\","
                        + "\"budgetWon\":3000000}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.purpose").value("청년부 결속"))
        .andExpect(jsonPath("$.budgetWon").value(3000000));
    f.mvc
        .perform(write(put(w.path("/overview")), w.owner.session()).content("{\"budgetWon\":-1}"))
        .andExpect(status().isBadRequest());
    f.mvc
        .perform(
            write(put(w.path("/overview")), w.operator("STAFF").session())
                .content("{\"purpose\":\"x\"}"))
        .andExpect(status().isForbidden());
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("회비 안내", List.of(), 14)), 1, 1);

    suggest(w.owner).andExpect(status().isOk());

    TaskSuggestModel.Request sent = model.requests.getFirst();
    assertThat(sent.purpose()).isEqualTo("청년부 결속");
    assertThat(sent.audience()).isEqualTo("청년 40명");
    assertThat(sent.budget()).isEqualTo("약 300만 원");

    // A PUT replaces all three: what is left out is cleared.
    f.mvc
        .perform(
            write(put(w.path("/overview")), w.owner.session()).content("{\"audience\":\"청년\"}"))
        .andExpect(status().isOk());
    assertThat(f.read(w.path("/overview"), w.owner.session()).get("budgetWon").isNull()).isTrue();
  }

  @Test
  void managerMayStaffMayNotAndArchivedEventsNeverReachTheModel() throws Exception {
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("안내문", List.of("출력"), 3)), 1, 1);
    suggest(w.operator("MANAGER")).andExpect(status().isOk());
    suggest(w.operator("STAFF"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    w.setEventStatus("ARCHIVED");
    suggest(w.owner)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    assertThat(model.requests).hasSize(1);
  }

  @Test
  void failuresAre502AndCountTowardTheDailyLimit() throws Exception {
    model.answer =
        r -> {
          throw new IllegalStateException();
        };
    suggest(w.owner)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = r -> new TaskSuggestModel.Reply(List.of(), 1, 1);
    suggest(w.owner).andExpect(status().isBadGateway());
    model.answer =
        r ->
            new TaskSuggestModel.Reply(
                List.of(new TaskSuggestModel.Candidate("안내문", List.of(), -1)), 1, 1);
    suggest(w.owner).andExpect(status().isOk());
    suggest(w.owner)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(3);
  }

  @Test
  void aTaskIsCreatedWithItsChecklistInOneCall() throws Exception {
    int before = tasks();
    createTask(
            w.owner,
            "{\"title\":\"회비 안내\",\"dueDate\":\""
                + today.plusDays(20)
                + "\","
                + "\"checklist\":[\"금액 정하기\",\" 계좌 안내 \"]}")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.checklist.total").value(2))
        .andExpect(jsonPath("$.checklist.items[0].label").value("금액 정하기"))
        .andExpect(jsonPath("$.checklist.items[1].label").value("계좌 안내"))
        .andExpect(jsonPath("$.checklist.items[1].position").value(1))
        .andExpect(jsonPath("$.checklist.items[0].checked").value(false));
    createTask(w.owner, "{\"title\":\"항목 없음\"}")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.checklist.total").value(0));
    createTask(w.owner, "{\"title\":\"잘못\",\"checklist\":[\"\"]}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("checklist"));
    createTask(w.owner, "{\"title\":\"잘못\",\"checklist\":\"한 줄\"}")
        .andExpect(status().isBadRequest());
    List<String> many = new ArrayList<>();
    for (int i = 0; i < 21; i++) {
      many.add("\"항목" + i + "\"");
    }
    createTask(w.owner, "{\"title\":\"많음\",\"checklist\":[" + String.join(",", many) + "]}")
        .andExpect(status().isBadRequest());
    assertThat(tasks()).isEqualTo(before + 2);
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakeModel implements TaskSuggestModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> new Reply(List.of(), 0, 0);
    volatile boolean cutOff;

    @Override
    public Reply suggest(Request request, Consumer<Candidate> onTask) throws Failure {
      requests.add(request);
      try {
        Reply reply = answer.apply(request);
        reply.tasks().forEach(onTask);
        if (cutOff) {
          throw new Failure("fake cut off");
        }
        return reply;
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      cutOff = false;
      answer = r -> new Reply(List.of(), 0, 0);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakeTaskSuggestModel() {
      return new FakeModel();
    }
  }
}
