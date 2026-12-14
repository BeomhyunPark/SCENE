package app.scene.event.retrospective;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** #1202: names leave a retrospective before it goes to the model. */
class NameMaskTest {

  @Test
  void knownNamesAndTheirGivenNamesGo() {
    assertThat(NameMask.mask("김철수가 차량 배차를 늦게 해서 철수 탓에 혼란", List.of("김철수", "박영희")))
        .isEqualTo("[이름]가 차량 배차를 늦게 해서 [이름] 탓에 혼란");
  }

  @Test
  void aWordBeforeATitleGoesButTheTitleStays() {
    assertThat(NameMask.mask("민지 간사님이 고생했다. 준호형도. 담임목사님 설교는 길었다.", List.of()))
        .isEqualTo("[이름] 간사님이 고생했다. [이름]형도. 담임목사님 설교는 길었다.");
  }

  @Test
  void textWithoutNamesStaysAsItIs() {
    assertThat(NameMask.mask("숙소 예약이 늦어 방이 모자랐다.", List.of("김철수", "", "A")))
        .isEqualTo("숙소 예약이 늦어 방이 모자랐다.");
  }
}
