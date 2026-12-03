package app.scene.event.entry;

import app.scene.event.entry.mapper.EntryMapper;
import app.scene.event.entry.param.EntryWrite;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** One code per event, and one event per code. */
@Component
public class EntryRepository {

  private final EntryMapper entries;

  public EntryRepository(EntryMapper entries) {
    this.entries = entries;
  }

  public Optional<EntryRow> findByEvent(UUID eventId) {
    return Optional.ofNullable(entries.findByEvent(eventId));
  }

  public Optional<EntryRow> findByCode(String code) {
    return Optional.ofNullable(entries.findByCode(code));
  }

  /** False when the event already has a code or the code belongs to another event. */
  public boolean insert(UUID eventId, UUID spaceId, String code, Instant createdAt) {
    return entries.insert(EntryWrite.of(eventId, spaceId, code, createdAt)) == 1;
  }
}
