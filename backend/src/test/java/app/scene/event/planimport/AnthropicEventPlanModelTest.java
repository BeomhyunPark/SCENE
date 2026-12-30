package app.scene.event.planimport;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.ai.FinishedItems;
import app.scene.event.schedule.paste.PasteModel;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out and how its answer is read, without the network. */
class AnthropicEventPlanModelTest {

  private static final PasteModel.Image PAGE = new PasteModel.Image("image/jpeg", "/9j/4AAQ", 6);

  private static List<ContentBlockParam> sent(EventPlanModel.Request request) {
    return AnthropicEventPlanModel.params("claude-opus-5-5", request)
        .rawParams()
        .messages()
        .getFirst()
        .content()
        .asContentBlockParams();
  }

  @Test
  void oneStructuredRequestWithEachPageAfterItsNumber() {
    EventPlanModel.Request request = new EventPlanModel.Request("", List.of(PAGE, PAGE));
    MessageCreateParams params =
        AnthropicEventPlanModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicEventPlanModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("formNotice")
        .contains("daysBefore")
        .contains("whenAnswers");
    List<ContentBlockParam> blocks = sent(request);
    assertThat(blocks).hasSize(5);
    assertThat(blocks.get(0).text().orElseThrow().text()).isEqualTo("1쪽");
    assertThat(blocks.get(1).image()).isPresent();
    assertThat(blocks.get(2).text().orElseThrow().text()).isEqualTo("2쪽");
    assertThat(blocks.get(3).image()).isPresent();
    assertThat(blocks.get(4).text().orElseThrow().text()).isEqualTo("위 2쪽이 기획서다.");
  }

  @Test
  void aPastedPlanGoesAsText() {
    List<ContentBlockParam> blocks = sent(new EventPlanModel.Request("총괄 [이름1]", List.of()));
    assertThat(blocks).hasSize(1);
    assertThat(blocks.getFirst().text().orElseThrow().text())
        .isEqualTo("<plan>\n총괄 [이름1]\n</plan>");
  }

  @Test
  void eachItemOfTheAnswerIsReadAsItsOwnKind() {
    List<EventPlanModel.Item> items =
        new FinishedItems()
                .add(
                    """
                {"event":[{"name":"가을 나들이","eventType":"OTHER","startDate":"2026-10-03",
                "endDate":"2026-10-03","days":1,"place":"","purpose":"","audience":"","budgetWon":0,
                "formNotice":""}],
                "schedule":[{"day":1,"startTime":"09:00","endTime":"","title":"모임","place":"",
                "note":"","category":"MOVE","page":1}],
                "tasks":[{"title":"도시락 주문","note":"","dueDate":"","daysBefore":999,"page":2},
                {"title":"정산","note":"","dueDate":"","daysBefore":-7,"page":2}],
                "questions":[{"number":1,"label":"이름","description":"","type":"SHORT_TEXT",
                "required":true,"options":["{","["],"allowOther":false,"use":"NAME","transport":[],
                "whenQuestion":0,"whenAnswers":[],"page":3}]}
                """)
                .stream()
                .map(AnthropicEventPlanModel::parse)
                .toList();

    assertThat(items).hasSize(5);
    assertThat(items.get(0)).isInstanceOf(EventPlanModel.Info.class);
    assertThat(items.get(1))
        .isEqualTo(new EventPlanModel.Row(1, "09:00", "", "모임", "", "", "MOVE", 1));
    assertThat(items.get(2)).isEqualTo(new EventPlanModel.Todo("도시락 주문", "", "", null, 2));
    assertThat(items.get(3)).isEqualTo(new EventPlanModel.Todo("정산", "", "", -7, 2));
    assertThat(items.get(4))
        .isInstanceOfSatisfying(
            EventPlanModel.Question.class,
            q -> {
              assertThat(q.question().label()).isEqualTo("이름");
              assertThat(q.question().options()).containsExactly("{", "[");
              assertThat(q.page()).isEqualTo(3);
            });
  }

  /** A kind of event in the instructions would lean every plan toward it. */
  @Test
  void theInstructionsNameNoKindOfEvent() {
    assertThat(AnthropicEventPlanModel.SYSTEM).doesNotContain("수련회", "캠프", "단기선교", "비전트립", "성경학교");
  }
}
