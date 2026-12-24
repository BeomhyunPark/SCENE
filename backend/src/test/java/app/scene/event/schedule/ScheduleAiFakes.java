package app.scene.event.schedule;

import app.scene.event.schedule.paste.PasteModel;
import app.scene.event.schedule.paste.ScheduleDraftModel;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Function;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * The fake models behind the AI timetable screen. {@link SchedulePasteHttpIT} and {@link
 * ScheduleDraftHttpIT} import the same class with the same properties, so they share one context.
 */
@TestConfiguration(proxyBeanMethods = false)
class ScheduleAiFakes {

  @Bean
  @Primary
  FakePaste fakePasteModel() {
    return new FakePaste();
  }

  @Bean
  @Primary
  FakeDraft fakeScheduleDraftModel() {
    return new FakeDraft();
  }

  /** Answers with {@link #answer}; records what it was asked. */
  static class FakePaste implements PasteModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer = r -> new Reply(List.of(), 0, 0);

    @Override
    public Reply read(Request request) throws Failure {
      requests.add(request);
      try {
        return answer.apply(request);
      } catch (RuntimeException e) {
        throw new Failure("fake", e);
      }
    }

    void reset() {
      requests.clear();
      answer = r -> new Reply(List.of(), 0, 0);
    }
  }

  /** Gives {@link #rows} one by one, then ends well, or with {@link #failure}. */
  static class FakeDraft implements ScheduleDraftModel {
    final List<Request> requests = new ArrayList<>();
    List<PasteModel.Row> rows = List.of();
    String failure;

    @Override
    public Reply draft(Request request, Consumer<PasteModel.Row> onRow) throws PasteModel.Failure {
      requests.add(request);
      rows.forEach(onRow);
      if (failure != null) {
        throw new PasteModel.Failure(failure);
      }
      return new Reply(rows.size(), 2000, 1000);
    }

    void reset() {
      requests.clear();
      rows = List.of();
      failure = null;
    }
  }
}
