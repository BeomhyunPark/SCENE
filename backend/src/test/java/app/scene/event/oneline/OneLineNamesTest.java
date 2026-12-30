package app.scene.event.oneline;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.oneline.OneLineNames.Found;
import app.scene.event.oneline.OneLineNames.Person;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Whom a line names, from the roster (DEC-179). */
class OneLineNamesTest {

  private static final Person SKY = person("김하늘", "88", "1조");
  private static final Person SKY_TOO = person("최하늘", "91", "4조");
  private static final Person GRACE = person("김은혜", "90", "2조");
  private static final Person TWO = person("이준", "95", null);

  @ParameterizedTest
  @ValueSource(
      strings = {
        "하늘이 내일 저녁에 온대",
        "김하늘 내일 온대",
        "하늘 자매 내일 온대요",
        "내일 하늘이랑 같이 가요",
        "하늘이가 못 온대",
        "하늘님은 토요일만",
        "하늘: 못 옴"
      })
  void aFullOrAGivenNameWithParticlesAndTitles(String line) {
    assertThat(OneLineNames.find(line, List.of(GRACE, SKY, TWO)).names())
        .extracting(found -> found.people().getFirst())
        .containsExactly(SKY);
  }

  @ParameterizedTest
  @ValueSource(strings = {"은혜관 203호로 옮겨 줘", "박하늘 내일 온대", "이준호 못 온대", "내일 저녁에 온대"})
  void partOfAnotherWordIsNotAName(String line) {
    assertThat(OneLineNames.find(line, List.of(GRACE, SKY, TWO)).names()).isEmpty();
  }

  @Test
  void theSameGivenNameIsEveryoneUnlessWhatComesBeforeTells() {
    assertThat(people("하늘이 내일 온대")).containsExactly(SKY, SKY_TOO);
    assertThat(people("88 하늘이 내일 온대")).containsExactly(SKY);
    assertThat(people("4조 하늘이 내일 온대")).containsExactly(SKY_TOO);
    assertThat(people("14조 하늘이 내일 온대")).containsExactly(SKY, SKY_TOO);
    assertThat(people("최하늘 내일 온대")).containsExactly(SKY_TOO);
  }

  @Test
  void namesGoOutAsTokens() {
    String line = "하늘이랑 은혜, 이준은 은혜관 203호로. 하늘은 내일 와요";
    OneLineNames.Result names = OneLineNames.find(line, List.of(GRACE, SKY, TWO));

    assertThat(names.names()).extracting(Found::word).containsExactly("하늘", "은혜", "이준");
    assertThat(
            OneLineNames.replace(line, names, Map.of("하늘", "[사람1]", "은혜", "[사람2]", "이준", "[사람3]")))
        .isEqualTo("[사람1]이랑 [사람2], [사람3]은 은혜관 203호로. [사람1]은 내일 와요");
  }

  private static List<Person> people(String line) {
    return OneLineNames.find(line, List.of(SKY, SKY_TOO, GRACE)).names().getFirst().people();
  }

  private static Person person(String name, String cohort, String group) {
    return new Person(UUID.randomUUID(), name, cohort, group);
  }
}
