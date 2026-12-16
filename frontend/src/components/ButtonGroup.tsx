import { Children, Fragment, isValidElement, type ReactNode } from "react";
import "./ButtonGroup.css";

/**
 * 도구 묶음 (#913, A-3): 같은 무게의 도구 버튼(Secondary 40, 구역 머리줄은 32)을 한 덩어리로 이어 붙인다.
 * 참가 현황 툴바(신청서 설정·주소·QR·엑셀로 내려받기)와 조 편성·숙소의 구역 머리줄(조장 정하기|조 추가, 자동 배정|방 추가, #957)에서 쓴다. 그 밖의 화면에는 넣지 않는다
 * (docs/design/button-icons.md "한 툴바에서 테두리 버튼은 주 동작 하나만"의 예외).
 *
 * 자식 하나하나를 칸으로 감싸 처음·끝 칸의 모서리만 둥글게 한다. 권한에 따라 도구가 1~3개로 바뀌어도
 * 모양이 그대로 맞고, 버튼 곁에 붙는 대화 상자·오류 문구가 있어도 칸 순서가 흔들리지 않는다.
 */
export function ButtonGroup({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const items = flatten(children, "");
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label={label} className={["scene-button-group", className].filter(Boolean).join(" ")}>
      {items.map(({ key, node }) => (
        <div key={key} className="scene-button-group__item">
          {node}
        </div>
      ))}
    </div>
  );
}

/**
 * Fragment 안의 자식까지 한 줄로 편다. 키는 Fragment 키를 앞에 붙여 만든다: Children.toArray는 Fragment마다
 * ".0", ".1"부터 다시 세서, 그대로 쓰면 바깥 자식과 키가 겹친다.
 */
function flatten(children: ReactNode, prefix: string): { key: string; node: ReactNode }[] {
  const out: { key: string; node: ReactNode }[] = [];
  Children.toArray(children).forEach((child, index) => {
    const key = `${prefix}${isValidElement(child) && child.key !== null ? child.key : index}`;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      out.push(...flatten(child.props.children, `${key}/`));
    } else {
      out.push({ key, node: child });
    }
  });
  return out;
}
