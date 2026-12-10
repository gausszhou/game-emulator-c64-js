import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, IecCommandDecoder, createEmptyRomSet } from "../src/index.ts";

describe("IEC ATN 命令解析", () => {
  it("解析 LISTEN/TALK/UNLISTEN/UNTALK", () => {
    const decoder = new IecCommandDecoder();
    expect(decoder.feed(0x28)).toEqual([{ type: "listen", device: 8 }]);
    expect(decoder.feed(0x6f)).toEqual([
      { type: "secondary", device: 8, command: 0x60, channel: 0x0f },
    ]);
    expect(decoder.feed(0x41)).toEqual([{ type: "data", byte: 0x41 }]);
    expect(decoder.feed(0x3f)).toEqual([{ type: "unlisten" }]);

    expect(decoder.feed(0x48)).toEqual([{ type: "talk", device: 8 }]);
    expect(decoder.feed(0x60)).toEqual([
      { type: "secondary", device: 8, command: 0x60, channel: 0x00 },
    ]);
    expect(decoder.feed(0x5f)).toEqual([{ type: "untalk" }]);
  });

  it("OPEN secondary 0xF0 后的字节是文件名", () => {
    const decoder = new IecCommandDecoder();
    decoder.feed(0x28);
    expect(decoder.feed(0xf0)).toEqual([
      { type: "secondary", device: 8, command: 0xf0, channel: 0x00 },
    ]);
    expect(decoder.feed(0x2a)).toEqual([{ type: "data", byte: 0x2a }]);
    expect(decoder.feed(0x3f)).toEqual([{ type: "unlisten" }]);
  });
});

describe("DriveIec 接入", () => {
  it("ATN 拉低时驱动器拉低 DATA 应答，释放 ATN 后恢复", () => {
    const c64 = new C64(createEmptyRomSet());
    c64.cia2.write(0x02, 0x08); // ATN 输出
    c64.cia2.write(0x00, 0x08); // ATN 低

    expect(c64.iec.lines.atn).toBe(false);
    expect(c64.iec.lines.data).toBe(false);
    expect(c64.drive.via1.registers[0]! & 0x02).toBe(0x02);

    c64.cia2.write(0x00, 0x00); // 释放 ATN
    expect(c64.iec.lines.atn).toBe(true);
    expect(c64.drive.via1.registers[0]! & 0x02).toBe(0);
  });
});

const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);
const hasOfficial =
  existsSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR))) &&
  existsSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)));

function bootOfficial(c64: C64): void {
  for (let frame = 0; frame < 400; frame++) c64.runFrame();
}

describe("真实 KERNAL IEC 命令流", () => {
  it("LOAD\"*\",8 会先发送 LISTEN 8 与 OPEN secondary $F0", { timeout: 30_000 }, async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const webDir = new URL("../../../apps/web/public/roms/", import.meta.url);
    const roms = {
      kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal_generic.rom", webDir)))),
      basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic_generic.rom", webDir)))),
      chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", webDir)))),
    };
    const c64 = new C64(roms);
    for (let frame = 0; frame < 400; frame++) c64.runFrame();
    c64.queueKeyboard('LOAD"*",8\r');
    for (let frame = 0; frame < 160; frame++) c64.runFrame();

    expect(c64.driveIec.received.slice(0, 2)).toEqual([0x28, 0xf0]);
    expect(c64.driveIec.events.slice(0, 2)).toEqual([
      { type: "listen", device: 8 },
      { type: "secondary", device: 8, command: 0xf0, channel: 0 },
    ]);
  });

  it.skipIf(!hasOfficial)(
    "官方 KERNAL 发送完整的 OPEN/TALK 命令序列",
    { timeout: 30_000 },
    () => {
      const webDir = new URL("../../../apps/web/public/roms/", import.meta.url);
      const c64 = new C64({
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", webDir)))),
      });
      bootOfficial(c64);
      c64.queueKeyboard('LOAD"*",8\r');
      for (let frame = 0; frame < 160; frame++) c64.runFrame();

      expect(c64.driveIec.received.slice(0, 5)).toEqual([0x28, 0xf0, 0x3f, 0x48, 0x60]);
      expect(c64.driveIec.events.slice(-2)).toEqual([
        { type: "talk", device: 8 },
        { type: "secondary", device: 8, command: 0x60, channel: 0 },
      ]);
    },
  );
});

describe("真实 KERNAL TALK 数据通道", () => {
  const webDir = new URL("../../../apps/web/public/roms/", import.meta.url);

  it.skipIf(!hasOfficial)(
    "官方 KERNAL 通过 TALK 完成 LOAD 并置 EOI",
    { timeout: 30_000 },
    () => {
      const c64 = new C64({
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", webDir)))),
      });
      bootOfficial(c64);
      // 前两字节是 PRG 装载地址 $0801；KERNAL 在 secondary 0 时忽略它并写到 BASIC 起始。
      c64.driveIec.setTalkData(Uint8Array.from([0x01, 0x08, 0x0b, 0x08, 0x0a, 0x00, 0x00]));
      c64.queueKeyboard('LOAD"*",8\r');
      for (let frame = 0; frame < 200; frame++) c64.runFrame();

      // 成功关闭后 BASIC 会重链接空程序，首字节从 0x0b 变为 0x07。
      expect(Array.from(c64.bus.ram.subarray(0x0801, 0x0805))).toEqual([0x07, 0x08, 0x0a, 0x00]);
      // 已从串行位循环返回 KERNAL 空闲路径，且 EOI 状态位已置位。
      expect(c64.cpu.pc < 0xee00 || c64.cpu.pc > 0xeeff).toBe(true);
      expect(c64.bus.read(0x90)).toBe(0x40);
    },
  );
});
