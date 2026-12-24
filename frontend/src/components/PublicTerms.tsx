import { Link } from "react-router";
import { TERMS_VERSION } from "../api/spaces";
import { PublicHeader } from "./PublicHeader";
import { PRIVACY_CONTACT } from "./privacyContact";
import "./PublicPrivacy.css";
import { sentenceLines } from "./sentenceLines";

/**
 * 이용약관 (V82). An organization's representative agrees to it when creating the organization, or
 * once on the next visit for one made before. §4 is the document of 개인정보 보호법 제26조제1항 for the
 * participant data a church entrusts to SCENE, and the consent of 제26조제6항 to pass it on to the
 * providers in the privacy policy. Opens without login, like /privacy.
 */

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "1. 서비스",
    items: [
      "SCENE은 교회·단체가 행사를 준비하고 운영하도록 돕는 서비스예요. 참가 신청, 명단, 조·방·차량 배정, 체크인, 공지, 준비 업무 같은 기능을 제공해요.",
      "이 약관은 SCENE을 쓰는 운영자와 교회·단체에 적용돼요.",
    ],
  },
  {
    title: "2. 계정과 조직",
    items: [
      "운영자는 Google 계정으로 로그인해요. 계정은 본인만 써야 해요.",
      "교회·단체는 그 조직을 대표하거나 운영 권한을 위임받은 사람만 만들 수 있고, 만든 사람이 대표 관리자가 돼요.",
      "대표 관리자는 함께 일할 운영진을 초대하고, 필요한 사람에게만 필요한 권한을 줘야 해요.",
    ],
  },
  {
    title: "3. 참가자 정보를 다룰 때 지킬 것",
    items: [
      "참가자 정보는 행사를 여는 교회·단체가 모으고 책임져요.",
      "신청서로 참가자의 동의를 받아요. 동의 문항에는 쓰는 목적, 모으는 항목, 보관 기간, 동의하지 않을 수 있다는 것과 그때 달라지는 점을 적어야 해요.",
      "행사 준비에 필요한 것만 묻고 그 목적에만 사용해요. 주민등록번호, 계좌 비밀번호처럼 행사에 필요 없는 정보는 묻지 않아요.",
      "알레르기·복용 약 같은 건강 정보는 다른 동의와 따로 동의를 받아요.",
      "만 14세 미만 아이의 정보는 보호자에게 동의를 받고, 보호자가 동의했는지 확인해요.",
      "내려받은 명단 파일과 출력물은 행사가 끝나면 지우거나 파쇄해요.",
      "참가자가 자기 정보를 보거나 고치거나 지워 달라고 하면 지체 없이 처리해요.",
    ],
  },
  {
    title: "4. 개인정보 처리 위탁",
    items: [
      "교회·단체는 참가 신청 정보의 처리(접수, 보관, 명단·배정·체크인, 공지, 삭제)를 SCENE에 맡겨요. 맡기는 기간은 교회·단체가 SCENE을 쓰는 동안이에요.",
      "SCENE은 맡은 일을 하는 데만 정보를 쓰고, 다른 목적으로 쓰거나 다른 곳에 주지 않아요.",
      '교회·단체는 SCENE이 개인정보처리방침의 "처리를 맡기는 곳"에 적힌 업체에 이 일의 일부를 다시 맡기는 데 동의해요. 업체가 바뀌면 처리방침에 먼저 적어요.',
      'SCENE은 처리방침의 "안전하게 지키는 방법"에 적은 조치를 하고, 정보를 볼 수 있는 사람을 맡은 일에 필요한 사람으로 한정해요.',
      "교회·단체는 맡긴 정보가 어떻게 처리되는지 SCENE에 묻거나 점검을 요청할 수 있고, SCENE은 이에 협조해요.",
      "맡은 정보가 새었거나 새었을 수 있다는 것을 알게 되면 SCENE은 24시간 안에 조직 대표 관리자에게 알리고, 피해를 줄이는 조치를 하며, 교회·단체가 정보주체에게 알리고 기관에 신고하는 일에 협조해요.",
      "위탁이 끝나거나 교회·단체가 삭제를 요청하면 SCENE은 맡은 정보를 지워요.",
      "SCENE이 이 약관이나 법을 어겨 손해가 생기면 SCENE이 배상해요.",
    ],
  },
  {
    title: "5. 하지 말아야 할 것",
    items: [
      "다른 사람의 정보를 동의 없이 모으거나 행사 목적 밖으로 쓰는 일",
      "다른 사람의 계정을 쓰거나, 서비스를 방해하거나, 허락 없이 데이터를 긁어 가는 일",
      "법을 어기는 행사나 내용에 SCENE을 쓰는 일",
      "이런 일이 확인되면 SCENE은 이용을 제한할 수 있고, 먼저 알리고 이유를 설명해요.",
    ],
  },
  {
    title: "6. 서비스 변경과 중단",
    items: [
      "SCENE은 기능을 바꾸거나 더할 수 있어요. 이용에 큰 영향을 주는 변경이나 중단은 미리 알려요.",
      "점검이나 장애로 잠시 쓸 수 없을 때는 빨리 고치고 화면이나 메일로 알려요.",
      "유료 기능을 시작하면 가격과 조건을 미리 알리고, 동의한 교회·단체에만 적용해요.",
    ],
  },
  {
    title: "7. 책임",
    items: [
      "SCENE은 고의나 과실로 생긴 손해를 책임져요. 천재지변 등 SCENE이 막을 수 없는 일로 생긴 손해는 책임지지 않아요.",
      "교회·단체와 운영진이 직접 입력하거나 내려받은 정보를 잘못 다뤄 생긴 문제는 그 교회·단체가 책임져요.",
    ],
  },
  {
    title: "8. 탈퇴와 조직 삭제",
    items: [
      '운영자는 계정 메뉴의 "계정 삭제"로 언제든 탈퇴할 수 있어요. 혼자 남은 조직은 그 조직의 행사와 참가자 정보까지 함께 지워져요.',
      "삭제한 정보는 개인정보처리방침의 보관 기간과 파기 방법을 따라요.",
    ],
  },
  {
    title: "9. 약관 변경과 문의",
    items: [
      "약관이 바뀌면 시행 7일 전부터 알리고, 교회·단체에 불리하게 바뀌면 30일 전부터 알린 뒤 다시 동의를 받아요.",
      `문의: ${PRIVACY_CONTACT}`,
    ],
  },
];

function effectiveDate(version: string): string {
  const [year, month, day] = version.split("-").map(Number);
  return `시행일: ${year}년 ${month}월 ${day}일`;
}

export function PublicTerms() {
  return (
    <>
      <PublicHeader />
      <main className="public-privacy">
        <article className="public-privacy__card" lang="ko">
          <h1 className="public-privacy__title">이용약관</h1>
          <p className="public-privacy__lead">
            개인정보를 어떻게 다루는지는{" "}
            <Link to="/privacy">개인정보처리방침</Link>에 적었어요.
          </p>
          {SECTIONS.map((section) => (
            <section className="public-privacy__section" key={section.title}>
              <h2 className="public-privacy__heading">{section.title}</h2>
              <ul className="public-privacy__list">
                {section.items.map((item) => (
                  <li key={item}>{sentenceLines(item)}</li>
                ))}
              </ul>
            </section>
          ))}
          <p className="public-privacy__updated">
            {effectiveDate(TERMS_VERSION)}
          </p>
        </article>
      </main>
    </>
  );
}
