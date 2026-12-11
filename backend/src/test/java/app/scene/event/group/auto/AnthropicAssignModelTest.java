package app.scene.event.group.auto;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.group.auto.AssignModel.Person;
import app.scene.event.group.auto.AssignModel.Team;
import com.anthropic.models.messages.MessageCreateParams;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The request that would go out, built without the network (no key, no call). */
class AnthropicAssignModelTest {

  @Test
  void oneStructuredRequestWithPseudonymousAttributesOnly() {
    AssignModel.Request request =
        new AssignModel.Request(
            List.of(new Team(1, new Person(null, "남", "Y2", false, "FULL"))),
            List.of(
                new Person("P1", "여", "Y1", true, "PARTIAL"),
                new Person("P2", "모름", null, null, "FULL")));
    MessageCreateParams params =
        AnthropicAssignModel.params("claude-opus-5-5", request).rawParams();

    assertThat(params.model().asString()).isEqualTo("claude-opus-5-5");
    assertThat(params.maxTokens()).isEqualTo(AnthropicAssignModel.MAX_TOKENS);
    assertThat(params.tools()).isEmpty();
    assertThat(params.outputConfig().orElseThrow().toString())
        .contains("low")
        .contains("groups")
        .contains("people");
    assertThat(params.messages()).hasSize(1);
    assertThat(AnthropicAssignModel.userText(request))
        .isEqualTo(
            "<groups>\n1 남 Y2 기존 FULL\n</groups>\n<people>\nP1 여 Y1 새가족 PARTIAL\nP2 모름 - - FULL\n</people>");
  }

  @Test
  void pairsKeptApartGoOutAsNumbersOnly() {
    AssignModel.Request request =
        new AssignModel.Request(
            List.of(new Team(1, new Person(null, "남", "Y2", false, "FULL"))),
            List.of(
                new Person("P1", "여", "Y1", true, "PARTIAL"),
                new Person("P2", "모름", null, null, "FULL")),
            List.of(new AssignModel.Apart("P1", "P2")),
            List.of(new AssignModel.Away("P2", 1)));
    assertThat(AnthropicAssignModel.userText(request))
        .endsWith("</people>\n<apart>\nP1 P2\n</apart>\n<away>\nP2 1\n</away>");
    assertThat(AnthropicAssignModel.SYSTEM).contains("<apart>").contains("<away>");
  }
}
