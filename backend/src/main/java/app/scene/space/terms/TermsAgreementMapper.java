package app.scene.space.terms;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** Rows of {@code terms_agreements}. Insert only: a row is never changed or deleted. */
@Mapper
public interface TermsAgreementMapper {

  /** Adds the row unless this space already agreed to this version. */
  int insert(
      @Param("id") UUID id,
      @Param("spaceId") UUID spaceId,
      @Param("userId") UUID userId,
      @Param("version") String version,
      @Param("agreedAt") Instant agreedAt);

  List<UUID> findAgreed(@Param("spaceIds") List<UUID> spaceIds, @Param("version") String version);
}
