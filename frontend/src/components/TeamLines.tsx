import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";
import { listTasks, type TaskListItem } from "../api/tasks";
import type { Team } from "../api/teams";
import { monthDay } from "./taskMonth";
import "./TeamLines.css";
import { useSay } from "./eventWordsContext";

/**
 * 팀 (#1273): what the 준비팀 sees of each team, one line: "방송팀 3/5", with a date only when a team
 * task is past due. A line opens the team's tasks under it; they never join the 준비팀's own list.
 */
export function TeamLines({
  eventId,
  teams,
  renderTasks,
}: {
  eventId: string;
  teams: readonly Team[];
  renderTasks: (tasks: readonly TaskListItem[]) => ReactNode;
}) {
  const t = useSay();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="team-lines" aria-label={t`팀`}>
      {teams.map((team) => {
        const expanded = open === team.teamId;
        return (
          <li key={team.teamId} className="team-lines__item">
            <button
              type="button"
              className="team-lines__line scene-press scene-press--row"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : team.teamId)}
            >
              <span className="team-lines__name">{team.name}</span>
              <span className="team-lines__count">
                {team.done}/{team.total}
              </span>
              {team.overdueSince ? <span className="team-lines__late">{monthDay(team.overdueSince)}</span> : null}
              <span className={`scene-chevron scene-chevron--end${expanded ? " team-lines__chevron--open" : ""}`} aria-hidden="true" />
            </button>
            {expanded ? <TeamTasks eventId={eventId} teamId={team.teamId} renderTasks={renderTasks} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function TeamTasks({
  eventId,
  teamId,
  renderTasks,
}: {
  eventId: string;
  teamId: string;
  renderTasks: (tasks: readonly TaskListItem[]) => ReactNode;
}) {
  const tasks = useQuery({
    queryKey: queryKeys.teamTasks(eventId, teamId),
    queryFn: () => listTasks(eventId, { page: 0, size: 50, team: teamId }),
  });
  if (tasks.isPending) return <p className="team-lines__note">불러오는 중이에요.</p>;
  if (tasks.isError) return <p className="team-lines__note">불러오지 못했어요.</p>;
  if (tasks.data.items.length === 0) return <p className="team-lines__note">아직 할 일이 없어요.</p>;
  return <div className="team-lines__tasks">{renderTasks(tasks.data.items)}</div>;
}
