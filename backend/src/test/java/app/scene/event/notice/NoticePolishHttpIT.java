package app.scene.event.notice;

import static app.scene.event.notice.NoticeFixture.write;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.scene.event.notice.NoticeFixture.Operator;
import app.scene.event.notice.NoticeFixture.World;
import app.scene.event.notice.polish.PolishModel;
import app.scene.event.notice.polish.Tone;
import app.scene.support.PostgresTestcontainer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

/**
 * "다듬기" (DEC-099) with a key set and a fake model: what goes out, what comes back, who may ask, the
 * daily limit, failures, and that the text stays out of the logs. No test reaches the API.
 */
@SpringBootTest(
    properties = {
      "scene.ai.anthropic-api-key=test-key-not-real",
      "scene.ai.event-daily-limit=3",
      "scene.ai.space-daily-limit=100"
    })
@Import({PostgresTestcontainer.class, NoticePolishHttpIT.Fake.class})
@ExtendWith(OutputCaptureExtension.class)
class NoticePolishHttpIT {

  @Autowired WebApplicationContext context;
  @Autowired JdbcTemplate jdbc;
  @Autowired JsonMapper json;
  @Autowired FakeModel model;

  NoticeFixture f;
  World w;

  @BeforeEach
  void setUp() throws Exception {
    model.reset();
    f = new NoticeFixture(context, jdbc, json);
    w = f.world();
  }

  ResultActions polish(Operator by, String body) throws Exception {
    return f.mvc.perform(write(post(w.path("/notice-polish")), by.session()).content(body));
  }

  @Test
  void availableAndADraftComesBackWithContactsKeptOnTheServer(CapturedOutput output)
      throws Exception {
    assertThat(
            f.read("/api/v1/operator/notice-polish", w.owner.session())
                .get("available")
                .asBoolean())
        .isTrue();
    model.answer =
        r ->
            new PolishModel.Reply(
                "저녁 식사 시간 변경",
                "저녁은 6시 30분이에요.\n문의는 " + r.body().substring(r.body().indexOf('[')),
                "수련회 · 저녁 식사 시간 변경\n자세한 내용은 SCENE 공지에서 확인해 주세요.",
                900,
                300);

    polish(
            w.owner,
            """
            {"title":"저녁","body":"저녁 6시반으로 바뀜 비밀문구 문의 010-2222-3333","audience":"ALL"}
            """)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("저녁 식사 시간 변경"))
        .andExpect(jsonPath("$.body").value("저녁은 6시 30분이에요.\n문의는 010-2222-3333"))
        .andExpect(jsonPath("$.shareText").exists());

    PolishModel.Request sent = model.requests.getFirst();
    assertThat(sent.eventName()).isEqualTo("수련회");
    assertThat(sent.audienceLabel()).isEqualTo("참가자 전체");
    assertThat(sent.title()).isEqualTo("저녁");
    assertThat(sent.body()).isEqualTo("저녁 6시반으로 바뀜 비밀문구 문의 [연락처1]");
    // Nothing is saved, and the text is not logged.
    assertThat(jdbc.queryForObject("SELECT count(*) FROM notices", Integer.class)).isZero();
    assertThat(output.getAll()).contains("notice polish ok").doesNotContain("비밀문구");
  }

  @Test
  void theToneGoesToTheModelAndNothingMeansDefault() throws Exception {
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 1, 1);
    polish(w.owner, "{\"body\":\"본문\"}").andExpect(status().isOk());
    // The test day allows three calls.
    polish(w.owner, "{\"body\":\"본문\",\"tone\":\"FORMAL\"}").andExpect(status().isOk());
    polish(w.owner, "{\"body\":\"본문\",\"tone\":\"OWN\"}").andExpect(status().isOk());
    assertThat(model.requests)
        .extracting(PolishModel.Request::tone)
        .containsExactly(Tone.DEFAULT, Tone.FORMAL, Tone.OWN);
  }

  /** Two groups of readers are both named, not only the first. */
  @Test
  void everyChosenReaderIsNamed() throws Exception {
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 1, 1);
    polish(w.owner, "{\"body\":\"본문\",\"audience\":\"EVERYONE\"}").andExpect(status().isOk());
    polish(w.owner, "{\"body\":\"본문\",\"audience\":\"LEADERS_STAFF\"}").andExpect(status().isOk());
    assertThat(model.requests)
        .extracting(PolishModel.Request::audienceLabel)
        .containsExactly("참가자 전체와 운영진", "조장, 운영진");
  }

  @Test
  void aToneOutsideTheFiveIs400AndNeverReachesTheModelOrTheCount() throws Exception {
    for (String bad :
        new String[] {"\"formal\"", "\"POLITE\"", "\"own\"", "\" \\n 친근하게\"", "7", "[\"BRIEF\"]"}) {
      polish(w.owner, "{\"body\":\"본문\",\"tone\":" + bad + "}")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.errors[0].field").value("tone"));
    }
    assertThat(model.requests).isEmpty();
    // Rejected calls were not counted: all three of the day's calls are still there.
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 1, 1);
    for (int i = 0; i < 3; i++) {
      polish(w.owner, "{\"body\":\"본문\",\"tone\":\"BRIEF\"}").andExpect(status().isOk());
    }
  }

  @Test
  void managerMayStaffMayNot() throws Exception {
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 1, 1);
    polish(w.operator("MANAGER"), "{\"body\":\"본문\"}").andExpect(status().isOk());
    polish(w.operator("STAFF"), "{\"body\":\"본문\"}")
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    assertThat(model.requests).hasSize(1);
  }

  @Test
  void badInputAndArchivedEventsNeverReachTheModel() throws Exception {
    polish(w.owner, "{\"title\":\"제목만\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("body"));
    polish(w.owner, "{\"body\":\"" + "가".repeat(5001) + "\"}").andExpect(status().isBadRequest());
    polish(w.owner, "{\"body\":\"본문\",\"audience\":\"GROUP\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("audience"));
    w.setEventStatus("ARCHIVED");
    polish(w.owner, "{\"body\":\"본문\"}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("EVENT_ARCHIVED"));
    assertThat(model.requests).isEmpty();
  }

  @Test
  void failuresAre502AndCountTowardTheDailyLimit(CapturedOutput output) throws Exception {
    model.answer =
        r -> {
          throw new IllegalStateException();
        };
    polish(w.owner, "{\"body\":\"비밀본문 하나\"}")
        .andExpect(status().isBadGateway())
        .andExpect(jsonPath("$.code").value("AI_FAILED"));
    // A reply that drops the phone number is not used.
    model.answer = r -> new PolishModel.Reply("제목", "번호 없음", "공유", 1, 1);
    polish(w.owner, "{\"body\":\"전화 010-4444-5555\"}").andExpect(status().isBadGateway());
    model.answer = r -> new PolishModel.Reply("제목", "본문", "공유", 1, 1);
    polish(w.owner, "{\"body\":\"본문\"}").andExpect(status().isOk());
    // Limit 3 for the event: the fourth call of the day never goes out.
    polish(w.owner, "{\"body\":\"본문\"}")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("AI_DAILY_LIMIT"));
    assertThat(model.requests).hasSize(3);
    assertThat(output.getAll()).contains("notice polish failed").doesNotContain("비밀본문");
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakeModel implements PolishModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> new Reply("t", "b", "s", 0, 0);

    @Override
    public Reply polish(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> new Reply("t", "b", "s", 0, 0);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Fake {
    @Bean
    @Primary
    FakeModel fakePolishModel() {
      return new FakeModel();
    }
  }
}
