package app.scene.identity.passkey;

import jakarta.servlet.http.HttpSession;
import java.time.Instant;

/**
 * What the session remembers: when the passkey was last confirmed, the operator's last input, and
 * the open challenge. Values are plain strings and numbers so the JDBC session store keeps them.
 */
final class PasskeySession {

  static final String CONFIRMED_AT = "scene.passkey.confirmedAt";
  static final String LAST_INPUT_AT = "scene.passkey.lastInputAt";
  static final String CHALLENGE = "scene.passkey.challenge";
  static final String CHALLENGE_KIND = "scene.passkey.challengeKind";
  static final String CHALLENGE_AT = "scene.passkey.challengeAt";

  private PasskeySession() {}

  static Instant confirmedAt(HttpSession session) {
    return instant(session, CONFIRMED_AT);
  }

  static Instant lastInputAt(HttpSession session) {
    return instant(session, LAST_INPUT_AT);
  }

  static void confirm(HttpSession session, Instant now) {
    session.setAttribute(CONFIRMED_AT, now.toEpochMilli());
    session.setAttribute(LAST_INPUT_AT, now.toEpochMilli());
  }

  static void input(HttpSession session, Instant now) {
    session.setAttribute(LAST_INPUT_AT, now.toEpochMilli());
  }

  static void lock(HttpSession session) {
    session.removeAttribute(CONFIRMED_AT);
  }

  static void challenge(HttpSession session, String kind, String requestJson, Instant now) {
    session.setAttribute(CHALLENGE, requestJson);
    session.setAttribute(CHALLENGE_KIND, kind);
    session.setAttribute(CHALLENGE_AT, now.toEpochMilli());
  }

  /** The open challenge of this kind, removed so it is used once. Null when none or too old. */
  static String takeChallenge(HttpSession session, String kind, Instant now, long maxAgeMillis) {
    Object json = session.getAttribute(CHALLENGE);
    Object storedKind = session.getAttribute(CHALLENGE_KIND);
    Instant at = instant(session, CHALLENGE_AT);
    session.removeAttribute(CHALLENGE);
    session.removeAttribute(CHALLENGE_KIND);
    session.removeAttribute(CHALLENGE_AT);
    if (!(json instanceof String text) || !kind.equals(storedKind) || at == null) {
      return null;
    }
    return now.toEpochMilli() - at.toEpochMilli() > maxAgeMillis ? null : text;
  }

  private static Instant instant(HttpSession session, String name) {
    return session.getAttribute(name) instanceof Long millis ? Instant.ofEpochMilli(millis) : null;
  }
}
