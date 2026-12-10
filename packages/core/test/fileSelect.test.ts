import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, type RomSet } from "../src/index.ts";

const WEB_ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);
const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);
const hasOfficial =
  existsSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR))) &&
  existsSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)));

/** 两个 PRG：AAAA→$C000、BBBB→$C100。 */
function twoFileDisk(): Uint8Array {
  const image = new Uint8Array(174848);
  const sectorsPerTrack = (track: number): number =>
    track <= 17 ? 21 : track <= 24 ? 19 : track <= 30 ? 18 : 17;
  const offset = (track: number, sector: number): number => {
    let result = 0;
    for (let t = 1; t < track; t++) result += sectorsPerTrack(t) * 256;
    return result + sector * 256;
  };
  const put = (track: number, sector: number, file: Uint8Array): void => {
    const base = offset(track, sector);
    image[base] = 0;
    image[base + 1] = 0;
    image.set(file.subarray(0, 254), base + 2);
  };
  put(17, 0, Uint8Array.from([0x00, 0xc0, 0xaa, 0xaa, 0xaa]));
  put(17, 2, Uint8Array.from([0x00, 0xc1, 0xbb, 0xbb, 0xbb]));

  const dir = offset(18, 1);
  image[dir + 1] = 0xff;
  const entry = (slot: number, name: string, track: number, sector: number): void => {
    const base = dir + slot * 32;
    image[base + 1] = 0xff;
    image[base + 2] = 0x82;
    image[base + 3] = track;
    image[base + 4] = sector;
    for (let index = 0; index < name.length; index++) image[base + 5 + index] = name.charCodeAt(index);
    image[base + 30] = 1;
  };
  entry(0, "AAAA", 17, 0);
  entry(1, "BBBB", 17, 2);
  return image;
}

describe("真驱动器按名选文件", () => {
  it.skipIf(!hasOfficial)("LOAD\"BBBB\",8,1 选中第二个文件", { timeout: 30_000 }, () => {
    const roms: RomSet = {
      kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
      basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
      chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
    };
    const c64 = new C64(roms);
    for (let frame = 0; frame < 400; frame++) c64.runFrame();

    c64.setDriveMode("true");
    c64.mountDisk(twoFileDisk());
    c64.queueText('LOAD"BBBB",8,1\r');
    for (let frame = 0; frame < 300; frame++) c64.runFrame();

    expect(c64.bus.ram[0xc100]).toBe(0xbb);
    expect(c64.bus.ram[0xc000]).not.toBe(0xaa);
  });
});

const SCREEN_TEXT = "@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑← !\"#$%&'()*+,-./0123456789:;<=>?";

function screenText(c64: C64): string {
  let text = "";
  for (let index = 0; index < 1000; index++) {
    text += SCREEN_TEXT[c64.bus.ram[0x0400 + index]!] ?? "·";
  }
  return text;
}

describe("真驱动器目录", () => {
  it.skipIf(!hasOfficial)("LOAD\"$\",8 后 LIST 显示两个文件", { timeout: 30_000 }, () => {
    const roms: RomSet = {
      kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
      basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
      chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
    };
    const c64 = new C64(roms);
    for (let frame = 0; frame < 400; frame++) c64.runFrame();

    c64.setDriveMode("true");
    c64.mountDisk(twoFileDisk());
    c64.queueText('LOAD"$",8\r');
    for (let frame = 0; frame < 300; frame++) c64.runFrame();
    c64.queueText("LIST\r");
    for (let frame = 0; frame < 300; frame++) c64.runFrame();

    const text = screenText(c64);
    expect(text).toContain("AAAA");
    expect(text).toContain("BBBB");
  });
});
