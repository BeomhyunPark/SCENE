package app.scene.event.design.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The requests that would go out, built without the network (no key, no call). */
class AnthropicDesignWriterTest {

  private static final DesignWriter.Facts FACTS =
      new DesignWriter.Facts("2027 성탄 발표회", "기타", "", "12.24", "금", "본당", "한빛교회");
  private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff};

  @Test
  void theBriefSendsTheEventAndTheLineAsMaterial() {
    MessageCreateParams params =
        AnthropicDesignWriter.briefParams(
                "claude-opus-5-6",
                new DesignWriter.BriefRequest(FACTS, "대충 예쁘게", "", "눅 2:14", List.of("별밤: A sky")))
            .rawParams();
    assertThat(params.model().asString()).isEqualTo("claude-opus-5-6");
    assertThat(params.maxTokens()).isEqualTo(AnthropicDesignWriter.MAX_TOKENS);
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("ideas")
        .contains("wideScene")
        .contains("bannerScene")
        .contains("signScene");
    // no event type as an example, and nothing decided from the days or the place alone
    assertThat(params.system().orElseThrow().toString())
        .contains("단정하지 않는다")
        .doesNotContain("수련회")
        .doesNotContain("캠프");
    assertThat(params.messages().getFirst().toString())
        .contains("행사 이름: 2027 성탄 발표회")
        .contains("날짜: 12.24 금")
        .contains("<wish>대충 예쁘게</wish>")
        .contains("<verse>눅 2:14</verse>")
        .contains("<earlier>별밤: A sky</earlier>")
        .doesNotContain("<theme>")
        .doesNotContain("대상:");
  }

  @Test
  void theLettersAreLaidLookingAtThePicture() {
    DesignWriter.LettersRequest first =
        new DesignWriter.LettersRequest(
            false, FACTS, "첫 소리", "", JPEG, null, null, "", "", List.of());
    MessageCreateParams params = AnthropicDesignWriter.posterParams("m", first).rawParams();
    assertThat(params.messages().getFirst().content().asContentBlockParams()).hasSize(2);
    assertThat(params.outputConfig().orElseThrow().toString()).contains("poster").contains("onArt");
    assertThat(AnthropicDesignWriter.lettersText(first))
        .contains("title: 첫 소리")
        .contains("dates: 12.24")
        .doesNotContain("<before>")
        .doesNotContain("<wrong>");

    DesignWriter.LettersRequest again =
        new DesignWriter.LettersRequest(
            true, FACTS, "첫 소리", "", JPEG, JPEG, JPEG, "{}", "", List.of("card: title이 겹친다."));
    params = AnthropicDesignWriter.wideParams("m", again).rawParams();
    assertThat(params.messages().getFirst().content().asContentBlockParams()).hasSize(4);
    assertThat(params.outputConfig().orElseThrow().toString()).contains("bannerY");
    assertThat(AnthropicDesignWriter.lettersText(again))
        .contains("둘째 그림은 banner")
        .contains("<poster>{}</poster>")
        .contains("<wrong>card: title이 겹친다.</wrong>");
  }

  @Test
  void aFixSendsThePictureItsLettersAndTheWish() {
    MessageCreateParams params =
        AnthropicDesignWriter.fixParams(
                "m",
                new DesignWriter.FixRequest(FACTS, "첫 소리", "", "{\"poster\":[]}", JPEG, "날짜를 더 크게"))
            .rawParams();
    assertThat(params.messages().getFirst().content().asContentBlockParams()).hasSize(2);
    assertThat(params.messages().getFirst().toString())
        .contains("<wish>날짜를 더 크게</wish>")
        .contains("<title>첫 소리</title>");
    assertThat(params.outputConfig().orElseThrow().toString()).contains("repaint");
  }
}
