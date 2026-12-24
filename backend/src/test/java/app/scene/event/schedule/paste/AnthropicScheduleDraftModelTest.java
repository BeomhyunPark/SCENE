package app.scene.event.schedule.paste;

import static org.assertj.core.api.Assertions.assertThat;

import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request a draft would send, built without the network (DEC-149). */
class AnthropicScheduleDraftModelTest {

  private static ScheduleDraftModel.Request request(
      boolean daily, List<String> existing, String reference, List<PasteModel.Image> images) {
    return new ScheduleDraftModel.Request(
        "2027 청년2부 비전트립",
        "비전트립",
        "캄보디아",
        List.of("1일차 2027-02-01 2월 1일 (월)", "2일차 2027-02-02 2월 2일 (화)"),
        daily,
        "예배",
        "팀",
        "현지 교회 섬기기",
        "",
        existing,
        reference.isEmpty() ? List.of() : List.of("꼭 넣을 것: 특강", "하루 일정: 여유 있게"),
        reference,
        images,
        "",
        reference.isEmpty() ? List.of() : List.of("강사 섭외"),
        reference.isEmpty() ? "" : "2026 비전트립",
        reference.isEmpty() ? "" : "쉬는 시간이 짧았다.");
  }

  @Test
  void theEventAloneIsEnoughAndWhatIsUnknownIsLeftOut() {
    MessageCreateParams params =
        AnthropicScheduleDraftModel.params(
                "claude-opus-5-5", request(false, List.of(), "", List.of()))
            .rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("items")
        .contains("startTime");
    List<ContentBlockParam> blocks = params.messages().getFirst().content().asContentBlockParams();
    assertThat(blocks).hasSize(1);
    assertThat(blocks.getFirst().asText().text())
        .contains("행사명: 2027 청년2부 비전트립")
        .contains("장소: 캄보디아")
        .contains("목적: 현지 교회 섬기기")
        .contains("모임을 부르는 말: 예배")
        .contains("조를 부르는 말: 팀")
        .contains("2일차 2027-02-02")
        .contains("이미 있는 일정: 없음")
        .doesNotContain(
            "대상:",
            "날마다 모였다",
            "<answers>",
            "<reference>",
            "참고 사진",
            "준비하는 할 일",
            "last_retrospective");
  }

  @Test
  void photosComeFirstThenTheReferenceAndTheItemsAlreadyThere() {
    List<ContentBlockParam> blocks =
        AnthropicScheduleDraftModel.content(
            request(
                true,
                List.of("1일차 18:00~19:00 저녁"),
                "작년 1일차 14:00 도착",
                List.of(new PasteModel.Image("image/png", "iVBORw0KGgo=", 8))));

    assertThat(blocks).hasSize(2);
    assertThat(blocks.getFirst().isImage()).isTrue();
    assertThat(blocks.get(1).asText().text())
        .contains("날마다 모였다 돌아가는 행사")
        .contains("- 1일차 18:00~19:00 저녁")
        .contains("참고 사진: 위 1장")
        .contains("준비하는 할 일:\n- 강사 섭외\n</event>")
        .contains("<last_retrospective>\n지난 행사명: 2026 비전트립\n\n쉬는 시간이 짧았다.\n</last_retrospective>")
        .contains("</event>\n<answers>\n- 꼭 넣을 것: 특강\n- 하루 일정: 여유 있게\n</answers>")
        .contains("<reference>\n작년 1일차 14:00 도착\n</reference>");
  }
}
