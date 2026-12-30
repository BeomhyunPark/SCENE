package app.scene.event.oneline;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.oneline.OneLineModel.Day;
import app.scene.event.oneline.OneLineModel.Request;
import app.scene.event.oneline.OneLineModel.Slot;
import app.scene.event.oneline.OneLineModel.Someone;
import com.anthropic.models.messages.OutputConfig;
import java.util.List;
import org.junit.jupiter.api.Test;

/** What the 참가자 빠른 수정 call sends (DEC-179); no network. */
class AnthropicOneLineModelTest {

  private static final Request REQUEST =
      new Request(
          "[사람1]이 내일 저녁에 온대",
          "2027년 1월 22일 (금) 16:20",
          List.of(
              new Day("d1", "1월 22일 (금)", List.of(new Slot("d1_dinner", "저녁 (18:00)"))),
              new Day("d2", "1월 23일 (토)", List.of(new Slot("d2_dinner", "저녁 (18:00)")))),
          List.of(
              new Someone("[사람1]", "d1_dinner", "d2_dinner"), new Someone("[사람2]", null, null)));

  @Test
  void theLineTheDaysAndTheTokens() {
    assertThat(AnthropicOneLineModel.userText(REQUEST))
        .isEqualTo(
            """
            <event>
            지금: 2027년 1월 22일 (금) 16:20
            참석하는 때(앞에서부터 순서대로):
            - d1: 1월 22일 (금)
              - d1_dinner: 저녁 (18:00)
            - d2: 1월 23일 (토)
              - d2_dinner: 저녁 (18:00)
            지금 참석:
            - [사람1]: d1_dinner부터 d2_dinner까지
            - [사람2]: 모름
            </event>
            <line>
            [사람1]이 내일 저녁에 온대
            </line>""");
  }

  @Test
  void oneStructuredLowEffortCall() {
    var params = AnthropicOneLineModel.params("claude-test", REQUEST).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-test");
    assertThat(params.maxTokens()).isEqualTo(AnthropicOneLineModel.MAX_TOKENS);
    assertThat(params.outputConfig().orElseThrow().effort().orElseThrow())
        .isEqualTo(OutputConfig.Effort.LOW);
    assertThat(params.outputConfig().orElseThrow().format()).isPresent();
    assertThat(params.tools()).isEmpty();
  }

  /** User decision 2026-12-23: no event kinds as examples in a prompt; they tilt the model. */
  @Test
  void thePromptNamesNoKindOfEvent() {
    assertThat(AnthropicOneLineModel.SYSTEM).doesNotContain("수련회", "캠프", "단기선교", "성경학교");
  }
}
