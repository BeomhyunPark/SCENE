package app.scene.identity.passkey;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
interface PasskeyMapper {

  List<PasskeyRow> findByUser(@Param("userId") UUID userId);

  PasskeyRow find(@Param("credentialId") byte[] credentialId);

  void insert(PasskeyRow row);

  void used(
      @Param("credentialId") byte[] credentialId,
      @Param("signatureCount") long signatureCount,
      @Param("at") Instant at);

  int delete(@Param("userId") UUID userId, @Param("credentialId") byte[] credentialId);

  int deleteAll(@Param("userId") UUID userId);
}
