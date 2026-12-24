package app.scene.event.notification.push;

import app.scene.common.invitation.InvitationMailProperties;
import app.scene.event.notification.push.mapper.OperatorPushSubscriptionMapper;
import app.scene.identity.access.NewDeviceSignedIn;
import app.scene.identity.access.OtherDevicesSignedOut;
import jakarta.mail.internet.MimeMessage;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.event.EventListener;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

/**
 * 낯선 로그인 알림 (DEC-161). A sign-in from a new browser goes to the operator's own phones (where "이
 * 기기에서 알림 받기" is on) and, when mail is on, to their Google address. Both are sent on their own
 * threads, so a sign-in never waits for them. Signing other browsers out removes those browsers'
 * push subscriptions.
 */
@Component
@EnableConfigurationProperties(InvitationMailProperties.class)
class NewDeviceAlert implements DisposableBean {

  static final String TITLE = "SCENE";
  static final String SUBJECT = "SCENE 새 기기 로그인";

  private static final Logger log = LoggerFactory.getLogger(NewDeviceAlert.class);
  private static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("M월 d일 a h:mm", Locale.KOREAN).withZone(ZoneId.of("Asia/Seoul"));

  private final ParticipantPush push;
  private final OperatorPushSubscriptionMapper subscriptions;
  private final ObjectProvider<JavaMailSender> mail;
  private final InvitationMailProperties mailProperties;
  private final ThreadPoolExecutor mailer =
      new ThreadPoolExecutor(
          1,
          1,
          60,
          TimeUnit.SECONDS,
          new ArrayBlockingQueue<>(100),
          runnable -> {
            Thread thread = new Thread(runnable, "scene-login-mail");
            thread.setDaemon(true);
            return thread;
          },
          (runnable, executor) -> log.warn("login mail queue is full; a mail was dropped"));

  NewDeviceAlert(
      ParticipantPush push,
      OperatorPushSubscriptionMapper subscriptions,
      ObjectProvider<JavaMailSender> mail,
      InvitationMailProperties mailProperties) {
    this.push = push;
    this.subscriptions = subscriptions;
    this.mail = mail;
    this.mailProperties = mailProperties;
    this.mailer.allowCoreThreadTimeOut(true);
  }

  @EventListener
  void signedIn(NewDeviceSignedIn signIn) {
    push.operatorsTold(
        () -> List.of(signIn.userId()),
        TITLE,
        pushBody(signIn.device()),
        "/events",
        "new-device-" + signIn.at().toEpochMilli());
    JavaMailSender sender = mail.getIfAvailable();
    if (mailProperties.enabled() && sender != null && signIn.email() != null) {
      mailer.execute(() -> send(sender, signIn));
    }
  }

  @EventListener
  void signedOutOthers(OtherDevicesSignedOut signOut) {
    subscriptions.deleteOthers(signOut.userId(), signOut.keepEndpoint());
  }

  static String pushBody(String device) {
    return "새 기기 로그인 · " + device;
  }

  static String plain(String when, String device, String link) {
    return "새 기기에서 SCENE에 로그인했어요.\n"
        + when
        + " · "
        + device
        + "\n\n본인이 아니면 SCENE 계정 메뉴에서 '다른 기기 모두 로그아웃'을 눌러 주세요.\n"
        + link
        + "\n";
  }

  static String html(String when, String device, String link) {
    String safeLink = HtmlUtils.htmlEscape(link);
    return "<div style=\"font-family:sans-serif;font-size:15px;line-height:1.6;color:#222\">"
        + "<p style=\"margin:0 0 6px\">새 기기에서 SCENE에 로그인했어요.</p>"
        + "<p style=\"margin:0 0 6px;color:#667\">"
        + HtmlUtils.htmlEscape(when + " · " + device)
        + "</p>"
        + "<p style=\"margin:0 0 16px;color:#667\">본인이 아니면 SCENE 계정 메뉴에서"
        + " '다른 기기 모두 로그아웃'을 눌러 주세요.</p>"
        + "<a href=\""
        + safeLink
        + "\" style=\"display:inline-block;padding:10px 16px;border-radius:8px;background:#111;"
        + "color:#fff;text-decoration:none;font-weight:600\">SCENE 열기</a></div>";
  }

  private void send(JavaMailSender sender, NewDeviceSignedIn signIn) {
    try {
      String when = WHEN.format(signIn.at());
      String link = origin() + "/events";
      MimeMessage message = sender.createMimeMessage();
      MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
      helper.setFrom(mailProperties.from());
      helper.setTo(signIn.email());
      helper.setSubject(SUBJECT);
      helper.setText(plain(when, signIn.device(), link), html(when, signIn.device(), link));
      sender.send(message);
    } catch (Exception e) {
      // The address is not logged.
      log.warn("login mail was not sent: {}", e.getClass().getName());
    }
  }

  private String origin() {
    String base = mailProperties.linkBaseUrl();
    if (base == null) {
      return "";
    }
    String trimmed = base.strip();
    return trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
  }

  @Override
  public void destroy() {
    mailer.shutdown();
  }
}
