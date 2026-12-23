package app.scene.event.task.suggest;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class RetrospectiveCutTest {

  @Test
  void aShortTextIsLeftAlone() {
    String text = "잘된 점\n- 나눔\n\n다음에는\n- 숙소 먼저";
    assertThat(RetrospectiveCut.cut(text, 2000)).isEqualTo(text);
  }

  @Test
  void aLongOneKeepsWhatToImproveAndNextTimeWhole() {
    String text =
        "잘된 점\n- " + "가".repeat(3000) + "\n\n아쉬운 점\n- 방이 모자랐다\n\n## 다음에는:\n- 숙소는 두 달 전에 잡는다";
    String cut = RetrospectiveCut.cut(text, 2000);
    assertThat(cut)
        .startsWith("잘된 점")
        .contains("아쉬운 점\n- 방이 모자랐다")
        .endsWith("다음에는:\n- 숙소는 두 달 전에 잡는다")
        .hasSizeLessThanOrEqualTo(2000)
        .hasSizeGreaterThan(1900);
  }

  @Test
  void twoLongPartsShareTheRoom() {
    String text = "아쉬운 점\n" + "나".repeat(3000) + "\n\n다음에는\n" + "다".repeat(3000);
    String cut = RetrospectiveCut.cut(text, 2000);
    assertThat(cut).hasSizeLessThanOrEqualTo(2000);
    assertThat(cut.chars().filter(c -> c == '나').count()).isGreaterThan(900);
    assertThat(cut.chars().filter(c -> c == '다').count()).isGreaterThan(900);
  }

  @Test
  void aTextWithoutTheHeadingsKeepsItsBeginning() {
    String text = "다음에는 숙소를 먼저 잡자. " + "라".repeat(3000);
    assertThat(RetrospectiveCut.cut(text, 2000)).isEqualTo(text.substring(0, 2000));
  }
}
