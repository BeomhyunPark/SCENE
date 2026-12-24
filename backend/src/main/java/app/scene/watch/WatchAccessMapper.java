package app.scene.watch;

import java.time.Instant;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Reads access records across every space. Only {@link WatchAccessController} may use it. */
@Mapper
interface WatchAccessMapper {

  /** Rows since {@code since}, newest first, names unmasked. */
  List<WatchAccess.Row> findAccess(@Param("since") Instant since, @Param("limit") int limit);
}
