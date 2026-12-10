package app.scene.event.notice.polish;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ContactMaskTest {

  @Test
  void phonesAndEmailsBecomePlaceholdersAndComeBack() {
    ContactMask mask = new ContactMask();
    String masked =
        mask.mask(
            "문의: 010-1234-5678, 01098765432, 사무실 02-345-6789, help@church.kr\n"
                + "다시 010-1234-5678");
    assertThat(masked)
        .isEqualTo("문의: [연락처1], [연락처2], 사무실 [연락처3], [연락처4]\n다시 [연락처1]")
        .doesNotContain("1234")
        .doesNotContain("@");
    assertThat(mask.size()).isEqualTo(4);
    assertThat(mask.keepsAll(masked)).isTrue();
    assertThat(mask.keepsAll("[연락처1] [연락처2] [연락처3]")).isFalse();
    assertThat(mask.unmask("전화 [연락처1] · 메일 [연락처4] · 모름 [연락처9]"))
        .isEqualTo("전화 010-1234-5678 · 메일 help@church.kr · 모름 [연락처9]");
  }

  @Test
  void timesDatesAndMoneyStay() {
    ContactMask mask = new ContactMask();
    String text = "12/27(토) 14:00 → 15:30, 회비 50,000원, 2026-12-27, 3조 15명";
    assertThat(mask.mask(text)).isEqualTo(text);
    assertThat(mask.size()).isZero();
  }

  @Test
  void stripTakesContactsOutAndLeavesPlaceholders() {
    assertThat(ContactMask.strip("문의 010-9999-8888 총무")).isEqualTo("문의 총무");
    assertThat(ContactMask.strip("본당 staff@church.org")).isEqualTo("본당");
    assertThat(ContactMask.strip("연락 [연락처1]")).isEqualTo("연락 [연락처1]");
    assertThat(ContactMask.strip("14:00 개회예배")).isEqualTo("14:00 개회예배");
  }
}
