import { describe, expect, it } from "vitest";
import { C64, PALETTE, SCREEN, createEmptyRomSet } from "../src/index.ts";

function makeC64(chargen?: Uint8Array): C64 {
  const roms = createEmptyRomSet();
  if (chargen) roms.chargen.set(chargen);
  const c64 = new C64(roms);
  c64.bus.write(0xd016, 0x08); // 40 列
  c64.bus.write(0xd018, 0x15); // 屏幕 $0400（精灵指针在 $07F8）
  c64.bus.write(0xd020, 0x0e); // 边框浅蓝
  c64.bus.write(0xd021, 0x06); // 背景蓝
  return c64;
}

function pixel(frame: Uint8ClampedArray, x: number, y: number): number {
  return frame[(y * SCREEN.width + x) * 4]!;
}

function rgb(index: number): number {
  return PALETTE[index]![0];
}

describe("VIC-II 图形模式", () => {
  it("标准位图：1 位取屏幕高半字节，0 位取低半字节", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x38); // BMM + DEN + RSEL(25 行)
    c64.bus.write(0xd018, 0x18); // 屏幕 $0400，位图 $2000
    c64.bus.write(0x0400, 0x1e); // 前景 1，背景 14
    c64.bus.write(0x2000, 0x80); // 第一行只点亮最左像素

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x01));
    expect(pixel(frame, 33, 35)).toBe(rgb(0x0e));
  });

  it("多色位图：两位一组，00=背景，01=高半字节，10=低半字节，11=颜色 RAM", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x38);
    c64.bus.write(0xd016, 0x18); // MCM + 40 列
    c64.bus.write(0xd018, 0x18);
    c64.bus.write(0xd021, 0x06); // 背景 0 蓝
    c64.bus.write(0x0400, 0x32); // 前景 3，背景 2
    c64.bus.write(0xd800, 0x05); // 颜色 RAM 绿
    c64.bus.write(0x2000, 0xe4); // 11 10 01 00

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x05));
    expect(pixel(frame, 34, 35)).toBe(rgb(0x02));
    expect(pixel(frame, 36, 35)).toBe(rgb(0x03));
    expect(pixel(frame, 38, 35)).toBe(rgb(0x06));
  });

  it("多色文本：屏幕码 bit3 置位，01/10 用 $D022/$D023", () => {
    const chargen = new Uint8Array(0x1000);
    chargen[8 * 8] = 0xe4; // 字符 8 第一行：11 10 01 00

    const c64 = makeC64(chargen);
    c64.bus.write(0xd011, 0x18); // DEN + RSEL
    c64.bus.write(0xd016, 0x18); // MCM
    c64.bus.write(0xd018, 0x14); // 屏幕 $0400，字符 $1000
    c64.bus.write(0xd021, 0x06);
    c64.bus.write(0xd022, 0x0a);
    c64.bus.write(0xd023, 0x0b);
    c64.bus.write(0x0400, 0x08); // 多色字符
    c64.bus.write(0xd800, 0x05);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x05));
    expect(pixel(frame, 34, 35)).toBe(rgb(0x0b));
    expect(pixel(frame, 36, 35)).toBe(rgb(0x0a));
    expect(pixel(frame, 38, 35)).toBe(rgb(0x06));
  });

  it("ECM 文本：屏幕字节高两位选背景色", () => {
    const chargen = new Uint8Array(0x1000);
    chargen[8] = 0x80; // 字符 1 第一行最左像素

    const c64 = makeC64(chargen);
    c64.bus.write(0xd011, 0x58); // ECM + DEN + RSEL
    c64.bus.write(0xd016, 0x08);
    c64.bus.write(0xd018, 0x14);
    c64.bus.write(0xd023, 0x0f); // 背景选择 2 对应 $D023
    c64.bus.write(0x0400, 0x81); // 背景选择 2，字符 1
    c64.bus.write(0xd800, 0x01);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x01));
    expect(pixel(frame, 33, 35)).toBe(rgb(0x0f));
  });

  it("38 列模式把 320 宽的窗口居中，$D016 复位值为 38 列", () => {
    const c64 = new C64(createEmptyRomSet());
    c64.bus.write(0xd011, 0x10);
    c64.bus.write(0xd018, 0x15);
    c64.bus.write(0xd020, 0x0e);
    c64.bus.write(0xd021, 0x06);
    c64.bus.write(0x0401, 0x20); // 38 列模式显示内存列 1

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x0e));
    expect(pixel(frame, 40, 35)).toBe(rgb(0x06));
  });
});

describe("VIC-II 精灵", () => {
  function setupSprite(c64: C64, sprite: number, pointer: number, x: number, y: number, color: number): void {
    c64.bus.write(0x07f8 + sprite, pointer);
    c64.bus.write(0xd000 + sprite * 2, x & 0xff);
    c64.bus.write(0xd001 + sprite * 2, y & 0xff);
    c64.bus.write(0xd027 + sprite, color);
  }

  it("高分辨率精灵按 24×21 取位图数据", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x10);
    c64.bus.write(0x0800, 0x80);
    setupSprite(c64, 0, 0x20, 24, 50, 0x01);
    c64.bus.write(0xd015, 0x01);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x01));
    expect(pixel(frame, 33, 35)).toBe(rgb(0x06));
  });

  it("多色精灵：01=$D025，10=精灵色，11=$D026", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x10);
    c64.bus.write(0x0800, 0x40); // 像素 0-1：01
    setupSprite(c64, 0, 0x20, 24, 50, 0x01);
    c64.bus.write(0xd025, 0x02);
    c64.bus.write(0xd026, 0x03);
    c64.bus.write(0xd01c, 0x01);
    c64.bus.write(0xd015, 0x01);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x02));
    expect(pixel(frame, 33, 35)).toBe(rgb(0x02));
  });

  it("水平扩展把每个像素拉宽一倍", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x10);
    c64.bus.write(0x0800, 0x80);
    setupSprite(c64, 0, 0x20, 24, 50, 0x01);
    c64.bus.write(0xd01d, 0x01);
    c64.bus.write(0xd015, 0x01);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x01));
    expect(pixel(frame, 33, 35)).toBe(rgb(0x01));
  });

  it("编号小的精灵压在上面", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x10);
    c64.bus.write(0x0800, 0x80);
    c64.bus.write(0x0840, 0x80);
    setupSprite(c64, 0, 0x20, 24, 50, 0x01);
    setupSprite(c64, 1, 0x21, 24, 50, 0x02);
    c64.bus.write(0xd015, 0x03);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x01));
  });

  it("$D01B 置位的精灵藏在图形后面", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x38); // 位图模式，像素有前景色
    c64.bus.write(0xd018, 0x18);
    c64.bus.write(0x0400, 0x1e);
    c64.bus.write(0x2000, 0x80);
    setupSprite(c64, 0, 0x20, 24, 50, 0x02);
    c64.bus.write(0x0800, 0x80);
    c64.bus.write(0xd015, 0x01);
    c64.bus.write(0xd01b, 0x01);

    const frame = c64.runFrame();
    expect(pixel(frame, 32, 35)).toBe(rgb(0x01)); // 位图前景压住精灵
  });

  it("精灵-图形碰撞与精灵-精灵碰撞都可读后清除", () => {
    const c64 = makeC64();
    c64.bus.write(0xd011, 0x38);
    c64.bus.write(0xd018, 0x18);
    c64.bus.write(0x0400, 0x1e);
    c64.bus.write(0x2000, 0x80);
    c64.bus.write(0x0800, 0x80);
    c64.bus.write(0x0840, 0x80);
    setupSprite(c64, 0, 0x20, 24, 50, 0x01);
    setupSprite(c64, 1, 0x21, 24, 50, 0x01);
    c64.bus.write(0xd015, 0x03);

    c64.runFrame();
    expect(c64.bus.read(0xd01e)).toBe(0x03);
    expect(c64.bus.read(0xd01f)).toBe(0x03);
    expect(c64.bus.read(0xd01e)).toBe(0x00);
    expect(c64.bus.read(0xd01f)).toBe(0x00);
  });
});

describe("VIC-II 光栅中断", () => {
  it("到达比较行时置标志，写 1 应答", () => {
    const c64 = makeC64();
    c64.bus.write(0xd012, 100);
    c64.bus.write(0xd01a, 0x01);

    c64.runFrame();
    expect(c64.bus.read(0xd019) & 0x01).toBe(0x01);

    c64.bus.write(0xd019, 0x01);
    expect(c64.bus.read(0xd019) & 0x01).toBe(0x00);
  });
});
