package app.scene.event.question;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** What of a question may go to the AI (DEC-188 §3). */
class QuestionPrivacyTest {

  private static final List<String> ROSTER = List.of("김하늘", "이은혜", "남궁민수", "박솔", "Grace Kim");

  @ParameterizedTest
  @ValueSource(
      strings = {
        "땅콩 알레르기가 있는데 간식은 어떻게 하나요?",
        "먹는 약이 있는데 챙겨 가도 되나요?",
        "약 가져가도 되나요?",
        "발목을 다쳤는데 산행은 빠져도 되나요?",
        "아이가 아파서 늦을 것 같아요",
        "임신 중인데 2층 방이면 힘들어요",
        "휠체어로 들어갈 수 있나요?"
      })
  void healthStaysHere(String body) {
    assertThat(QuestionPrivacy.aboutHealth(body)).isTrue();
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "수건 챙겨야 하나요?",
        "예약은 언제까지 하나요?",
        "약속이 있어서 늦게 가요",
        "버스가 아파트 앞에도 서나요?",
        "약도 좀 보내 주세요"
      })
  void otherQuestionsMayGo(String body) {
    assertThat(QuestionPrivacy.aboutHealth(body)).isFalse();
  }

  @Test
  void rosterNamesAreTakenOut() {
    assertThat(QuestionPrivacy.hide("김하늘이랑 은혜 언니도 같은 방인가요? 저는남궁민수예요", ROSTER))
        .isEqualTo("[이름]이랑 [이름] 언니도 같은 방인가요? 저는[이름]예요");
    assertThat(QuestionPrivacy.hide("하늘이는 몇 조예요? 박솔도요. Grace Kim too", ROSTER))
        .isEqualTo("[이름]이는 몇 조예요? [이름]도요. [이름] too");
  }

  @Test
  void aWordThatOnlyStartsLikeAGivenNameStays() {
    assertThat(QuestionPrivacy.hide("은혜관이 어디예요?", ROSTER)).isEqualTo("은혜관이 어디예요?");
  }

  @Test
  void longNumbersAreTakenOutAndDatesStay() {
    assertThat(QuestionPrivacy.hide("010101-3012345 로 보험 되나요?", ROSTER))
        .isEqualTo("[번호] 로 보험 되나요?");
    assertThat(QuestionPrivacy.hide("110-123-456789로 보냈어요", ROSTER)).isEqualTo("[번호]로 보냈어요");
    assertThat(QuestionPrivacy.hide("2027-02-25 18:00에 가도 되나요?", ROSTER))
        .isEqualTo("2027-02-25 18:00에 가도 되나요?");
  }
}
