import { describe, expect, it } from "vitest";
import {
  C64,
  createEmptyRomSet,
  PAL,
  PALETTE,
  SCREEN,
  validateRomSet,
} from "../src/index.ts";

describe("ROM 集", () => {
  it("接受正确尺寸", () => {
    expect(() => validateRomSet(createEmptyRomSet())).not.toThrow();
  });

  it("拒绝尺寸错误", () => {
    const roms = createEmptyRomSet();
    roms.kernal = new Uint8Array(100);
    expect(() => validateRomSet(roms)).toThrow(/KERNAL/);
  });
});

describe("C64 骨架", () => {
  it("复位时从 KERNAL 末尾读取复位向量", () => {
    const roms = createEmptyRomSet();
    roms.kernal[0x1ffc] = 0x00;
    roms.kernal[0x1ffd] = 0xe0;
    const c64 = new C64(roms);
    expect(c64.cpu.pc).toBe(0xe000);
    expect(c64.cpu.sp).toBe(0xfd);
  });

  it("一帧推进 312 行，帧缓冲尺寸正确", () => {
    const c64 = new C64(createEmptyRomSet());
    const frame = c64.runFrame();
    expect(frame.length).toBe(SCREEN.width * SCREEN.height * 4);
    expect(c64.frames).toBe(1);
    expect(c64.vic.raster).toBe(PAL.linesPerFrame - 1);
  });

  it("边框色与背景色分别落在正确位置", () => {
    const c64 = new C64(createEmptyRomSet());
    c64.bus.write(0xd011, 0x10); // 显示开，24 行，yscroll=0
    c64.bus.write(0xd016, 0x08); // 40 列模式（复位后默认是 38 列）
    c64.bus.write(0xd018, 0x15); // 屏幕 $0400，字符 $1000
    c64.bus.write(0xd020, 0x0e); // 边框浅蓝
    c64.bus.write(0xd021, 0x06); // 背景蓝
    c64.bus.write(0x0400, 0x20); // 一个空格，露出背景色

    const frame = c64.runFrame();
    const pixel = (x: number, y: number): number => (y * SCREEN.width + x) * 4;

    const border = PALETTE[0x0e]!;
    expect(frame[pixel(0, 0)]).toBe(border[0]);
    expect(frame[pixel(0, 0) + 1]).toBe(border[1]);

    const background = PALETTE[0x06]!;
    expect(frame[pixel(32, 35)]).toBe(background[0]);
    expect(frame[pixel(32, 35) + 1]).toBe(background[1]);
    expect(frame[pixel(32, 35) + 2]).toBe(background[2]);
  });
});
