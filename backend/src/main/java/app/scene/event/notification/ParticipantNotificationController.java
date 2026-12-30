package app.scene.event.notification;

import app.scene.event.participant.ParticipantFamily;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.ParticipantSessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

/**
 * The participant's own notification list (DEC-080 §7.4). Participant session cookie; POST needs
 * CSRF. Responses are {@code Cache-Control: no-store}. No audit.
 */
@RestController
public class ParticipantNotificationController {

  private final ParticipantSessionCookie sessions;
  private final Notifications notifications;
  private final ParticipantFamily family;

  public ParticipantNotificationController(
      ParticipantSessionCookie sessions, Notifications notifications, ParticipantFamily family) {
    this.sessions = sessions;
    this.notifications = notifications;
    this.family = family;
  }

  @GetMapping("/api/v1/participant/notifications")
  ResponseEntity<NotificationPage> list(
      @RequestParam(required = false) String before,
      @RequestParam(required = false) String limit,
      HttpServletRequest request) {
    NotificationRecipient recipient = NotificationRecipient.participant(sessions.require(request));
    NotificationPage page =
        notifications.page(recipient, NotificationListQuery.parse(before, limit));
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page);
  }

  @PostMapping("/api/v1/participant/notifications/read")
  ResponseEntity<UnreadCount> read(
      @RequestBody(required = false) JsonNode body, HttpServletRequest request) {
    ParticipantSelf self = sessions.require(request);
    NotificationReadRequest read = NotificationReadRequest.parse(body);
    if (read.target() != null && "NOTICE".equals(read.target().type())) {
      // DEC-178: one notice opened on a family's home (DEC-130) is read for every person it covers,
      // so "안 읽은 N명에게 다시 알리기" does not reach the same guardian again.
      for (ParticipantIdentity person : family.members(self)) {
        if (!person.id().equals(self.participantId())) {
          notifications.markRead(
              NotificationRecipient.participant(self.spaceId(), self.eventId(), person.id()), read);
        }
      }
    }
    UnreadCount count = notifications.markRead(NotificationRecipient.participant(self), read);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(count);
  }
}
