package app.scene.identity.access;

import app.scene.common.security.SecurityProperties;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 낯선 로그인 알림 (DEC-161). Each browser an operator signs in from keeps a random {@value #COOKIE}
 * cookie; the account remembers its hash. A sign-in from a browser the account does not know
 * publishes {@link NewDeviceSignedIn}, and the browser is remembered from then on, so the browsers
 * in everyday use stay quiet. The very first sign-in of an account says nothing. Nothing here ever
 * stops or slows a sign-in: a failure is logged and the sign-in goes on.
 */
@Component
public class KnownDevices {

  public static final String COOKIE = "SCENE_DEVICE";

  /** Chrome's cap on a cookie's lifetime, the same as the operator session. */
  static final Duration COOKIE_AGE = Duration.ofDays(400);

  /** Browsers kept per account; the least recently used goes first. */
  static final int PER_USER = 20;

  private static final Logger log = LoggerFactory.getLogger(KnownDevices.class);
  private static final SecureRandom RANDOM = new SecureRandom();

  private final KnownDeviceMapper rows;
  private final ApplicationEventPublisher events;
  private final SecurityProperties security;
  private final Clock clock;

  KnownDevices(
      KnownDeviceMapper rows,
      ApplicationEventPublisher events,
      SecurityProperties security,
      Clock clock) {
    this.rows = rows;
    this.events = events;
    this.security = security;
    this.clock = clock;
  }

  /** Call right before {@link AccessLog#signedIn}, so this sign-in is not yet in the record. */
  public void signedIn(
      UUID userId, String email, HttpServletRequest request, HttpServletResponse response) {
    try {
      Instant now = clock.instant();
      String token = token(request);
      if (token != null && rows.touch(userId, hash(token), now) == 1) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie(token));
        return;
      }
      String userAgent = AccessLog.shorten(request.getHeader(HttpHeaders.USER_AGENT));
      boolean tell = isNew(userId, userAgent, now);
      if (token == null) {
        token = newToken();
      }
      rows.save(UUID.randomUUID(), userId, hash(token), now);
      rows.trim(userId, PER_USER);
      response.addHeader(HttpHeaders.SET_COOKIE, cookie(token));
      if (tell) {
        events.publishEvent(new NewDeviceSignedIn(userId, email, DeviceLabel.of(userAgent), now));
      }
    } catch (RuntimeException e) {
      log.warn("known device check failed", e);
    }
  }

  /**
   * Signs every other browser of the user out and forgets them, so a sign-in there is new again.
   * Their push subscriptions go through {@link OtherDevicesSignedOut}. Returns the sessions ended.
   */
  @Transactional
  public int signOutOthers(
      UUID userId, String sessionId, String keepEndpoint, HttpServletRequest request) {
    String token = token(request);
    rows.deleteOthers(userId, token == null ? null : hash(token));
    int ended = rows.deleteOtherSessions(userId.toString(), sessionId);
    events.publishEvent(new OtherDevicesSignedOut(userId, keepEndpoint));
    return ended;
  }

  private boolean isNew(UUID userId, String userAgent, Instant now) {
    if (!rows.signedInBefore(userId, now)) {
      return false;
    }
    return userAgent == null || !rows.signedInBeforeRemembering(userId, userAgent);
  }

  private String cookie(String token) {
    return ResponseCookie.from(COOKIE, token)
        .httpOnly(true)
        .secure(true)
        .sameSite(security.session().sameSite())
        .path("/")
        .maxAge(COOKIE_AGE)
        .build()
        .toString();
  }

  static String token(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie cookie : cookies) {
      if (COOKIE.equals(cookie.getName())) {
        String value = cookie.getValue();
        return value != null && value.length() >= 32 && value.length() <= 64 ? value : null;
      }
    }
    return null;
  }

  private static String newToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  static String hash(String token) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
