package app.scene.event.schedule;

import app.scene.common.permission.Permission;
import app.scene.event.design.EventDesignKind;
import app.scene.event.nametag.NameTagTemplateSchema;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** The 집회장 큰 화면's design (DEC-186): the name tag's template shape (#990) on a 16:9 card. */
@Component
public class HallScreenDesign implements EventDesignKind {

  static final String NAME = "hall-screen";

  /** What a text of the design may hold. */
  static final List<String> VARIABLES = List.of("집회 이름", "남은 시간", "시작 시각", "행사 이름", "조직 이름");

  static final double WIDTH_MM = 160;
  static final double HEIGHT_MM = 90;

  @Override
  public String name() {
    return NAME;
  }

  @Override
  public Permission read() {
    return Permission.EVENT_READ;
  }

  @Override
  public Permission write() {
    return Permission.SCHEDULE_WRITE;
  }

  @Override
  public ObjectNode check(JsonNode document) {
    ObjectNode template = NameTagTemplateSchema.check(document, VARIABLES);
    JsonNode card = template.get("card");
    NameTagTemplateSchema.number(card.get("widthMm"), "card.widthMm", WIDTH_MM, WIDTH_MM);
    NameTagTemplateSchema.number(card.get("heightMm"), "card.heightMm", HEIGHT_MM, HEIGHT_MM);
    return template;
  }
}
