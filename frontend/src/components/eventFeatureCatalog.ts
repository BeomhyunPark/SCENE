import { FEATURE_LABEL, type EventFeature } from "../api/eventFeatures";
import { ridesName } from "../api/eventKinds";
import type { EventType } from "../api/events";

/**
 * What each feature adds, in the order 기능 더하기 shows them (#1006): what operators can do with it and
 * the screen it opens (one line a card, #1279). Names are the menu's own (FEATURE_LABEL). The words avoid
 * "미완료": a feature left off is a choice (PRODUCT_DEFINITION §5.4).
 */
export const EVENT_FEATURE_CATALOG: {
  key: EventFeature;
  does: string;
  path: string;
}[] = [
  { key: "tasks", does: "운영진끼리 할 일을 나누고 챙겨요.", path: "tasks" },
  { key: "groups", does: `참가자를 조로 나누고 조장을 정해요.`, path: "groups" },
  { key: "rooms", does: "방을 만들고 참가자를 배정해요.", path: "rooms" },
  { key: "rides", does: "차량과 탑승자를 정해요.", path: "rides" },
  { key: "fees", does: "회비와 입금 안내를 정하고 입금을 확인해요.", path: "fees" },
  { key: "expenses", does: "영수증을 찍어 올리고 정산표를 받아요.", path: "expenses" },
  { key: "meals", does: "식사 인원을 집계해요.", path: "meals" },
  { key: "checkin", does: "현장에서 체크인하고 귀가를 확인해요.", path: "field" },
  { key: "teams", does: "팀마다 할 일을 나눠요.", path: "operators" },
  { key: "questions", does: "참가자가 앱에서 묻고 운영진이 답해요.", path: "questions" },
  { key: "wrapup", does: "행사 뒤 설문을 받고 회고를 남겨요.", path: "survey" },
];

/** The menu's name of a feature. 차량 is 차량·항공편 on a trip abroad (#1343). */
export function featureLabel(key: EventFeature, type?: EventType | null): string {
  return key === "rides" ? ridesName(type) : FEATURE_LABEL[key];
}

/** What the card says a feature does, with the event's name for 차량 (#1343). */
export function featureDoes(feature: { key: EventFeature; does: string }, type?: EventType | null): string {
  return feature.key === "rides" ? feature.does.replace("차량", ridesName(type)) : feature.does;
}
