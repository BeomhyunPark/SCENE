import { sentenceLines } from "../components/sentenceLines";
import type { DesignDraft } from "./useDesignDraft";

export function SaveStatus({ draft: { state, dirty, reload } }: { draft: DesignDraft }) {
  if (state.kind === "conflict") {
    return (
      <span className="name-tags__status name-tags__status--error" role="alert">
        다른 운영자가 먼저 저장했어요.{" "}
        <button type="button" className="scene-press scene-press--text name-tags__link" onClick={() => void reload()}>
          다시 불러오기
        </button>
      </span>
    );
  }
  if (state.kind === "failed") {
    return (
      <span className="name-tags__status name-tags__status--error" role="alert">
        {sentenceLines(state.text)}
      </span>
    );
  }
  if (dirty) return <span className="name-tags__status">저장 안 됨</span>;
  if (state.kind === "saved") return <span className="name-tags__status" role="status">저장했어요</span>;
  return null;
}
