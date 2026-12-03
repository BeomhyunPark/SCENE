package app.scene.event.notification.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import org.junit.jupiter.api.Test;

/** RFC 8291 Appendix A: the same keys and salt give the same message, byte for byte. */
class WebPushEncryptionTest {

  @Test
  void matchesTheRfc8291Example() throws Exception {
    byte[] plaintext =
        "When I grow up, I want to be a watermelon".getBytes(StandardCharsets.US_ASCII);
    byte[] asPublic =
        Base64Url.decode(
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
    byte[] asPrivate = Base64Url.decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw");
    byte[] uaPublic =
        Base64Url.decode(
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4");
    byte[] salt = Base64Url.decode("DGv6ra1nlYgDCS1FRnbzlw");
    byte[] authSecret = Base64Url.decode("BTBZMqHH6r4Tts7J_aSIgg");
    KeyPair server = new KeyPair(P256.publicKey(asPublic), P256.privateKey(asPrivate));

    byte[] body = WebPushEncryption.encrypt(plaintext, uaPublic, authSecret, server, salt);

    assertThat(Base64Url.encode(body))
        .isEqualTo(
            "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  }

  @Test
  void rejectsAPointOffTheCurveAndABadSecret() {
    byte[] bad = new byte[65];
    bad[0] = 0x04;
    bad[1] = 1;
    assertThatThrownBy(() -> P256.publicKey(bad)).isInstanceOf(GeneralSecurityException.class);
    assertThatThrownBy(
            () ->
                WebPushEncryption.encrypt(
                    new byte[] {1},
                    P256.raw((java.security.interfaces.ECPublicKey) P256.generate().getPublic()),
                    new byte[15]))
        .isInstanceOf(GeneralSecurityException.class);
  }
}
