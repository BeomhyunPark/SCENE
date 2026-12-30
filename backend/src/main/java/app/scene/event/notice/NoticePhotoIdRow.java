package app.scene.event.notice;

import java.util.UUID;

/** Which notice a photo is under (DEC-185); the bytes are read one photo at a time. */
public record NoticePhotoIdRow(UUID noticeId, UUID id) {}
