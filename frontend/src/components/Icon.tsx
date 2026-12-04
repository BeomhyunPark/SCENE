/**
 * 버튼에 쓰는 작은 선 아이콘. 저장소의 다른 인라인 SVG(Select, OperatorMenuDrawer)처럼 20×20 격자,
 * currentColor 선으로 그려 버튼 글자색을 그대로 따른다. 뜻은 버튼의 aria-label이 전하므로 아이콘은 숨긴다.
 */
type IconProps = { size?: 16 | 20 };

function Svg({ size = 20, d }: IconProps & { d: string }) {
  return (
    <svg className="scene-icon" width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path d={d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return <Svg {...props} d="M12.5 5L7.5 10L12.5 15" />;
}

export function ChevronRightIcon(props: IconProps) {
  return <Svg {...props} d="M7.5 5L12.5 10L7.5 15" />;
}

export function ChevronUpIcon(props: IconProps) {
  return <Svg {...props} d="M5 12.5L10 7.5L15 12.5" />;
}

export function ChevronDownIcon(props: IconProps) {
  return <Svg {...props} d="M5 7.5L10 12.5L15 7.5" />;
}

export function PlusIcon(props: IconProps) {
  return <Svg {...props} d="M10 4.5V15.5M4.5 10H15.5" />;
}
