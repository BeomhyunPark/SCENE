package app.scene.event.notification.push;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** 낯선 로그인 알림 (DEC-161): what the phone and the mail say. */
class NewDeviceAlertTest {

  @Test
  void thePhoneSaysNewDeviceAndWhichOne() {
    assertThat(NewDeviceAlert.pushBody("Windows · Chrome"))
        .isEqualTo("새 기기 로그인 · Windows · Chrome");
  }

  @Test
  void theMailSaysWhenWhatAndWhereToStopIt() {
    String plain =
        NewDeviceAlert.plain("12월 24일 오후 9:03", "iPhone · Safari", "https://scene.example/events");
    assertThat(plain)
        .contains("새 기기에서 SCENE에 로그인했어요.")
        .contains("12월 24일 오후 9:03 · iPhone · Safari")
        .contains("다른 기기 모두 로그아웃")
        .contains("https://scene.example/events");
    assertThat(NewDeviceAlert.html("<b>", "x", "https://a/?q=\"1\""))
        .contains("&lt;b&gt;")
        .contains("href=\"https://a/?q=&quot;1&quot;\"");
  }
}
