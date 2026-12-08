package app.scene.identity.kakao;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Kakao Login settings (DEC-111 §6). {@code clientId} is the app's REST API key, {@code
 * clientSecret} the client secret code, {@code redirectUri} the address registered with Kakao. A
 * blank client id means Kakao is not set up. The Kakao addresses have defaults and are settings
 * only so a test can point elsewhere.
 */
@ConfigurationProperties("scene.kakao")
public record KakaoProperties(
    String clientId,
    String clientSecret,
    String redirectUri,
    String issuer,
    String authorizeUri,
    String tokenUri,
    String jwksUri) {

  public static final String KAKAO_ISSUER = "https://kauth.kakao.com";

  public KakaoProperties {
    clientId = blankToNull(clientId);
    clientSecret = blankToNull(clientSecret);
    redirectUri = blankToNull(redirectUri);
    issuer = issuer == null || issuer.isBlank() ? KAKAO_ISSUER : issuer;
    authorizeUri =
        authorizeUri == null || authorizeUri.isBlank()
            ? KAKAO_ISSUER + "/oauth/authorize"
            : authorizeUri;
    tokenUri = tokenUri == null || tokenUri.isBlank() ? KAKAO_ISSUER + "/oauth/token" : tokenUri;
    jwksUri =
        jwksUri == null || jwksUri.isBlank() ? KAKAO_ISSUER + "/.well-known/jwks.json" : jwksUri;
  }

  public boolean configured() {
    return clientId != null && redirectUri != null;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }
}
