package app.scene.support;

import app.scene.SceneApplication;
import app.scene.event.nametag.ai.NameTagModel;
import java.util.List;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * The real server for screen captures where no Anthropic key exists (명찰 편집기 #990). Everything is
 * the production application on the local profile and the local Postgres, except the name-tag
 * model: a fixed answer shaped like what the model returns for the reference tag photos, so the "AI
 * 초안" screen can be captured without calling the API. Never used by tests or deploys. Run with
 * {@code SCENE_AI_ANTHROPIC_API_KEY=capture-not-real} and {@code --spring.profiles.active=local}.
 */
public final class LocalCaptureServer {

  private LocalCaptureServer() {}

  public static void main(String[] args) {
    SpringApplication.from(SceneApplication::main).with(FakeNameTagAi.class).run(args);
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class FakeNameTagAi {
    @Bean
    @Primary
    NameTagModel captureNameTagModel() {
      return new NameTagModel() {
        @Override
        public Reply reference(ReferenceRequest request) {
          return new Reply(List.of(referenceDraft(request.widthMm(), request.heightMm())), 0, 0);
        }

        @Override
        public Reply suggest(SuggestRequest request) {
          return new Reply(List.of(referenceDraft(request.widthMm(), request.heightMm())), 0, 0);
        }
      };
    }
  }

  static NameTagModel.Element text(
      double y,
      double h,
      String text,
      String font,
      double size,
      int weight,
      String color,
      double spacing,
      boolean fit,
      double w) {
    return new NameTagModel.Element(
        "text",
        (105 - w) / 2,
        y,
        w,
        h,
        text,
        font,
        size,
        weight,
        color,
        spacing,
        "center",
        fit,
        "",
        "");
  }

  static NameTagModel.Draft referenceDraft(double width, double height) {
    String navy = "#1f3a6e";
    List<NameTagModel.Element> front =
        List.of(
            new NameTagModel.Element(
                "image", 0, 0, width, height, "", "", 0, 400, "", 0, "", false, "background", ""),
            text(9, 6, "지구촌교회 청년2부 DREAM 공동체", "gothic", 9, 700, navy, 0, false, 90),
            text(15, 6, "2026 겨울수련회", "gothic", 9, 700, navy, 0, false, 90),
            text(23, 17, "OVERCOME", "myeongjo", 34, 700, navy, 0.04, false, 95),
            new NameTagModel.Element(
                "line", 12, 44, 81, 0.6, "", "", 0, 400, navy, 0, "", false, "", ""),
            text(48, 11, "{조 역할}", "gothic", 18, 900, "#111111", 0, false, 90),
            text(60, 32, "{이름}", "gothic", 72, 900, "#111111", 0.35, true, 95),
            new NameTagModel.Element(
                "line", 12, 96, 81, 0.6, "", "", 0, 400, navy, 0, "", false, "", ""),
            text(100, 6, "우리는 우리를 사랑하신 하나님을 힘입어", "gothic", 9.5, 400, navy, 0, false, 92),
            text(106, 6, "이 모든 것을 이기고도 남습니다", "gothic", 9.5, 400, navy, 0, false, 92),
            new NameTagModel.Element(
                "image", 40, 124, 25, 16, "", "", 0, 400, "", 0, "", false, "logo", ""));
    List<NameTagModel.Element> back =
        List.of(
            new NameTagModel.Element(
                "timetable", 4, 4, 97, 140, "", "", 5.5, 400, "#000000", 0, "", false, "", ""));
    return new NameTagModel.Draft(
        "레퍼런스 따라 만들기",
        new NameTagModel.Side("#ffffff", front),
        new NameTagModel.Side("#ffffff", back));
  }
}
