import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { enabledFeatures } from "../api/eventFeatures";
import { getEvent } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { setScheduleItemTeams, type ScheduleItem } from "../api/schedule";
import { listTeams } from "../api/teams";

/**
 * 팀 (#1273): which teams see a saved item. A team sees its title, time and place only, so this saves
 * on each tap and stays out of what participants are shown. The 준비팀 only, with teams on.
 */
export function ScheduleTeamShare({ eventId, item, disabled }: { eventId: string; item: ScheduleItem; disabled?: boolean }) {
  const labelId = useId();
  const queryClient = useQueryClient();
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId) });
  const on = event.data ? enabledFeatures(event.data).has("teams") && !event.data.myTeamId : false;
  const teams = useQuery({
    queryKey: queryKeys.teams(eventId),
    queryFn: ({ signal }) => listTeams(eventId, signal),
    enabled: on,
  });
  const [picked, setPicked] = useState<string[]>(item.teamIds ?? []);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const list = on ? (teams.data?.items ?? []) : [];
  if (list.length === 0) return null;

  async function toggle(teamId: string) {
    const next = picked.includes(teamId) ? picked.filter((one) => one !== teamId) : [...picked, teamId];
    const before = picked;
    setPicked(next);
    setSaving(true);
    setFailed(false);
    try {
      await setScheduleItemTeams(eventId, item.itemId, next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduleBoard(eventId) });
    } catch {
      setPicked(before);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="event-schedule__field">
      <span className="event-schedule__label" id={labelId}>
        보이는 팀
      </span>
      <div className="event-schedule__segments" role="group" aria-labelledby={labelId}>
        {list.map((team) => {
          const checked = picked.includes(team.teamId);
          return (
            <label
              key={team.teamId}
              className={`event-schedule__segment scene-press scene-press--chip${checked ? " event-schedule__segment--on" : ""}`}
            >
              <input type="checkbox" checked={checked} disabled={disabled || saving} onChange={() => void toggle(team.teamId)} />
              <span>{team.name}</span>
            </label>
          );
        })}
      </div>
      {failed ? (
        <span className="event-schedule__field-error" role="alert">
          저장하지 못했어요. 다시 시도해 주세요.
        </span>
      ) : null}
    </div>
  );
}
