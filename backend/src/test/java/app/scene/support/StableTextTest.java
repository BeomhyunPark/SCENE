package app.scene.support;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class StableTextTest {

  @Test
  void idsTimestampsAndTokensGoAndEverythingElseStays() {
    // The two that failed in CI on 2026-12-11, and a UUID with "010-" at a group boundary.
    String body =
        "{\"id\":\"3f2a1010-9c4e-4b7a-8d21-5e6f7a8b9c0d\","
            + "\"createdAt\":\"2026-12-11T01:02:32.687656Z\","
            + "\"storedAt\":\"2026-12-11 01:02:32.687656+00\","
            + "\"title\":\"김하나님이 신청 내역을 수정했어요\",\"count\":2}";
    String cookie =
        "SCENE_KAKAO=5b0c8765de100181fc5b0c8765de100181fc5b0c8765de100181fc5b0c8765de10; Max-Age=3600";

    assertThat(StableText.of(body))
        .isEqualTo(
            "{\"id\":\"<id>\",\"createdAt\":\"<time>\",\"storedAt\":\"<time>\","
                + "\"title\":\"김하나님이 신청 내역을 수정했어요\",\"count\":2}");
    assertThat(StableText.of(cookie)).isEqualTo("SCENE_KAKAO=<token>; Max-Age=3600");
  }

  @Test
  void aLeakedPhoneIsStillThere() {
    String leaked =
        "{\"phone\":\"010-4321-8765\",\"digits\":\"01043218765\",\"phoneLast4\":\"8765\","
            + "\"date\":\"2027-01-22\",\"birth\":\"20050315\"}";

    assertThat(StableText.of(leaked)).isEqualTo(leaked);
  }
}
