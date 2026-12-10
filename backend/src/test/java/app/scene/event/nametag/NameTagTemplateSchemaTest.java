package app.scene.event.nametag;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** The template shape without a server (#990). */
class NameTagTemplateSchemaTest {

  final JsonMapper json = JsonMapper.builder().build();

  @Test
  void keepsKnownKeysAndRoundsToHundredths() {
    ObjectNode checked =
        NameTagTemplateSchema.check(json.readTree(NameTagTemplateHttpIT.template()));
    assertThat(checked.get("front").get("elements")).hasSize(6);
    assertThat(checked.get("front").get("background").asString()).isEqualTo("#ffffff");
    ObjectNode moved = (ObjectNode) json.readTree(NameTagTemplateHttpIT.template());
    ((ObjectNode) moved.get("front").get("elements").get(1)).put("x", 5.123456);
    assertThat(
            NameTagTemplateSchema.check(moved)
                .get("front")
                .get("elements")
                .get(1)
                .get("x")
                .asDouble())
        .isEqualTo(5.12);
  }

  @Test
  void variablesAreOnlyTheKnownOnes() {
    NameTagTemplateSchema.variables("{이름} {조} {역할} {조 역할} {또래} {행사 이름} {조직 이름}", "t");
    NameTagTemplateSchema.variables("괄호 없는 글", "t");
    assertThatThrownBy(() -> NameTagTemplateSchema.variables("{주소}", "t"))
        .isInstanceOf(NameTagTemplateSchema.Invalid.class)
        .hasMessage("t");
    assertThatThrownBy(() -> NameTagTemplateSchema.variables("{ 이름 }", "t"))
        .isInstanceOf(NameTagTemplateSchema.Invalid.class);
  }

  @Test
  void duplicateIdsAndTooManyElementsAreRefused() {
    ObjectNode dup = (ObjectNode) json.readTree(NameTagTemplateHttpIT.template());
    ((ObjectNode) dup.get("front").get("elements").get(2)).put("id", "title");
    assertThatThrownBy(() -> NameTagTemplateSchema.check(dup)).hasMessage("front.elements[2].id");
    ObjectNode many = (ObjectNode) json.readTree(NameTagTemplateHttpIT.template());
    var list = (tools.jackson.databind.node.ArrayNode) many.get("back").get("elements");
    for (int i = 0; i < NameTagTemplateSchema.ELEMENTS_MAX; i++) {
      ObjectNode copy = (ObjectNode) list.get(0).deepCopy();
      copy.put("id", "t" + i);
      list.add(copy);
    }
    assertThatThrownBy(() -> NameTagTemplateSchema.check(many)).hasMessage("back.elements");
  }
}
