package app.scene.common.invitation;

import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * Stand-in for the mailer port while {@code scene.mail.enabled} is off (local, tests, or a server
 * with no mail account yet). Nothing leaves the process; create and resend return the link once
 * instead. Only the {@code local} and {@code test} profiles keep what was "sent", so tests can read
 * it. Any other server keeps nothing: a raw token held in memory would outlive the one response
 * that carries it, and the list would grow without end.
 */
@Component
@ConditionalOnProperty(name = "scene.mail.enabled", havingValue = "false", matchIfMissing = true)
public class CapturingInvitationMailer implements InvitationMailer {

  private final List<InvitationMail> sent = new ArrayList<>();
  private final boolean keep;

  public CapturingInvitationMailer(Environment environment) {
    this.keep = environment.acceptsProfiles(Profiles.of("local", "test"));
  }

  @Override
  public synchronized void send(InvitationMail mail) {
    if (keep) {
      sent.add(mail);
    }
  }

  @Override
  public boolean deliversMail() {
    return false;
  }

  public synchronized List<InvitationMail> sent() {
    return List.copyOf(sent);
  }

  public synchronized void clear() {
    sent.clear();
  }
}
