package app.scene.event.audience;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.SceneException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** The stored shape of a notice audience with picked types (DEC-178). */
class AudienceTest {

  private static final String A = "00000000-0000-4000-8000-00000000000a";
  private static final String B = "00000000-0000-4000-8000-00000000000b";

  private final JsonMapper json = JsonMapper.builder().build();

  private Audience parse(String value) {
    return Audience.parseNotice(json.readTree(value));
  }

  @Test
  void pickedTypesKeepTheirIdsAndTheOrderDoesNotMatter() {
    Audience one =
        parse(
            "[{\"type\":\"UNPAID\"},{\"type\":\"RIDE\",\"ids\":[\"%s\",\"%s\"]},{\"type\":\"STAFF\"}]"
                .formatted(B, A));
    Audience same =
        parse(
            "[{\"type\":\"STAFF\"},{\"type\":\"RIDE\",\"ids\":[\"%s\",\"%s\",\"%s\"]},{\"type\":\"UNPAID\"}]"
                .formatted(A, B, A));
    assertThat(one).isEqualTo(same);
    assertThat(one.picked()).isTrue();
    assertThat(one.includesParticipants()).isTrue();
    assertThat(one.leadersOnly()).isFalse();
    assertThat(Audience.read(json, one.toJson(json))).isEqualTo(one);
  }

  @Test
  void everyParticipantAlreadyHoldsThePicks() {
    Audience all = parse("[{\"type\":\"ALL\"},{\"type\":\"GROUP\",\"ids\":[\"%s\"]}]".formatted(A));
    assertThat(all.picked()).isFalse();
    assertThat(all).isEqualTo(parse("[{\"type\":\"ALL\"}]"));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "[{\"type\":\"RIDE\"}]",
        "[{\"type\":\"RIDE\",\"ids\":[]}]",
        "[{\"type\":\"RIDE\",\"ids\":[\"3호차\"]}]",
        "[{\"type\":\"RIDE\",\"ids\":[1]}]",
        "[{\"type\":\"UNPAID\",\"ids\":[]}]",
        "[{\"type\":\"UNPAID\"},{\"type\":\"UNPAID\"}]",
        "[{\"type\":\"TEAM\",\"ids\":[\"" + A + "\"]}]",
      })
  void aBrokenPickIsRefused(String value) {
    assertThatThrownBy(() -> parse(value)).isInstanceOf(SceneException.class);
  }

  /** A schedule item has no picked types. */
  @Test
  void scheduleItemsKeepTheirThreeTypes() {
    assertThatThrownBy(() -> Audience.parse(json.readTree("[{\"type\":\"UNPAID\"}]")))
        .isInstanceOf(SceneException.class);
  }
}
