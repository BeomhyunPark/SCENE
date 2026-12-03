package app.scene.event.entry;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Random;
import org.junit.jupiter.api.Test;

class EntryCodeTest {

  @Test
  void codesAreSixCharactersWithoutLookalikes() {
    Random random = new Random(7);
    for (int i = 0; i < 1000; i++) {
      assertThat(EntryCode.next(random)).matches("^[2-9A-HJKMNP-Z]{6}$");
    }
    assertThat(EntryCode.ALPHABET).doesNotContain("0", "O", "1", "I", "L").hasSize(31);
  }

  @Test
  void aTypedCodeIsReadInUpperCaseAndAnythingElseIsNoCode() {
    assertThat(EntryCode.normalize(" k7q2mx ")).contains("K7Q2MX");
    assertThat(EntryCode.normalize("K7Q2M")).isEmpty();
    assertThat(EntryCode.normalize("K7Q2MX7")).isEmpty();
    assertThat(EntryCode.normalize("K7Q2M0")).isEmpty();
    assertThat(EntryCode.normalize("K7Q2M/")).isEmpty();
    assertThat(EntryCode.normalize(null)).isEmpty();
  }
}
