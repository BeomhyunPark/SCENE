package app.scene.event.oneline;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.function.Function;
import org.junit.jupiter.api.Test;

/** The written name of a vehicle or a room against the stored ones (DEC-179). */
class OneLineQuestionsTest {

  @Test
  void aNumberMatchesOnlyAsAWhole() {
    List<String> rides = List.of("1호차", "3호차", "13호차", "3호차 (장비)");

    assertThat(match("3호차", rides)).containsExactly("3호차");
    assertThat(match("3호", rides)).containsExactly("3호차", "3호차 (장비)");
    assertThat(match("장비", rides)).containsExactly("3호차 (장비)");
    assertThat(match("4호차", rides)).isEmpty();
  }

  @Test
  void aRoomByItsNumberOrItsBuilding() {
    List<String> rooms = List.of("은혜관 203호", "은혜관 205호", "소망관 203호");

    assertThat(match("205호", rooms)).containsExactly("은혜관 205호");
    assertThat(match("203호", rooms)).containsExactly("은혜관 203호", "소망관 203호");
    assertThat(match("소망관203호", rooms)).containsExactly("소망관 203호");
    assertThat(match("은혜관", rooms)).containsExactly("은혜관 203호", "은혜관 205호");
  }

  @Test
  void theParticleFollowsTheName() {
    assertThat(OneLineQuestions.who("하늘")).isEqualTo("‘하늘’은 누구인가요?");
    assertThat(OneLineQuestions.who("민지")).isEqualTo("‘민지’는 누구인가요?");
  }

  private static List<String> match(String written, List<String> names) {
    return OneLineQuestions.match(written, names, Function.identity());
  }
}
