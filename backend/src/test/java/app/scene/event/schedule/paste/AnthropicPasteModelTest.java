package app.scene.event.schedule.paste;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.ContentBlockParam;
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

  @Test
  void photosGoFirstAsBase64ImageBlocksAndTheTextNamesThem() {
    PasteModel.Request request =
        new PasteModel.Request(
            "겨울 수련회",
            List.of("1일차 2027-02-26 2월 26일 (금)"),
            "",
            List.of(
                new PasteModel.Image("image/jpeg", "/9j/AAAA", 6),
                new PasteModel.Image("image/png", "iVBORw0KGgo=", 8)));
    MessageCreateParams params = AnthropicPasteModel.params("claude-opus-5-5", request).rawParams();

    List<ContentBlockParam> blocks = params.messages().getFirst().content().asContentBlockParams();
    assertThat(blocks).hasSize(3);
    assertThat(blocks.get(0).image().orElseThrow().source().base64().orElseThrow().data())
        .isEqualTo("/9j/AAAA");
    assertThat(blocks.get(1).image().orElseThrow().source().base64().orElseThrow().mediaType())
        .isEqualTo(Base64ImageSource.MediaType.IMAGE_PNG);
    String text = blocks.get(2).text().orElseThrow().text();
    assertThat(text).contains("일정표 사진: 위 2장").doesNotContain("<timetable>");
    // A request printed in a log never carries the photo.
    assertThat(request.toString()).doesNotContain("/9j/AAAA").contains("image/jpeg, 6 bytes");
  }
}
