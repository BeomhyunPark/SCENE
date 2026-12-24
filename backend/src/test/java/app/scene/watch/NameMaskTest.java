package app.scene.watch;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class NameMaskTest {

  @ParameterizedTest
  @CsvSource({"김하늘,김*늘", "김솔,김*", "남궁하늘,남**늘", "솔,*", "' 김하늘 ',김*늘", "'',*", "John Lee,J******e"})
  void keepsOnlyTheEnds(String name, String masked) {
    assertThat(NameMask.mask(name)).isEqualTo(masked);
  }
}
