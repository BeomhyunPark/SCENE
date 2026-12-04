package app.scene.event.schedule.paste;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicPasteModelTest {

  @Test
  void oneStructuredRequestWithTheEventPeriodAndTheTextOnly() {
    PasteModel.Request request =
        new PasteModel.Request(
            "겨울 수련회",
            List.of("1일차 2027-02-26 2월 26일 (금)", "2일차 2027-02-27 2월 27일 (토)"),
            "14:00 개회예배\n문의 [연락처1]");
    MessageCreateParams params = AnthropicPasteModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicPasteModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    String config = params.outputConfig().orElseThrow().toString();
    assertThat(config)
        .contains("low")
        .contains("items")
        .contains("startTime")
        .contains("endTime")
        .contains("category");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("겨울 수련회")
        .contains("1일차 2027-02-26")
        .contains("<timetable>")
        .contains("[연락처1]");
  }
}
