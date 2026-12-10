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

  @Test
  void timetableColoursAreOptionalColours() {
    // Saved before the colours existed: still valid, and nothing is added (the screen draws the
    // defaults).
    ObjectNode old = NameTagTemplateSchema.check(json.readTree(NameTagTemplateHttpIT.template()));
    var oldTt = old.get("back").get("elements").get(0);
    assertThat(oldTt.has("fill")).isFalse();
    assertThat(oldTt.has("headFill")).isFalse();
    assertThat(oldTt.has("stroke")).isFalse();

    ObjectNode coloured = (ObjectNode) json.readTree(NameTagTemplateHttpIT.template());
    ObjectNode tt = (ObjectNode) coloured.get("back").get("elements").get(0);
    tt.put("fill", "#FDE2E4").put("headFill", "#1f2a5a").put("headColor", "#FFFFFF");
    tt.put("stroke", "#333333");
    var checked = NameTagTemplateSchema.check(coloured).get("back").get("elements").get(0);
    assertThat(checked.get("headFill").asString()).isEqualTo("#1f2a5a");
    assertThat(checked.get("stroke").asString()).isEqualTo("#333333");
    assertThat(checked.get("headColor").asString()).isEqualTo("#ffffff");
    assertThat(checked.get("fill").asString()).isEqualTo("#fde2e4");

    tt.put("fill", "red");
    assertThatThrownBy(() -> NameTagTemplateSchema.check(coloured))
        .hasMessage("back.elements[0].fill");
    tt.put("fill", "#ffffff").put("stroke", "none");
    assertThatThrownBy(() -> NameTagTemplateSchema.check(coloured))
        .hasMessage("back.elements[0].stroke");
  }

  @Test
  void lockRatioIsAnOptionalBooleanOnImagesAndRectangles() {
    ObjectNode t = (ObjectNode) json.readTree(NameTagTemplateHttpIT.template());
    var front = (tools.jackson.databind.node.ArrayNode) t.get("front").get("elements");
    ObjectNode rect = json.createObjectNode();
    rect.put("id", "square")
        .put("type", "rect")
        .put("x", 10)
        .put("y", 10)
        .put("w", 20)
        .put("h", 20);
    rect.put("fill", "#e8f1f8").put("stroke", "none").put("strokeWidth", 0).put("radius", 10);
    front.add(rect);
    assertThat(NameTagTemplateSchema.check(t).get("front").get("elements").get(6).has("lockRatio"))
        .isFalse();
    rect.put("lockRatio", true);
    assertThat(
            NameTagTemplateSchema.check(t)
                .get("front")
                .get("elements")
                .get(6)
                .get("lockRatio")
                .asBoolean())
        .isTrue();
    rect.put("lockRatio", "yes");
    assertThatThrownBy(() -> NameTagTemplateSchema.check(t))
        .hasMessage("front.elements[6].lockRatio");
    rect.remove("lockRatio");
    ((ObjectNode) t.get("back").get("elements").get(0)).put("lockRatio", true);
    assertThatThrownBy(() -> NameTagTemplateSchema.check(t))
        .hasMessage("back.elements[0].lockRatio");
  }
}
