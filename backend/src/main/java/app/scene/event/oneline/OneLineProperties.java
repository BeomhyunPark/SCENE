package app.scene.event.oneline;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code scene.one-line.enabled} ({@code SCENE_ONELINE_ENABLED}, default true) turns 참가자 빠른 수정 off
 * alone, with the other AI features left as they are (DEC-179). Off, the home shows no card and the
 * paths answer 404.
 */
@ConfigurationProperties("scene.one-line")
public record OneLineProperties(Boolean enabled) {

  public OneLineProperties {
    enabled = enabled == null || enabled;
  }
}
