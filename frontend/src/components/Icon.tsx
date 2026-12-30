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

export function CirclePlusIcon(props: IconProps) {
  return <Svg {...props} d="M10 2.5A7.5 7.5 0 1 0 10 17.5A7.5 7.5 0 1 0 10 2.5M10 7V13M7 10H13" />;
}

/**
 * 압정: 공지 고정. `filled`면 고정된 상태라 속을 채운다. 비어 있으면 아직 고정하지 않은 공지다.
 */
export function PinIcon({ size = 20, filled = false }: IconProps & { filled?: boolean }) {
  return (
    <svg className="scene-icon" width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M6.5 3H13.5M8 3V8L5 11.5H15L12 8V3M10 11.5V17.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {filled ? <path d="M8 3H12V8L15 11.5H5L8 8V3Z" fill="currentColor" /> : null}
    </svg>
  );
}

/**
 * 반짝이: 크레딧을 쓰는 AI 기능 표시. 앱 로고 심볼 모양 마스크를 씌운 칸이라 색은 CSS가 칠한다
 * (홀로그램 그라데이션, AiButton.css). 뜻은 버튼 이름의 "AI"가 전하므로 아이콘은 숨긴다.
 */
export function SparkleIcon({ size = 20 }: IconProps) {
  return <span className="scene-icon scene-sparkle" style={{ width: size, height: size }} aria-hidden="true" />;
}

/** 톱니바퀴: 행사 설정으로 가는 버튼. 왼쪽 메뉴 "행사 설정"의 gear.svg와 같은 모양을 버튼 글자색으로 그린다. */
export function SettingsIcon(props: IconProps) {
  return (
    <Svg
      {...props}
      d="M10 13.75C12.0711 13.75 13.75 12.0711 13.75 10C13.75 7.92893 12.0711 6.25 10 6.25C7.92893 6.25 6.25 7.92893 6.25 10C6.25 12.0711 7.92893 13.75 10 13.75ZM14.3485 5.08488C14.5487 5.2621 14.7379 5.4513 14.9151 5.65145L17.0496 5.95626C17.3958 6.55903 17.6627 7.20397 17.8437 7.87508L16.5504 9.59944C16.5504 9.59944 16.5666 10.1338 16.5504 10.4006L17.8442 12.1255C17.6628 12.7965 17.3955 13.4412 17.0489 14.0438L14.9151 14.3486C14.9151 14.3486 14.5488 14.7379 14.3486 14.9151L14.0438 17.0496C13.441 17.3958 12.7961 17.6627 12.125 17.8437L10.4008 16.5504C10.1339 16.5666 9.86633 16.5666 9.59949 16.5504L7.8746 17.8442C7.20361 17.6628 6.55885 17.3955 5.95632 17.0489L5.65157 14.9152C5.45142 14.738 5.26221 14.5488 5.08499 14.3486L2.95044 14.0438C2.60428 13.441 2.3374 12.7961 2.1564 12.125L3.44971 10.4006C3.44971 10.4006 3.43344 9.86631 3.44966 9.59949L2.15583 7.8746C2.33729 7.20361 2.60461 6.55885 2.95117 5.95632L5.08488 5.65157C5.2621 5.45142 5.4513 5.26221 5.65145 5.08499L5.95626 2.95043C6.55903 2.60428 7.20397 2.3374 7.87508 2.1564L9.59933 3.44967C9.86617 3.43345 10.1337 3.43344 10.4006 3.44966L12.1255 2.15583C12.7965 2.33729 13.4412 2.60461 14.0438 2.95117L14.3485 5.08488Z"
    />
  );
}

/**
 * Phosphor 선 아이콘(왼쪽 메뉴 아이콘과 같은 세트, 1.5 선)을 currentColor로 그린다. 참가현황 목록 보기(#842)의
 * 보기 탭·연락처 칸·정렬 머리에 쓰며, 모양은 Figma Venture Contacts List(Icon/List·Table·Phone·CaretDoubleVertical)와
 * SCENE DS(Icon/SortUp·SortDown·Info)에서 그대로 가져왔다.
 */
function Glyph({ size, box = 20, width = 1.5, paths }: { size: number; box?: number; width?: number; paths: string[] }) {
  return (
    <svg className="scene-icon" width={size} height={size} viewBox={`0 0 ${box} ${box}`} fill="none" aria-hidden="true" focusable="false">
      {paths.map((d) => (
        <path key={d} d={d} stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

export function ListIcon() {
  return (
    <Glyph
      size={20}
      paths={[
        "M16.25 8.75L3.75 8.75C3.40482 8.75 3.125 8.47018 3.125 8.125L3.125 5C3.125 4.65482 3.40482 4.375 3.75 4.375L16.25 4.375C16.5952 4.375 16.875 4.65482 16.875 5L16.875 8.125C16.875 8.47018 16.5952 8.75 16.25 8.75Z",
        "M16.25 15.625L3.75 15.625C3.40482 15.625 3.125 15.3452 3.125 15L3.125 11.875C3.125 11.5298 3.40482 11.25 3.75 11.25L16.25 11.25C16.5952 11.25 16.875 11.5298 16.875 11.875L16.875 15C16.875 15.3452 16.5952 15.625 16.25 15.625Z",
      ]}
    />
  );
}

export function TableIcon() {
  return (
    <Glyph
      size={20}
      paths={[
        "M2.5 4.375H17.5V15C17.5 15.1658 17.4341 15.3247 17.3169 15.4419C17.1997 15.5592 17.0407 15.625 16.875 15.625H3.125C2.95924 15.625 2.80027 15.5592 2.68306 15.4419C2.56585 15.3247 2.5 15.1658 2.5 15V4.375Z",
        "M2.5 8.125H17.5",
        "M2.5 11.875H17.5",
        "M6.875 8.125V15.625",
      ]}
    />
  );
}

export function PhoneIcon() {
  return (
    <Glyph
      size={20}
      paths={[
        "M7.22471 9.75121C7.87302 11.0766 8.94739 12.1461 10.2758 12.7884C10.3729 12.8344 10.4804 12.8544 10.5877 12.8463C10.6949 12.8382 10.7982 12.8023 10.8874 12.7421L12.8433 11.4379C12.9298 11.3802 13.0293 11.345 13.1328 11.3355C13.2364 11.326 13.3407 11.3424 13.4362 11.3834L17.0954 12.9516C17.2197 13.0044 17.3234 13.0962 17.3911 13.2131C17.4587 13.33 17.4865 13.4657 17.4702 13.5998C17.3546 14.5048 16.913 15.3366 16.2282 15.9395C15.5434 16.5424 14.6624 16.875 13.75 16.875C10.9321 16.875 8.22956 15.7556 6.23699 13.763C4.24442 11.7705 3.125 9.06794 3.125 6.25002C3.12505 5.33765 3.45765 4.45659 4.06053 3.77179C4.66341 3.087 5.49523 2.64544 6.40023 2.52978C6.53431 2.51356 6.67002 2.54134 6.78693 2.60895C6.90384 2.67657 6.99561 2.78034 7.04841 2.90464L8.61798 6.56698C8.65858 6.66171 8.67512 6.765 8.66614 6.86767C8.65715 6.97034 8.62291 7.0692 8.56647 7.15543L7.26676 9.14135C7.2076 9.23069 7.17263 9.33384 7.16526 9.44073C7.15789 9.54762 7.17837 9.6546 7.22471 9.75121Z",
      ]}
    />
  );
}

/** 정렬하지 않은 머리 칸의 ↕ (12px). */
export function SortableIcon() {
  return <Glyph size={12} box={12} paths={["M8.25 3.75L6 1.5L3.75 3.75", "M8.25 8.25L6 10.5L3.75 8.25"]} />;
}

/** 정렬한 머리 칸의 방향 (16px, SCENE DS Table / Header Cell). */
export function SortDirectionIcon({ dir }: { dir: "asc" | "desc" }) {
  return <Glyph size={16} width={1.75} paths={[dir === "asc" ? "M6 12L10 8L14 12" : "M6 8L10 12L14 8"]} />;
}

/**
 * ↺ 되살리기 (#888). 프로젝트 Figma 라이브러리에 되돌리기 아이콘이 없어 Lucide rotate-ccw(24 격자)를 쓴다. 16px에서
 * 선이 약 1.4px로 정렬 방향 아이콘(SortDirectionIcon)과 같은 굵기가 되게 2.1로 그린다.
 */
export function RestoreIcon() {
  return <Glyph size={16} box={24} width={2.1} paths={["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5"]} />;
}

/** ×: 패널·서랍을 닫는 버튼. */
export function CloseIcon(props: IconProps) {
  return <Svg {...props} d="M5 5L15 15M15 5L5 15" />;
}

/*
 * 기능을 그림으로 보여 주는 버튼 아이콘 (#890). 같은 모양 버튼이 줄지어 있으면 무엇을 하는지 글자를 다 읽어야 해서,
 * 툴바·머리의 도구 버튼은 글자 앞에 이 아이콘을 단다. 20×20 격자, 1.8 선, currentColor.
 */

/** 신청서(접힌 귀퉁이 문서): 신청서 설정으로 가는 버튼. */
export function FormIcon(props: IconProps) {
  return <Svg {...props} d="M11.5 2.75H5.75C5.2 2.75 4.75 3.2 4.75 3.75V16.25C4.75 16.8 5.2 17.25 5.75 17.25H14.25C14.8 17.25 15.25 16.8 15.25 16.25V6.5L11.5 2.75ZM11.5 2.75V6.5H15.25M7.75 10.25H12.25M7.75 13.5H12.25" />;
}

/** QR: 신청 주소·QR 창을 여는 버튼. */
export function QrIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 3.5H8V8H3.5ZM12 3.5H16.5V8H12ZM3.5 12H8V16.5H3.5ZM12 12H13.5M16.5 12V13.5M12 15V16.5H13.5M16.5 15.5V16.5H15.5M14.25 13.75V14.25" />;
}

/** 아래 화살표와 바닥: 파일로 내려받기. */
export function DownloadIcon(props: IconProps) {
  return <Svg {...props} d="M10 3.25V12.25M6.5 8.75L10 12.25L13.5 8.75M3.75 16.25H16.25" />;
}

/** 프린터: 인쇄. */
export function PrintIcon(props: IconProps) {
  return <Svg {...props} d="M5.75 7.5V3.25H14.25V7.5M5.75 14.25H4C3.45 14.25 3 13.8 3 13.25V8.5C3 7.95 3.45 7.5 4 7.5H16C16.55 7.5 17 7.95 17 8.5V13.25C17 13.8 16.55 14.25 16 14.25H14.25M5.75 11.75H14.25V16.75H5.75Z" />;
}

/** 별: 조장을 정하는 버튼. */
export function LeaderIcon(props: IconProps) {
  return <Svg {...props} d="M10 2.75L12.2 7.4L17.25 8.05L13.55 11.55L14.5 16.6L10 14.1L5.5 16.6L6.45 11.55L2.75 8.05L7.8 7.4Z" />;
}

/** 엇갈린 화살표: 남은 사람을 알아서 나눠 넣는 자동 배정. */
export function ShuffleIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 6H6C8.5 6 9.4 8.2 10 10C10.6 11.8 11.5 14 14 14H16.5M14 11.5L16.5 14L14 16.5M3.5 14H6C6.9 14 7.6 13.6 8.1 13M11.9 7C12.4 6.4 13.1 6 14 6H16.5M14 3.5L16.5 6L14 8.5" />;
}

/** 줄 간격 넉넉하게: 줄 셋. */
export function RowsComfortableIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 4.5H16.5M3.5 10H16.5M3.5 15.5H16.5" />;
}

/** 줄 간격 촘촘하게: 줄 다섯. */
export function RowsCompactIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 4H16.5M3.5 7H16.5M3.5 10H16.5M3.5 13H16.5M3.5 16H16.5" />;
}

/** 바깥 두 모서리 화살표: 조 카드를 크게 보기. */
export function ExpandIcon(props: IconProps) {
  return <Svg {...props} d="M11.75 3.75H16.25V8.25M16.25 3.75L11 9M8.25 16.25H3.75V11.75M3.75 16.25L9 11" />;
}

/*
 * 명찰 편집기 요소 타일 (2026-12-10). 같은 20×20 격자, 1.8 선. 뜻은 타일 이름이 전한다.
 */

/** T: 텍스트. */
export function TextIcon(props: IconProps) {
  return <Svg {...props} d="M4.5 4.75H15.5M10 4.75V16.25M7.75 16.25H12.25" />;
}

/** 사람: 참가자 정보(이름·조·역할 등). */
export function PersonIcon(props: IconProps) {
  return <Svg {...props} d="M10 9.75C11.6569 9.75 13 8.40685 13 6.75C13 5.09315 11.6569 3.75 10 3.75C8.34315 3.75 7 5.09315 7 6.75C7 8.40685 8.34315 9.75 10 9.75ZM4.5 16.5C5.1 13.6 7.3 12 10 12C12.7 12 14.9 13.6 15.5 16.5" />;
}

/** 빗금 친 틀: 카드 전체를 덮는 배경. */
export function BackgroundIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 3.5H16.5V16.5H3.5ZM3.5 8.5L8.5 3.5M3.5 13.5L13.5 3.5M6.5 16.5L16.5 6.5M11.5 16.5L16.5 11.5" />;
}

/** 산과 해: 이미지(로고 등). */
export function ImageIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 4.5H16.5V15.5H3.5ZM3.5 13L7.5 9L11 12.5L13 10.5L16.5 14M13 7.25V7.26" />;
}

/** 사선: 선. */
export function LineIcon(props: IconProps) {
  return <Svg {...props} d="M4.5 15.5L15.5 4.5" />;
}

/** 네모: 사각형. */
export function RectIcon(props: IconProps) {
  return <Svg {...props} d="M4 5.5H16V14.5H4Z" />;
}

/** 칸 나뉜 달력: 시간표. */
export function TimetableIcon(props: IconProps) {
  return <Svg {...props} d="M3.5 4.5H16.5V16.25H3.5ZM3.5 8.25H16.5M7 2.75V5.75M13 2.75V5.75M7.75 8.25V16.25M12.25 8.25V16.25M3.5 12.25H16.5" />;
}

/** 자물쇠: 크기를 바꿀 때 비율 고정. `open`이면 풀린 자물쇠. */
export function ClockIcon(props: IconProps) {
  return <Svg {...props} d="M10 3a7 7 0 1 0 0 14a7 7 0 0 0 0-14M10 6.2V10l2.6 1.8" />;
}

export function LockIcon({ open = false, ...props }: IconProps & { open?: boolean }) {
  return <Svg {...props} d={open ? "M5 9.25H15V16.75H5ZM7.25 9.25V6.5C7.25 4.98 8.48 3.75 10 3.75C11.2 3.75 12.2 4.5 12.6 5.6" : "M5 9.25H15V16.75H5ZM7.25 9.25V6.5C7.25 4.98 8.48 3.75 10 3.75C11.52 3.75 12.75 4.98 12.75 6.5V9.25"} />;
}

/**
 * 별: 업무의 중요 표시(#1138). `filled`면 별표를 단 업무라 속을 채운다. 비어 있으면 아직 달지 않은 업무다.
 */
export function StarIcon({ size = 20, filled = false }: IconProps & { filled?: boolean }) {
  return (
    <svg className="scene-icon" width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M10 2.8L12.2 7.3L17.1 8L13.55 11.45L14.4 16.35L10 14.05L5.6 16.35L6.45 11.45L2.9 8L7.8 7.3L10 2.8Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 비행기(위에서 본 모양): 차량 배정판의 항공편 (DEC-134). 같은 20×20 격자, 1.8 선. */
export function AirplaneIcon(props: IconProps) {
  return <Svg {...props} d="M10 2.75C10.65 2.75 11.1 3.45 11.1 4.35V8.05L16.75 11.3V12.95L11.1 11.15V14.6L13 16V17.25L10 16.4L7 17.25V16L8.9 14.6V11.15L3.25 12.95V11.3L8.9 8.05V4.35C8.9 3.45 9.35 2.75 10 2.75Z" />;
}

/** 지도 핀: 비상 연락 줄의 주소를 지도에서 여는 버튼 (DEC-160). 같은 20×20 격자, 1.8 선. */
export function MapPinIcon(props: IconProps) {
  return <Svg {...props} d="M10 17.5C10 17.5 15.5 12.9 15.5 8.25C15.5 5.2 13.05 2.75 10 2.75C6.95 2.75 4.5 5.2 4.5 8.25C4.5 12.9 10 17.5 10 17.5ZM10 10.25C11.1 10.25 12 9.35 12 8.25C12 7.15 11.1 6.25 10 6.25C8.9 6.25 8 7.15 8 8.25C8 9.35 8.9 10.25 10 10.25Z" />;
}

export function UndoIcon(props: IconProps) {
  return <Svg {...props} d="M7 4L3.5 7.5L7 11M3.5 7.5H12A4.5 4.5 0 0 1 12 16.5H8" />;
}

export function RedoIcon(props: IconProps) {
  return <Svg {...props} d="M13 4L16.5 7.5L13 11M16.5 7.5H8A4.5 4.5 0 0 0 8 16.5H12" />;
}

export function AlignLeftIcon(props: IconProps) {
  return <Svg {...props} d="M3 5H17M3 10H11M3 15H14" />;
}

export function AlignCenterIcon(props: IconProps) {
  return <Svg {...props} d="M3 5H17M6 10H14M4.5 15H15.5" />;
}

export function AlignRightIcon(props: IconProps) {
  return <Svg {...props} d="M3 5H17M9 10H17M6 15H17" />;
}

/** A T with a cross beside it: the text stays, its format goes. */
export function ClearFormatIcon(props: IconProps) {
  return <Svg {...props} d="M3 4H13M8 4V16M12.5 12L17 16.5M17 12L12.5 16.5" />;
}
