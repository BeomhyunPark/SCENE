package app.scene.event.entry.mapper;

import app.scene.event.entry.EntryRow;
import app.scene.event.entry.param.EntryWrite;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface EntryMapper {

  EntryRow findByEvent(UUID eventId);

  EntryRow findByCode(String code);

  int insert(EntryWrite write);
}
