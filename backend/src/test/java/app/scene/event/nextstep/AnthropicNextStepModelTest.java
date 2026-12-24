package app.scene.event.nextstep;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.event.task.DueTask;
import com.anthropic.models.messages.MessageCreateParams;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network, and the allowlist on the answer. */
class AnthropicNextStepModelTest {

  @Test
  void oneStructuredRequestWithStateAndCountsOnly() {
    NextStepModel.Request request =
        new NextStepModel.Request(
            "수련회",
            "3일간",
            "행사 시작까지 30일 남음",
            "준비 중",
            List.of("조 편성"),
            23,
            List.of(
                new NextStepModel.Candidate("ASSIGN_ROOMS", "숙소 배정", 23L, true),
                new NextStepModel.Candidate("ADD_SCHEDULE", "일정표에 일정 넣기", null, false)),
            List.of("차량 예약 (마감 2일 지남)"));
    MessageCreateParams params =
        AnthropicNextStepModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("steps")
        .contains("action")
        .contains("reason");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("수련회")
        .contains("3일간")
        .contains("30일 남음")
        .contains("준비 중")
        .contains("켠 기능: 조 편성")
        .contains("신청 인원: 23명")
        .contains("- ASSIGN_ROOMS: 숙소 배정 (관련 인원·개수 23) (이 기능을 새로 켬)")
        .contains("- ADD_SCHEDULE: 일정표에 일정 넣기\n")
        .contains("급한 할 일:\n- 차량 예약 (마감 2일 지남)");
  }

  @Test
  void urgentTasksSayHowLateWithoutContacts() {
    LocalDate today = LocalDate.of(2027, 1, 10);
    assertThat(NextStepAsk.urgent(new DueTask("기사님 010-1234-5678 연락", today.minusDays(2)), today))
        .isEqualTo("기사님 연락 (마감 2일 지남)");
    assertThat(NextStepAsk.urgent(new DueTask("명단", today), today)).isEqualTo("명단 (오늘 마감)");
    assertThat(NextStepAsk.urgent(new DueTask("명단", today.plusDays(3)), today))
        .isEqualTo("명단 (마감까지 3일 남음)");
    assertThat(NextStepAsk.urgent(new DueTask("010-1234-5678", today), today)).isEmpty();
  }

  @Test
  void onlyCandidateKeysSurviveOnceEachWithTheCandidatesOwnNumbers() throws Exception {
    List<NextSteps.Step> candidates =
        List.of(
            new NextSteps.Step("ASSIGN_ROOMS", 23L, "rooms"),
            new NextSteps.Step("ADD_SCHEDULE", null, null),
            new NextSteps.Step("EVENT_INFO", null, null),
            new NextSteps.Step("SET_UP_FORM", null, null));
    NextStepModel.Reply reply =
        new NextStepModel.Reply(
            List.of(
                new NextStepModel.Pick("OPEN_SURVEY", "목록에 없음"),
                new NextStepModel.Pick(null, "키 없음"),
                new NextStepModel.Pick("ADD_SCHEDULE", "일정부터"),
                new NextStepModel.Pick("ADD_SCHEDULE", "또"),
                new NextStepModel.Pick("ASSIGN_ROOMS", "x".repeat(NextStepAsk.REASON_MAX + 1)),
                new NextStepModel.Pick("ASSIGN_ROOMS", " 숙박하는 분이 많아요 "),
                new NextStepModel.Pick("EVENT_INFO", "날짜부터"),
                new NextStepModel.Pick("SET_UP_FORM", "넷째는 버림")),
            1,
            1);

    NextStepAsk.Result result = NextStepAsk.check(reply, candidates);

    assertThat(result.steps())
        .containsExactly(
            new NextStepAsk.AskedStep("ADD_SCHEDULE", null, null, "일정부터"),
            new NextStepAsk.AskedStep("ASSIGN_ROOMS", 23L, "rooms", "숙박하는 분이 많아요"),
            new NextStepAsk.AskedStep("EVENT_INFO", null, null, "날짜부터"));
    assertThatThrownBy(
            () ->
                NextStepAsk.check(
                    new NextStepModel.Reply(
                        List.of(new NextStepModel.Pick("DELETE_ALL", "없는 키")), 1, 1),
                    candidates))
        .isInstanceOf(NextStepModel.Failure.class);
  }
}
