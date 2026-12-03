import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getSpaceProfile, replaceSpaceProfile, type SpaceProfile, type SpaceProfileValues } from "../api/spaces";
import { Button } from "./Button";
import { SpacePage } from "./SpacePage";
import { SpaceProfileFields } from "./SpaceProfileFields";
import { isPhoneRejected, phoneValid, profileReady, trimmedProfile } from "./spaceProfile";

/**
 * Organization settings. Members and invitations moved to the 멤버 page (/members, #376). The four
 * organization values are edited only here, by the OWNER (DEC-097).
 */
export function SpaceSettings() {
  return (
    <SpacePage title="설정">
      {(space) => (
        <>
          {space.role === "OWNER" ? <SpaceProfileCard spaceId={space.spaceId} /> : null}
          <SpaceLeaveCard {...space} />
        </>
      )}
    </SpacePage>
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
          <Button type="button" variant="secondary" size={40} onClick={() => reloadQuery(profile)}>
            다시 시도
          </Button>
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
        <Button type="submit" variant="primary" size={40} disabled={!profileReady(values) || !changed || save.isPending}>
          {save.isPending ? "저장하는 중…" : "저장"}
        </Button>
        {save.isError && !isPhoneRejected(save.error) ? (
          <p className="space-profile__note space-profile__note--error" role="alert">
            저장하지 못했어요. 다시 시도해 주세요.
          </p>
        ) : done ? (
          <p className="space-profile__note" role="status">
            저장했어요.
          </p>
        ) : null}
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
        {spaceName}에서 나가면 이 조직의 행사 목록은 더 이상 보이지 않아요. 남길 행사는 다음 화면에서 고를 수
        있어요.
      </p>
      <Button type="button" variant="danger" size={40} onClick={() => navigate(`/spaces/${spaceId}/leave`)}>
        조직에서 나가기
      </Button>
    </section>
  );
}
