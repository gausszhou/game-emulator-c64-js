import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, type RomSet } from "../src/index.ts";

const ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);

function readRom(name: string): Uint8Array {
  return new Uint8Array(readFileSync(fileURLToPath(new URL(name, ROM_DIR))));
}

const roms: RomSet = {
  kernal: readRom("kernal_generic.rom"),
  basic: readRom("basic_generic.rom"),
  chargen: readRom("chargen_openroms.rom"),
};

const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);
const officialRoms: RomSet | null = existsSync(fileURLToPath(OFFICIAL_DIR))
  ? {
      kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
      basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
      chargen: roms.chargen,
    }
  : null;

const SCREEN_TEXT = "@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑← !\"#$%&'()*+,-./0123456789:;<=>?";

function decode(code: number): string {
  if (code < SCREEN_TEXT.length) return SCREEN_TEXT[code]!;
  return "·";
}

function dumpScreen(c64: C64): string {
  const lines: string[] = [];
  for (let row = 0; row < 25; row++) {
    let text = "";
    for (let col = 0; col < 40; col++) {
      text += decode(c64.bus.ram[0x0400 + row * 40 + col]!);
    }
    lines.push(`${row.toString().padStart(2, "0")}|${text}|`);
  }
  return lines.join("\n");
}

describe("C64 启动", () => {
  it("冷启动后进入 BASIC READY. 提示符", { timeout: 60_000 }, () => {
    const c64 = new C64(roms);
    for (let frame = 0; frame < 400; frame++) {
      c64.runFrame();
    }

    // 屏幕码：R=18 E=5 A=1 D=4 Y=25 .=46
    const ready = [18, 5, 1, 4, 25, 46];
    let found = false;
    for (let base = 0; base < 1000 - ready.length && !found; base++) {
      found = ready.every((code, index) => c64.bus.ram[0x0400 + base + index] === code);
    }

    // 400 帧 ≈ 8 秒，CIA1 的 60Hz 中断应已触发数百次
    expect(c64.interrupts).toBeGreaterThan(300);

    if (!found) {
      // eslint-disable-next-line no-console
      console.log(dumpScreen(c64));
      // eslint-disable-next-line no-console
      console.log("PC=", c64.cpu.pc.toString(16), "SP=", c64.cpu.sp.toString(16));
    }
    expect(found).toBe(true);
  });

  it.skipIf(officialRoms === null)(
    "官方 KERNAL/BASIC 也能进入 READY.",
    { timeout: 60_000 },
    () => {
      const c64 = new C64(officialRoms!);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      const hasText = (text: string): boolean => {
        for (let base = 0; base < 1000 - text.length; base++) {
          let match = true;
          for (let i = 0; i < text.length && match; i++) {
            const code = text.charCodeAt(i);
            const screenCode = code >= 65 && code <= 90 ? code - 64 : code;
            match = c64.bus.ram[0x0400 + base + i] === screenCode;
          }
          if (match) return true;
        }
        return false;
      };

      if (!hasText("READY.")) {
        // eslint-disable-next-line no-console
        console.log(dumpScreen(c64));
        // eslint-disable-next-line no-console
        console.log("PC=", c64.cpu.pc.toString(16), "SP=", c64.cpu.sp.toString(16));
      }
      expect(hasText("COMMODORE 64 BASIC V2")).toBe(true);
      expect(hasText("READY.")).toBe(true);
      expect(c64.interrupts).toBeGreaterThan(300);

      // 光标闪烁：KERNAL 的 IRQ 会把光标格翻成反显字符
      let maxReverse = 0;
      for (let frame = 0; frame < 60; frame++) {
        c64.runFrame();
        let reverses = 0;
        for (let cell = 0; cell < 1000; cell++) {
          if (c64.bus.ram[0x0400 + cell]! >= 0x80) reverses++;
        }
        maxReverse = Math.max(maxReverse, reverses);
      }
      expect(maxReverse).toBeGreaterThan(0);
    },
  );
});
