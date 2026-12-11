import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { listSpaceMembers } from "../api/spaceInvitations";
import { getSpaceProfile, replaceSpaceProfile, type SpaceProfile, type SpaceProfileValues, type SpaceRole } from "../api/spaces";
import { Button } from "./Button";
import { spaceRoleLabel } from "./eventFormat";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { SpacePage } from "./SpacePage";
import { SpaceProfileFields } from "./SpaceProfileFields";
import { isPhoneRejected, phoneValid, profileReady, trimmedProfile } from "./spaceProfile";

/**
 * 조직 › 정보 tab (#625, was 설정 at /settings): the organization's information and 조직에서 나가기.
 * Members and invitations are the 멤버 tab. The four organization values are read and edited only by
 * the OWNER (DEC-097); everyone else sees what they already receive: the name, their role and the
 * OWNER from the member list.
 */
export function SpaceSettings() {
  return (
    <SpacePage>
      {(space) => (
        <>
          {space.role === "OWNER" ? <SpaceProfileCard spaceId={space.spaceId} /> : <SpaceSummaryCard {...space} />}
          <SpaceLeaveCard {...space} />
        </>
      )}
    </SpacePage>
  );
}

function SpaceSummaryCard({ spaceId, spaceName, role }: { spaceId: string; spaceName: string; role: SpaceRole }) {
  const members = useQuery({
    queryKey: queryKeys.spaceMembers(spaceId),
    queryFn: ({ signal }) => listSpaceMembers(spaceId, signal),
  });
  const owners = members.data?.items.filter((member) => member.role === "OWNER").map((member) => member.displayName);
  return (
    <section className="space-settings__card" aria-labelledby="space-summary-title">
      <h2 id="space-summary-title" className="space-settings__title">
        조직 정보
      </h2>
      <dl className="space-settings__facts">
        <dt>조직 이름</dt>
        <dd>{spaceName}</dd>
        <dt>내 역할</dt>
        <dd>{spaceRoleLabel(role)}</dd>
        {owners && owners.length > 0 ? (
          <>
            <dt>{spaceRoleLabel("OWNER")}</dt>
            <dd>{owners.join(", ")}</dd>
          </>
        ) : null}
      </dl>
    </section>
  );
}

function SpaceProfileCard({ spaceId }: { spaceId: string }) {
  const profile = useQuery({
    queryKey: queryKeys.spaceProfile(spaceId),
    queryFn: ({ signal }) => getSpaceProfile(spaceId, signal),
  });

  return (
    <section className="space-settings__card space-profile" aria-labelledby="space-profile-title">
      <h2 id="space-profile-title" className="space-settings__title">
        조직 정보
      </h2>
      {profile.isPending ? (
        <p className="space-settings__body" role="status" aria-busy="true">
          불러오는 중이에요.
        </p>
      ) : profile.isError ? (
        <>
          <p className="space-settings__body" role="status">
            불러오지 못했어요.
          </p>
          <RetryButton onClick={() => reloadQuery(profile)}>다시 시도</RetryButton>
        </>
      ) : (
        <SpaceProfileForm spaceId={spaceId} saved={profile.data} />
      )}
    </section>
  );
}

function valuesOf(profile: SpaceProfile): SpaceProfileValues {
  return {
    name: profile.name,
    region: profile.region ?? "",
    contactPhone: profile.contactPhone ?? "",
    leaderName: profile.leaderName ?? "",
  };
}

function SpaceProfileForm({ spaceId, saved }: { spaceId: string; saved: SpaceProfile }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => valuesOf(saved));
  const [done, setDone] = useState(false);
  const [checkPhone, setCheckPhone] = useState(false);
  const save = useMutation({
    mutationFn: () => replaceSpaceProfile(spaceId, trimmedProfile(values)),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKeys.spaceProfile(spaceId), next);
      // The server stores one hyphenated phone form; show what was saved.
      setValues(valuesOf(next));
      // The name shows in the shell, event list and event header; they all read the space list.
      void queryClient.invalidateQueries({ queryKey: queryKeys.spaces });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      setDone(true);
    },
  });
  const original = valuesOf(saved);
  const changed = (Object.keys(values) as (keyof SpaceProfileValues)[]).some(
    (key) => values[key].trim() !== original[key],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profileReady(values) || !changed || save.isPending) return;
    if (!phoneValid(values)) {
      setCheckPhone(true);
      return;
    }
    save.mutate();
  }

  return (
    <form className="space-profile__form" onSubmit={submit}>
      <SpaceProfileFields
        idPrefix="space-profile"
        classPrefix="space-profile"
        values={values}
        disabled={save.isPending}
        checkPhone={checkPhone}
        phoneRejected={isPhoneRejected(save.error)}
        onChange={(next) => {
          setDone(false);
          save.reset();
          setValues(next);
        }}
      />
      <div className="space-profile__actions">
        {save.isError && !isPhoneRejected(save.error) ? (
          <p className="space-profile__note space-profile__note--error" role="alert">
            {sentenceLines("저장하지 못했어요. 다시 시도해 주세요.")}
          </p>
        ) : done ? (
          <p className="space-profile__note" role="status">
            저장했어요.
          </p>
        ) : null}
        <Button type="submit" variant="primary" size={40} loading={save.isPending} disabled={!profileReady(values) || !changed}>
          저장
        </Button>
      </div>
    </form>
  );
}

function SpaceLeaveCard({ spaceId, spaceName }: { spaceId: string; spaceName: string }) {
  const navigate = useNavigate();
  return (
    <section className="space-settings__leave">
      <h2 className="space-settings__title">조직에서 나가기</h2>
      <p className="space-settings__body">
        {sentenceLines(
          `${spaceName}에서 나가면 이 조직의 행사 목록은 더 이상 보이지 않아요. 남길 행사는 다음 화면에서 고를 수 있어요.`,
        )}
      </p>
      <Button type="button" variant="danger-outline" size={40} onClick={() => navigate(`/spaces/${spaceId}/leave`)}>
        조직에서 나가기
      </Button>
    </section>
  );
}
