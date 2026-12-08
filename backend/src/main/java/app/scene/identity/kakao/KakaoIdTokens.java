package app.scene.identity.kakao;

import java.util.List;
import java.util.function.Predicate;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

/**
 * Checks a Kakao ID token (DEC-111 §6): the signature with the given decoder's keys (Kakao's JWKS,
 * or the fake's key), then issuer, expiry, audience = our client id, and the nonce we sent. Returns
 * {@code sub}, the Kakao member number.
 */
public final class KakaoIdTokens {

  private final NimbusJwtDecoder decoder;

  public KakaoIdTokens(NimbusJwtDecoder decoder, String issuer, String audience) {
    decoder.setJwtValidator(
        new DelegatingOAuth2TokenValidator<>(
            JwtValidators.createDefaultWithIssuer(issuer),
            claim(jwt -> jwt.getAudience() != null && jwt.getAudience().contains(audience))));
    this.decoder = decoder;
  }

  public String memberNumber(String idToken, String nonce) {
    if (idToken == null || idToken.isBlank()) {
      throw new KakaoSignInFailed("no_id_token");
    }
    Jwt jwt;
    try {
      jwt = decoder.decode(idToken);
    } catch (JwtException exception) {
      throw new KakaoSignInFailed("id_token");
    }
    if (nonce == null || !nonce.equals(jwt.getClaimAsString("nonce"))) {
      throw new KakaoSignInFailed("nonce");
    }
    String subject = jwt.getSubject();
    if (subject == null || subject.isBlank() || subject.length() > 64) {
      throw new KakaoSignInFailed("id_token");
    }
    return subject;
  }

  private static OAuth2TokenValidator<Jwt> claim(Predicate<Jwt> test) {
    return jwt ->
        test.test(jwt)
            ? OAuth2TokenValidatorResult.success()
            : OAuth2TokenValidatorResult.failure(
                List.of(new OAuth2Error("invalid_token", "claim", null)));
  }
}
