package app.scene.space.terms;

import app.scene.common.retention.RetainedRecords;
import app.scene.common.retention.RetentionSource;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.springframework.stereotype.Component;

/**
 * 약관 동의 기록 is a 계약에 관한 기록 (전자상거래법 시행령 제6조 제1항 제2호, #1394, DEC-155). While the organization lives
 * the rows stay in {@code terms_agreements}; when it is deleted they move to {@code
 * retained_records} for five years and then go. An account deleted while its organization lives
 * leaves them where they are: the agreement is the organization's.
 */
@Component
class TermsRetention implements RetentionSource {

  static final String SOURCE = "terms_agreements";

  @Mapper
  interface TermsRetentionMapper {

    /** Each row as a JSON object, with the organization's name while it is still there. */
    java.util.List<String> findRecords(@Param("spaceId") UUID spaceId);

    int deleteRows(@Param("spaceId") UUID spaceId);
  }

  private final TermsRetentionMapper mapper;
  private final RetainedRecords records;

  TermsRetention(TermsRetentionMapper mapper, RetainedRecords records) {
    this.mapper = mapper;
    this.records = records;
  }

  @Override
  public void spaceDeleted(UUID spaceId) {
    for (String record : mapper.findRecords(spaceId)) {
      records.keep(RetainedRecords.Kind.CONTRACT, SOURCE, record);
    }
    mapper.deleteRows(spaceId);
  }
}
