package app.scene.event.task.suggest;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** #1072: the request that would go out, built without the network. */
class AnthropicChecklistSuggestModelTest {

  @Test
  void oneStructuredRequestWithTheEventAndTheTask() {
    ChecklistSuggestModel.Request request =
        new ChecklistSuggestModel.Request(
            "2027 청년부 바자회",
            "기타",
            "1일간",
            "행사 시작까지 20일 남음",
            "교회 앞마당",
            "선교비 모으기",
            "교인과 이웃",
            "차량 배차",
            "45인승 2대, 기사님 [연락처1]",
            List.of("버스 예약"),
            List.of("1일차 09:00 출발 (교회 앞)"),
            List.of("간식 준비"));
    MessageCreateParams params =
        AnthropicChecklistSuggestModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString()).contains("low").contains("items");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("행사명: 2027 청년부 바자회")
        .contains("행사 종류: 기타")
        .contains("시기: 행사 시작까지 20일 남음")
        .contains("장소: 교회 앞마당")
        .contains("목적: 선교비 모으기")
        .contains("대상: 교인과 이웃")
        .contains("할 일 제목: 차량 배차")
        .contains("[연락처1]")
        .contains("- 버스 예약")
        .contains("일정표:")
        .contains("- 1일차 09:00 출발 (교회 앞)")
        .contains("다른 할 일:")
        .contains("- 간식 준비");
  }

  @Test
  void anEmptyDescriptionAndChecklistAreSaidPlainly() {
    String text =
        AnthropicChecklistSuggestModel.userText(
            new ChecklistSuggestModel.Request(
                "행사", "미정", "미정", "날짜 미정", "", "", "", "간식", "", List.of(), List.of(), List.of()));
    assertThat(text).contains("장소: 미정").contains("설명: 없음").contains("이미 있는 항목: 없음");
    assertThat(text)
        .doesNotContain("목적:")
        .doesNotContain("대상:")
        .doesNotContain("일정표")
        .doesNotContain("다른 할 일");
  }

  @Test
  void anEventWithoutAKindIsUndecided() {
    assertThat(TaskSuggest.typeWord(null)).isEqualTo("미정");
    assertThat(TaskSuggest.typeWord("CAMP")).isEqualTo("캠프");
  }
}
