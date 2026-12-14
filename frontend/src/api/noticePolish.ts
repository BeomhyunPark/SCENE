import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { NoticeAudienceType } from "./notices";
import type { NoticePolishTone } from "./noticePolishTone";

/**
 * 공지 "다듬기" (DEC-099, api.md "공지 다듬기"). `available` is false when the server has no AI key;
 * the editor then shows no button. The draft is never stored: the editor puts it in the fields.
 */
export type NoticePolishDraft = { title: string; body: string; shareText: string };

export function getNoticePolishAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/notice-polish", { signal }).then((value) => {
    const info = value as { available?: unknown } | null;
    return typeof info === "object" && info !== null && info.available === true;
  });
}

export function polishNotice(
  eventId: string,
  input: { title: string; body: string; audience: NoticeAudienceType; tone: NoticePolishTone },
): Promise<NoticePolishDraft> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notice-polish`, { method: "POST", body: { ...input, audience: input.audience === "EVERYONE" ? "ALL" : input.audience } }).then(
    (value) => {
      const draft = value as Partial<NoticePolishDraft> | null;
      if (
        typeof draft !== "object" ||
        draft === null ||
        typeof draft.title !== "string" ||
        typeof draft.body !== "string" ||
        typeof draft.shareText !== "string"
      ) {
        throw new ApiError({ status: 200, code: "UNEXPECTED" });
      }
      return { title: draft.title, body: draft.body, shareText: draft.shareText };
    },
  );
}
