package app.scene.event.notice.polish;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicPolishModelTest {

  @Test
  void oneStructuredRequestWithTheNoticeOnly() {
    PolishModel.Request request =
        new PolishModel.Request("겨울 수련회", "참가자 전체", "저녁 변경", "저녁은 [연락처1]로 문의");
    MessageCreateParams params =
        AnthropicPolishModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicPolishModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    String config = params.outputConfig().orElseThrow().toString();
    assertThat(config).contains("low").contains("title").contains("body").contains("shareText");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString())
        .contains("겨울 수련회")
        .contains("참가자 전체")
        .contains("<notice>")
        .contains("[연락처1]");
  }

  @Test
  void defaultsWhenNothingIsSet() {
    AiProperties properties = new AiProperties(null, null, null, null, null);
    assertThat(properties.enabled()).isFalse();
    assertThat(properties.model()).isEqualTo("claude-opus-5-5");
    assertThat(properties.eventDailyLimit()).isEqualTo(30);
    assertThat(properties.spaceDailyLimit()).isEqualTo(100);
    assertThat(new AiProperties(" key ", " ", null, 0, -1).enabled()).isTrue();
  }
}
