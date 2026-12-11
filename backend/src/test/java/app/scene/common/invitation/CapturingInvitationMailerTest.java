package app.scene.common.invitation;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class CapturingInvitationMailerTest {

  private static final InvitationMail MAIL =
      new InvitationMail(
          InvitationMail.Kind.EVENT,
          "a@example.com",
          "STAFF",
          "event",
          "owner",
          "/operator/invitations#raw-token",
          Instant.parse("2026-12-17T00:00:00Z"));

  @Test
  void aServerWithoutTheLocalOrTestProfileKeepsNothing() {
    CapturingInvitationMailer mailer = new CapturingInvitationMailer(new MockEnvironment());
    for (int i = 0; i < 1000; i++) {
      mailer.send(MAIL);
    }
    assertThat(mailer.sent()).isEmpty();
    assertThat(mailer.deliversMail()).isFalse();
    assertThat(mailer.linkForResponse(MAIL.fragmentLink())).isEqualTo(MAIL.fragmentLink());
  }

  @Test
  void theTestProfileKeepsWhatWasSentForAssertions() {
    MockEnvironment env = new MockEnvironment();
    env.setActiveProfiles("test");
    CapturingInvitationMailer mailer = new CapturingInvitationMailer(env);
    mailer.send(MAIL);
    assertThat(mailer.sent()).containsExactly(MAIL);
  }
}
