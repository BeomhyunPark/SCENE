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
  return { ...query, space: pickSpace(query.data?.items, chosen) };
}

/** The chosen organization among `items`, or the first one when the choice is not among them. */
export function pickSpace(items: SpaceListItem[] | undefined, chosen: string | null): SpaceListItem | undefined {
  return items?.find((item) => item.spaceId === chosen) ?? items?.[0];
}
