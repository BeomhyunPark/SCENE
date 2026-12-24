package app.scene.watch;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Who may open the owner's overview (#1390). {@code email} is the one Google account ({@code
 * SCENE_WATCH_EMAIL}) and {@code key} the secret last part of the address ({@code
 * SCENE_WATCH_KEY}). Both live only in the server's environment: this repository is public.
 */
@ConfigurationProperties("scene.watch")
public record WatchProperties(String email, String key) {

  /** A shorter key keeps the overview closed. */
  public static final int KEY_MIN = 24;

  public WatchProperties {
    email = email == null ? "" : email.strip();
    key = key == null ? "" : key.strip();
  }

  /** Neither value may show up in a log line. */
  @Override
  public String toString() {
    return "WatchProperties[open=" + open() + "]";
  }

  public boolean open() {
    return !email.isEmpty() && key.length() >= KEY_MIN;
  }
}
