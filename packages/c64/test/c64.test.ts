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

  it("背景色寄存器决定画面颜色", () => {
    const c64 = new C64(createEmptyRomSet());
    c64.bus.write(0xd021, 0x06);
    const frame = c64.runFrame();
    const color = PALETTE[6]!;
    expect(frame[0]).toBe(color[0]);
    expect(frame[1]).toBe(color[1]);
    expect(frame[2]).toBe(color[2]);
    expect(frame[3]).toBe(0xff);
  });
});
