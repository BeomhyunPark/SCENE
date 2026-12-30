import { useSearchParams } from "react-router";
import { PublicHeader } from "./PublicHeader";
import { PRIVACY_CONTACT } from "./privacyContact";
import "./PublicPrivacy.css";
import { sentenceLines } from "./sentenceLines";

/**
 * Public privacy policy (#455). Linked from the Google OAuth consent screen, so it must open without
 * login. Korean by default; `?lang=en` shows English so that link can be shared on its own.
 */

type Lang = "ko" | "en";

type Policy = {
  title: string;
  lead: string;
  updated: string;
  sections: { title: string; items: string[] }[];
};

const POLICY: Record<Lang, Policy> = {
  ko: {
    title: "개인정보처리방침",
    lead: "SCENE은 행사 운영에 꼭 필요한 정보만 받고, 그 목적에만 사용해요.",
    updated: "시행일: 2026년 12월 31일 (이전 판: 2026년 12월 26일)",
    sections: [
      {
        title: "1. 정보를 책임지는 곳",
        items: [
          "운영자 계정, 교회·단체 정보, 서비스 기록은 SCENE이 직접 처리하고 책임져요.",
          "참가 신청 정보는 행사를 여는 교회·단체가 모으고 책임져요. SCENE은 그 교회·단체의 부탁을 받아 신청 접수부터 삭제까지 처리해요.",
        ],
      },
      {
        title: "2. 처리하는 정보",
        items: [
          "운영자: Google 로그인으로 받는 이름, 이메일 주소, Google 계정 식별자, 앱에 보이는 이름, 마지막 접속 시각, 알림 설정, 로그인·로그인 실패·로그아웃 시각과 그때의 IP 주소·브라우저 정보, AI 기능을 쓴 기록(기능, 행사, 시각, 사용량), AI에게 묻기에서 나눈 대화",
          "교회·단체를 등록한 운영자: 교회·단체명, 지역, 대표 연락처, 대표자 또는 담당 목회자 성명",
          "운영진으로 초대받는 사람: 초대 메일을 받을 이메일 주소",
          "행사 참가자: 신청서에 적은 이름, 전화번호, 또래와 운영진이 신청서에 넣은 질문의 답. 보호자가 대신 신청하면 보호자의 이름과 연락처도 받아요.",
          "카카오로 신청한 참가자: 카카오 회원번호(카카오 계정을 가리키는 번호). 닉네임·이메일·전화번호 등 다른 카카오 정보는 받지 않아요.",
          "카카오 없이 신청한 참가자: 생년월일(다시 들어올 때 본인 확인용). 알아볼 수 없게 바꿔 저장하고 운영진도 볼 수 없어요.",
          "행사 운영 기록: 체크인·귀가 시각, 아이를 데려간 사람, 조·방·차량·항공편 배정, 회비 입금 확인, 회계 담당 운영자가 올린 영수증 사진과 금액·가게(영수증에 카드번호 일부나 이름이 찍혀 있을 수 있어요), 운영자가 공지에 넣은 사진, 행사 뒤 설문 답, 참가자가 앱에서 운영진에게 보낸 질문과 답, 운영자가 남긴 작업 기록, 운영자가 참가자 정보를 보거나 고치거나 명단·설문을 내려받거나 명찰을 출력한 기록(운영자 계정, 시각, IP 주소, 브라우저, 화면 경로, 다룬 참가자·신청, 내려받을 때 고른 용도)",
          "자동으로 생기는 정보: 로그인을 유지하는 쿠키, 알림 받기를 켠 기기의 알림 주소, 서버 오류 기록(어느 기능에서 났는지만 남기고 적은 내용은 남기지 않아요)",
        ],
      },
      {
        title: "3. 이용 목적",
        items: [
          "운영자 로그인과 본인 확인, 초대받은 조직·행사에 대한 권한 확인",
          "참가자가 신청한 행사에 다시 들어올 때의 본인 확인",
          "교회·단체 등록과 조직 정보 관리",
          "행사 신청 접수, 명단 관리, 조 편성, 체크인·귀가, 회비 확인, 지출 정산, 공지와 알림 전달, 참가자 질문에 답하기",
          "운영자가 누른 AI 기능 처리(공지 다듬기, 일정표·할 일 제안, 조 자동 편성 등)",
          "이용 현황을 보고 준비가 막힌 교회·단체를 돕고 서비스를 고치는 일",
          "서비스 오류 확인, 부정 이용 방지, 보안 사고 조사",
        ],
      },
      {
        title: "4. 건강 정보와 만 14세 미만 아이",
        items: [
          "운영진이 알레르기·복용 약처럼 건강에 관한 질문을 넣으면 그 답은 민감정보예요. 교회·단체는 다른 동의와 따로 동의를 받아야 하고, 답은 그 행사의 운영진에게만 보여요.",
          "만 14세 미만 아이의 정보는 보호자가 대신 신청하면서 동의해야 해요. 교회·단체는 보호자가 동의했는지 확인해요.",
        ],
      },
      {
        title: "5. 보관 기간과 파기",
        items: [
          '참가자 한 명의 정보는 행사 운영진이 신청자 화면의 "참가자 삭제"로, 행사 전체는 행사 설정의 "개인정보 삭제"로 바로 지워요. 인원·식수 같은 숫자만 누구인지 알 수 없게 남겨요.',
          "운영진이 지우지 않아도 행사 마지막 날부터 1년이 지나면 자동으로 지워요. 행사 담당자는 이 기간을 6개월·3개월·1개월로 줄일 수 있고, 지우기 7일 전에 알림을 받아요. 영수증 사진과 공지 사진도 이때 함께 지우고, 금액·가게 표는 행사와 함께 남아요.",
          "휴지통으로 옮긴 행사는 30일 뒤 모든 정보와 함께 지워요.",
          '운영자가 설정의 "계정 삭제"로 탈퇴하면 이름, Google 연결(이메일), 로그인 상태, 알림 설정, 받은 초대를 바로 지워요. 혼자 남은 조직은 그 조직의 행사와 참가자 정보까지 함께 지워요. 남은 기록에는 "삭제된 계정"으로만 보여요.',
          "운영자 로그인 기록과 개인정보를 보고 고치고 내려받은 기록은 사고 조사를 위해 2년, 운영자 작업 기록은 3년 동안 보관하고 지워요. 탈퇴해도 이 기간 안에는 지우지 않아요.",
          'AI에게 묻기에서 나눈 대화는 물은 운영자 본인에게만 보여요. 행사마다 최근 100개까지 보관하고, "새 대화"를 누르거나, 행사의 개인정보를 지우거나, 그 행사 운영진에서 빠지거나, 탈퇴하면 바로 지워요. 참가자 한 명을 삭제하면 그 사람이 나온 대화도 지워요.',
          "교회·단체 정보는 조직을 운영하는 동안 보관하고, 조직 대표 관리자가 고치거나 삭제를 요청할 수 있어요.",
          "서버 오류 기록은 90일 뒤 지워요.",
          "장애에 대비한 백업은 암호화해서 보관하고 30일 뒤 지워요. 그래서 지운 정보도 최대 30일 동안 암호화된 백업에 남아 있어요.",
          "법령에 따라 남겨야 하는 기록은 다른 정보와 나눠 보관하고 기간이 지나면 자동으로 지워요. 계약에 관한 기록(이용약관 동의 기록 포함)과 대금 결제·공급 기록은 5년, 불만·분쟁 처리 기록은 3년이에요(전자상거래 등에서의 소비자보호에 관한 법률 시행령 제6조). 지금은 유료 기능이 없어 실제로 남는 것은 이용약관 동의 기록뿐이에요.",
          "파기는 되살릴 수 없게 데이터베이스와 파일에서 영구 삭제하는 방법으로 해요. SCENE은 개인정보를 종이로 보관하지 않아요.",
        ],
      },
      {
        title: "6. 제3자 제공",
        items: [
          "수집한 정보를 광고나 마케팅을 위해 다른 곳에 제공하거나 판매하지 않아요.",
          "신청 정보는 그 행사를 운영하는 운영진에게만 보여요.",
          "법령에 따라 수사기관 등이 정해진 절차로 요청하면 그 범위 안에서만 제공해요.",
        ],
      },
      {
        title: "7. 처리를 맡기는 곳",
        items: [
          "Cloudflare: 접속 연결과 보안(HTTPS), 암호화된 백업 파일 보관",
          "Amazon Web Services(AWS): 서버와 데이터베이스 보관(서울).",
          "Anthropic: 운영자가 누른 AI 기능의 요청 처리",
          "OpenAI: 운영자가 누른 AI 디자인의 그림 그리기",
          "Google: 운영자 로그인(Google 계정 인증), 운영진 초대 메일 발송(Gmail)",
          "카카오: 참가자 로그인(카카오 계정 인증)",
          "브라우저 알림 서비스(Google·Apple·Mozilla 등): 알림 받기를 켠 기기로 알림 전달. 알림 내용은 암호화돼 있어 업체가 읽을 수 없어요.",
          "교회·단체는 SCENE에 조직을 만들 때 참가 신청 정보를 위 업체에 다시 맡겨 처리하는 데 동의해요.",
        ],
      },
      {
        title: "8. 국외 이전",
        items: [
          "아래 업체는 해외에 있어요. 서비스 제공 계약을 이행하는 데 필요해서 맡기고, 그 내용을 이 처리방침에 공개해요(개인정보 보호법 제28조의8제1항제3호).",
          "Anthropic, PBC(미국, privacy@anthropic.com): 9번에 기능별로 적은 정보. 운영자가 AI 기능을 누를 때마다 암호화된 연결(HTTPS)로 보내요. Anthropic은 요청을 처리하는 데만 사용하고 AI 학습에 사용하지 않으며, 받은 뒤 30일 안에 지워요(이용 정책 위반 조사 등 법적으로 필요한 경우는 예외).",
          "OpenAI OpCo, LLC(미국, privacy@openai.com): 그릴 장면을 영어로 쓴 설명과 앞서 그린 그림. 운영자가 AI 디자인을 누를 때 암호화된 연결(HTTPS)로 보내요. 그림을 그리는 데만 사용하고 AI 학습에 사용하지 않으며, 받은 뒤 30일 안에 지워요(법적으로 필요한 경우는 예외).",
          "Cloudflare, Inc.(미국과 Cloudflare 데이터센터가 있는 나라, privacyquestions@cloudflare.com): 서비스를 오가는 정보와 매일 만드는 암호화된 백업. 접속할 때마다 암호화된 연결로 오가고, 백업은 SCENE에서 암호화한 뒤 매일 보내요. 연결 처리에만 사용하고, 백업은 30일 뒤 지워요.",
          "Google LLC(미국, policies.google.com/privacy): 운영진 초대 메일의 받는 사람 이메일과 초대 내용. 초대할 때 Gmail로 보내요. 메일 발송에만 사용하고 Google의 보관 기간을 따라요.",
          "브라우저 알림 서비스(미국 등): 알림 주소와 암호화된 알림 내용. 알림을 보낼 때마다 보내고, 전달에만 사용해요.",
          "거부하는 방법: AI 기능을 누르지 않으면 Anthropic과 OpenAI로 보내지 않아요. 초대 메일 대신 초대 링크를 직접 전해도 되고, 알림 받기를 끄면 알림 서비스로 보내지 않아요. Cloudflare는 서비스 접속에 꼭 필요해서 거부하면 SCENE을 쓸 수 없어요.",
        ],
      },
      {
        title: "9. AI 기능에 보내는 정보와 보내지 않는 정보",
        items: [
          "AI 기능은 운영자가 직접 누를 때만 작동해요. 참가자 화면에는 AI 기능이 없어요.",
          '어느 기능도 참가자의 전화번호, 이메일, 생년월일, 카카오 회원번호는 보내지 않아요. 운영자가 쓴 글 속 전화번호와 이메일은 "[연락처1]"처럼 바꿔서 보내요.',
          '할 일 추천·체크리스트 추천: 행사 이름·종류·기간·장소·목적·대상·예산, 일정표, 신청 인원 수, 이미 있는 할 일, 같은 종류 지난 행사의 회고를 보내요. 날짜는 "2일간"처럼 바꾸고, 회고 속 사람 이름은 "[이름]"으로 바꿔요. 일정과 할 일에 적힌 사람 이름은 그대로 가요. 참가자 정보는 보내지 않아요.',
          "다음 할 일: 서버가 만든 정해진 문장과 숫자, 마감이 지났거나 가까운 할 일의 제목을 보내요. 할 일 제목 속 사람 이름은 그대로 가요. 행사 이름은 보내지 않아요.",
          "일정표 만들기·붙여넣기: 행사 이름, 날짜별 일차, 행사 개요, 이미 있는 일정과 할 일, 같은 종류 지난 행사의 회고, 운영자가 붙여 넣은 글과 올린 사진을 보내요. 사진 속 전화번호와 이메일은 보내기 전에 이 기기에서 검게 가리고, 운영자가 더 가릴 수 있어요. 글과 사진 속 사람 이름(예: 설교자)은 그대로 가요.",
          "쓰던 구글 폼 옮기기: 운영자가 붙여 넣은 신청서 글과 올린 캡처를 보내요. 캡처 속 전화번호와 이메일은 보내기 전에 이 기기에서 검게 가리고, 운영자가 더 가릴 수 있어요. 글과 캡처 속 사람 이름은 그대로 가요. 행사 이름과 참가자 정보는 보내지 않아요.",
          "기획서로 행사 만들기: 운영자가 올린 기획서의 쪽 그림이나 붙여 넣은 글을 보내요. PDF와 글 속 이름과 연락처는 보내기 전에 이 기기에서 찾아 \"이름1\", \"연락처1\"로 가려요. 찾지 못한 이름은 그대로 갈 수 있어서, 보내기 전에 운영자가 보고 더 가릴 수 있어요. 사진과 스캔한 쪽은 연락처만 자동으로 가려요.",
          "공지 다듬기: 행사 이름, 받는 사람, 운영자가 쓴 공지 제목과 본문을 보내요. 본문 속 사람 이름은 그대로 가요.",
          "회고 초안: 인원·체크인 같은 숫자, 일정이 바뀐 날짜와 시각, 공지 제목, 마감을 넘긴 할 일 제목, 설문 문항과 고른 답의 수, 예산과 분류별 지출 합계, 자주 묻는 질문을 보내요. 연락처는 가리고, 할 일 제목 등에 적힌 사람 이름은 그대로 가요. 참가자 명단, 신청 답, 설문에 직접 쓴 글, 참가자가 보낸 질문, 일정 제목·장소는 보내지 않아요.",
          "질문 답변 쓰기(2027년 1월 7일부터): 운영자가 누른 참가자 질문 하나와 행사 이름·날짜·장소, 참가자 모두에게 공개한 공지와 일정표, 자주 묻는 질문을 보내요. 질문한 사람의 이름은 보내지 않고, 질문 속에 있는 참가자 명단의 이름, 전화번호, 이메일, 계좌번호 같은 긴 번호는 가려요. 알레르기나 약처럼 건강에 관한 낱말이 있는 질문은 보내지 않아요. 다른 말로 돌려 쓴 내용은 걸러지지 않을 수 있어요. 공지에 적힌 사람 이름은 그대로 가요.",
          "명찰 만들기: 행사 이름, 교회·단체 이름, 명찰 크기, 운영자가 적은 주제·문구, 따라 만들 명찰 사진을 보내요. 명찰 사진은 가리지 않고 그대로 가요. 참가자 명단은 보내지 않아요.",
          "AI 디자인: 행사 이름·종류·대상·날짜·장소, 교회·단체 이름, 운영자가 적은 느낌·주제·말씀을 Anthropic에 보내 그릴 장면과 글자 자리를 정해요. OpenAI에는 장면 설명만 보내고 행사 이름, 날짜, 장소, 사람 이름은 보내지 않아요.",
          "영수증 읽기: 운영자가 올린 영수증 사진을 가리지 않고 그대로 보내요. 날짜·가게·합계·분류만 읽어서 채워요.",
          "조 자동 편성: 이름 대신 이번에만 쓰는 번호(P1 등)와 성별, 또래(임시 코드), 새가족 여부, 참석 구간, 같이·따로 둘 사람 조건만 보내요. 이름, 연락처, 신청 답은 보내지 않아요.",
          '참가 현황 표 도우미: 열 이름과 종류, 선택형 답의 값 요약(예: 성별·또래), 이름을 "참가자1"처럼 바꾼 예시 몇 줄을 보내요. 이름·연락처·주소·생년월일·건강·종교 같은 열과 직접 쓴 답·메모는 값을 보내지 않아요. 부탁하는 글에 적은 참가자와 운영진의 이름은 "[사람1]"처럼 바꿔서 보내요.',
          '참가자 빠른 수정: 운영자가 적은 한 줄, 지금 날짜와 시각, 행사 날짜와 끼니·집회 시각, 이름이 적힌 참가자가 참석하는 때를 보내요. 참가자 명단에 있는 이름은 "[사람1]"처럼 바꿔서 보내고, 명단에 없는 이름은 적은 그대로 가요. 행사 이름, 조·방·차량 배정, 다른 신청 답은 보내지 않아요.',
          'AI에게 묻기: 운영자가 적은 질문과 바로 앞에 물은 것 3개까지, 지금 날짜와 시각, 행사 날짜와 끼니·집회, 일정과 할 일의 제목, 신청서의 선택형 질문과 보기를 보내요. 참가자와 운영진의 이름은 "[사람1]"처럼 바꿔서 보내고, 명단에 없는 이름은 적은 그대로 가요. AI는 무엇을 물었는지만 읽고 답은 SCENE 서버가 찾아요. 참가자 명단과 신청 답은 보내지 않아요. 여기서 참가자를 고치거나 표를 만들거나 할 일 순서를 물으면 위의 그 기능에 적은 정보도 보내요.',
          "사진을 올릴 때는 이름, 연락처 등 개인정보는 가리고 올려 주세요.",
          "AI는 제안만 해요. 조 편성, 공지, 일정, 참석 변경, 답변은 운영진이 확인하고 고친 뒤 정해요.",
        ],
      },
      {
        title: "10. 안전하게 지키는 방법",
        items: [
          "모든 접속은 암호화된 연결(HTTPS)로만 받아요.",
          "운영자는 초대받은 조직과 행사의 정보만 볼 수 있고, 맡은 일에 따라 볼 수 있는 범위를 나눠요.",
          "비밀번호를 받지 않고 Google·카카오 로그인만 써요. 생년월일은 되돌릴 수 없게 바꿔 저장해요.",
          "운영 서버와 데이터베이스에는 개인정보 보호 담당만 들어갈 수 있어요.",
          "운영자 화면은 1시간 동안 쓰지 않으면 잠기고, Google로 다시 로그인해야 풀려요.",
          "명단을 내려받을 때는 파일에 암호를 걸어요.",
          "운영자 로그인 기록과 개인정보를 다룬 기록은 2년, 권한 변경 등 운영자 작업 기록은 3년 동안 남기고, 서버 오류를 상시 확인해요.",
          "백업은 서버에 풀 수 있는 키를 두지 않는 방식으로 암호화해요.",
          "개인정보가 새는 사고에 대비해 대응 절차를 정해 두었어요.",
        ],
      },
      {
        title: "11. 쿠키와 기기 저장",
        items: [
          "로그인을 유지하는 쿠키만 사용해요. 광고나 방문 추적을 위한 쿠키는 사용하지 않아요. 접속 보안을 위해 Cloudflare가 쿠키를 둘 수 있어요.",
          "브라우저 설정에서 쿠키를 거부하거나 지울 수 있어요. 거부하면 로그인이 유지되지 않아 SCENE을 쓸 수 없어요.",
          "신청서를 쓰는 동안 적은 답은 이어 쓸 수 있게 그 기기에만 남겨요. 서버로 보내지 않고, 신청하면 바로, 신청하지 않아도 3일 뒤 지워요. 생년월일과 동의 여부는 남기지 않아요.",
        ],
      },
      {
        title: "12. 이용자의 권리",
        items: [
          "자기 정보를 보거나 고치거나 지워 달라고, 처리를 멈춰 달라고 요청할 수 있고 동의를 철회할 수 있어요. 만 14세 미만 아이의 보호자도 같은 요청을 할 수 있어요.",
          '운영자는 설정의 "계정 삭제"로 직접 탈퇴할 수 있어요.',
          "참가 신청 정보는 신청한 행사를 연 교회·단체가 처리해요. 그 행사의 운영진에게 요청해 주세요. SCENE으로 요청이 오면 그 교회·단체에 전달해요.",
          "요청을 받으면 지체 없이, 늦어도 10일 안에 답해요.",
          "개인정보 침해로 도움이 필요하면 개인정보침해신고센터(국번 없이 118), 개인정보분쟁조정위원회(1833-6972)에 문의할 수 있어요.",
        ],
      },
      {
        title: "13. 개인정보 보호 담당",
        items: [
          `SCENE 개인정보 보호 담당: ${PRIVACY_CONTACT}`,
          "개인정보 문의와 불편 사항은 이 주소로 보내 주세요.",
        ],
      },
      {
        title: "14. 처리방침 변경",
        items: [
          "내용이 바뀌면 이 화면에 새 시행일을 적어요. 이용자에게 불리하게 바뀌는 내용은 시행 7일 전부터 알려요.",
        ],
      },
    ],
  },
  en: {
    title: "Privacy Policy",
    lead: "SCENE collects only the information needed to run events, and uses it only for that purpose.",
    updated:
      "Effective date: December 31, 2026 (previous version: December 26, 2026)",
    sections: [
      {
        title: "1. Who is responsible",
        items: [
          "SCENE processes, and is responsible for, operator accounts, church and organization details, and service records.",
          "Registration data is collected by, and is the responsibility of, the church or organization holding the event. SCENE processes it on their behalf, from registration to deletion.",
        ],
      },
      {
        title: "2. Information we process",
        items: [
          "Operators: name, email address, and Google account identifier received through Google sign-in, the name shown in the app, last activity time, notification settings, and the times of sign-in, failed sign-in and sign-out with the IP address and browser information at that time, and a record of AI features used (feature, event, time and amount), and conversations in Ask AI",
          "Operators who register a church or organization: its name, region, contact number, and the name of its leader or pastor in charge",
          "People invited as organizers: the email address the invitation is sent to",
          "Event participants: name, phone number, and age group entered on the registration form, plus answers to questions the organizers added. When a guardian registers for someone, the guardian's name and contact details as well.",
          "Participants who register with Kakao: the Kakao member number (an ID for the Kakao account). We do not receive the nickname, email, phone number or other Kakao data.",
          "Participants who register without Kakao: date of birth, used only to confirm it is them when they come back. It is stored in a form that cannot be read back, and organizers cannot see it.",
          "Event records: check-in and departure times, who picked a child up, group, room, vehicle and flight assignments, fee payment checks, receipt photos with amounts and stores uploaded by the operator handling the accounts (a receipt may show part of a card number or a name), photos operators add to notices, post-event survey answers, questions participants send the organizers in the app and the answers, task records left by operators, and records of operators viewing or changing participant information, downloading rosters or surveys, or printing name tags (operator account, time, IP address, browser, screen path, participants and applications handled, and the purpose chosen when downloading)",
          "Created automatically: cookies that keep you signed in, the notification address of a device that turned notifications on, and server error records (only which feature failed, never what was entered)",
        ],
      },
      {
        title: "3. How we use it",
        items: [
          "Signing operators in, verifying identity, and checking access to the organizations and events they were invited to",
          "Confirming it is the same participant when they come back to an event they registered for",
          "Registering churches and organizations and managing their details",
          "Accepting registrations, managing rosters, assigning groups, check-in and departure, fee checks, settling expenses, and sending notices and notifications",
          "Running the AI features an operator presses (polishing notices, suggesting timetables and tasks, automatic group assignment, and so on)",
          "Looking at usage to help churches and organizations that are stuck, and improving the service",
          "Diagnosing errors, preventing misuse, and investigating security incidents",
        ],
      },
      {
        title: "4. Health information and children under 14",
        items: [
          "If organizers add questions about health, such as allergies or medication, the answers are sensitive information. The church or organization must get consent for them separately from other consent, and the answers are visible only to the organizers of that event.",
          "Information about a child under 14 must be entered, and consented to, by a guardian. The church or organization confirms that the guardian consented.",
        ],
      },
      {
        title: "5. Retention and deletion",
        items: [
          'One participant\'s data is deleted at once when an organizer presses "Delete participant" on the applicant screen, and a whole event\'s data when they press "Delete personal information" in the event settings. Only numbers such as headcounts and meal counts remain, with no way to tell who they were.',
          "If organizers do not delete it, it is deleted automatically one year after the last day of the event. The event owner can shorten this to 6, 3 or 1 month, and is notified 7 days before deletion. Receipt photos and notice photos are deleted at the same time; the table of amounts and stores stays with the event.",
          "An event moved to the trash is deleted with all its data after 30 days.",
          'When an operator leaves through "Delete account" in Settings, their name, Google connection (email), sign-in sessions, notification settings and received invitations are deleted at once. An organization they were the only member of is deleted with its events and participant data. Remaining records show only "deleted account".',
          "Operator sign-in records and records of viewing, changing or downloading personal information are kept for 2 years, and operator action records for 3 years, for incident investigation, then deleted. They are not deleted within that period even if the account is deleted.",
          'Conversations in Ask AI are visible only to the operator who asked. The latest 100 per event are kept, and they are deleted at once when the operator presses "New conversation", when the event\'s personal information is deleted, when the operator leaves the event\'s team, or when the account is deleted. Deleting one participant also deletes the exchanges that person appears in.',
          "Church and organization details are kept while the organization uses SCENE. Its lead administrator can correct them or ask for deletion.",
          "Server error records are deleted after 90 days.",
          "Backups for recovering from failures are encrypted and deleted after 30 days, so deleted data can remain in encrypted backups for up to 30 days.",
          "Records the law requires us to keep are stored separately and deleted automatically when their period ends: contract records (including terms agreements) and payment and supply records for 5 years, complaint and dispute records for 3 years (Enforcement Decree of the Act on Consumer Protection in Electronic Commerce, Article 6). With no paid features yet, only terms agreement records are kept this way.",
          "Deletion means permanent removal from the database and files so the data cannot be recovered. SCENE does not keep personal information on paper.",
        ],
      },
      {
        title: "6. Sharing with third parties",
        items: [
          "We do not sell or share your information for advertising or marketing.",
          "Registration data is visible only to the organizers of that event.",
          "If investigators or other authorities request information through a procedure set by law, we provide only what that request covers.",
        ],
      },
      {
        title: "7. Service providers",
        items: [
          "Cloudflare: network connection and security (HTTPS), storage of encrypted backup files",
          "Amazon Web Services (AWS): hosting the server and database (Seoul)",
          "Anthropic: processing requests from AI features an operator presses",
          "OpenAI: painting the pictures of AI designs an operator asks for",
          "Google: operator sign-in (Google account authentication), sending organizer invitation emails (Gmail)",
          "Kakao: participant sign-in (Kakao account authentication)",
          "Browser push services (Google, Apple, Mozilla and others): delivering notifications to devices that turned them on. Notification contents are encrypted, so these services cannot read them.",
          "When a church or organization creates its organization on SCENE, it agrees that SCENE passes registration data on to the providers above for processing.",
        ],
      },
      {
        title: "8. Transfers outside Korea",
        items: [
          "The providers below are outside Korea. We entrust data to them because it is needed to provide the service, and we disclose the details in this policy (Personal Information Protection Act, Article 28-8(1)3).",
          "Anthropic, PBC (United States, privacy@anthropic.com): the information listed per feature in section 9. Sent over an encrypted connection (HTTPS) each time an operator presses an AI feature. Anthropic uses it only to process the request, does not use it to train AI, and deletes it within 30 days of receipt (except where needed by law, such as investigating usage policy violations).",
          "OpenAI OpCo, LLC (United States, privacy@openai.com): a description in English of the scene to paint, and pictures painted earlier. Sent over an encrypted connection (HTTPS) when an operator asks for an AI design. Used only to paint the picture, not to train AI, and deleted within 30 days of receipt (except where needed by law).",
          "Cloudflare, Inc. (United States and countries with Cloudflare data centers, privacyquestions@cloudflare.com): information passing to and from the service, and encrypted daily backups. Traffic passes over encrypted connections on every visit; backups are encrypted by SCENE and sent daily. Used only to carry connections; backups are deleted after 30 days.",
          "Google LLC (United States, policies.google.com/privacy): the recipient's email address and the invitation contents of organizer invitations. Sent through Gmail when someone is invited. Used only to send the email, under Google's retention.",
          "Browser push services (United States and others): the notification address and encrypted notification contents. Sent each time a notification goes out, and used only for delivery.",
          "How to refuse: if no AI feature is pressed, nothing goes to Anthropic or OpenAI. An invitation link can be passed on directly instead of by email, and turning notifications off stops anything going to push services. Cloudflare is required to reach the service, so refusing it means SCENE cannot be used.",
        ],
      },
      {
        title: "9. What AI features send, and what they do not",
        items: [
          "AI features run only when an operator presses them. Participant screens have no AI features.",
          'No feature sends a participant\'s phone number, email, date of birth or Kakao member number. Phone numbers and email addresses in text an operator wrote are replaced with placeholders such as "[contact1]".',
          'Task and checklist suggestions: the event\'s name, kind, length, place, purpose, audience and budget, its timetable, the number of applicants, existing tasks, and the retrospective of the last event of the same kind. Dates become words such as "2 days", and names in the retrospective become "[name]". Names written in schedule items and tasks go as they are. No participant data is sent.',
          "Next steps: fixed sentences and numbers made by the server, and the titles of tasks that are overdue or due soon. Names in task titles go as written. No event name.",
          "Timetable drafting and pasting: the event's name, its days, the event overview, existing schedule items and tasks, the retrospective of the last event of the same kind, and the text and photos an operator pastes or uploads. Phone numbers and email addresses in photos are blacked out on the device before sending, and the operator can cover more. Names in the text and photos (such as a speaker) go as they are.",
          "Bringing in an old form: the form text and screenshots an operator pastes or uploads. Phone numbers and email addresses in screenshots are blacked out on the device before sending, and the operator can cover more. Names in the text and screenshots go as they are. No event name and no participant data.",
          "Starting an event from a plan: pictures of the plan's pages, or the text an operator pastes. Names and contacts in PDFs and text are found on the device and covered with labels such as \"name 1\" and \"contact 1\" before sending. A name it does not find may go as it is, so the operator can look and cover more first. In photos and scanned pages only contacts are covered automatically.",
          "Notice polishing: the event's name, who the notice is for, and the title and body the operator wrote. Names in the body go as written.",
          "Retrospective drafts: numbers such as headcounts and check-ins, the days and times of schedule changes, notice titles, titles of tasks that ran late, survey questions with how many chose each answer, the budget and spending totals by category, and frequently asked questions. Contacts are masked; names written in titles such as tasks go as they are. No participant list, registration answers, typed survey answers, questions participants sent, or schedule titles and places.",
          "Answers to questions (from January 7, 2027): the one participant question the operator presses, the event's name, days and place, notices and the timetable published to every participant, and frequently asked questions. The name of the person who asked is not sent, and names on the participant list, phone numbers, email addresses and long numbers such as bank accounts are masked in the question. A question with a health word such as allergy or medicine is not sent; health described in other words may not be caught. Names written in notices go as they are.",
          "Name tags: the event's name, the organization's name, the tag size, the theme and phrase the operator typed, and photos of a tag to copy. Name tag photos go as they are, unmasked. No participant list.",
          "AI designs: the event's name, kind, audience, dates and place, the organization's name, and the mood, theme and verse the operator typed go to Anthropic, which decides the scene to paint and where the words go. OpenAI gets the description of the scene only, never the event's name, dates, place or anyone's name.",
          "Receipt reading: receipt photos the operator uploads go as they are, unmasked. Only the date, store, total and category are read and filled in.",
          "Automatic group assignment: only a number used for this run (P1 and so on) instead of a name, gender, age group (a temporary code), newcomer status, attendance, and who must or must not share a group. No names, contacts or registration answers.",
          'Roster sheet assistant: column names and types, a summary of choice-answer values (such as gender or age group), and a few sample rows with names replaced by "participant1" and so on. Columns such as names, contacts, addresses, dates of birth, health or religion, and free-text answers and memos, never send their values. Names of participants and organizers in the request are replaced with "[person1]" and so on.',
          'Quick participant edits: the line the operator typed, the current date and time, the event\'s days with meal and meeting times, and when the participants named in the line attend. Names on the participant list are replaced with "[person1]" and so on; a name that is not on the list goes as typed. No event name, group, room or ride assignments, or other registration answers.',
          'Ask AI: the question the operator typed and up to three asked just before it, the current date and time, the event\'s days with meal and meeting times, the titles of schedule items and tasks, and the choice questions of the registration form with their options. Names of participants and organizers are replaced with "[person1]" and so on; a name that is not on a list goes as typed. AI only reads what was asked, and SCENE\'s server finds the answer. No participant list or registration answers. Changing a participant, making a table or asking for the order of tasks here also sends what is listed for that feature above.',
          "When uploading photos, cover names, contact details and other personal information first.",
          "AI only makes suggestions. Organizers review and correct groups, notices, timetables, attendance changes and answers before deciding.",
        ],
      },
      {
        title: "10. How we keep it safe",
        items: [
          "Every connection is accepted only over an encrypted connection (HTTPS).",
          "Operators can see only the organizations and events they were invited to, and what they can see is limited by their role.",
          "We do not take passwords; sign-in is through Google or Kakao only. Dates of birth are stored in a form that cannot be reversed.",
          "Only the privacy officer can access the production server and database.",
          "The operator screen locks after 1 hour of inactivity and opens again only after signing in with Google.",
          "Downloaded rosters are protected with a password.",
          "We keep operator sign-in records and records of handling personal information for 2 years and operator action records such as permission changes for 3 years, and watch for server errors continuously.",
          "Backups are encrypted so that the key to open them is not kept on the server.",
          "We have a procedure in place for responding to personal data breaches.",
        ],
      },
      {
        title: "11. Cookies and on-device storage",
        items: [
          "We use only cookies that keep you signed in. We do not use cookies for advertising or tracking visits. Cloudflare may set cookies for connection security.",
          "You can refuse or delete cookies in your browser settings. If you refuse them, you cannot stay signed in and cannot use SCENE.",
          "While you fill in an application form, your answers stay only on that device so you can pick up where you left off. They are never sent to our server before you submit, and are deleted when you submit or after 3 days. Your birth date and consent choices are not kept.",
        ],
      },
      {
        title: "12. Your rights",
        items: [
          "You can ask to view, correct, or delete your information, ask us to stop processing it, and withdraw consent. The guardian of a child under 14 can make the same requests.",
          'Operators can leave on their own through "Delete account" in Settings.',
          "Registration data is handled by the church or organization that ran the event. Please contact that event's organizers. If a request reaches SCENE, we pass it on to that church or organization.",
          "We reply without delay, and within 10 days at the latest.",
          "For help with a privacy violation, you can contact the Personal Information Infringement Report Center (118 in Korea) or the Personal Information Dispute Mediation Committee (1833-6972).",
        ],
      },
      {
        title: "13. Privacy officer",
        items: [
          `SCENE privacy officer: ${PRIVACY_CONTACT}`,
          "Send privacy questions and complaints to this address.",
        ],
      },
      {
        title: "14. Changes to this policy",
        items: [
          "When this policy changes, the new effective date appears on this page. Changes that are less favorable to you are announced 7 days before they take effect.",
        ],
      },
    ],
  },
};

const LANGS: { lang: Lang; label: string; name: string }[] = [
  { lang: "ko", label: "KOR", name: "한국어" },
  { lang: "en", label: "ENG", name: "English" },
];

export function PublicPrivacy() {
  const [params, setParams] = useSearchParams();
  const lang: Lang = params.get("lang") === "en" ? "en" : "ko";
  const policy = POLICY[lang];

  function choose(next: Lang) {
    setParams(next === "en" ? { lang: "en" } : {}, { replace: true });
  }

  return (
    <>
      <PublicHeader />
      <main className="public-privacy">
        <article className="public-privacy__card" lang={lang}>
          <div
            className="public-privacy__langs"
            role="group"
            aria-label="Language"
          >
            {LANGS.map((option) => (
              <button
                key={option.lang}
                type="button"
                className="public-privacy__lang"
                aria-pressed={lang === option.lang}
                aria-label={option.name}
                onClick={() => choose(option.lang)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <h1 className="public-privacy__title">{policy.title}</h1>
          <p className="public-privacy__lead">{policy.lead}</p>
          {policy.sections.map((section) => (
            <section className="public-privacy__section" key={section.title}>
              <h2 className="public-privacy__heading">{section.title}</h2>
              <ul className="public-privacy__list">
                {section.items.map((item) => (
                  <li key={item}>{sentenceLines(item)}</li>
                ))}
              </ul>
            </section>
          ))}
          <p className="public-privacy__updated">{policy.updated}</p>
        </article>
      </main>
    </>
  );
}
