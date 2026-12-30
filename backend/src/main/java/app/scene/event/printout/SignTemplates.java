package app.scene.event.printout;

import app.scene.common.permission.Permission;
import app.scene.event.design.EventDesignKind;
import app.scene.event.nametag.NameTagTemplateSchema;
import java.util.List;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * The signs an operator made by hand (DEC-187), one template per kind: {@code sign-room}, {@code
 * sign-ride}, {@code sign-group} and {@code sign-place}. The name tag's shape (#990) on an A4 page
 * lying down; A5 and the folded table sign are the same page printed smaller.
 */
@Configuration(proxyBeanMethods = false)
class SignTemplates {

  static final List<String> KINDS = List.of("room", "ride", "group", "place");
  static final List<String> VARIABLES = List.of("이름", "설명", "행사 이름", "조직 이름");
  static final double WIDTH_MM = 297;
  static final double HEIGHT_MM = 210;

  private static final NameTagTemplateSchema.Shape SHAPE =
      new NameTagTemplateSchema.Shape(VARIABLES, WIDTH_MM, Set.of("roster", "arrow", "art"));

  @Bean
  EventDesignKind roomSign() {
    return new SignTemplate("sign-room");
  }

  @Bean
  EventDesignKind rideSign() {
    return new SignTemplate("sign-ride");
  }

  @Bean
  EventDesignKind groupSign() {
    return new SignTemplate("sign-group");
  }

  @Bean
  EventDesignKind placeSign() {
    return new SignTemplate("sign-place");
  }

  /** Who may read the printout may change its signs, as with the name tag. */
  record SignTemplate(String name) implements EventDesignKind {

    @Override
    public Permission read() {
      return Permission.PARTICIPANT_READ;
    }

    @Override
    public Permission write() {
      return Permission.PARTICIPANT_READ;
    }

    @Override
    public ObjectNode check(JsonNode document) {
      ObjectNode template = NameTagTemplateSchema.check(document, SHAPE);
      JsonNode card = template.get("card");
      NameTagTemplateSchema.number(card.get("widthMm"), "card.widthMm", WIDTH_MM, WIDTH_MM);
      NameTagTemplateSchema.number(card.get("heightMm"), "card.heightMm", HEIGHT_MM, HEIGHT_MM);
      return template;
    }
  }
}
