import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, SCREEN } from "../src/index.ts";

const ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);

function readRom(name: string): Uint8Array {
  return new Uint8Array(readFileSync(fileURLToPath(new URL(name, ROM_DIR))));
}

const roms = {
  kernal: readRom("kernal_generic.rom"),
  basic: readRom("basic_generic.rom"),
  chargen: readRom("chargen_openroms.rom"),
};

describe("默认固件资产（MEGA65 Open ROMs）", () => {
  it("尺寸与复位向量符合预期", () => {
    expect(roms.kernal.length).toBe(0x2000);
    expect(roms.basic.length).toBe(0x2000);
    expect(roms.chargen.length).toBe(0x1000);

    const c64 = new C64(roms);
    expect(c64.cpu.pc).toBe(0xfce2);
    expect(c64.cpu.sp).toBe(0xfd);
  });

  it("连续跑 10 帧不崩溃，帧缓冲尺寸正确", () => {
    const c64 = new C64(roms);
    for (let frame = 0; frame < 10; frame++) c64.runFrame();
    expect(c64.frames).toBe(10);
    expect(c64.vic.frameBuffer.length).toBe(SCREEN.width * SCREEN.height * 4);
  });
});
