package app.scene.event.aicontext;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.oneline.OneLineNames.Person;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Names out, tokens back (DEC-193). */
class HiddenNamesTest {

  private static final UUID SKY = UUID.randomUUID();
  private static final UUID GRACE = UUID.randomUUID();
  private static final UUID SUMIN = UUID.randomUUID();

  private final HiddenNames names =
      new HiddenNames(
          List.of(new Person(SKY, "김하늘", "88", null), new Person(GRACE, "김은혜", "90", null)),
          Map.of(SUMIN, "이수민"));

  @Test
  void participantsAndOperatorsAreOneRowOfTokens() {
    assertThat(names.mask("하늘이랑 이수민 간사님 010-1234-5678", List.of()))
        .isEqualTo("[사람1]이랑 [사람2] 간사님 [연락처1]");
    assertThat(names.named("[사람1]").participants()).containsExactly(SKY);
    assertThat(names.named("[사람1]").operators()).isEmpty();
    assertThat(names.named("[사람2]").operators()).containsExactly(SUMIN);
    assertThat(names.named("[사람3]")).isNull();
    assertThat(names.mask("하늘이는?", List.of())).isEqualTo("[사람1]이는?");
    assertThat(names.unmask("WHO=[사람1]; [사람9]")).isEqualTo("WHO=하늘; [사람9]");
  }

  @Test
  void aQuotedTitleKeepsItsWordsAndATitleOnlyLosesFullNames() {
    assertThat(names.mask("은혜의 시간 언제야? 은혜도 와?", List.of("은혜의 시간")))
        .isEqualTo("은혜의 시간 언제야? [사람1]도 와?");
    assertThat(names.plain("은혜 나눔")).isEqualTo("은혜 나눔");
    assertThat(names.plain("김은혜 픽업")).isEqualTo("[사람2] 픽업");
    // A title with a full name in it is not kept: the name goes out as a token.
    assertThat(names.mask("김은혜 픽업 끝났어?", List.of("김은혜 픽업"))).isEqualTo("[사람2] 픽업 끝났어?");
  }

  @Test
  void findsWhomAnAskNamesForDeletingThemLater() {
    assertThat(names.participantsIn("하늘이랑 이수민")).containsExactly(SKY);
  }
}
