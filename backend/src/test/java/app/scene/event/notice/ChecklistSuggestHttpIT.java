package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.event.task.suggest.ChecklistSuggestModel;
import app.scene.event.task.suggest.TaskSuggestModel;
import app.scene.support.PostgresTestcontainer;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * "AI로 체크리스트 추천" (#1072) with a key set and a fake model: what goes out (plan A, contacts masked),
 * what comes back, who may ask (the same people who may add an item), what never reaches the model,
 * the daily limit and failures, that nothing is saved and that the text stays out of the logs. No
 * test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, ChecklistSuggestHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class ChecklistSuggestHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  NoticeFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new NoticeFixture(context, jdbc, json);
    w = f.world();
    jdbc.update("UPDATE events SET event_type = 'RETREAT' WHERE id = ?", w.eventId);
  }

  UUID task(String body) throws Exception {
    String created =
        f.mvc
            .perform(write(post(w.path("/tasks")), w.owner.session()).content(body))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return UUID.fromString(json.readTree(created).get("taskId").asString());
  }

  ResultActions suggest(Operator by, UUID taskId) throws Exception {
    return f.mvc.perform(
        write(post(w.path("/tasks/" + taskId + "/checklist-suggest")), by.session()));
  }

  ResultActions suggestDraft(Operator by, String body) throws Exception {
    return f.mvc.perform(
        write(post(w.path("/tasks/checklist-suggest")), by.session()).content(body));
  }

  int items() {
    return jdbc.queryForObject("SELECT count(*) FROM task_checklist_items", Integer.class);
  }

  @Test
  void itemsComeBackFromTheTitleAndDescription(CapturedOutput output) throws Exception {
    UUID taskId =
        task(
            "{\"title\":\"차량 배차\",\"description\":\"45인승 2대, 기사님 010-1234-5678\\n"
                + "출발은 교회 앞\",\"checklist\":[\"버스 예약\"]}");
    int before = items();
    model.answer =
        r ->
            new ChecklistSuggestModel.Reply(
                List.of(
                    "탑승 명단 만들기",
                    " 버스  예약 ",
                    "",
                    "x".repeat(81),
                    "[연락처1]에 출발 시각 알리기",
                    "탑승 명단 만들기",
                    "교회 앞 집결 안내",
                    "a1",
                    "a2",
                    "a3",
                    "a4",
                    "a5",
                    "a6",
                    "a7"),
                700,
                200);

    JsonNode body =
        json.readTree(
            suggest(w.owner, taskId)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(body.propertyNames()).containsExactly("items");
    List<String> labels = new ArrayList<>();
    body.get("items").forEach(item -> labels.add(item.asString()));
    assertThat(labels)
        .containsExactly(
            "탑승 명단 만들기", "010-1234-5678에 출발 시각 알리기", "교회 앞 집결 안내", "a1", "a2", "a3", "a4", "a5");

    ChecklistSuggestModel.Request sent = model.requests.getFirst();
    assertThat(sent.eventName()).isNotBlank();
    assertThat(sent.eventType()).isEqualTo("수련회");
    assertThat(sent.title()).isEqualTo("차량 배차");
    assertThat(sent.description()).isEqualTo("45인승 2대, 기사님 [연락처1]\n출발은 교회 앞");
    assertThat(sent.existing()).containsExactly("버스 예약");
    assertThat(items()).isEqualTo(before);
    assertThat(output.getAll())
        .contains("checklist suggest ok")
        .doesNotContain("탑승 명단")
        .doesNotContain("45인승");
  }

  @Test
  void otherTasksGoOutOnlyWhenTheAskerSeesThem() throws Exception {
    // DEC-163: a team STAFF never sees the 준비팀's tasks, so neither does the model for them.
    UUID team = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO event_teams (id, space_id, event_id, name, created_by, created_at)"
            + " VALUES (?, ?, ?, '방송팀', ?, now())",
        team,
        w.spaceId,
        w.eventId,
        w.owner.id());
    Operator staff = w.operator("STAFF");
    jdbc.update(
        "UPDATE event_users SET team_id = ? WHERE event_id = ? AND user_id = ?",
        team,
        w.eventId,
        staff.id());
    task("{\"title\":\"준비팀비밀\"}");
    UUID other = task("{\"title\":\"마이크 점검\"}");
    UUID mine = task("{\"title\":\"영상 준비\"}");
    jdbc.update("UPDATE tasks SET team_id = ? WHERE id IN (?, ?)", team, other, mine);
    jdbc.update(
        "INSERT INTO task_assignees (space_id, event_id, task_id, user_id, is_primary)"
            + " VALUES (?, ?, ?, ?, true)",
        w.spaceId,
        w.eventId,
        mine,
        staff.id());
    model.answer = r -> new ChecklistSuggestModel.Reply(List.of("출력"), 1, 1);

    suggest(staff, mine).andExpect(status().isOk());
    suggest(w.owner, mine).andExpect(status().isOk());

    assertThat(model.requests.get(0).otherTasks()).containsExactly("마이크 점검");
    assertThat(model.requests.get(1).otherTasks()).containsExactly("마이크 점검");
  }

  @Test
  void aTaskStillBeingWrittenGetsItemsWithoutBeingStored() throws Exception {
    // #1459: the create screen sends what is typed so far.
    task("{\"title\":\"숙소 예약\"}");
    int tasks = jdbc.queryForObject("SELECT count(*) FROM tasks", Integer.class);
    int before = items();
    model.answer =
        r -> new ChecklistSuggestModel.Reply(List.of("버스예약", "[연락처1]에 전화하기", "명단 만들기"), 1, 1);

    suggestDraft(
            w.owner,
            "{\"title\":\" 차량 배차 \",\"description\":\"기사님 010-1234-5678\",\"checklist\":[\"버스 예약\"]}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(2))
        .andExpect(jsonPath("$.items[0]").value("010-1234-5678에 전화하기"))
        .andExpect(jsonPath("$.items[1]").value("명단 만들기"));

    ChecklistSuggestModel.Request sent = model.requests.getFirst();
    assertThat(sent.title()).isEqualTo("차량 배차");
    assertThat(sent.description()).isEqualTo("기사님 [연락처1]");
    assertThat(sent.existing()).containsExactly("버스 예약");
    assertThat(sent.otherTasks()).containsExactly("숙소 예약");
    assertThat(items()).isEqualTo(before);
    assertThat(jdbc.queryForObject("SELECT count(*) FROM tasks", Integer.class)).isEqualTo(tasks);
  }

  @Test
  void onlyWhoMayCreateATaskMayAskForOneBeingWritten() throws Exception {
    Operator staff = w.operator("STAFF");
    model.answer = r -> new ChecklistSuggestModel.Reply(List.of("출력"), 1, 1);
    String body = "{\"title\":\"안내문\"}";

    suggestDraft(staff, body).andExpect(status().isForbidden());
    suggestDraft(w.owner, "{\"title\":\" \"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("title"));
    List<String> twenty = new ArrayList<>();
    for (int i = 0; i < 20; i++) {
      twenty.add("\"항목" + i + "\"");
    }
    suggestDraft(w.owner, "{\"title\":\"가득\",\"checklist\":[" + String.join(",", twenty) + "]}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("checklist"));
    suggestDraft(w.owner, "{\"title\":\"안내문\",\"teamId\":\"" + UUID.randomUUID() + "\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("teamId"));
    w.setEventStatus("ARCHIVED");
    suggestDraft(w.owner, body)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    assertThat(model.requests).isEmpty();
  }

  @Test
  void aTeamsDraftSeesOnlyThatTeamsTasks() throws Exception {
    UUID team = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO event_teams (id, space_id, event_id, name, created_by, created_at)"
            + " VALUES (?, ?, ?, '방송팀', ?, now())",
        team,
        w.spaceId,
        w.eventId,
        w.owner.id());
    task("{\"title\":\"준비팀 일\"}");
    UUID other = task("{\"title\":\"마이크 점검\"}");
    jdbc.update("UPDATE tasks SET team_id = ? WHERE id = ?", team, other);
    model.answer = r -> new ChecklistSuggestModel.Reply(List.of("출력"), 1, 1);

    suggestDraft(w.owner, "{\"title\":\"영상 준비\",\"teamId\":\"" + team + "\"}")
        .andExpect(status().isOk());
    suggestDraft(w.owner, "{\"title\":\"영상 준비\"}").andExpect(status().isOk());

    assertThat(model.requests.get(0).otherTasks()).containsExactly("마이크 점검");
    assertThat(model.requests.get(1).otherTasks()).containsExactly("준비팀 일");
  }

  @Test
  void theSamePeopleWhoAddItemsMayAskAndBlockedTasksNeverReachTheModel() throws Exception {
    Operator assignee = w.operator("STAFF");
    Operator other = w.operator("STAFF");
    UUID taskId = task("{\"title\":\"안내문\",\"primaryAssigneeUserId\":\"" + assignee.id() + "\"}");
    model.answer = r -> new ChecklistSuggestModel.Reply(List.of("출력"), 1, 1);

    suggest(assignee, taskId)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0]").value("출력"));
    suggest(other, taskId)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    suggest(w.owner, UUID.randomUUID()).andExpect(status().isNotFound());

    jdbc.update("UPDATE tasks SET status = 'DONE' WHERE id = ?", taskId);
    suggest(w.owner, taskId)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("INVALID_TASK_STATE"))
        .andExpect(jsonPath("$.reason").value("TASK_DONE"));
    jdbc.update("UPDATE tasks SET status = 'CANCELLED' WHERE id = ?", taskId);
    suggest(w.owner, taskId).andExpect(jsonPath("$.reason").value("TASK_CANCELLED"));

    List<String> twenty = new ArrayList<>();
    for (int i = 0; i < 20; i++) {
      twenty.add("\"항목" + i + "\"");
    }
    UUID full = task("{\"title\":\"가득\",\"checklist\":[" + String.join(",", twenty) + "]}");
    suggest(w.owner, full)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("checklist"));

    w.setEventStatus("ARCHIVED");
    UUID open = jdbc.queryForObject("SELECT id FROM tasks WHERE title = '가득'", UUID.class);
    suggest(w.owner, open)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    assertThat(model.requests).hasSize(1);
  }

  @Test
  void failuresAre502AndCountTowardTheDailyLimit() throws Exception {
    UUID taskId = task("{\"title\":\"간식\"}");
    model.answer =
        r -> {
          throw new IllegalStateException();
        };
    suggest(w.owner, taskId)
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    model.answer = r -> new ChecklistSuggestModel.Reply(List.of(), 1, 1);
    suggest(w.owner, taskId).andExpect(status().isBadGateway());
    // Every item dropped is an empty answer, not a failure.
    model.answer = r -> new ChecklistSuggestModel.Reply(List.of(" "), 1, 1);
    suggest(w.owner, taskId)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(0));
    suggest(w.owner, taskId)
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(3);
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakeModel implements ChecklistSuggestModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> new Reply(List.of(), 0, 0);

    @Override
    public Reply suggest(Request request) throws TaskSuggestModel.Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new TaskSuggestModel.Failure("fake", e);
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
    FakeModel fakeChecklistSuggestModel() {
      return new FakeModel();
    }
  }
}
