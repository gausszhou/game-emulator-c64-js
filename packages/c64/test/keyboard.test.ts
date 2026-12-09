import { describe, expect, it } from "vitest";
import { Keyboard, LSHIFT, SPACE, keysForChar } from "../src/index.ts";

describe("键盘矩阵", () => {
  it("选中行里被按下的列读到 0", () => {
    const keyboard = new Keyboard();
    keyboard.setKey(1, 2, true); // A

    // 选行 1：$DC00 = 0xFD，其余行不选
    expect(keyboard.readColumns(0xfd)).toBe(0xfb & 0xff);
    // 选行 0：A 不在这一行
    expect(keyboard.readColumns(0xfe)).toBe(0xff);
  });

  it("松开后恢复全 1，多键同行可叠加", () => {
    const keyboard = new Keyboard();
    keyboard.setKey(1, 2, true);
    keyboard.setKey(1, 5, true);
    // 行 1 的列 2 与列 5 同时拉低
    expect(keyboard.readColumns(0xfd)).toBe(~(0x04 | 0x20) & 0xff);

    keyboard.setKey(1, 2, false);
    expect(keyboard.readColumns(0xfd)).toBe(~0x20 & 0xff);
    keyboard.setKey(1, 5, false);
    expect(keyboard.readColumns(0xfd)).toBe(0xff);
  });

  it("越界坐标被忽略", () => {
    const keyboard = new Keyboard();
    keyboard.setKey(8, 0, true);
    keyboard.setKey(0, 8, true);
    expect(keyboard.readColumns(0)).toBe(0xff);
  });
});

describe("字符到矩阵键", () => {
  it("字母与数字不需要 Shift", () => {
    expect(keysForChar("A")).toEqual([{ row: 1, column: 2 }]);
    expect(keysForChar("a")).toEqual([{ row: 1, column: 2 }]);
    expect(keysForChar("2")).toEqual([{ row: 7, column: 3 }]);
    expect(keysForChar("0")).toEqual([{ row: 4, column: 3 }]);
  });

  it("专用符号键不附加 Shift", () => {
    expect(keysForChar("+")).toEqual([{ row: 5, column: 0 }]);
    expect(keysForChar("@")).toEqual([{ row: 5, column: 6 }]);
    expect(keysForChar("£")).toEqual([{ row: 6, column: 0 }]);
    expect(keysForChar(" ")).toEqual([SPACE]);
  });

  it("Shift 符号先按 LSHIFT，再按主键", () => {
    expect(keysForChar('"')).toEqual([LSHIFT, { row: 7, column: 3, shift: true }]);
    expect(keysForChar("?")).toEqual([LSHIFT, { row: 6, column: 7, shift: true }]);
    expect(keysForChar("(")).toEqual([LSHIFT, { row: 3, column: 3, shift: true }]);
  });

  it("未知字符返回 null", () => {
    expect(keysForChar("§")).toBeNull();
    expect(keysForChar("€")).toBeNull();
  });
});
