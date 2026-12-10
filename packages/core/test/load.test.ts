import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  C64,
  D64Image,
  parsePrg,
  type RomSet,
} from "../src/index.ts";

const ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);
const openRoms: RomSet = {
  kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal_generic.rom", ROM_DIR)))),
  basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic_generic.rom", ROM_DIR)))),
  chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", ROM_DIR)))),
};

const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);
const hasOfficial = existsSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)));
const officialRoms: RomSet | null = hasOfficial
  ? {
      kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
      basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
      chargen: openRoms.chargen,
    }
  : null;

const SCREEN_TEXT = "@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑← !\"#$%&'()*+,-./0123456789:;<=>?";

function screenText(c64: C64): string {
  let text = "";
  for (let index = 0; index < 1000; index++) {
    text += SCREEN_TEXT[c64.bus.ram[0x0400 + index]!] ?? "·";
  }
  return text;
}

function boot(c64: C64, frames = 400): void {
  for (let frame = 0; frame < frames; frame++) c64.runFrame();
}

/** 在内存里拼一个最小 D64：目录 18/1，文件放 17 轨。 */
function buildD64(name: string, loadAddress: number, payload: number[]): Uint8Array {
  const image = new Uint8Array(174848);
  const sectorsPerTrack = (track: number): number =>
    track <= 17 ? 21 : track <= 24 ? 19 : track <= 30 ? 18 : 17;
  const offset = (track: number, sector: number): number => {
    let result = 0;
    for (let t = 1; t < track; t++) result += sectorsPerTrack(t) * 256;
    return result + sector * 256;
  };

  const file = new Uint8Array(2 + payload.length);
  file[0] = loadAddress & 0xff;
  file[1] = loadAddress >> 8;
  file.set(payload, 2);

  const sectorCount = Math.ceil(file.length / 254);
  for (let index = 0; index < sectorCount; index++) {
    const base = offset(17, index);
    const nextTrack = index + 1 < sectorCount ? 17 : 0;
    const nextSector = index + 1 < sectorCount ? index + 1 : 0;
    image[base] = nextTrack;
    image[base + 1] = nextSector;
    image.set(file.subarray(index * 254, index * 254 + 254), base + 2);
  }

  const dir = offset(18, 1);
  image[dir] = 0;
  image[dir + 1] = 0xff;
  image[dir + 2] = 0x82; // PRG + closed
  image[dir + 3] = 17;
  image[dir + 4] = 0;
  for (let index = 0; index < 16; index++) {
    image[dir + 5 + index] = name.charCodeAt(index) || 0xa0;
  }
  image[dir + 30] = sectorCount & 0xff;
  image[dir + 31] = sectorCount >> 8;

  return image;
}

const ML_PAYLOAD = [
  0xa9, 0x0f, 0x8d, 0x00, 0x04, // LDA #15; STA $0400 ('O')
  0xa9, 0x0b, 0x8d, 0x01, 0x04, // LDA #11; STA $0401 ('K')
  0x4c, 0x00, 0xc0, // JMP $C000
];

describe("PRG 与 D64 解析", () => {
  it("PRG 读取小端装载地址与数据", () => {
    const prg = parsePrg(Uint8Array.from([0x01, 0x08, 0xaa, 0xbb]));
    expect(prg.loadAddress).toBe(0x0801);
    expect(prg.basic).toBe(true);
    expect(Array.from(prg.data)).toEqual([0xaa, 0xbb]);
    expect(prg.endAddress).toBe(0x0803);
  });

  it("D64 目录、查找与文件链", () => {
    const image = buildD64("TEST", 0xc000, ML_PAYLOAD);
    const disk = new D64Image(image);
    const files = disk.listDirectory();
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("TEST");
    expect(files[0]!.type).toBe(0x82);
    expect(files[0]!.blocks).toBe(1);

    expect(disk.find("test")).not.toBeNull();
    expect(disk.find("T*")).not.toBeNull();
    expect(disk.find("NOPE")).toBeNull();

    const file = disk.readFile(files[0]!);
    const prg = parsePrg(file);
    expect(prg.loadAddress).toBe(0xc000);
    expect(Array.from(prg.data.subarray(0, ML_PAYLOAD.length))).toEqual(ML_PAYLOAD);
  });
});

describe("装载与启动", () => {
  it("机器码 PRG 注入后从入口执行", () => {
    const c64 = new C64(openRoms);
    boot(c64);

    const program = c64.loadPrg(Uint8Array.from([0x00, 0xc0, ...ML_PAYLOAD]));
    expect(program.basic).toBe(false);
    c64.startProgram(program);

    for (let frame = 0; frame < 30; frame++) c64.runFrame();
    expect(c64.bus.ram[0x0400]).toBe(15);
    expect(c64.bus.ram[0x0401]).toBe(11);
  });

  it.skipIf(officialRoms === null)(
    "BASIC PRG 装载后 RUN 出结果",
    { timeout: 60_000 },
    () => {
      const c64 = new C64(officialRoms!);
      boot(c64);
      expect(screenText(c64)).toContain("READY.");

      // 10 PRINT "HI"
      const program = c64.loadPrg(
        Uint8Array.from([
          0x01, 0x08, // PRG 装载地址
          0x09, 0x08, 0x0a, 0x00, 0x99, 0x22, 0x48, 0x49, 0x22, 0x00, 0x00, 0x00,
        ]),
      );
      c64.startProgram(program);
      for (let frame = 0; frame < 120; frame++) c64.runFrame();

      expect(screenText(c64)).toContain("HI");
    },
  );

  it.skipIf(officialRoms === null)(
    'LOAD"$",8 显示目录',
    { timeout: 60_000 },
    () => {
      const c64 = new C64(officialRoms!);
      boot(c64);
      c64.mountDisk(buildD64("DEMO", 0xc000, ML_PAYLOAD));
      c64.queueKeyboard('LOAD"$",8\r');
      for (let frame = 0; frame < 200; frame++) c64.runFrame();

      const text = screenText(c64);
      expect(c64.loadTrapCount).toBeGreaterThan(0);
      expect(text).toContain("DEMO");
      expect(text).toContain("PRG");
    },
  );

  it.skipIf(officialRoms === null)(
    "KERNAL LOAD 陷阱从 D64 装载文件",
    { timeout: 60_000 },
    () => {
      const c64 = new C64(officialRoms!);
      boot(c64);

      const image = buildD64("TEST", 0xc000, ML_PAYLOAD);
      c64.mountDisk(image);
      expect(c64.mountedDisk?.diskName()).toBe("");

      // 键盘缓冲只有 10 字节，长命令分两段输入
      c64.queueKeyboard('LOAD"TEST');
      for (let frame = 0; frame < 8; frame++) c64.runFrame();
      c64.queueKeyboard('",8\r');
      for (let frame = 0; frame < 200; frame++) c64.runFrame();

      expect(c64.loadTrapCount).toBeGreaterThan(0);
      expect(Array.from(c64.bus.ram.subarray(0xc000, 0xc000 + ML_PAYLOAD.length))).toEqual(
        ML_PAYLOAD,
      );
    },
  );
});

describe("真实驱动器模式", () => {
  it.skipIf(officialRoms === null)(
    "真实 TALK 从 D64 装载到文件头地址",
    { timeout: 60_000 },
    () => {
      const c64 = new C64(officialRoms!);
      boot(c64);
      c64.setDriveMode("true");
      c64.mountDisk(buildD64("TEST", 0xc000, ML_PAYLOAD));

      // LOAD"TEST",8,1：secondary 1 使用文件头里的 $C000。
      c64.queueKeyboard('LOAD"TEST');
      for (let frame = 0; frame < 8; frame++) c64.runFrame();
      c64.queueKeyboard('",8,1\r');
      for (let frame = 0; frame < 300; frame++) c64.runFrame();

      expect(Array.from(c64.bus.ram.subarray(0xc000, 0xc000 + ML_PAYLOAD.length))).toEqual(
        ML_PAYLOAD,
      );
      expect(c64.cpu.pc < 0xee00 || c64.cpu.pc > 0xeeff).toBe(true);
    },
  );
});
