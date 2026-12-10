import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, type RomSet } from "../src/index.ts";

const WEB_ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);
const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);
const GAME_PATH = fileURLToPath(new URL("../../../.tmp/games/100box.prg", import.meta.url));
const MARKANOID_PATH = fileURLToPath(new URL("../../../.tmp/games/markanoid.prg", import.meta.url));
const hasOfficial =
  existsSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR))) &&
  existsSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR))) &&
  existsSync(GAME_PATH);
const hasMarkanoid = hasOfficial && existsSync(MARKANOID_PATH);

const SCREEN_TEXT = "@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑← !\"#$%&'()*+,-./0123456789:;<=>?";

function screenText(c64: C64): string {
  let text = "";
  for (let index = 0; index < 1000; index++) {
    text += SCREEN_TEXT[c64.bus.ram[0x0400 + index]!] ?? "·";
  }
  return text;
}

describe("真实游戏验收", () => {
  it.skipIf(!hasOfficial)(
    "100BOX homebrew PRG 可启动到标题画面",
    { timeout: 30_000 },
    () => {
      const roms: RomSet = {
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
      };
      const c64 = new C64(roms);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      const program = c64.loadPrg(new Uint8Array(readFileSync(GAME_PATH)));
      c64.startProgram(program);
      for (let frame = 0; frame < 180; frame++) c64.runFrame();

      const text = screenText(c64);
      expect(text).toContain("THE $100 BOX");
      expect(text).toContain("PRESS");
    },
  );
});

/** 把 PRG 包成最小 D64：目录 18/1，文件从 17/0 开始。 */
function buildD64(prg: Uint8Array): Uint8Array {
  const image = new Uint8Array(174848);
  const sectorsPerTrack = (track: number): number =>
    track <= 17 ? 21 : track <= 24 ? 19 : track <= 30 ? 18 : 17;
  const offset = (track: number, sector: number): number => {
    let result = 0;
    for (let t = 1; t < track; t++) result += sectorsPerTrack(t) * 256;
    return result + sector * 256;
  };
  const sectorCount = Math.ceil(prg.length / 254);
  for (let index = 0; index < sectorCount; index++) {
    const base = offset(17, index);
    image[base] = index + 1 < sectorCount ? 17 : 0;
    image[base + 1] = index + 1 < sectorCount ? index + 1 : 0;
    image.set(prg.subarray(index * 254, index * 254 + 254), base + 2);
  }
  const dir = offset(18, 1);
  image[dir + 1] = 0xff;
  image[dir + 2] = 0x82;
  image[dir + 3] = 17;
  for (let index = 0; index < 5; index++) {
    image[dir + 5 + index] = "100BOX".charCodeAt(index) || 0xa0;
  }
  image[dir + 30] = sectorCount & 0xff;
  image[dir + 31] = sectorCount >> 8;
  return image;
}

describe("真驱动器大文件传输", () => {
  it.skipIf(!hasOfficial)(
    "2989 字节 100BOX 完整写入 $0801",
    { timeout: 60_000 },
    () => {
      const roms: RomSet = {
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
      };
      const prg = new Uint8Array(readFileSync(GAME_PATH));
      const c64 = new C64(roms);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      c64.setDriveMode("true");
      c64.mountDisk(buildD64(prg));
      c64.queueText('LOAD"*",8,1\r');
      let same = 0;
      let frames = 0;
      for (; frames < 2000; frames++) {
        c64.runFrame();
        same = 0;
        while (same < prg.length - 2 && c64.bus.ram[0x0801 + same] === prg[2 + same]) same++;
        if (same === prg.length - 2) break;
      }
      expect(same).toBe(prg.length - 2);
      expect(frames).toBeLessThan(2000);
    },
  );
});

describe("真驱动器装载并运行", () => {
  it.skipIf(!hasOfficial)(
    "100BOX 经真实 1541 装载后 RUN 到标题画面",
    { timeout: 60_000 },
    () => {
      const roms: RomSet = {
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
      };
      const prg = new Uint8Array(readFileSync(GAME_PATH));
      const c64 = new C64(roms);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      c64.setDriveMode("true");
      c64.mountDisk(buildD64(prg));
      c64.queueText('LOAD"*",8,1\rRUN\r');
      for (let frame = 0; frame < 1200; frame++) c64.runFrame();

      expect(screenText(c64)).toContain("$100 BOX");
    },
  );
});


describe("图形游戏验收", () => {
  it.skipIf(!hasMarkanoid)(
    "MARKANOID 位图关卡可渲染",
    { timeout: 30_000 },
    () => {
      const roms: RomSet = {
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
      };
      const c64 = new C64(roms);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();
      c64.startProgram(c64.loadPrg(new Uint8Array(readFileSync(MARKANOID_PATH))));
      let frame: Uint8ClampedArray | null = null;
      for (let index = 0; index < 300; index++) frame = c64.runFrame();

      const colors = new Set<number>();
      for (let index = 0; index < frame!.length; index += 4) {
        colors.add((frame![index]! << 16) | (frame![index + 1]! << 8) | frame![index + 2]!);
      }
      // 多色位图关卡至少出现 5 种颜色，纯文本模式达不到。
      expect(colors.size).toBeGreaterThan(5);
      expect(c64.cpu.pc).toBeGreaterThan(0x0801);
      expect(c64.cpu.pc).toBeLessThan(0xd000);
    },
  );
});

describe("真驱动器图形游戏", () => {
  it.skipIf(!hasMarkanoid)(
    "MARKANOID 经真实 1541 装载并 RUN 到位图关卡",
    { timeout: 60_000 },
    () => {
      const roms: RomSet = {
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
      };
      const prg = new Uint8Array(readFileSync(MARKANOID_PATH));
      const c64 = new C64(roms);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      c64.setDriveMode("true");
      c64.mountDisk(buildD64(prg));
      c64.queueText('LOAD"*",8,1\rRUN\r');
      let frame: Uint8ClampedArray | null = null;
      for (let index = 0; index < 1600; index++) frame = c64.runFrame();

      const colors = new Set<number>();
      for (let index = 0; index < frame!.length; index += 4) {
        colors.add((frame![index]! << 16) | (frame![index + 1]! << 8) | frame![index + 2]!);
      }
      expect(colors.size).toBeGreaterThan(5);
    },
  );
});
