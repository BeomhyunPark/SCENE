import type { SpaceProfileValues } from "../api/spaces";

/** Server limits from SpaceProfileService (DEC-097). */
export const SPACE_PROFILE_FIELDS: {
  key: keyof SpaceProfileValues;
  label: string;
  placeholder: string;
  autoComplete: string;
  maxLength: number;
  type: "text" | "tel";
}[] = [
  { key: "name", label: "교회·단체명", placeholder: "교회·단체명을 입력해 주세요", autoComplete: "organization", maxLength: 200, type: "text" },
  { key: "region", label: "지역", placeholder: "지역을 입력해 주세요", autoComplete: "address-level1", maxLength: 100, type: "text" },
  { key: "contactPhone", label: "대표 연락처", placeholder: "연락처를 입력해 주세요", autoComplete: "tel", maxLength: 50, type: "tel" },
  { key: "leaderName", label: "대표자 또는 담당 목회자 성명", placeholder: "성명을 입력해 주세요", autoComplete: "name", maxLength: 100, type: "text" },
];

export const emptyProfile: SpaceProfileValues = { name: "", region: "", contactPhone: "", leaderName: "" };

export function profileReady(values: SpaceProfileValues): boolean {
  return SPACE_PROFILE_FIELDS.every((field) => values[field.key].trim() !== "");
}

export function trimmedProfile(values: SpaceProfileValues): SpaceProfileValues {
  return {
    name: values.name.trim(),
    region: values.region.trim(),
    contactPhone: values.contactPhone.trim(),
    leaderName: values.leaderName.trim(),
  };
}

