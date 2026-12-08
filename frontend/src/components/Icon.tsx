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

/** 톱니바퀴: 행사 설정으로 가는 버튼. 왼쪽 메뉴 "설정"의 gear.svg와 같은 모양을 버튼 글자색으로 그린다. */
export function SettingsIcon(props: IconProps) {
  return (
    <Svg
      {...props}
      d="M10 13.75C12.0711 13.75 13.75 12.0711 13.75 10C13.75 7.92893 12.0711 6.25 10 6.25C7.92893 6.25 6.25 7.92893 6.25 10C6.25 12.0711 7.92893 13.75 10 13.75ZM14.3485 5.08488C14.5487 5.2621 14.7379 5.4513 14.9151 5.65145L17.0496 5.95626C17.3958 6.55903 17.6627 7.20397 17.8437 7.87508L16.5504 9.59944C16.5504 9.59944 16.5666 10.1338 16.5504 10.4006L17.8442 12.1255C17.6628 12.7965 17.3955 13.4412 17.0489 14.0438L14.9151 14.3486C14.9151 14.3486 14.5488 14.7379 14.3486 14.9151L14.0438 17.0496C13.441 17.3958 12.7961 17.6627 12.125 17.8437L10.4008 16.5504C10.1339 16.5666 9.86633 16.5666 9.59949 16.5504L7.8746 17.8442C7.20361 17.6628 6.55885 17.3955 5.95632 17.0489L5.65157 14.9152C5.45142 14.738 5.26221 14.5488 5.08499 14.3486L2.95044 14.0438C2.60428 13.441 2.3374 12.7961 2.1564 12.125L3.44971 10.4006C3.44971 10.4006 3.43344 9.86631 3.44966 9.59949L2.15583 7.8746C2.33729 7.20361 2.60461 6.55885 2.95117 5.95632L5.08488 5.65157C5.2621 5.45142 5.4513 5.26221 5.65145 5.08499L5.95626 2.95043C6.55903 2.60428 7.20397 2.3374 7.87508 2.1564L9.59933 3.44967C9.86617 3.43345 10.1337 3.43344 10.4006 3.44966L12.1255 2.15583C12.7965 2.33729 13.4412 2.60461 14.0438 2.95117L14.3485 5.08488Z"
    />
  );
}
