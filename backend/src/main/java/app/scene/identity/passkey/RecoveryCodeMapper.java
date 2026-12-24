package app.scene.identity.passkey;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface RecoveryCodeMapper {

  record Code(UUID id, String codeHash) {}

  List<Code> findUnused(@Param("userId") UUID userId);

  void insert(
      @Param("id") UUID id,
      @Param("userId") UUID userId,
      @Param("codeHash") String codeHash,
      @Param("at") Instant at);

  /** 1 when this call used it; 0 when another request already had. */
  int use(@Param("id") UUID id, @Param("at") Instant at);

  int deleteAll(@Param("userId") UUID userId);
}
