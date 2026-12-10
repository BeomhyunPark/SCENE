package app.scene.identity.kakao;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.net.URI;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.security.interfaces.RSAPublicKey;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Kakao stand-in for {@code local} and {@code test} without a client id (DEC-121 §6). The
 * authorization address is a small page on this server ({@link FakeKakaoController}) where the
 * tester types a member number. The code exchange signs an ID token with a key made at start-up and
 * sends it through the same {@link KakaoIdTokens} check as real Kakao, so issuer, audience, expiry
 * and nonce are tested on every sign-in. Never used in other profiles.
 */
public final class FakeKakaoOidc implements KakaoOidc {

  public static final String AUTHORIZE_PATH = "/api/v1/public/dev-kakao/authorize";
  static final String CLIENT_ID = "fake-kakao-rest-api-key";
  private static final Duration CODE_LIFETIME = Duration.ofMinutes(10);

  private final Clock clock;
  private final RSASSASigner signer;
  private final KakaoIdTokens idTokens;
  private final SecureRandom random = new SecureRandom();
  private final Map<String, Grant> codes = new ConcurrentHashMap<>();

  private record Grant(String memberNumber, String nonce, Instant expiresAt) {}

  public FakeKakaoOidc(Clock clock) {
    this.clock = clock;
    KeyPair keys;
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(2048);
      keys = generator.generateKeyPair();
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException(exception);
    }
    this.signer = new RSASSASigner(keys.getPrivate());
    this.idTokens =
        new KakaoIdTokens(
            NimbusJwtDecoder.withPublicKey((RSAPublicKey) keys.getPublic()).build(),
            KakaoProperties.KAKAO_ISSUER,
            CLIENT_ID);
  }

  @Override
  public boolean available() {
    return true;
  }

  @Override
  public URI authorizationUri(String state, String nonce) {
    return UriComponentsBuilder.fromPath(AUTHORIZE_PATH)
        .queryParam("state", state)
        .queryParam("nonce", nonce)
        .encode()
        .build()
        .toUri();
  }

  /** What the fake page does when the tester agrees: a one-time code for this member number. */
  public String grant(String memberNumber, String nonce) {
    byte[] bytes = new byte[16];
    random.nextBytes(bytes);
    String code = HexFormat.of().formatHex(bytes);
    codes.put(code, new Grant(memberNumber, nonce, clock.instant().plus(CODE_LIFETIME)));
    return code;
  }

  @Override
  public String memberNumber(String code, String nonce) {
    Grant grant = code == null ? null : codes.remove(code);
    if (grant == null || clock.instant().isAfter(grant.expiresAt())) {
      throw new KakaoSignInFailed("token");
    }
    // The ID token check reads the system clock, so the token is dated by it too (tests may fix the
    // application clock elsewhere).
    Instant now = Instant.now();
    JWTClaimsSet claims =
        new JWTClaimsSet.Builder()
            .issuer(KakaoProperties.KAKAO_ISSUER)
            .audience(CLIENT_ID)
            .subject(grant.memberNumber())
            .claim("nonce", grant.nonce())
            .issueTime(Date.from(now))
            .expirationTime(Date.from(now.plus(Duration.ofHours(1))))
            .build();
    SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims);
    try {
      jwt.sign(signer);
    } catch (JOSEException exception) {
      throw new KakaoSignInFailed("token");
    }
    return idTokens.memberNumber(jwt.serialize(), nonce);
  }
}
