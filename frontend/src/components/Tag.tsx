import "./Tag.css";

/** SCENE DS Tag (Figma 23:259, Small): 분류·메타 값 하나. 늘 중립색이다. */
export function Tag({ label, title }: { label: string; title?: string }) {
  return (
    <span className="scene-tag" title={title}>
      {label}
    </span>
  );
}
