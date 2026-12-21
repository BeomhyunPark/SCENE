package app.scene.event.application;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.form.FormFieldRow;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The guardian's name for the 귀가 desk is found by label, never the guardian's phone. */
class GuardianAnswersTest {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static FormFieldRow field(String label, String answerType, boolean hidden) {
    return new FormFieldRow(
        UUID.randomUUID(),
        "CUSTOM",
        null,
        label,
        1,
        answerType,
        false,
        null,
        null,
        null,
        hidden,
        null,
        null);
  }

  private static Map<UUID, JsonNode> answer(FormFieldRow field, String text) {
    return Map.of(field.fieldId(), JSON.createObjectNode().put("text", text));
  }

  @Test
  void findsTheFirstVisibleGuardianNameQuestion() {
    FormFieldRow phone = field("보호자 전화", "SHORT_TEXT", false);
    FormFieldRow off = field("보호자 이름", "SHORT_TEXT", true);
    FormFieldRow relation = field("보호자 관계", "DROPDOWN", false);
    FormFieldRow name = field("보호자 이름", "SHORT_TEXT", false);
    FormFieldRow child = field("아이 이름", "SHORT_TEXT", false);
    assertThat(GuardianAnswers.fieldId(List.of(phone, off, relation, name, child)))
        .isEqualTo(name.fieldId());
    assertThat(GuardianAnswers.fieldId(List.of(phone, child))).isNull();
  }

  @Test
  void readsOneTrimmedLineAndNothingForAnEmptyAnswer() {
    FormFieldRow name = field("보호자 이름", "SHORT_TEXT", false);
    assertThat(GuardianAnswers.of(answer(name, "  김\n영희 "), name.fieldId())).isEqualTo("김 영희");
    assertThat(GuardianAnswers.of(answer(name, "  "), name.fieldId())).isNull();
    assertThat(GuardianAnswers.of(Map.of(), name.fieldId())).isNull();
    assertThat(GuardianAnswers.of(answer(name, "김영희"), null)).isNull();
    assertThat(GuardianAnswers.of(answer(name, "가".repeat(80)), name.fieldId())).hasSize(50);
  }
}
