package app.scene.identity.access;

import java.time.Instant;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface KnownDeviceMapper {

  /** 1 when the user knows this browser; its last time becomes {@code now}. */
  int touch(@Param("userId") UUID userId, @Param("hash") String hash, @Param("now") Instant now);

  void save(
      @Param("id") UUID id,
      @Param("userId") UUID userId,
      @Param("hash") String hash,
      @Param("now") Instant now);

  /** Keeps the {@code keep} most recently used browsers of the user. */
  int trim(@Param("userId") UUID userId, @Param("keep") int keep);

  /** Whether the user signed in at all before {@code now}. */
  boolean signedInBefore(@Param("userId") UUID userId, @Param("now") Instant now);

  /** Whether the user signed in with this browser before browsers were remembered. */
  boolean signedInBeforeRemembering(
      @Param("userId") UUID userId, @Param("userAgent") String userAgent);

  /** Forgets every browser of the user but this one ({@code keepHash} may be null). */
  int deleteOthers(@Param("userId") UUID userId, @Param("keepHash") String keepHash);

  /** Ends every operator session of the principal but {@code keep}. Returns how many. */
  int deleteOtherSessions(@Param("principal") String principal, @Param("keep") String keep);
}
