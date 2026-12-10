package app.scene.event.rostersheet.chat;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicSheetChatModelTest {

  @Test
  void oneStructuredRequestWithTheAskAndTheSheetShapeOnly() {
    SheetChatModel.Request request =
        new SheetChatModel.Request("셔틀 타는 사람 수", "열:\nC 셔틀 [choice] 값: \"탐\" 3\n", null);
    MessageCreateParams params =
        AnthropicSheetChatModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicSheetChatModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("kind")
        .contains("formula")
        .contains("rows");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("<ask>")
        .contains("셔틀 타는 사람 수")
        .contains("<sheet>")
        .doesNotContain("<retry>");
    assertThat(params.system().orElseThrow().toString()).contains("COUNTIFS").contains("XLOOKUP");
  }

  @Test
  void aSecondTryCarriesWhyTheFirstWasRefused() {
    SheetChatModel.Request request =
        new SheetChatModel.Request("x", "열:\n", "=FILTER(C:C) — 모르는 함수 FILTER");
    assertThat(AnthropicSheetChatModel.userText(request)).contains("<retry>").contains("FILTER");
  }
}
