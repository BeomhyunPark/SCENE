import { useState } from "react";
import { Button } from "./Button";
import { PublicFlowDialog } from "./PublicFlowDialog";
import { sentenceLines } from "./sentenceLines";
import { TermsAgreeCheck } from "./TermsAgreeCheck";

type PublicCreateAuthorityDialogProps = {
  organizationName: string;
  onClose: () => void;
  onConfirm: () => void;
  pending?: boolean;
  /** A sentence to show when creating failed; the operator can try again. */
  error?: string | null;
};

/**
 * The creator also agrees to the 이용약관, which include entrusting participant data (V82).
 * SCENE does not review a new organization (DEC-036); the creator says they may create it, and that
 * answer creates it (DEC-097).
 */
export function PublicCreateAuthorityDialog({
  organizationName,
  onClose,
  onConfirm,
  pending = false,
  error = null,
}: PublicCreateAuthorityDialogProps) {
  const [agreed, setAgreed] = useState(false);
  return (
    <PublicFlowDialog
      eyebrow={organizationName}
      title="조직을 만들 권한이 있나요?"
      wide
      onClose={pending ? () => undefined : onClose}
      footer={
        <>
          <Button type="button" variant="secondary" size={40} onClick={onClose} disabled={pending}>
            등록 화면으로
          </Button>
          <Button
            type="button"
            variant="primary"
            size={40}
            onClick={onConfirm}
            loading={pending}
            disabled={!agreed}
          >
            권한이 있어요, 만들기
          </Button>
        </>
      }
    >
      <p className="public-flow__copy">
        {"조직을 대표하거나, 조직을 만들어 운영할 권한을 위임받은 분만 만들어 주세요.\nSCENE은 따로 심사하지 않아요."}
      </p>
      <TermsAgreeCheck checked={agreed} onChange={setAgreed} />
      {error ? (
        <p className="public-flow__copy public-flow__copy--error" role="alert">
          {sentenceLines(error)}
        </p>
      ) : null}
    </PublicFlowDialog>
  );
}
