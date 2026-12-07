import { useQuery } from "@tanstack/react-query";
import { useChosenSpaceId } from "./currentSpace";
import { queryKeys } from "./queryKeys";
import { listMySpaces, type SpaceListItem } from "./spaces";

/**
 * The organization picked in the menu's account popover (#606). When nothing (or an organization the
 * operator has left) was picked, the first one the operator owns opens (#688), else the first in name order.
 */
export function useCurrentSpace() {
  const query = useQuery({
    queryKey: queryKeys.spaces,
    queryFn: listMySpaces,
  });
  const chosen = useChosenSpaceId();
  return { ...query, space: pickSpace(query.data?.items, chosen) };
}

/** The chosen organization among `items`; otherwise the first one owned, otherwise the first one. */
export function pickSpace(items: SpaceListItem[] | undefined, chosen: string | null): SpaceListItem | undefined {
  return (
    items?.find((item) => item.spaceId === chosen) ?? items?.find((item) => item.role === "OWNER") ?? items?.[0]
  );
}
