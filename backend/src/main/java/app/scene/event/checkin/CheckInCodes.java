package app.scene.event.checkin;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Signed fixed QR value (DEC-071, api.md "QR 값"). {@code SCENE-CI1.} + unpadded base64url of the
 * participant id (16 bytes) and the first 16 bytes of HMAC-SHA256 over {@code
 * checkin|1|{eventId}|{participantId}|0}. Nothing is stored; the same participant always gets the
 * same value. The value is never logged.
 *
 * <p>The family value (DEC-135, #1242) is {@code SCENE-CF1.} + the same layout for the session's
 * own participant (the anchor), signed over {@code
 * checkin-family|1|{eventId}|{anchorId}|{kakaoUserId}|0}. The different input keeps a person's tag
 * from passing as a family tag and back. The Kakao account is signed but not carried: the value
 * stops verifying once the anchor's Kakao link changes or is cleared. The people it stands for are
 * read when it is scanned (DEC-130 §5's family), never from the value.
 */
@Component
@EnableConfigurationProperties(CheckInProperties.class)
public class CheckInCodes {

  static final String PREFIX = "SCENE-CI1.";
  static final String FAMILY_PREFIX = "SCENE-CF1.";
  private static final int ID_BYTES = 16;
  private static final int TAG_BYTES = 16;
  private static final int GENERATION = 0;
  private static final String ALGORITHM = "HmacSHA256";

  private final byte[] secret;

  public CheckInCodes(CheckInProperties properties) {
    String value = properties == null ? null : properties.codeSecret();
    this.secret = value == null || value.isBlank() ? null : value.getBytes(StandardCharsets.UTF_8);
  }

  /** False until the environment sets {@code scene.checkin.code-secret}. */
  public boolean configured() {
    return secret != null;
  }

  /** The QR value of one participant. Empty when no secret is configured. */
  public Optional<String> issue(UUID eventId, UUID participantId) {
    if (secret == null) {
      return Optional.empty();
    }
    return Optional.of(
        encode(PREFIX, participantId, tag("checkin|1|" + eventId + "|" + participantId + "|")));
  }

  /**
   * The participant id carried by a well-formed value. The signature is not checked here; callers
   * confirm the participant belongs to the event and then call {@link #matches}.
   */
  public Optional<UUID> participantOf(String code) {
    return idOf(code, PREFIX);
  }

  /** Constant-time comparison of the signature in {@code code} for this event and participant. */
  public boolean matches(String code, UUID eventId, UUID participantId) {
    if (participantOf(code).filter(participantId::equals).isEmpty()) {
      return false;
    }
    return sameTag(code, PREFIX, tag("checkin|1|" + eventId + "|" + participantId + "|"));
  }

  /** The family value of {@code anchorId}'s Kakao family. Empty when no secret is configured. */
  public Optional<String> issueFamily(UUID eventId, UUID anchorId, String kakaoUserId) {
    if (secret == null || kakaoUserId == null) {
      return Optional.empty();
    }
    return Optional.of(encode(FAMILY_PREFIX, anchorId, familyTag(eventId, anchorId, kakaoUserId)));
  }

  /** Whether {@code code} has the family prefix; says nothing about its signature. */
  public static boolean isFamily(String code) {
    return code != null && code.startsWith(FAMILY_PREFIX);
  }

  /**
   * The anchor id of a well-formed family value; the signature is checked by {@link
   * #matchesFamily}.
   */
  public Optional<UUID> familyAnchorOf(String code) {
    return idOf(code, FAMILY_PREFIX);
  }

  /** Constant-time comparison of a family value's signature for this event, anchor and account. */
  public boolean matchesFamily(String code, UUID eventId, UUID anchorId, String kakaoUserId) {
    if (kakaoUserId == null || familyAnchorOf(code).filter(anchorId::equals).isEmpty()) {
      return false;
    }
    return sameTag(code, FAMILY_PREFIX, familyTag(eventId, anchorId, kakaoUserId));
  }

  private byte[] familyTag(UUID eventId, UUID anchorId, String kakaoUserId) {
    return tag("checkin-family|1|" + eventId + "|" + anchorId + "|" + kakaoUserId + "|");
  }

  private static String encode(String prefix, UUID id, byte[] tag) {
    ByteBuffer raw = ByteBuffer.allocate(ID_BYTES + TAG_BYTES);
    raw.putLong(id.getMostSignificantBits());
    raw.putLong(id.getLeastSignificantBits());
    raw.put(tag);
    return prefix + Base64.getUrlEncoder().withoutPadding().encodeToString(raw.array());
  }

  private Optional<UUID> idOf(String code, String prefix) {
    if (secret == null || code == null || !code.startsWith(prefix)) {
      return Optional.empty();
    }
    String body = code.substring(prefix.length());
    if (body.indexOf('=') >= 0) {
      return Optional.empty();
    }
    byte[] raw;
    try {
      raw = Base64.getUrlDecoder().decode(body);
    } catch (IllegalArgumentException invalid) {
      return Optional.empty();
    }
    if (raw.length != ID_BYTES + TAG_BYTES) {
      return Optional.empty();
    }
    ByteBuffer buffer = ByteBuffer.wrap(raw);
    return Optional.of(new UUID(buffer.getLong(), buffer.getLong()));
  }

  private static boolean sameTag(String code, String prefix, byte[] expected) {
    byte[] raw = Base64.getUrlDecoder().decode(code.substring(prefix.length()));
    byte[] given = new byte[TAG_BYTES];
    System.arraycopy(raw, ID_BYTES, given, 0, TAG_BYTES);
    return MessageDigest.isEqual(given, expected);
  }

  /** HMAC over {@code head} and the generation, cut to {@link #TAG_BYTES}. */
  private byte[] tag(String head) {
    String input = head + GENERATION;
    try {
      Mac mac = Mac.getInstance(ALGORITHM);
      mac.init(new SecretKeySpec(secret, ALGORITHM));
      byte[] full = mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
      byte[] tag = new byte[TAG_BYTES];
      System.arraycopy(full, 0, tag, 0, TAG_BYTES);
      return tag;
    } catch (GeneralSecurityException unavailable) {
      throw new IllegalStateException("HmacSHA256 is unavailable", unavailable);
    }
  }
}
