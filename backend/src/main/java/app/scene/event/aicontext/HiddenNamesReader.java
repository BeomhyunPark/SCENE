package app.scene.event.aicontext;

import app.scene.common.web.PageRequest;
import app.scene.event.oneline.OneLineNames.Person;
import app.scene.event.room.PersonRow;
import app.scene.event.room.RoomRepository;
import app.scene.space.EventUserRepository;
import app.scene.space.ListedEventOperator;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Reads whose names {@link HiddenNames} takes out: the event's participants and its operators. */
@Component
public class HiddenNamesReader {

  private static final int OPERATOR_PAGES = 5;

  private final RoomRepository roster;
  private final EventUserRepository operators;

  HiddenNamesReader(RoomRepository roster, EventUserRepository operators) {
    this.roster = roster;
    this.operators = operators;
  }

  /** For taking names out only: no permission is checked and nothing of it goes to the asker. */
  public HiddenNames read(UUID spaceId, UUID eventId) {
    List<Person> people = new ArrayList<>();
    for (PersonRow row : roster.people(spaceId, eventId)) {
      people.add(new Person(row.participantId(), row.name(), row.cohort(), null));
    }
    Map<UUID, String> names = new LinkedHashMap<>();
    for (int page = 0; page < OPERATOR_PAGES; page++) {
      List<ListedEventOperator> read =
          operators.findOperators(
              spaceId, eventId, PageRequest.of(page, PageRequest.MAX_SIZE), "eu.user_id ASC");
      read.forEach(operator -> names.put(operator.userId(), operator.displayName()));
      if (read.size() < PageRequest.MAX_SIZE) {
        break;
      }
    }
    return new HiddenNames(people, names);
  }
}
