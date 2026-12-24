package app.scene.event.form;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.SceneException;
import org.junit.jupiter.api.Test;

class FormNoticeTest {

  private static String normalize(String raw) {
    return FormNotice.normalize(raw, FormNotice.START);
  }

  @Test
  void keepsLineBreaksAndTextAsTyped() {
    assertThat(normalize(" a\r\nb\rc\n\n<a href=x>d</a> \n"))
        .isEqualTo("a\nb\nc\n\n<a href=x>d</a>");
    assertThat(normalize("탭\t그대로")).isEqualTo("탭\t그대로");
  }

  @Test
  void blankIsNoNotice() {
    assertThat(normalize("")).isNull();
    assertThat(normalize(" \r\n\t ")).isNull();
  }

  @Test
  void countsCodePointsAndRejectsOtherControlCharacters() {
    assertThat(normalize("😀".repeat(FormNotice.MAX))).hasSize(2000);
    assertThatThrownBy(() -> normalize("가".repeat(FormNotice.MAX + 1)))
        .isInstanceOf(SceneException.class);
    assertThatThrownBy(() -> normalize("a\u0000b")).isInstanceOf(SceneException.class);
  }
}
