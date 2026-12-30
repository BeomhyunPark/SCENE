package app.scene.event.form.importer;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventWords.Cohort;
import app.scene.event.schedule.paste.PasteModel;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicFormImportModelTest {

  @Test
  void oneStructuredRequestWithCapturesFirstThenTheForm() {
    FormImportModel.Request request =
        new FormImportModel.Request(
            FormImport.cohort(Cohort.COHORT),
            "이름 *\n문의 [연락처1]",
            List.of(new PasteModel.Image("image/png", "iVBORw0KGgo=", 8)));
    MessageCreateParams params =
        AnthropicFormImportModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicFormImportModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("notice")
        .contains("whenAnswers")
        .contains("transport");
    List<ContentBlockParam> blocks = params.messages().getFirst().content().asContentBlockParams();
    assertThat(blocks).hasSize(2);
    assertThat(blocks.getFirst().image()).isPresent();
    assertThat(blocks.get(1).text().orElseThrow().text())
        .isEqualTo(
            "또래 질문: 또래 (출생연도 뒤 두 자리를 적어 주세요.)\n신청서 캡처: 위 1장\n<form>\n이름 *\n문의 [연락처1]\n</form>");
  }

  /** A kind of event in the instructions would lean every form toward it. */
  @Test
  void theInstructionsNameNoKindOfEvent() {
    assertThat(AnthropicFormImportModel.SYSTEM).doesNotContain("수련회", "캠프", "단기선교", "비전트립", "성경학교");
    assertThat(FormImport.cohort(Cohort.GRADE)).isEqualTo("학년 (예: 초3)");
  }
}
