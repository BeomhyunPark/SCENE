package app.scene.identity.kakao;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Real Kakao (DEC-120 §6). The code goes to Kakao's token address with the REST API key, the client
 * secret and the registered redirect address; the ID token is checked against Kakao's published
 * keys. Only {@code sub} is kept.
 */
public final class KakaoOidcClient implements KakaoOidc {

  private static final Duration TIMEOUT = Duration.ofSeconds(10);

  private final KakaoProperties properties;
  private final RestClient http;
  private final KakaoIdTokens idTokens;

  public KakaoOidcClient(KakaoProperties properties) {
    this.properties = properties;
    HttpClient client = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();
    JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
    factory.setReadTimeout(TIMEOUT);
    this.http = RestClient.builder().requestFactory(factory).build();
    this.idTokens =
        new KakaoIdTokens(
            NimbusJwtDecoder.withJwkSetUri(properties.jwksUri()).build(),
            properties.issuer(),
            properties.clientId());
  }

  @Override
  public boolean available() {
    return true;
  }

  @Override
  public URI authorizationUri(String state, String nonce) {
    return UriComponentsBuilder.fromUriString(properties.authorizeUri())
        .queryParam("response_type", "code")
        .queryParam("client_id", properties.clientId())
        .queryParam("redirect_uri", properties.redirectUri())
        .queryParam("scope", "openid")
        .queryParam("state", state)
        .queryParam("nonce", nonce)
        .encode()
        .build()
        .toUri();
  }

  @Override
  public String memberNumber(String code, String nonce) {
    MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
    form.add("grant_type", "authorization_code");
    form.add("client_id", properties.clientId());
    form.add("redirect_uri", properties.redirectUri());
    form.add("code", code);
    if (properties.clientSecret() != null) {
      form.add("client_secret", properties.clientSecret());
    }
    Map<?, ?> tokens;
    try {
      tokens =
          http.post()
              .uri(properties.tokenUri())
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .body(form)
              .retrieve()
              .body(Map.class);
    } catch (RestClientException exception) {
      throw new KakaoSignInFailed("token");
    }
    Object idToken = tokens == null ? null : tokens.get("id_token");
    return idTokens.memberNumber(idToken instanceof String text ? text : null, nonce);
  }
}
