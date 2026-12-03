package app.scene.space.organization;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class KoreanPhoneNumbersTest {

  @ParameterizedTest
  @CsvSource({
    "01012345678, 010-1234-5678",
    "010-1234-5678, 010-1234-5678",
    "010 1234 5678, 010-1234-5678",
    "' 010-12345678 ', 010-1234-5678",
    "0111234567, 011-123-4567",
    "01912345678, 019-1234-5678",
    "021234567, 02-123-4567",
    "02-1234-5678, 02-1234-5678",
    "0311234567, 031-123-4567",
    "051-987-6543, 051-987-6543",
    "06412345678, 064-1234-5678",
    "07012345678, 070-1234-5678",
    "05051234567, 0505-123-4567",
    "050812345678, 0508-1234-5678",
    "15881234, 1588-1234",
    "1644-1234, 1644-1234",
    "18001234, 1800-1234",
  })
  void acceptsAndHyphenates(String raw, String expected) {
    assertThat(KoreanPhoneNumbers.normalize(raw)).contains(expected);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "",
        "   ",
        "1234",
        "010-123-4567",
        "0101234567",
        "010123456789",
        "02123456",
        "0212345678901",
        "0391234567",
        "0701234567",
        "05011234567",
        "05091234567",
        "1700-1234",
        "158812345",
        "+82-10-1234-5678",
        "(02)123-4567",
        "02.123.4567",
        "010-1234-567a",
        "공일공12345678",
      })
  void rejects(String raw) {
    assertThat(KoreanPhoneNumbers.normalize(raw)).isEmpty();
  }
}
