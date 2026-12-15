package app.scene.event.participant;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** DEC-121 §5 birth-date rules and the phone key (DEC-078 §1). */
class ParticipantSecretsTest {

  private static final LocalDate TODAY = LocalDate.of(2026, 12, 8);

  @Test
  void acceptsEightDigitsOfARealPastDay() {
    assertThat(ParticipantSecrets.birthDate("20050315", TODAY)).contains("20050315");
    assertThat(ParticipantSecrets.birthDate("19000101", TODAY)).contains("19000101");
    assertThat(ParticipantSecrets.birthDate("20000229", TODAY)).contains("20000229");
    assertThat(ParticipantSecrets.birthDate("20261208", TODAY)).contains("20261208");
  }

  @Test
  void rejectsOtherShapesImpossibleDaysAndTheFuture() {
    for (String text :
        new String[] {
          "2005-03-15",
          "2005315",
          "200503150",
          "2005031a",
          "",
          " 20050315",
          "20050230",
          "19990229",
          "20051301",
          "20050100",
          "18991231",
          "20261209"
        }) {
      assertThat(ParticipantSecrets.birthDate(text, TODAY)).as(text).isEmpty();
    }
    assertThat(ParticipantSecrets.birthDate(null, TODAY)).isEmpty();
  }

  @Test
  void storesOnlyAHash() {
    ParticipantSecrets secrets =
        new ParticipantSecrets(
            new ParticipantProperties(
                null, null, null, null, null, null, null, null, null, null, 4, null, null));
    String hash = secrets.hash("20050315");
    assertThat(hash).doesNotContain("20050315");
    assertThat(secrets.matches("20050315", hash)).isTrue();
    assertThat(secrets.matches("20050316", hash)).isFalse();
    assertThat(secrets.matches("20050315", null)).isFalse();
    assertThat(secrets.matches(null, hash)).isFalse();
  }

  @Test
  void phoneKeyUsesDigitsAndNamesFoldSpaces() {
    assertThat(ParticipantSecrets.phoneKey("010-7391-4826"))
        .isEqualTo(ParticipantSecrets.phoneKey("01073914826"));
    assertThat(ParticipantSecrets.normalizeName("  김   하늘 ")).isEqualTo("김 하늘");
  }

  @Test
  void nameKeyFoldsSpacingCaseAndUnicodeForm() {
    assertThat(ParticipantSecrets.nameKey(" 김 하늘 ")).isEqualTo("김하늘");
    assertThat(ParticipantSecrets.nameKey("김\t하늘")).isEqualTo("김하늘");
    assertThat(ParticipantSecrets.nameKey("ABC Kim")).isEqualTo("abckim");
    assertThat(
            ParticipantSecrets.nameKey(
                java.text.Normalizer.normalize("하늘", java.text.Normalizer.Form.NFD)))
        .isEqualTo("하늘");
    assertThat(ParticipantSecrets.sameName("김하늘", "김 하늘")).isTrue();
    assertThat(ParticipantSecrets.sameName("김하늘", "김바다")).isFalse();
    assertThat(ParticipantSecrets.nameKey(null)).isEmpty();
  }
}
