package app.scene.event.question;

import app.scene.event.form.FormPreset;
import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventProfile;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.notice.ParticipantNoticeService;
import app.scene.event.question.AnswerSource.Type;
import app.scene.event.question.mapper.QuestionMapper;
import app.scene.event.schedule.ScheduleResponses.OpenItem;
import app.scene.event.schedule.ScheduleService;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * What an answer may rest on (DEC-188 §2): only what every participant reads in the app now. The
 * event's days and place, published notices to all participants, the latest published schedule's
 * items for all, and 자주 묻는 질문. Not a leaders' or operators' notice, nor one sent to picked people:
 * the answer may go on 자주 묻는 질문 for everyone. All of it goes out on every press, so it has limits.
 */
@Component
class AnswerSources {

  static final int NOTICES_MAX = 20;
  static final int NOTICE_TEXT_MAX = 1000;
  static final int NOTICES_TEXT_MAX = 8000;
  static final int SCHEDULE_MAX = 80;
  static final int SCHEDULE_TEXT_MAX = 100;
  static final int FAQS_MAX = 30;
  static final int FAQ_TEXT_MAX = 300;

  private final EventRepository events;
  private final ParticipantNoticeService notices;
  private final ScheduleService schedule;
  private final QuestionMapper questions;

  AnswerSources(
      EventRepository events,
      ParticipantNoticeService notices,
      ScheduleService schedule,
      QuestionMapper questions) {
    this.events = events;
    this.notices = notices;
    this.schedule = schedule;
    this.questions = questions;
  }

  /** Newest notices win when there are too many. */
  List<AnswerSource> read(UUID spaceId, UUID eventId) {
    List<AnswerSource> out = new ArrayList<>();
    events.findProfile(eventId).map(AnswerSources::event).ifPresent(out::add);
    int left = NOTICES_TEXT_MAX;
    for (var notice : notices.openToAll(spaceId, eventId, NOTICES_MAX, NOTICE_TEXT_MAX + 1)) {
      String body = clip(notice.body().strip(), NOTICE_TEXT_MAX);
      left -= body.length();
      if (left < 0) {
        break;
      }
      out.add(new AnswerSource(Type.NOTICE, notice.title(), body));
    }
    schedule.openToAll(spaceId, eventId).stream()
        .limit(SCHEDULE_MAX)
        .map(AnswerSources::item)
        .forEach(out::add);
    questions.findFaqs(spaceId, eventId).stream()
        .limit(FAQS_MAX)
        .map(faq -> new AnswerSource(Type.FAQ, faq.question(), clip(faq.answer(), FAQ_TEXT_MAX)))
        .forEach(out::add);
    return out;
  }

  /** The days and the place, or null when neither is set. */
  private static AnswerSource event(EventProfile profile) {
    List<String> lines = new ArrayList<>();
    EventDays days = profile.days();
    if (!days.isEmpty()) {
      String first = FormPreset.dayLabel(days.date(1));
      String last = FormPreset.dayLabel(days.date(days.count()));
      lines.add("날짜: " + (first.equals(last) ? first : first + " ~ " + last));
    }
    if (profile.place() != null && !profile.place().isBlank()) {
      lines.add("장소: " + profile.place().strip());
    }
    return lines.isEmpty() ? null : new AnswerSource(Type.EVENT, "행사 정보", String.join("\n", lines));
  }

  private static AnswerSource item(OpenItem item) {
    String time =
        item.endTime() == null ? item.startTime() : item.startTime() + "~" + item.endTime();
    String title =
        item.day()
            + "일차 "
            + (item.dayLabel() == null ? "" : item.dayLabel() + " ")
            + time
            + (item.koreaTime() ? " (한국 시각) " : " ")
            + item.title();
    List<String> lines = new ArrayList<>();
    if (item.place() != null && !item.place().isBlank()) {
      lines.add("장소: " + item.place().strip());
    }
    if (item.description() != null && !item.description().isBlank()) {
      lines.add(clip(item.description().strip(), SCHEDULE_TEXT_MAX));
    }
    return new AnswerSource(Type.SCHEDULE, title, String.join("\n", lines));
  }

  private static String clip(String text, int max) {
    return text.codePointCount(0, text.length()) <= max
        ? text
        : text.substring(0, text.offsetByCodePoints(0, max)) + "…";
  }
}
