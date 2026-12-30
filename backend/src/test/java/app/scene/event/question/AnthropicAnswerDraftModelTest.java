package app.scene.event.question;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.question.AnswerDraftModel.Request;
import app.scene.event.question.AnswerDraftModel.Source;
import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicAnswerDraftModelTest {

  @Test
  void oneStructuredRequestWithTheQuestionAndTheSources() {
    Request request =
        new Request(
            "겨울 수련회",
            "수건 챙겨야 하나요?",
            List.of(new Source("S1", "공지: 준비물", "수건, 세면도구"), new Source("S2", "일정: 1일차 식사", "")));
    MessageCreateParams params =
        AnthropicAnswerDraftModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicAnswerDraftModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("answer")
        .contains("sources");
    assertThat(AnthropicAnswerDraftModel.userText(request))
        .isEqualTo(
            """
            행사 이름: 겨울 수련회
            <sources>
            S1. 공지: 준비물
            수건, 세면도구
            S2. 일정: 1일차 식사
            </sources>
            <question>
            수건 챙겨야 하나요?
            </question>""");
  }

  /** Examples of one kind of event would lean the answers its way. */
  @Test
  void theInstructionsNameNoKindOfEvent() {
    assertThat(AnthropicAnswerDraftModel.SYSTEM).doesNotContain("수련회").doesNotContain("캠프");
  }
}
