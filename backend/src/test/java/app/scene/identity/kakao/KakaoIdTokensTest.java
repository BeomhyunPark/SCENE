package app.scene.identity.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

/**
 * The ID token check (DEC-121 §6): signature, issuer, audience, expiry, nonce, then {@code sub}.
 */
class KakaoIdTokensTest {

  private static final String ISSUER = "https://kauth.kakao.com";
  private static final String CLIENT = "rest-api-key";

  private final KeyPair keys = keys();
  private final KeyPair other = keys();
  private final KakaoIdTokens tokens =
      new KakaoIdTokens(
          NimbusJwtDecoder.withPublicKey((RSAPublicKey) keys.getPublic()).build(), ISSUER, CLIENT);

  @Test
  void returnsTheMemberNumberOfAGoodToken() throws Exception {
    assertThat(tokens.memberNumber(token(keys, ISSUER, CLIENT, "n1", 3600, "12345"), "n1"))
        .isEqualTo("12345");
  }

  @Test
  void refusesAnythingElse() throws Exception {
    String[] bad = {
      token(other, ISSUER, CLIENT, "n1", 3600, "1"),
      token(keys, "https://evil.example", CLIENT, "n1", 3600, "1"),
      token(keys, ISSUER, "another-app", "n1", 3600, "1"),
      token(keys, ISSUER, CLIENT, "n2", 3600, "1"),
      token(keys, ISSUER, CLIENT, "n1", -3600, "1"),
      "not.a.token",
    };
    for (String token : bad) {
      assertThatThrownBy(() -> tokens.memberNumber(token, "n1"))
          .isInstanceOf(KakaoSignInFailed.class)
          .hasMessageNotContaining("evil");
    }
    assertThatThrownBy(() -> tokens.memberNumber(null, "n1")).hasMessage("no_id_token");
  }

  private static String token(
      KeyPair signer, String issuer, String audience, String nonce, long seconds, String subject)
      throws Exception {
    Instant now = Instant.now();
    JWTClaimsSet claims =
        new JWTClaimsSet.Builder()
            .issuer(issuer)
            .audience(audience)
            .subject(subject)
            .claim("nonce", nonce)
            .issueTime(Date.from(now.minusSeconds(Math.max(0, -seconds) + 10)))
            .expirationTime(Date.from(now.plusSeconds(seconds)))
            .build();
    SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims);
    jwt.sign(new RSASSASigner(signer.getPrivate()));
    return jwt.serialize();
  }

  private static KeyPair keys() {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(2048);
      return generator.generateKeyPair();
    } catch (Exception exception) {
      throw new IllegalStateException(exception);
    }
  }
}
