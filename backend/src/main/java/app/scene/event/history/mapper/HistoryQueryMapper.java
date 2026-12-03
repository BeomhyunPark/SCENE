package app.scene.event.history.mapper;

import app.scene.event.history.HistoryParam;
import app.scene.event.history.HistoryRow;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface HistoryQueryMapper {

  /** Newest first by (time, id), at most {@code limit} rows (the page size + 1). */
  List<HistoryRow> findPage(HistoryParam param);
}
