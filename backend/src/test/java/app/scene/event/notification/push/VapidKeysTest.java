package app.scene.event.notification.push;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.Signature;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** A missing or bad VAPID key turns push off without throwing; a good one signs RFC 8292 JWTs. */
class VapidKeysTest {

  // A throwaway pair made for tests only (openssl, home-server.md). Not used anywhere else.
  static final String PUBLIC =
      "BPpROKqr1pZN7efd4L8oxXUDZFJqXe0dK0BzeGPxDVj9fr-RyXGSl67APidRrShs9waDi51yA5HNhU6Kvqx7_2Q";
  static final String PRIVATE = "1RZ9RjXuEBA3DDXeObEOIz8n_mq0P7dxNnl3_lvlWlY";

  @Test
  void blankMalformedOrMismatchedKeysTurnPushOff() throws Exception {
    assertThat(VapidKeys.load(properties("", "", "https://x.test"))).isEmpty();
    assertThat(VapidKeys.load(properties(PUBLIC, "", "https://x.test"))).isEmpty();
    assertThat(VapidKeys.load(properties("not base64 !", PRIVATE, "https://x.test"))).isEmpty();
    String other =
        Base64Url.encode(
            P256.raw((java.security.interfaces.ECPublicKey) P256.generate().getPublic()));
    assertThat(VapidKeys.load(properties(other, PRIVATE, "https://x.test"))).isEmpty();
    assertThat(VapidKeys.load(properties(PUBLIC, PRIVATE, "x.test"))).isEmpty();
  }

  @Test
  void signsAJwtForThePushServiceOrigin() throws Exception {
    VapidKeys keys =
        VapidKeys.load(properties(PUBLIC, PRIVATE, "https://scene.test")).orElseThrow();
    assertThat(keys.publicKey()).isEqualTo(PUBLIC);

    String header =
        keys.authorization(
            URI.create("https://fcm.googleapis.com/fcm/send/abc"),
            Instant.parse("2027-01-10T00:00:00Z"));
    assertThat(header).startsWith("vapid t=").endsWith(", k=" + PUBLIC);
    String jwt = header.substring("vapid t=".length(), header.indexOf(','));
    String[] parts = jwt.split("\\.");
    assertThat(new String(Base64Url.decode(parts[1]), StandardCharsets.UTF_8))
        .isEqualTo(
            "{\"aud\":\"https://fcm.googleapis.com\",\"exp\":"
                + (Instant.parse("2027-01-10T00:00:00Z").getEpochSecond() + 43200)
                + ",\"sub\":\"https://scene.test\"}");
    Signature verify = Signature.getInstance("SHA256withECDSAinP1363Format");
    verify.initVerify(P256.publicKey(Base64Url.decode(PUBLIC)));
    verify.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
    assertThat(verify.verify(Base64Url.decode(parts[2]))).isTrue();
  }

  static PushProperties properties(String publicKey, String privateKey, String subject) {
    return new PushProperties(publicKey, privateKey, subject, null, null, null, null, null, null);
  }
}
