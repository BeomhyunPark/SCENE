package app.scene.event.notification.push;

import java.io.IOException;
import java.net.ProxySelector;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import org.springframework.stereotype.Component;

/** {@link PushTransport} over the JDK HTTP client. No redirects, per-request timeout. */
@Component
class HttpPushTransport implements PushTransport {

  private final HttpClient client;
  private final PushProperties properties;

  HttpPushTransport(PushProperties properties) {
    this.properties = properties;
    this.client =
        HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(properties.timeout())
            .proxy(ProxySelector.getDefault())
            .build();
  }

  @Override
  public int post(URI endpoint, Map<String, String> headers, byte[] body)
      throws IOException, InterruptedException {
    HttpRequest.Builder request =
        HttpRequest.newBuilder(endpoint)
            .timeout(properties.timeout())
            .POST(HttpRequest.BodyPublishers.ofByteArray(body));
    headers.forEach(request::header);
    return client.send(request.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
  }
}
