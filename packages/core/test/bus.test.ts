import { describe, expect, it } from "vitest";
import { Bus, CIA6526, createEmptyRomSet, SID, VICII } from "../src/index.ts";

function makeBus() {
  const roms = createEmptyRomSet();
  roms.kernal.fill(0xea);
  roms.basic.fill(0x11);
  roms.chargen.fill(0x22);

  const colorRam = new Uint8Array(0x400);
  const bus = new Bus(roms, {
    vic: new VICII(),
    sid: new SID(),
    cia1: new CIA6526(),
    cia2: new CIA6526(),
    colorRam,
  });
  return { bus, colorRam };
}

describe("Bus 分页", () => {
  it("默认配置下 BASIC / KERNAL / I/O 可见", () => {
    const { bus } = makeBus();
    expect(bus.processorPort).toBe(0xf7);
    expect(bus.read(0xa000)).toBe(0x11);
    expect(bus.read(0xe000)).toBe(0xea);
    // $D000 默认是 I/O 区，VIC 寄存器初值为 0
    expect(bus.read(0xd000)).toBe(0x00);
  });

  it("CHAREN=0 时 $D000-$DFFF 露出 CHARGEN", () => {
    const { bus } = makeBus();
    bus.write(0x0001, 0x33); // LORAM=1 HIRAM=1 CHAREN=0
    expect(bus.read(0xd000)).toBe(0x22);
  });

  it("LORAM=0 时 BASIC 让位给 RAM", () => {
    const { bus } = makeBus();
    bus.write(0x0001, 0x36); // LORAM=0 HIRAM=1 CHAREN=1
    expect(bus.read(0xa000)).toBe(0x00);
    expect(bus.read(0xe000)).toBe(0xea);
  });

  it("写 ROM 区落到下面的 RAM，切换分页后可见", () => {
    const { bus } = makeBus();
    bus.write(0xa000, 0x42);
    expect(bus.read(0xa000)).toBe(0x11);
    bus.write(0x0001, 0x34); // LORAM=0 HIRAM=1
    expect(bus.read(0xa000)).toBe(0x42);
  });

  it("颜色 RAM 只保留低 4 位", () => {
    const { bus, colorRam } = makeBus();
    bus.write(0xd800, 0xab);
    expect(colorRam[0]).toBe(0x0b);
    expect(bus.read(0xd800)).toBe(0xfb);
  });

  it("I/O 写入到达 VIC 寄存器", () => {
    const { bus } = makeBus();
    bus.write(0xd020, 0x06);
    expect(bus.read(0xd020)).toBe(0x06);
  });
});
