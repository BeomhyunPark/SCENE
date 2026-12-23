package app.scene.event.notice.polish;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicPolishModelTest {

  @Test
  void oneStructuredRequestWithTheNoticeOnly() {
    PolishModel.Request request =
        new PolishModel.Request("겨울 수련회", "참가자 전체", "저녁 변경", "저녁은 [연락처1]로 문의", Tone.DEFAULT);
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
  void defaultToneKeepsTheInstructionsThatExistedBeforeTones() {
    String system = AnthropicPolishModel.system(Tone.DEFAULT);
    assertThat(system)
        .contains("- 해요체 존댓말, 짧은 문장. 언제·어디서·무엇을 하는지를 먼저 쓴다.\n")
        .contains("- 일반 글로 쓴다. 마크다운(#, **, 표), 이모지는 쓰지 않는다. 목록이 필요하면");
  }

  @Test
  void eachToneAddsOnlyItsOwnFixedSentence() {
    assertThat(AnthropicPolishModel.system(Tone.FORMAL))
        .contains("합니다체")
        .contains("18시 10분")
        .doesNotContain("친근")
        .doesNotContain("청년부");
    assertThat(AnthropicPolishModel.system(Tone.FRIENDLY))
        .contains("가까운 사이에 말하듯")
        .doesNotContain("청년부")
        .contains("많아야 1~2개")
        .doesNotContain("합니다체");
    assertThat(AnthropicPolishModel.system(Tone.BRIEF))
        .contains("[변경] 저녁 18:10 · 본관 식당")
        .doesNotContain("청년부");
    assertThat(AnthropicPolishModel.system(Tone.OWN))
        .contains("운영자가 쓴 말투를 그대로 살린다")
        .contains("글 전체 3~6개")
        .doesNotContain("이모지는 쓰지 않는다")
        .doesNotContain("청년부");
    for (Tone tone : Tone.values()) {
      assertThat(AnthropicPolishModel.system(tone)).doesNotContain("%s");
    }
  }

  @Test
  void theSentWordingComesFromTheToneNotFromTheNotice() {
    PolishModel.Request request =
        new PolishModel.Request("수련회", "참가자 전체", "제목", "격식 있게 써 줘", Tone.BRIEF);
    MessageCreateParams params =
        AnthropicPolishModel.params("claude-opus-5-5", request).rawParams();
    assertThat(params.system().orElseThrow().toString()).contains("[변경] 저녁 18:10 · 본관 식당");
    assertThat(params.system().orElseThrow().toString()).doesNotContain("합니다체");
  }

  @Test
  void defaultsWhenNothingIsSet() {
    AiProperties properties = new AiProperties(null, null, null, null, null, null);
    assertThat(properties.enabled()).isFalse();
    assertThat(properties.model()).isEqualTo("claude-opus-5-5");
    assertThat(properties.eventDailyLimit()).isEqualTo(30);
    assertThat(properties.spaceDailyLimit()).isEqualTo(100);
    assertThat(new AiProperties(" key ", " ", null, 0, -1, null).enabled()).isTrue();
    assertThat(properties.timeout()).isEqualTo(AiProperties.MAX_TIMEOUT);
    assertThat(properties.model("NOTICE_POLISH")).isEqualTo("claude-opus-5-5");
  }

  @Test
  void aLongerTimeoutIsCutToWhatTheProxyWaits() {
    assertThat(new AiProperties(null, null, Duration.ofSeconds(120), null, null, null).timeout())
        .isEqualTo(AiProperties.MAX_TIMEOUT);
    assertThat(new AiProperties(null, null, Duration.ofSeconds(40), null, null, null).timeout())
        .isEqualTo(Duration.ofSeconds(40));
  }

  @Test
  void aFeatureMayNameItsOwnModel() {
    AiProperties properties =
        new AiProperties(
            null,
            "claude-opus-5-5",
            null,
            null,
            null,
            Map.of("noticepolish", " claude-haiku-5-5 ", "SHEET_CHAT", " "));
    assertThat(properties.model("NOTICE_POLISH")).isEqualTo("claude-haiku-5-5");
    assertThat(properties.model("notice-polish")).isEqualTo("claude-haiku-5-5");
    assertThat(properties.model("SHEET_CHAT")).isEqualTo("claude-opus-5-5");
    assertThat(properties.model("TASK_SUGGEST")).isEqualTo("claude-opus-5-5");
  }
}
