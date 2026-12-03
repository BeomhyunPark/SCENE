package app.scene.event.notification.push;

import java.io.IOException;
import java.net.URI;
import java.util.Map;

/**
 * Sends one encrypted message to a push service and returns the HTTP status. The real one is {@link
 * HttpPushTransport}; tests replace it, since a real push service cannot be reached from a test.
 */
public interface PushTransport {

  int post(URI endpoint, Map<String, String> headers, byte[] body)
      throws IOException, InterruptedException;
}
