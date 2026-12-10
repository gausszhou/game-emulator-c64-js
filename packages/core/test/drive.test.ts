import { describe, expect, it } from "vitest";
import { C64, PAL, type RomSet } from "../src/index.ts";
import { DRIVE_ROM_SIZE, Drive1541 } from "../src/index.ts";

function makeRom(code: number[], resetAddress = 0xc000): Uint8Array {
  const rom = new Uint8Array(DRIVE_ROM_SIZE);
  rom.set(code, 0);
  rom[0x3ffc] = resetAddress & 0xff;
  rom[0x3ffd] = resetAddress >> 8;
  return rom;
}

describe("1541 驱动器骨架", () => {
  it("从 DOS ROM 复位向量开始执行，可写 RAM 与 VIA", () => {
    const drive = new Drive1541();
    // LDA #$2A; STA $0200; LDA #$55; STA $1C01; JMP $C00F
    const code = [
      0xa9, 0x2a, 0x8d, 0x00, 0x02,
      0xa9, 0x55, 0x8d, 0x01, 0x1c,
      0x4c, 0x0f, 0xc0,
    ];
    drive.loadRom(makeRom(code));

    expect(drive.hasRom).toBe(true);
    expect(drive.cpu.pc).toBe(0xc000);

    drive.tick(100);
    expect(drive.ram[0x0200]).toBe(0x2a);
    expect(drive.via2.registers[1]).toBe(0x55);
    expect(drive.elapsedCycles).toBe(100);
  });

  it("地址译码：RAM、两个 VIA 与 ROM", () => {
    const drive = new Drive1541();
    drive.loadRom(makeRom([]));

    drive.write(0x0123, 0x5a);
    expect(drive.read(0x0123)).toBe(0x5a);

    drive.write(0x1801, 0x42);
    expect(drive.via1.registers[1]).toBe(0x42);
    drive.write(0x1c01, 0x24);
    expect(drive.via2.registers[1]).toBe(0x24);

    expect(drive.read(0xc000)).toBe(0);
    expect(drive.read(0x8000)).toBe(0xff);
  });

  it("未装载 ROM 时只累计周期，不执行 CPU", () => {
    const drive = new Drive1541();
    drive.tick(100);
    expect(drive.cpu.pc).toBe(0xffff);
    expect(drive.elapsedCycles).toBe(100);
  });

  it("拒绝非 16KB 的 DOS ROM", () => {
    const drive = new Drive1541();
    expect(() => drive.loadRom(new Uint8Array(0x2000))).toThrow(/尺寸错误/);
  });
});


describe("C64 与 1541 周期同步", () => {
  it("每帧驱动器推进与 C64 相同的周期数", () => {
    const roms: RomSet = {
      kernal: new Uint8Array(0x2000),
      basic: new Uint8Array(0x2000),
      chargen: new Uint8Array(0x1000),
    };
    const c64 = new C64(roms);
    for (let frame = 0; frame < 3; frame++) c64.runFrame();
    expect(c64.drive.elapsedCycles).toBe(PAL.cyclesPerLine * PAL.linesPerFrame * 3);
  });
});

describe("真驱动器状态兼容", () => {
  it("true 模式屏蔽 $90 的设备不存在位，trap 模式恢复", () => {
    const roms: RomSet = {
      kernal: new Uint8Array(0x2000),
      basic: new Uint8Array(0x2000),
      chargen: new Uint8Array(0x1000),
    };
    const c64 = new C64(roms);
    c64.setDriveMode("true");
    c64.bus.write(0x90, 0x80);
    expect(c64.bus.read(0x90)).toBe(0);
    c64.setDriveMode("trap");
    c64.bus.write(0x90, 0x80);
    expect(c64.bus.read(0x90)).toBe(0x80);
  });
});
