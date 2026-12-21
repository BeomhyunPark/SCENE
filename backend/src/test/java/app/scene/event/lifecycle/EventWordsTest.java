package app.scene.event.lifecycle;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class EventWordsTest {

  @Test
  void nullColumnsAreTheWordsEveryEventHad() {
    EventWords words = EventWords.of(null, null, null);
    assertThat(words).isEqualTo(EventWords.DEFAULT);
    assertThat(words.cohort().label).isEqualTo("또래");
    assertThat(words.meeting().word).isEqualTo("집회");
    assertThat(words.group().word).isEqualTo("조");
    assertThat(words.group().leader).isEqualTo("조장");
    assertThat(words.cohortColumn()).isNull();
    assertThat(words.meetingColumn()).isNull();
    assertThat(words.groupColumn()).isNull();
  }

  @Test
  void otherWordsAreStoredByName() {
    EventWords words = EventWords.of("AGE", "WORSHIP", "CLASS");
    assertThat(words.cohortColumn()).isEqualTo("AGE");
    assertThat(words.meetingColumn()).isEqualTo("WORSHIP");
    assertThat(words.groupColumn()).isEqualTo("CLASS");
    assertThat(words.group().leader).isEqualTo("교사");
  }

  @Test
  void theParticleFollowsTheLastSyllable() {
    assertThat(EventWords.josa("조", "가")).isEqualTo("조가");
    assertThat(EventWords.josa("반", "가")).isEqualTo("반이");
    assertThat(EventWords.josa("팀", "를")).isEqualTo("팀을");
    assertThat(EventWords.josa("집회", "을")).isEqualTo("집회를");
    assertThat(EventWords.josa("조장", "로")).isEqualTo("조장으로");
    assertThat(EventWords.josa("교사", "으로")).isEqualTo("교사로");
    assertThat(EventWords.josa("세션", "와")).isEqualTo("세션과");
    assertThat(EventWords.josa("예배", "은")).isEqualTo("예배는");
  }
}
