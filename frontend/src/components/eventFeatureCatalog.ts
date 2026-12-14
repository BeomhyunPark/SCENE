import { FEATURE_LABEL, type EventFeature } from "../api/eventFeatures";

/**
 * Each feature in the order 기능 더하기 asks about it (#1006, #1200): its yes/no question and the screen it
 * opens. Names are the menu's own (FEATURE_LABEL). The words avoid "미완료": a feature left off is a choice
 * (PRODUCT_DEFINITION §5.4).
 */
export const EVENT_FEATURE_CATALOG: {
  key: EventFeature;
  path: string;
  /** 기능 더하기's yes/no question (#1200): 예 turns the feature on. */
  question: string;
}[] = [
  { key: "rooms", path: "rooms", question: "자고 오나요?" },
  { key: "meals", path: "meals", question: "식사를 준비하나요?" },
  { key: "rides", path: "rides", question: "차로 같이 이동하나요?" },
  { key: "groups", path: "groups", question: "조를 나누나요?" },
  { key: "checkin", path: "field", question: "현장에서 출석을 확인하나요?" },
  { key: "tasks", path: "tasks", question: "운영진끼리 할 일을 나누나요?" },
  { key: "wrapup", path: "survey", question: "끝나고 설문을 받나요?" },
];

export const featureLabel = (key: EventFeature) => FEATURE_LABEL[key];
