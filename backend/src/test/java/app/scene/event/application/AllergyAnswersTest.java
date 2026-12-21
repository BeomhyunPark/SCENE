package app.scene.event.application;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.form.FormFieldRow;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The allergy answer is found by label and reads "없음" style answers as no allergy. */
class AllergyAnswersTest {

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
  void findsVisibleTextQuestionsWithAllergyInTheLabel() {
    FormFieldRow bundle = field("알레르기·복용약", "LONG_TEXT", false);
    FormFieldRow own = field("음식 알레르기", "SHORT_TEXT", false);
    FormFieldRow off = field("알레르기", "LONG_TEXT", true);
    FormFieldRow choice = field("알레르기 있어요?", "YES_NO", false);
    FormFieldRow other = field("학년", "SHORT_TEXT", false);

    assertThat(AllergyAnswers.fieldIds(List.of(bundle, own, off, choice, other)))
        .containsExactly(bundle.fieldId(), own.fieldId());
  }

  @Test
  void readsTheAnswerAsOneLine() {
    FormFieldRow bundle = field("알레르기·복용약", "LONG_TEXT", false);

    assertThat(AllergyAnswers.of(answer(bundle, "  땅콩\n우유 "), List.of(bundle.fieldId())))
        .isEqualTo("땅콩 우유");
  }

  @Test
  void anAnswerOfNothingIsNoAllergy() {
    FormFieldRow bundle = field("알레르기·복용약", "LONG_TEXT", false);
    List<UUID> ids = List.of(bundle.fieldId());

    for (String none : List.of("", "  ", "없음", "없어요", "해당 없음", "해당없음", "X", "-", "None")) {
      assertThat(AllergyAnswers.of(answer(bundle, none), ids)).as(none).isNull();
    }
    assertThat(AllergyAnswers.of(Map.of(), ids)).isNull();
  }

  @Test
  void aLongAnswerIsCut() {
    FormFieldRow bundle = field("알레르기", "LONG_TEXT", false);

    String cut = AllergyAnswers.of(answer(bundle, "가".repeat(150)), List.of(bundle.fieldId()));

    assertThat(cut).hasSize(100).endsWith("…");
  }
}
