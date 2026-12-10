/**
 * Talking to Kakao Login with OpenID Connect (DEC-120 §6): the authorization address, the code
 * exchange with the client secret, and the ID token check. Nothing here knows about participants or
 * operators, so an operator Kakao sign-in can use the same pieces later. Without a client id the
 * {@code local} and {@code test} profiles use {@link app.scene.identity.kakao.FakeKakaoOidc}.
 */
package app.scene.identity.kakao;
