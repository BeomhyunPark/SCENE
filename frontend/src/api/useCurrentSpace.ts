import { useQuery } from "@tanstack/react-query";
import { useChosenSpaceId } from "./currentSpace";
import { queryKeys } from "./queryKeys";
import { listMySpaces, type SpaceListItem } from "./spaces";

/**
 * The organization picked in the menu's account popover (#606), or the first one in name order when
 * nothing (or an organization the operator has left) was picked.
 */
export function useCurrentSpace() {
  const query = useQuery({
    queryKey: queryKeys.spaces,
    queryFn: listMySpaces,
  });
  const chosen = useChosenSpaceId();
  const items = query.data?.items;
  const space: SpaceListItem | undefined = items?.find((item) => item.spaceId === chosen) ?? items?.[0];
  return { ...query, space };
}
