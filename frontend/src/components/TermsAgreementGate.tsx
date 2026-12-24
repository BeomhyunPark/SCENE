import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { queryKeys } from "../api/queryKeys";
import { agreeTerms } from "../api/spaces";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { Button } from "./Button";
import { PublicFlowDialog } from "./PublicFlowDialog";
import { TermsAgreeCheck } from "./TermsAgreeCheck";

/**
 * An organization made before the current 이용약관 (V82): its OWNER agrees once, on the next visit to any
 * operator screen. Other roles are not asked; the organization's agreement covers them.
 */
export function TermsAgreementGate() {
  const { space } = useCurrentSpace();
  if (!space || space.role !== "OWNER" || space.termsAgreed !== false) return null;
  return <TermsAgreementDialog spaceId={space.spaceId} spaceName={space.name} />;
}

function TermsAgreementDialog({ spaceId, spaceName }: { spaceId: string; spaceName: string }) {
  const queryClient = useQueryClient();
  const [agreed, setAgreed] = useState(false);
  const agree = useMutation({
    mutationFn: () => agreeTerms(spaceId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.spaces }),
  });
  return (
    <PublicFlowDialog
      eyebrow={spaceName}
      title="이용약관에 동의해 주세요"
      onClose={() => undefined}
      footer={
        <Button
          type="button"
          variant="primary"
          size={40}
          onClick={() => agree.mutate()}
          loading={agree.isPending}
          disabled={!agreed}
        >
          동의하기
        </Button>
      }
    >
      <TermsAgreeCheck checked={agreed} onChange={setAgreed} />
      {agree.isError ? (
        <p className="public-flow__copy public-flow__copy--error" role="alert">
          저장하지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
    </PublicFlowDialog>
  );
}
