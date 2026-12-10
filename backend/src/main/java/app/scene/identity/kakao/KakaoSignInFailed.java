package app.scene.identity.kakao;

/**
 * A Kakao sign-in that did not finish. {@link #getMessage()} is a short kind for the log ({@code
 * token}, {@code id_token}, …); Kakao's response text is never carried.
 */
public class KakaoSignInFailed extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public KakaoSignInFailed(String kind) {
    super(kind, null, false, false);
  }
}
