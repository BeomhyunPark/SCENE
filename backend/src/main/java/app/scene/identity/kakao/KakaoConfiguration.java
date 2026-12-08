package app.scene.identity.kakao;

import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

/**
 * Picks the Kakao the server talks to (DEC-111 §6): real Kakao when {@code scene.kakao.client-id}
 * and {@code redirect-uri} are set; otherwise the fake in {@code local} and {@code test}; otherwise
 * none, and the Kakao button answers "not available".
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(KakaoProperties.class)
class KakaoConfiguration {

  private static final Logger log = LoggerFactory.getLogger(KakaoConfiguration.class);

  @Bean
  KakaoOidc kakaoOidc(KakaoProperties properties, Environment environment, Clock clock) {
    if (properties.configured()) {
      return new KakaoOidcClient(properties);
    }
    if (environment.acceptsProfiles(Profiles.of("local", "test"))) {
      log.info("Kakao sign-in uses the fake Kakao (no scene.kakao.client-id)");
      return new FakeKakaoOidc(clock);
    }
    log.warn("Kakao sign-in is not set up (scene.kakao.client-id is empty)");
    return KakaoOidc.UNAVAILABLE;
  }
}
