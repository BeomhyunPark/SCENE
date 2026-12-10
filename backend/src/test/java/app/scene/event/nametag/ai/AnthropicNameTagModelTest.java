package app.scene.event.nametag.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The requests that would go out, built without the network (no key, no call). */
class AnthropicNameTagModelTest {

  @Test
  void referenceSendsThePhotosAndTheCardSizeOnly() {
    NameTagModel.ReferenceRequest request =
        new NameTagModel.ReferenceRequest(
            List.of(new NameTagModel.Image("image/jpeg", "AAAA", 3)), 105, 148);
    MessageCreateParams params =
        AnthropicNameTagModel.referenceParams("claude-opus-5-5", request).rawParams();
    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicNameTagModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("drafts")
        .contains("elements")
        .contains("letterSpacing");
    assertThat(params.system().orElseThrow().toString())
        .contains("{이름}")
        .contains("{조 역할}")
        .contains("레퍼런스");
    String message = params.messages().getFirst().toString();
    assertThat(message).contains("폭 105.0mm").contains("높이 148.0mm").contains("1장");
  }

  @Test
  void suggestSendsTheEventWordsMarkedAsMaterial() {
    String text =
        AnthropicNameTagModel.suggestText(
            new NameTagModel.SuggestRequest("2026 겨울수련회", "지구촌교회 청년2부", "OVERCOME", "", 90, 55));
    assertThat(text)
        .contains("행사 이름: 2026 겨울수련회")
        .contains("조직 이름: 지구촌교회 청년2부")
        .contains("<theme>OVERCOME</theme>")
        .doesNotContain("</phrase>")
        .contains("폭 90.0mm");
    MessageCreateParams params =
        AnthropicNameTagModel.suggestParams(
                "m", new NameTagModel.SuggestRequest("행사", "교회", "", "", 105, 148))
            .rawParams();
    assertThat(params.system().orElseThrow().toString()).contains("3개");
  }
}
