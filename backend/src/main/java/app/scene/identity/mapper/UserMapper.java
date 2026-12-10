package app.scene.identity.mapper;

import app.scene.identity.OperatorAccount;
import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface UserMapper {

  OperatorAccount findById(UUID id);

  /** Moves {@code last_active_at} forward only, so a late write never sets it back. */
  int touchLastActive(@Param("id") UUID id, @Param("at") Instant at);
}
