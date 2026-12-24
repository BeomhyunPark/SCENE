/**
 * 탈퇴·삭제 뒤 법정 보관 기록의 분리 보관 (#1394). A domain that deletes an account or an organization hands the
 * records a law says to keep to {@link app.scene.common.retention.RetainedRecords} first; {@link
 * app.scene.common.retention.RetainedRecordsJob} deletes them when their period is over.
 */
package app.scene.common.retention;
