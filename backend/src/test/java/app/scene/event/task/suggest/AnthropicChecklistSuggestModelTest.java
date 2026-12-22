package app.scene.event.task.suggest;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** #1072: the request that would go out, built without the network. */
class AnthropicChecklistSuggestModelTest {

  @Test
  void oneStructuredRequestWithTheTaskOnly() {
    ChecklistSuggestModel.Request request =
        new ChecklistSuggestModel.Request("수련회", "차량 배차", "45인승 2대, 기사님 [연락처1]", List.of("버스 예약"));
    MessageCreateParams params =
        AnthropicChecklistSuggestModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString()).contains("low").contains("items");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("수련회")
        .contains("할 일 제목: 차량 배차")
        .contains("[연락처1]")
        .contains("- 버스 예약");
  }

  @Test
  void anEmptyDescriptionAndChecklistAreSaidPlainly() {
    String text =
        AnthropicChecklistSuggestModel.userText(
            new ChecklistSuggestModel.Request("미정", "간식", "", List.of()));
    assertThat(text).contains("설명: 없음").contains("이미 있는 항목: 없음");
  }
}
