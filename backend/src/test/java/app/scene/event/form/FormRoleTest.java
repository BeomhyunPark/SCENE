package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 구분 (#1303): the ROLE question and what turning it off does to questions that point at it. */
class FormRoleTest {

  private static final LocalDate START = LocalDate.of(2027, 7, 21);
  private static final LocalDate END = START.plusDays(2);
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final Map<String, UUID> ids = new HashMap<>();
  private final Function<String, UUID> idOf =
      key -> ids.computeIfAbsent(key, missing -> UUID.randomUUID());

  @Test
  void rolesAskFirstWhoIsApplying() {
    List<FormPreset.Question> questions = generate(setup(true));

    FormPreset.Question role = questions.getFirst();
    assertThat(role.key()).isEqualTo("ROLE");
    assertThat(role.label()).isEqualTo("구분");
    assertThat(role.type()).isEqualTo(AnswerType.SINGLE_CHOICE);
    assertThat(role.required()).isTrue();
    JsonNode options = role.config().get("options");
    assertThat(options.get(0).get("optionId").asString()).isEqualTo(FormPreset.ROLE_PARTICIPANT);
    assertThat(options.get(0).get("label").asString()).isEqualTo("참가자");
    assertThat(options.get(1).get("optionId").asString()).isEqualTo(FormPreset.ROLE_STAFF);
    assertThat(options.get(1).get("label").asString()).isEqualTo("교사·스태프");
  }

  @Test
  void withoutRolesNothingChanges() {
    List<String> before = keys(generate(withoutRolesSwitch()));
    assertThat(keys(generate(setup(false)))).isEqualTo(before).doesNotContain("ROLE");
  }

  @Test
  void aMissingRolesKeyKeepsTheStoredValue() {
    ObjectNode body = setup(true).toJson(START, END);
    body.remove("roles");
    assertThat(FormSetup.parse(body, 3, FormSetup.Mode.RANGE, false, false, true).roles()).isTrue();
    assertThat(FormSetup.parse(body, 3, FormSetup.Mode.RANGE, false, false, false).roles())
        .isFalse();
    assertThat(FormSetup.roles(null)).isFalse();
    assertThat(FormSetup.roles(setup(true).toJson(START, END))).isTrue();
  }

  @Test
  void turningRolesOffAsksEveryoneTheQuestionsThatWereForParticipants() {
    List<FieldDefinition> stored = storedWithGuardian();
    UUID guardian = stored.getLast().fieldId();

    FormSetupPlan plan = FormSetupPlan.of(stored, generate(setup(false)), false, idOf);

    assertThat(plan.rescoped()).containsExactly(guardian);
    FieldDefinition kept = find(plan.fields(), guardian);
    assertThat(kept.showWhen()).isNull();
    // Nothing points at 구분 any more and nobody applied: it goes.
    assertThat(plan.removed()).containsExactly(ids.get("ROLE"));
  }

  @Test
  void onALockedFormRolesStayOnWhileAQuestionPointsAtThem() {
    List<FieldDefinition> stored = storedWithGuardian();

    assertThatThrownBy(() -> FormSetupPlan.of(stored, generate(setup(false)), true, idOf))
        .isInstanceOfSatisfying(
            SceneException.class,
            error -> assertThat(error.code()).isEqualTo(ErrorCode.FIELD_LOCKED));
  }

  @Test
  void keepingRolesOnLeavesTheConditionAlone() {
    List<FieldDefinition> stored = storedWithGuardian();
    UUID guardian = stored.getLast().fieldId();

    FormSetupPlan plan = FormSetupPlan.of(stored, generate(setup(true)), true, idOf);

    assertThat(plan.rescoped()).isEmpty();
    assertThat(find(plan.fields(), guardian).showWhen()).isEqualTo(forParticipants());
  }

  @Test
  void cohortIsAskedOfParticipantsOnlyAndRoleLeadsFromVersionTwo() {
    List<FieldDefinition> stored =
        List.of(system("NAME", 0), system("PHONE", 1), system("COHORT", 2));

    FormSetupPlan before = FormSetupPlan.of(stored, generate(setup(true)), false, idOf, 1);
    assertThat(before.fields().get(2).showWhen()).isNull();
    assertThat(before.rescoped()).isEmpty();

    FormSetupPlan plan = FormSetupPlan.of(stored, generate(setup(true)), false, idOf, 2);
    assertThat(plan.fields().getFirst().presetKey()).isEqualTo("ROLE");
    UUID cohort = stored.getLast().fieldId();
    assertThat(find(plan.fields(), cohort).showWhen()).isEqualTo(forParticipants());
    assertThat(plan.rescoped()).containsExactly(cohort);

    // 구분 off again asks everyone.
    FormSetupPlan off = FormSetupPlan.of(plan.fields(), generate(setup(false)), false, idOf, 2);
    assertThat(find(off.fields(), cohort).showWhen()).isNull();
  }

  @Test
  void aLockedFormKeepsTheCohortCondition() {
    List<FieldDefinition> stored =
        List.of(system("NAME", 0), system("PHONE", 1), system("COHORT", 2));
    List<FieldDefinition> made =
        FormSetupPlan.of(stored, generate(setup(true)), false, idOf, 2).fields();

    FormSetupPlan plan = FormSetupPlan.of(made, generate(setup(true)), true, idOf, 2);

    assertThat(find(plan.fields(), stored.getLast().fieldId()).showWhen())
        .isEqualTo(forParticipants());
    assertThat(plan.rescoped()).isEmpty();
  }

  private static FieldDefinition system(String key, int position) {
    return new FieldDefinition(
        UUID.randomUUID(),
        FieldDefinition.SYSTEM,
        key,
        key,
        position,
        AnswerType.SHORT_TEXT,
        true,
        null,
        JSON.createObjectNode(),
        null,
        false,
        null,
        null);
  }

  /** The generated questions with roles on, then 보호자 이름 asked only of 참가자. */
  private List<FieldDefinition> storedWithGuardian() {
    List<FieldDefinition> stored =
        new ArrayList<>(FormSetupPlan.of(List.of(), generate(setup(true)), false, idOf).fields());
    ObjectNode config = JSON.createObjectNode();
    config.put("maxLength", 200);
    config.put("format", "NONE");
    config.putNull("placeholder");
    stored.add(
        FieldDefinition.custom(
            UUID.randomUUID(),
            "보호자 이름",
            stored.size(),
            AnswerType.SHORT_TEXT,
            true,
            null,
            config,
            forParticipants(),
            false));
    return stored;
  }

  private JsonNode forParticipants() {
    ObjectNode out = JSON.createObjectNode();
    out.put("fieldId", idOf.apply("ROLE").toString());
    out.putArray("optionIds").add(FormPreset.ROLE_PARTICIPANT);
    return out;
  }

  private List<FormPreset.Question> generate(FormSetup setup) {
    return FormPreset.generate(setup, START, END, PresetWording.of("BIBLE_SCHOOL"), idOf);
  }

  private static FormSetup setup(boolean roles) {
    return new FormSetup(
        true,
        false,
        false,
        List.of(),
        List.of(),
        false,
        false,
        FormSetup.Mode.RANGE,
        days(),
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        roles);
  }

  private static FormSetup withoutRolesSwitch() {
    return new FormSetup(
        true,
        false,
        false,
        List.of(),
        List.of(),
        false,
        false,
        FormSetup.Mode.RANGE,
        days(),
        false,
        false,
        false,
        false,
        false,
        false,
        false);
  }

  private static List<FormSetup.Day> days() {
    FormSetup.Day lunch = new FormSetup.Day(false, true, false, false);
    return List.of(lunch, lunch, lunch);
  }

  private static List<String> keys(List<FormPreset.Question> questions) {
    return questions.stream().map(FormPreset.Question::key).toList();
  }

  private static FieldDefinition find(List<FieldDefinition> fields, UUID fieldId) {
    return fields.stream().filter(f -> f.fieldId().equals(fieldId)).findFirst().orElseThrow();
  }
}
