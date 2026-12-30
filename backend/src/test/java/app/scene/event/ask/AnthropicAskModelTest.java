package app.scene.event.ask;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.ask.AskModel.Before;
import app.scene.event.ask.AskModel.Item;
import app.scene.event.ask.AskModel.Question;
import app.scene.event.ask.AskModel.Request;
import com.anthropic.models.messages.OutputConfig;
import java.util.List;
import org.junit.jupiter.api.Test;

/** What the AI에게 묻기 call sends (DEC-193); no network. */
class AnthropicAskModelTest {

  private static final Request REQUEST =
      new Request(
          "그중에 2조는?",
          "2027년 1월 22일 (금) 19:00",
          List.of(new Item("d1", "1월 22일 (금)")),
          List.of(new Item("m1", "1월 22일 (금) 저녁")),
          List.of(new Item("s1", "1일차 19:30 저녁 집회")),
          List.of(new Item("t1", "[사람1] 방 배정 다시 보기")),
          List.of(new Question("q1", "성별", List.of(new Item("o1", "남성"), new Item("o2", "여성")))),
          List.of(new Before("안 온 사람 누구야", "PEOPLE LIST; ARRIVAL=NOT_YET")),
          false);

  @Test
  void theEventTheTalkAndTheAsk() {
    assertThat(AnthropicAskModel.userText(REQUEST))
        .isEqualTo(
            """
            <event>
            지금: 2027년 1월 22일 (금) 19:00
            행사 날:
            - d1: 1월 22일 (금)
            참석하는 때:
            - m1: 1월 22일 (금) 저녁
            일정:
            - s1: 1일차 19:30 저녁 집회
            할 일:
            - t1: [사람1] 방 배정 다시 보기
            신청서 질문:
            - q1: 성별 → o1 남성; o2 여성;
            참가 현황 시트: 닫혀 있음
            </event>
            <before>
            - 안 온 사람 누구야 → PEOPLE LIST; ARRIVAL=NOT_YET
            </before>
            <ask>
            그중에 2조는?
            </ask>""");
  }

  @Test
  void oneStructuredLowEffortCall() {
    var params = AnthropicAskModel.params("claude-test", REQUEST).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-test");
    assertThat(params.maxTokens()).isEqualTo(AnthropicAskModel.MAX_TOKENS);
    assertThat(params.outputConfig().orElseThrow().effort().orElseThrow())
        .isEqualTo(OutputConfig.Effort.LOW);
    assertThat(params.outputConfig().orElseThrow().format()).isPresent();
    assertThat(params.tools()).isEmpty();
  }

  /** User decision 2026-12-23: no event kinds as examples in a prompt; they tilt the model. */
  @Test
  void thePromptNamesNoKindOfEvent() {
    assertThat(AnthropicAskModel.SYSTEM).doesNotContain("수련회", "캠프", "단기선교", "성경학교");
  }
}
