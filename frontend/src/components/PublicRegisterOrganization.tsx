import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "react-router";
import pattern from "../assets/p01-04-hex-pattern.png";
import { moveToSpace } from "../api/currentSpace";
import { isApiError } from "../api/errors";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { createSpace, listMySpaces, mayRegisterSpace } from "../api/spaces";
import { prototypeScreensEnabled } from "../prototypeScreens";
import { PublicHeader } from "./PublicHeader";
import { Button } from "./Button";
import { RetryButton } from "./RetryButton";
import { PublicCreateAuthorityDialog } from "./PublicCreateAuthorityDialog";
import { PublicJoinRequestDialog } from "./PublicJoinRequestDialog";
import { SpaceProfileFields } from "./SpaceProfileFields";
import { emptyProfile, isPhoneRejected, phoneValid, profileReady, trimmedProfile } from "./spaceProfile";
import "./PublicRegisterOrganization.css";

/** Development-only sample of the duplicate hint; there is no real organization search yet (#356). */
const sample = {
  name: "사랑교회",
  detail: "서울 서초구 · 김성민 목사",
};

function showsSample(name: string) {
  const needle = name.trim().toLocaleLowerCase();
  if (needle === "") {
    return true;
  }
  const target = sample.name.toLocaleLowerCase();
  return target.includes(needle) || needle.includes(target);
}

const NEXT = `/login?next=${encodeURIComponent("/register-organization")}`;

/**
 * DEC-097 (#584): someone signed in who owns no organization makes one and becomes its first OWNER,
 * then lands on its event screen. A signed-out visitor goes to login first; an account that already
 * owns an organization never sees the form (DEC-172).
 */
export function PublicRegisterOrganization() {
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const spaces = useQuery({ queryKey: queryKeys.spaces, queryFn: listMySpaces, enabled: me.isSuccess });

  if (isApiError(me.error) && me.error.status === 401) {
    return <Navigate to={NEXT} replace />;
  }
  if (spaces.data && !mayRegisterSpace(spaces.data.items)) {
    return <Navigate to="/events" replace />;
  }
  if (me.isError || spaces.isError) {
    return (
      <RegisterFrame>
        <p className="public-register__support" role="status">
          불러오지 못했어요.
        </p>
        <RetryButton
          className="public-register__retry"
          onClick={() => (me.isError ? reloadQuery(me) : reloadQuery(spaces))}
        >
          다시 시도
        </RetryButton>
      </RegisterFrame>
    );
  }
  if (!spaces.data) {
    return (
      <RegisterFrame>
        <p className="public-register__support" role="status" aria-busy="true">
          불러오는 중이에요.
        </p>
      </RegisterFrame>
    );
  }
  return <RegisterForm />;
}

function RegisterFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader login={false} />
      <main className="public-register">
        <div className="public-register__pattern" aria-hidden="true">
          <img className="public-register__hex public-register__hex--1" src={pattern} alt="" />
          <img className="public-register__hex public-register__hex--2" src={pattern} alt="" />
          <img className="public-register__hex public-register__hex--3" src={pattern} alt="" />
          <img className="public-register__hex public-register__hex--4" src={pattern} alt="" />
        </div>
        <div className="public-register__content">
          <h1 className="public-register__title">새 교회·단체 등록</h1>
          {children}
        </div>
      </main>
    </>
  );
}

function RegisterForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [values, setValues] = useState(emptyProfile);
  const [joinOpen, setJoinOpen] = useState(false);
  const [authorityOpen, setAuthorityOpen] = useState(false);
  const [checkPhone, setCheckPhone] = useState(false);
  const [phoneRejected, setPhoneRejected] = useState(false);
  const prototypes = prototypeScreensEnabled();
  const match = prototypes && showsSample(values.name);
  const ready = profileReady(values);
  const create = useMutation({
    mutationFn: () => createSpace(trimmedProfile(values)),
    onSuccess: async (created) => {
      // A member elsewhere lands on the new organization, not the one they were looking at.
      moveToSpace(queryClient, created.spaceId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.spaces });
      navigate("/events", { replace: true });
    },
    onError: (error) => {
      if (isPhoneRejected(error)) {
        setAuthorityOpen(false);
        setPhoneRejected(true);
      }
    },
  });

  function hold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) {
      return;
    }
    if (!phoneValid(values)) {
      setCheckPhone(true);
      return;
    }
    create.reset();
    setAuthorityOpen(true);
  }

  return (
    <RegisterFrame>
      <p className="public-register__support">조직을 만들면 이 계정이 대표 관리자가 돼요.</p>
      <form className="public-register__form" onSubmit={hold}>
        <SpaceProfileFields
          idPrefix="register"
          values={values}
          checkPhone={checkPhone}
          phoneRejected={phoneRejected}
          onChange={(next) => {
            if (next.contactPhone !== values.contactPhone) setPhoneRejected(false);
            setValues(next);
          }}
        />
        {match ? (
          <div className="public-register__match">
            <p className="public-register__hint">이미 등록된 교회일 수 있어요</p>
            <div className="public-register__match-row">
              <span className="public-register__match-name">{sample.name}</span>
              <span className="public-register__match-detail">{sample.detail}</span>
              <button className="public-register__ask scene-press scene-press--text" type="button" onClick={() => setJoinOpen(true)}>
                가입 요청
              </button>
            </div>
          </div>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          size={40}
          block
          className="public-register__submit"
          disabled={!ready}
        >
          교회·단체 만들기
        </Button>
      </form>
      {joinOpen ? (
        <PublicJoinRequestDialog organizationName={sample.name} onClose={() => setJoinOpen(false)} />
      ) : null}
      {authorityOpen ? (
        <PublicCreateAuthorityDialog
          organizationName={values.name.trim()}
          onClose={() => setAuthorityOpen(false)}
          onConfirm={() => create.mutate()}
          pending={create.isPending}
          error={createError(create.error)}
        />
      ) : null}
    </RegisterFrame>
  );
}

function createError(error: unknown): string | null {
  if (!error) return null;
  if (isApiError(error, "CONFLICT")) return "이미 대표 관리자인 조직이 있어 새로 만들 수 없어요.";
  if (isApiError(error, "EMAIL_NOT_VERIFIED")) return "Google에서 인증한 이메일로 다시 로그인해 주세요.";
  return "만들지 못했어요. 다시 시도해 주세요.";
}
