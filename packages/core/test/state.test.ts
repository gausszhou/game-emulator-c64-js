import { describe, expect, it } from "vitest";
import { C64, type RomSet } from "../src/index.ts";

function emptyRoms(): RomSet {
  return {
    kernal: new Uint8Array(0x2000),
    basic: new Uint8Array(0x2000),
    chargen: new Uint8Array(0x1000),
  };
}

describe("C64 存档状态", () => {
  it("恢复 RAM、CPU、CIA、VIC、SID 与端口", () => {
    const c64 = new C64(emptyRoms());
    c64.bus.ram[0x1234] = 0x5a;
    c64.cpu.a = 0x42;
    c64.cpu.x = 0x17;
    c64.cpu.pc = 0x3456;
    c64.cpu.status = 0x31;
    c64.cia1.write(0x04, 0x12);
    c64.cia1.write(0x05, 0x00);
    c64.cia1.write(0x0e, 0x01);
    c64.cia2.write(0x00, 0x3f);
    c64.vic.write(0x20, 0x0e);
    c64.vic.colorRam[3] = 0x0c;
    c64.sid.write(0x18, 0x0f);
    c64.bus.write(0x0000, 0x3f);
    c64.bus.write(0x0001, 0x37);

    const saved = c64.snapshot();
    expect(saved.ram[0x1234]).toBe(0x5a);
    expect(saved.cpu.pc).toBe(0x3456);

    c64.bus.ram[0x1234] = 0;
    c64.cpu.a = 0;
    c64.cpu.pc = 0;
    c64.cia1.write(0x04, 0);
    c64.cia1.write(0x05, 0);
    c64.vic.write(0x20, 0);
    c64.vic.colorRam[3] = 0;
    c64.sid.write(0x18, 0);

    c64.restore(saved);
    expect(c64.bus.ram[0x1234]).toBe(0x5a);
    expect(c64.cpu.a).toBe(0x42);
    expect(c64.cpu.x).toBe(0x17);
    expect(c64.cpu.pc).toBe(0x3456);
    expect(c64.cpu.status).toBe(0x31);
    expect(c64.cia1.read(0x04)).toBe(0x12);
    expect(c64.vic.registers[0x20]).toBe(0x0e);
    expect(c64.vic.colorRam[3]).toBe(0x0c);
    expect(c64.sid.registers[0x18]).toBe(0x0f);
    expect(c64.bus.read(0x0001)).toBe(0xf7);
  });

  it("快照是深拷贝，修改原机不影响存档", () => {
    const c64 = new C64(emptyRoms());
    c64.bus.ram[0x2000] = 1;
    const saved = c64.snapshot();
    c64.bus.ram[0x2000] = 2;
    expect(saved.ram[0x2000]).toBe(1);

    c64.bus.ram[0x2000] = 3;
    c64.restore(saved);
    expect(c64.bus.ram[0x2000]).toBe(1);
  });

  it("拒绝未知存档版本", () => {
    const c64 = new C64(emptyRoms());
    const saved = c64.snapshot();
    expect(() => c64.restore({ ...saved, version: 2 as 1 })).toThrow("不支持的存档版本");
  });
});
