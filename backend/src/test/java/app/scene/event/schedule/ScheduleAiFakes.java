package app.scene.event.schedule;

import app.scene.event.form.importer.FormImportModel;
import app.scene.event.planimport.EventPlanModel;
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
 * The fake models behind the AI timetable screen, 쓰던 구글 폼 옮기기 and 기획서로 행사 만들기. {@link
 * SchedulePasteHttpIT}, {@link ScheduleDraftHttpIT}, {@link FormImportHttpIT} and {@link
 * EventPlanHttpIT} import the same class with the same properties, so they share one context.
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

  @Bean
  @Primary
  FakeImport fakeFormImportModel() {
    return new FakeImport();
  }

  @Bean
  @Primary
  FakePlan fakeEventPlanModel() {
    return new FakePlan();
  }

  /** Gives {@link #items} one by one, then ends well, or with {@link #failure}. */
  static class FakePlan implements EventPlanModel {
    final List<Request> requests = new ArrayList<>();
    List<Item> items = List.of();
    String failure;

    @Override
    public Reply read(Request request, Consumer<Item> onItem) throws PasteModel.Failure {
      requests.add(request);
      items.forEach(onItem);
      if (failure != null) {
        throw new PasteModel.Failure(failure);
      }
      return new Reply(9000, 6000);
    }

    void reset() {
      requests.clear();
      items = List.of();
      failure = null;
    }
  }

  /** Answers with {@link #answer}, or fails without one; records what it was asked. */
  static class FakeImport implements FormImportModel {
    final List<Request> requests = Collections.synchronizedList(new ArrayList<>());
    volatile Function<Request, Reply> answer;

    @Override
    public Reply read(Request request) throws PasteModel.Failure {
      requests.add(request);
      if (answer == null) {
        throw new PasteModel.Failure("fake");
      }
      return answer.apply(request);
    }

    void reset() {
      requests.clear();
      answer = null;
    }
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
