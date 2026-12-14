package app.scene.event.task.suggest;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network, and the date arithmetic. */
class AnthropicTaskSuggestModelTest {

  @Test
  void oneStructuredRequestWithEventFactsOnly() {
    TaskSuggestModel.Request request =
        new TaskSuggestModel.Request(
            "수련회", "2일간", "행사 시작까지 30일 남음", "가평 수양관", List.of("차량 배차"), "");
    MessageCreateParams params =
        AnthropicTaskSuggestModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.tools()).isEmpty();
    String config = params.outputConfig().orElseThrow().toString();
    assertThat(config)
        .contains("low")
        .contains("tasks")
        .contains("checklist")
        .contains("daysBefore");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("수련회")
        .contains("2일간")
        .contains("30일 남음")
        .contains("가평 수양관")
        .contains("- 차량 배차")
        .doesNotContain("last_retrospective");
  }

  @Test
  void theLastRetrospectiveGoesOutBesideTheEvent() {
    TaskSuggestModel.Request request =
        new TaskSuggestModel.Request(
            "수련회", "2일간", "행사 시작까지 30일 남음", "", List.of(), "숙소 예약이 늦어 방이 모자랐다.");
    String sent =
        AnthropicTaskSuggestModel.params("claude-opus-5-5", request)
            .rawParams()
            .messages()
            .getFirst()
            .toString();
    assertThat(sent)
        .contains("<last_retrospective>")
        .contains("숙소 예약이 늦어 방이 모자랐다.")
        .contains("</last_retrospective>");
  }

  @Test
  void deadlinesAreDatesFromTheStartAndNeverInThePast() {
    LocalDate today = LocalDate.of(2027, 1, 1);
    LocalDate start = LocalDate.of(2027, 1, 20);
    assertThat(TaskSuggest.dueDate(7, start, today)).isEqualTo(LocalDate.of(2027, 1, 13));
    assertThat(TaskSuggest.dueDate(0, start, today)).isEqualTo(start);
    assertThat(TaskSuggest.dueDate(30, start, today)).isNull();
    assertThat(TaskSuggest.dueDate(-1, start, today)).isNull();
    assertThat(TaskSuggest.dueDate(7, null, today)).isNull();
    assertThat(TaskSuggest.dueDate(366, start, today)).isNull();
    assertThat(TaskSuggest.timing(start, start.plusDays(1), today)).isEqualTo("행사 시작까지 19일 남음");
    assertThat(TaskSuggest.timing(start, null, start)).isEqualTo("행사 진행 중");
    assertThat(TaskSuggest.timing(start, null, start.plusDays(1))).isEqualTo("행사가 끝남");
    assertThat(TaskSuggest.timing(null, null, today)).isEqualTo("날짜 미정");
    assertThat(TaskSuggest.period(start, start.plusDays(2))).isEqualTo("3일간");
    assertThat(TaskSuggest.period(null, null)).isEqualTo("미정");
  }
}
