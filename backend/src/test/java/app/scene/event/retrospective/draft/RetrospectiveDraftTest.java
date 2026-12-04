package app.scene.event.retrospective.draft;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The editor text made from the three lists, and the request that would go out (no network). */
class RetrospectiveDraftTest {

  @Test
  void threeHeadingsWithShortLinesAndEmptySectionsLeftOut() throws Exception {
    DraftModel.Reply reply =
        new DraftModel.Reply(
            List.of("- 도착이 빨랐어요.", "  ", "1. 공지를 일찍 냈어요."),
            List.of(),
            List.of("• 일정을 미리 정해요.", "2", "3", "4", "5", "6"),
            0,
            0);

    assertThat(RetrospectiveDraft.format(reply))
        .isEqualTo("잘된 점\n- 도착이 빨랐어요.\n- 공지를 일찍 냈어요.\n\n다음에는\n- 일정을 미리 정해요.\n- 2\n- 3\n- 4\n- 5");
  }

  @Test
  void nothingUsableOrTooLongIsAFailure() {
    assertThatThrownBy(
            () ->
                RetrospectiveDraft.format(
                    new DraftModel.Reply(List.of(" "), null, List.of(), 0, 0)))
        .isInstanceOf(DraftModel.Failure.class);
    String line = "가".repeat(2100);
    assertThatThrownBy(
            () ->
                RetrospectiveDraft.format(
                    new DraftModel.Reply(
                        List.of(line, line), List.of(line, line), List.of(line), 0, 0)))
        .isInstanceOf(DraftModel.Failure.class);
  }

  @Test
  void oneStructuredRequestWithTheMaterialOnly() {
    MessageCreateParams params =
        AnthropicDraftModel.params("claude-opus-5-5", "행사 이름: 겨울 수련회\n신청: 40명").rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicDraftModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    String config = params.outputConfig().orElseThrow().toString();
    assertThat(config)
        .contains("low")
        .contains("wentWell")
        .contains("toImprove")
        .contains("nextTime");
    assertThat(params.messages()).hasSize(1);
    assertThat(params.messages().getFirst().toString()).contains("<material>").contains("신청: 40명");
    assertThat(AnthropicDraftModel.SYSTEM).contains("지어내지 않는다").contains("해요체");
  }
}
