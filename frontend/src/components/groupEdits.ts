import { useState } from "react";
import { isApiError } from "../api/errors";
import { GROUP_NAME_MAX, createGroup, deleteGroup, renameGroup, reorderGroups, type Group, type GroupBoard } from "../api/groups";
import { queryKeys } from "../api/queryKeys";
import { nextGroupName } from "./groupBoardView";
import type { GroupBoardWrite } from "./groupBoardWrite";
import { withJosa } from "./josa";
import { useSay } from "./eventWordsContext";

/** 조 추가·이름 바꾸기·지우기·앞뒤로 옮기기와, 이름을 바꾸는 중이거나 지우려는 조. */
export function useGroupEdits({ eventId, board, saving }: { eventId: string; board: GroupBoard; saving: GroupBoardWrite }) {
  const t = useSay();
  const { queryClient, setNotice, write } = saving;
  // The group as it was when 이름 바꾸기 opened (#732). The board may be read again meanwhile, so saving
  // keeps this version and gets "먼저 바꿔서". A conflict moves it to the latest; the typed name stays.
  const [renaming, setRenaming] = useState<Group | null>(null);
  const [deleting, setDeleting] = useState<Group | null>(null);

  function create() {
    const name = nextGroupName(board.groups, t`조`);
    void write(
      async () => {
        const result = await createGroup(eventId, name);
        return `${withJosa(result.group.name, "을/를")} 만들었어요.`;
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? board.groups.length >= 100
            ? t`조는 100개까지 만들 수 있어요.`
            : t`조 목록이 바뀌었어요. 다시 눌러 주세요.`
          : t`조를 만들지 못했어요.`,
    );
  }

  function rename(group: Group, name: string) {
    const trimmed = name.trim();
    if (trimmed.length === 0 || [...trimmed].length > GROUP_NAME_MAX) {
      setNotice({ tone: "error", text: t`조 이름은 1–${GROUP_NAME_MAX}자로 써 주세요.` });
      return;
    }
    let stale = false;
    void write(
      async () => {
        const result = await renameGroup(eventId, group.groupId, trimmed, group.version).catch((error: unknown) => {
          stale = isApiError(error, "CONCURRENT_MODIFICATION");
          throw error;
        });
        setRenaming(null);
        // Any "N조" comes back as the group's own position number (#1098), so the notice shows the saved name.
        return result.group.name === group.name ? null : `이름을 ${withJosa(result.group.name, "으로/로")} 바꿨어요.`;
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? t`같은 이름의 조가 있어요. 다른 이름을 써 주세요.`
          : isApiError(error, "CONCURRENT_MODIFICATION")
            ? t`다른 운영자가 이 조를 먼저 바꿔서 저장하지 않았어요. 최신 상태를 불러왔으니 다시 확인해 주세요.`
            : "이름을 바꾸지 못했어요.",
    ).then(() => {
      if (!stale) return;
      const latest = queryClient.getQueryData<GroupBoard>(queryKeys.groupBoard(eventId))?.groups.find((item) => item.groupId === group.groupId);
      setRenaming(latest ?? null);
    });
  }

  function remove(group: Group) {
    void write(
      async () => {
        const result = await deleteGroup(eventId, group.groupId, group.version);
        setDeleting(null);
        return result.unassignedCount > 0
          ? `${withJosa(group.name, "을/를")} 지웠어요. ${result.unassignedCount}명이 미배정이 됐어요.`
          : `${withJosa(group.name, "을/를")} 지웠어요.`;
      },
      (error) => {
        setDeleting(null);
        return isApiError(error, "CONCURRENT_MODIFICATION")
          ? t`다른 운영자가 이 조를 먼저 바꿔서 지우지 않았어요. 최신 상태를 확인하고 다시 지워 주세요.`
          : isApiError(error, "RESOURCE_NOT_FOUND")
            ? t`이미 지워진 조예요.`
            : t`조를 지우지 못했어요.`;
      },
    );
  }

  function shift(group: Group, by: -1 | 1) {
    const ids = board.groups.map((item) => item.groupId);
    const from = ids.indexOf(group.groupId);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    void write(
      async () => {
        await reorderGroups(eventId, ids);
        return null;
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? t`다른 운영자가 조를 바꿔서 순서를 저장하지 않았어요. 최신 순서를 불러왔어요.`
          : "순서를 바꾸지 못했어요.",
    );
  }

  return { renaming, setRenaming, deleting, setDeleting, create, rename, remove, shift };
}
