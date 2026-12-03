package app.scene.event.notification.push;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.time.Instant;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The server's VAPID key pair (RFC 8292) and the {@code Authorization} header it signs for one push
 * service. {@link #load} never throws: a missing or bad key turns push off with one log line, so a
 * typo in {@code .env} cannot stop the server.
 */
final class VapidKeys {

  private static final Logger log = LoggerFactory.getLogger(VapidKeys.class);
  private static final String HEADER =
      Base64Url.encode("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8));

  private final String publicKey;
  private final ECPrivateKey privateKey;
  private final String subject;

  private VapidKeys(String publicKey, ECPrivateKey privateKey, String subject) {
    this.publicKey = publicKey;
    this.privateKey = privateKey;
    this.subject = subject;
  }

  static Optional<VapidKeys> load(PushProperties properties) {
    if (properties.vapidPublicKey().isEmpty() && properties.vapidPrivateKey().isEmpty()) {
      log.info("web push is off: no VAPID key (scene.push.vapid-*)");
      return Optional.empty();
    }
    try {
      byte[] rawPublic = Base64Url.decode(properties.vapidPublicKey());
      ECPublicKey publicKey = P256.publicKey(rawPublic);
      ECPrivateKey privateKey = P256.privateKey(Base64Url.decode(properties.vapidPrivateKey()));
      byte[] probe = "scene-vapid-check".getBytes(StandardCharsets.US_ASCII);
      Signature verify = Signature.getInstance("SHA256withECDSAinP1363Format");
      verify.initVerify(publicKey);
      verify.update(probe);
      if (!verify.verify(sign(privateKey, probe))) {
        log.warn("web push is off: the VAPID public and private keys are not a pair");
        return Optional.empty();
      }
      String subject = properties.subject();
      if (!subject.startsWith("https://") && !subject.startsWith("mailto:")) {
        log.warn("web push is off: scene.push.subject must start with https:// or mailto:");
        return Optional.empty();
      }
      return Optional.of(new VapidKeys(Base64Url.encode(rawPublic), privateKey, subject));
    } catch (GeneralSecurityException | IllegalArgumentException e) {
      log.warn("web push is off: the VAPID key cannot be read ({})", e.getClass().getSimpleName());
      return Optional.empty();
    }
  }

  /** The public key the browser passes as {@code applicationServerKey}. */
  String publicKey() {
    return publicKey;
  }

  /** {@code vapid t=<JWT>, k=<public key>} for the origin of {@code endpoint}, valid 12 hours. */
  String authorization(URI endpoint, Instant now) throws GeneralSecurityException {
    String audience = endpoint.getScheme() + "://" + endpoint.getRawAuthority();
    long exp = now.getEpochSecond() + 12 * 60 * 60;
    String claims =
        "{\"aud\":\""
            + audience
            + "\",\"exp\":"
            + exp
            + ",\"sub\":\""
            + subject.replace("\\", "").replace("\"", "")
            + "\"}";
    String signingInput = HEADER + "." + Base64Url.encode(claims.getBytes(StandardCharsets.UTF_8));
    String jwt =
        signingInput
            + "."
            + Base64Url.encode(sign(privateKey, signingInput.getBytes(StandardCharsets.US_ASCII)));
    return "vapid t=" + jwt + ", k=" + publicKey;
  }

  private static byte[] sign(ECPrivateKey key, byte[] data) throws GeneralSecurityException {
    Signature signature = Signature.getInstance("SHA256withECDSAinP1363Format");
    signature.initSign(key);
    signature.update(data);
    return signature.sign();
  }
}
