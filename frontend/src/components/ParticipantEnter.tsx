import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { isApiError } from "../api/errors";
import { getParticipantMe, signInParticipant, type ParticipantMe } from "../api/participant";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { ParticipantFrame } from "./ParticipantFrame";
import { ParticipantShell } from "./participant/ParticipantShell";
import { PeopleChooser } from "./participant/PeopleChooser";
import { forgetPushOnThisPhone } from "../pwa/participantPush";
import { clearOfflineSnapshot, restoreOfflineSnapshot } from "./participant/offlineSnapshot";
import { BirthDateField } from "./apply/BirthDateField";
import { birthDateProblem, lockWait } from "./apply/signInRules";
import { KakaoButton } from "./KakaoButton";
import { RetryButton } from "./RetryButton";
import type { LeaveKind } from "./participant/leaveKind";
import { sentenceLines } from "./sentenceLines";

/**
 * The event's one participant address (DEC-078 §8). Without a session the person signs in with
 * Kakao, or with name, phone and birth date under "카카오 없이 들어가기" (DEC-121 §3); right after
 * applying they are already in. Inside, the participant home (#425) has five tabs with their own
 * addresses under `/participate/{eventId}/…`.
 */
export function ParticipantEnter() {
  const { eventId = "" } = useParams();
  const [left, setLeft] = useState<LeaveKind>("lost");
  // After logout or a lost session the sign-in screen stays until the person signs in again, even if
  // `/participant/me` would still answer: a card's 401 must not loop back into the home.
  const [out, setOut] = useState(false);
  const queryClient = useQueryClient();
  const me = useQuery<ParticipantMe & { restoredAt?: number }>({
    queryKey: queryKeys.participantMe(eventId),
    // B6 (#549): when the server cannot be reached, the last saved screen of this phone opens instead.
    queryFn: async ({ signal }) => {
      try {
        return await getParticipantMe(signal);
      } catch (error) {
        const restored = unreachable(error) ? restoreOfflineSnapshot(queryClient, eventId) : null;
        if (!restored) throw error;
        return { ...restored.me, restoredAt: restored.savedAt };
      }
    },
    retry: false,
    // The home poll notices a lost session (401); focus does not need to ask again.
    refetchOnWindowFocus: false,
  });
  // Logout or a lost session: no participant read of this person stays in the cache.
  const leave = useCallback(
    (kind: LeaveKind) => {
      const meKey = JSON.stringify(queryKeys.participantMe(eventId));
      queryClient.removeQueries({
        queryKey: queryKeys.participantAll,
        predicate: (query) => JSON.stringify(query.queryKey) !== meKey,
      });
      clearOfflineSnapshot();
      // D7: the last person's push stops on this phone (logout, or the session ended).
      forgetPushOnThisPhone();
      setLeft(kind);
      setOut(true);
    },
    [eventId, queryClient],
  );

  // DEC-130: `?choose=1` after a Kakao return with several people, or "다른 사람으로 보기".
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const choosing = search.get("choose") === "1";
  const chosen = useCallback(
    (switched: boolean) => {
      if (switched) {
        // Same guardian, another person: none of the last person's reads or saved screen stay.
        clearOfflineSnapshot();
        const meKey = JSON.stringify(queryKeys.participantMe(eventId));
        queryClient.removeQueries({
          queryKey: queryKeys.participantAll,
          predicate: (query) => JSON.stringify(query.queryKey) !== meKey,
        });
        void queryClient.resetQueries({ queryKey: queryKeys.participantMe(eventId) });
      }
      void navigate(`/participate/${eventId}`, { replace: true });
    },
    [eventId, navigate, queryClient],
  );

  const signedIn = () => {
    // Another person may be signing in on this phone: the last saved screen and push are not theirs.
    clearOfflineSnapshot();
    forgetPushOnThisPhone();
    setLeft("lost");
    setOut(false);
    void queryClient.resetQueries({ queryKey: queryKeys.participantMe(eventId) });
  };

  if (out) return <SignIn eventId={eventId} left={left} onSignedIn={signedIn} />;
  if (me.isPending) {
    return (
      <ParticipantFrame title="들어가는 중이에요">
        <p className="participant-gate__body">불러오는 중이에요.</p>
      </ParticipantFrame>
    );
  }
  if (me.isError) {
    if (isApiError(me.error, "AUTHENTICATION_REQUIRED")) {
      return (
        <SignIn eventId={eventId} left={left} onSignedIn={signedIn} />
      );
    }
    return (
      <ParticipantFrame title="불러오지 못했어요">
        <RetryButton onClick={() => reloadQuery(me)}>
          다시 시도
        </RetryButton>
      </ParticipantFrame>
    );
  }
  // The session cookie may belong to another event (one phone, two events, #1025): this address shows
  // this event's sign-in, and nothing of the other event is opened or saved under this event's key.
  if (me.data.eventId !== eventId) {
    return <SignIn eventId={eventId} left={left} onSignedIn={signedIn} />;
  }
  if (choosing && me.data.restoredAt === undefined) {
    return <PeopleChooser eventId={eventId} currentId={me.data.participantId} onChosen={chosen} />;
  }
  return <ParticipantShell eventId={eventId} me={me.data} restoredAt={me.data.restoredAt ?? null} onLeave={leave} />;
}

function SignIn({ eventId, left, onSignedIn }: { eventId: string; left: LeaveKind; onSignedIn: () => void }) {
  // Back from Kakao without a session (DEC-121 §6): `?kakao=not_found|cancelled|failed|unavailable`.
  const [search] = useSearchParams();
  const kakao = search.get("kakao");
  const [withoutKakao, setWithoutKakao] = useState(kakao === "unavailable");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [missing, setMissing] = useState(false);
  const signIn = useMutation({
    mutationFn: () => signInParticipant(eventId, { name: name.trim(), phone: phone.trim(), birthDate }),
    onSuccess: onSignedIn,
  });
  const birthError = birthDateProblem(birthDate);
  const ready = name.trim().length > 0 && phone.replace(/\D/g, "").length >= 4 && !birthError;
  const notice = kakaoNotice(kakao);

  return (
    <ParticipantFrame title={left === "withdrawn" ? "신청을 취소했어요" : left === "logout" ? "나갔어요" : "들어가기"}>
      {left === "withdrawn" ? <p className="participant-gate__body">다시 오게 되면 신청서를 다시 내 주세요.</p> : null}
      {notice ? (
        <p className="participant-gate__error" role="alert">
          {sentenceLines(notice)}
        </p>
      ) : null}
      <KakaoButton eventId={eventId} label="카카오로 들어가기" mockTarget={`/participate/${eventId}?kakao=not_found`} />
      {withoutKakao ? (
        <form
          className="participant-gate__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (signIn.isPending) return;
            if (!ready) {
              setMissing(true);
              return;
            }
            signIn.mutate();
          }}
        >
          <div className="participant-gate__field">
            <label className="participant-gate__label" htmlFor="enter-name">
              이름
            </label>
            <input
              id="enter-name"
              className="participant-gate__input"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="participant-gate__field">
            <label className="participant-gate__label" htmlFor="enter-phone">
              전화번호
            </label>
            <input
              id="enter-phone"
              className="participant-gate__input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <BirthDateField
            id="enter-birth-date"
            value={birthDate}
            required={false}
            error={missing && birthDate.length > 0 ? birthError : null}
            onChange={setBirthDate}
          />
          {missing && !ready ? <p className="participant-gate__error">이름, 전화번호, 생년월일을 모두 넣어 주세요.</p> : null}
          {signIn.isError ? (
            <p className="participant-gate__error" role="alert">
              {sentenceLines(signInFailure(signIn.error))}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size={40} block loading={signIn.isPending}>
            들어가기
          </Button>
        </form>
      ) : (
        <button type="button" className="participant-gate__quiet" onClick={() => setWithoutKakao(true)}>
          카카오 없이 들어가기
        </button>
      )}
    </ParticipantFrame>
  );
}

/** One line for the way back from Kakao; nothing when the person simply opened the address. */
function kakaoNotice(kakao: string | null): string | null {
  if (kakao === "not_found") return "이 카카오 계정으로 낸 신청이 없어요.";
  if (kakao === "failed") return "카카오 로그인을 마치지 못했어요. 다시 해 주세요.";
  if (kakao === "unavailable") return "지금은 카카오로 들어갈 수 없어요. 카카오 없이 들어가 주세요.";
  return null;
}

/** No answer, or the server behind the tunnel is down (Cloudflare 5xx): show the saved screen. */
function unreachable(error: unknown): boolean {
  return isApiError(error) && (error.status === 0 || error.status >= 500);
}

function signInFailure(error: unknown): string {
  if (isApiError(error, "PARTICIPANT_LOGIN_FAILED"))
    return "이름, 전화번호, 생년월일을 다시 확인해 주세요. 신청을 취소했다면 운영진에게 물어봐 주세요.";
  if (isApiError(error, "PARTICIPANT_LOGIN_LOCKED")) {
    return `여러 번 틀려서 잠겼어요. ${lockWait(error.extensions.retryAfterSeconds)} 뒤에 다시 해 주세요.`;
  }
  if (isApiError(error, "VALIDATION_FAILED")) return "생년월일을 다시 확인해 주세요.";
  if (isApiError(error, "EVENT_ENDED")) return "행사가 끝나 더 들어올 수 없어요.";
  if (isApiError(error, "RATE_LIMITED")) return "시도가 너무 많아요. 잠시 후 다시 시도해 주세요.";
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return "행사를 찾을 수 없어요. 주소를 다시 확인해 주세요.";
  return "들어가지 못했어요. 잠시 후 다시 시도해 주세요.";
}
