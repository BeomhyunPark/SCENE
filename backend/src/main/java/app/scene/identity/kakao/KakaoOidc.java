package app.scene.identity.kakao;

import java.net.URI;

/**
 * Kakao Login with OpenID Connect, authorization code flow (DEC-121 §6). The caller keeps {@code
 * state} and {@code nonce}, sends the browser to {@link #authorizationUri}, and on the way back
 * trades the code for the verified Kakao member number. Kakao's access and refresh tokens are not
 * kept.
 */
public interface KakaoOidc {

  /** False when Kakao is not set up on this server: the button answers "not available". */
  boolean available();

  URI authorizationUri(String state, String nonce);

  /**
   * Trades the code for tokens and checks the ID token (signature, issuer, audience, expiry,
   * nonce). Returns the Kakao member number ({@code sub}).
   *
   * @throws KakaoSignInFailed with a one-word kind, never Kakao's own text
   */
  String memberNumber(String code, String nonce);

  /** Not set up: every call but {@link #available()} fails. */
  KakaoOidc UNAVAILABLE =
      new KakaoOidc() {
        @Override
        public boolean available() {
          return false;
        }

        @Override
        public URI authorizationUri(String state, String nonce) {
          throw new KakaoSignInFailed("unavailable");
        }

        @Override
        public String memberNumber(String code, String nonce) {
          throw new KakaoSignInFailed("unavailable");
        }
      };
}
