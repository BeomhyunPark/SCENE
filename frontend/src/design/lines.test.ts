import { describe, expect, it } from "vitest";
import { breakLines, broken, writtenLines } from "./lines";

const wide = (text: string) => [...text].length;

describe("끊어 읽는 데서 줄 나누기 (DEC-190)", () => {
  it.each([
    ["2027 한빛교회 중고등부 연합 겨울수련회", 30, ["2027 한빛교회 중고등부 연합 겨울수련회"]],
    ["2027 서울동부노회 중고등부연합회 주최 제42회 겨울 연합 수련회", 24, ["2027 서울동부노회 중고등부연합회 주최", "제42회 겨울 연합 수련회"]],
    ["푸른숲청소년수련원 대강당 및 본관 3층 세미나실", 20, ["푸른숲청소년수련원", "대강당 및 본관 3층 세미나실"]],
    ["대한예수교장로회 서울동부제일한빛사랑교회", 16, ["대한예수교장로회", "서울동부제일한빛사랑교회"]],
    ["새 계명을 너희에게 주노니 서로 사랑하라 (요 13:34)", 20, ["새 계명을 너희에게 주노니", "서로 사랑하라 (요 13:34)"]],
    ["여름 연합 집회 “다시, 처음으로”", 12, ["여름 연합 집회", "“다시, 처음으로”"]],
  ])("%s", (text, limit, lines) => {
    expect(breakLines(text, limit, wide)).toEqual(lines);
    expect(broken(lines)).toBe(0);
  });

  it("아무리 길어도 세 줄이고, 글은 그대로다", () => {
    const text = "하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 이는 그를 믿는 자마다 멸망하지 않고 영생을 얻게 하려 하심이라";
    const lines = breakLines(text, 10, wide);
    expect(lines).toHaveLength(3);
    expect(lines.join(" ")).toBe(text);
    expect(breakLines("띄어쓰기없이붙여쓴아주긴이름", 5, wide)).toEqual(["띄어쓰기없이붙여쓴아주긴이름"]);
  });

  it("적어 둔 줄은 글이 그대로일 때만 쓴다", () => {
    expect(writtenLines("2027 연합회 주최\n겨울수련회", "2027 연합회 주최 겨울수련회")).toEqual(["2027 연합회 주최", "겨울수련회"]);
    expect(writtenLines("2027 연합회 주최\n겨울수련회", "2028 연합회 주최 겨울수련회")).toBeNull();
    expect(writtenLines("", "2027 겨울수련회")).toBeNull();
    expect(writtenLines("가\n나\n다\n라", "가 나 다 라")).toBeNull();
  });
});
