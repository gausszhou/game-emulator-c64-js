import { describe, expect, it } from "vitest";
import { C64, type RomSet } from "@gausszhou/core";
import { deserializeSnapshot, serializeSnapshot } from "./save-state";

function emptyRoms(): RomSet {
  return {
    kernal: new Uint8Array(0x2000),
    basic: new Uint8Array(0x2000),
    chargen: new Uint8Array(0x1000),
  };
}

describe("Web 存档编解码", () => {
  it("TypedArray 往返后仍可恢复机器状态", () => {
    const c64 = new C64(emptyRoms());
    c64.bus.ram[0x1234] = 0x5a;
    c64.cpu.pc = 0x3456;
    c64.cia1.write(0x04, 0x12);
    c64.cia1.write(0x05, 0);
    c64.vic.colorRam[3] = 0x0c;

    const encoded = serializeSnapshot(c64.snapshot());
    const decoded = deserializeSnapshot(encoded);
    expect(decoded.ram).toBeInstanceOf(Uint8Array);
    expect(decoded.vic.colorRam).toBeInstanceOf(Uint8Array);

    c64.restore(decoded);
    expect(c64.bus.ram[0x1234]).toBe(0x5a);
    expect(c64.cpu.pc).toBe(0x3456);
    expect(c64.cia1.read(0x04)).toBe(0x12);
    expect(c64.vic.colorRam[3]).toBe(0x0c);
  });

  it("拒绝损坏的 RAM 数据", () => {
    expect(() => deserializeSnapshot('{"version":1,"ram":[]}')).toThrow("存档 RAM 数据损坏");
  });
});
