import { describe, expect, it } from "vitest";
import { C64, CIA6526, IecBus, VIA6522, createEmptyRomSet } from "../src/index.ts";

function attach(): { cia: CIA6526; via: VIA6522; bus: IecBus } {
  const cia = new CIA6526();
  const via = new VIA6522();
  const bus = new IecBus(cia, via);
  cia.portAInput = () => bus.readC64PortA();
  via.portBInput = () => bus.readDrivePortB();
  return { cia, via, bus };
}

describe("IEC 串行总线", () => {
  it("两端释放时 ATN/CLK/DATA 都为高", () => {
    const { cia, via, bus } = attach();
    cia.write(0x02, 0x38); // PA3/4/5 输出
    cia.write(0x00, 0x00); // 三条线都释放（端口位 0）
    via.write(0x02, 0x1a); // PB1/3/4 输出
    via.write(0x00, 0x00); // DATA/CLK/ATNA 都释放

    expect(bus.lines).toEqual({ atn: true, clk: true, data: true });
    expect(via.read(0x00) & 0x01).toBe(0);
    expect(via.read(0x00) & 0x04).toBe(0);
    expect(via.read(0x00) & 0x80).toBe(0);
  });

  it("C64 拉低 CLK，驱动器读到低电平", () => {
    const { cia, via, bus } = attach();
    cia.write(0x02, 0x38);
    cia.write(0x00, 0x10); // PA4 位为 1 → CLK 拉低
    via.write(0x02, 0x1a);
    via.write(0x00, 0x00);

    expect(bus.lines.clk).toBe(false);
    expect(via.read(0x00) & 0x04).toBe(0x04);
    expect(cia.read(0x00) & 0x40).toBe(0x40);
  });

  it("驱动器拉低 DATA，C64 读到低电平", () => {
    const { cia, via, bus } = attach();
    cia.write(0x02, 0x38);
    cia.write(0x00, 0x00);
    via.write(0x02, 0x1a);
    via.write(0x00, 0x02); // PB1 为 1 → DATA 拉低

    expect(bus.lines.data).toBe(false);
    expect(cia.read(0x00) & 0x80).toBe(0x80);
    expect(via.read(0x00) & 0x01).toBe(0x01);
  });

  it("ATN 低时 ATNA 自动把 DATA 拉低", () => {
    const { cia, via, bus } = attach();
    cia.write(0x02, 0x38);
    cia.write(0x00, 0x08); // PA3 为 1 → ATN 拉低
    via.write(0x02, 0x1a);
    via.write(0x00, 0x10); // PB4 开启 ATNA

    expect(bus.lines.atn).toBe(false);
    expect(bus.lines.data).toBe(false);
    expect(via.read(0x00) & 0x01).toBe(0x01);
  });

  it("C64 的 IEC 回调接入真实 CIA2/VIA1", () => {
    const c64 = new C64(createEmptyRomSet());
    c64.cia2.write(0x02, 0x38);
    c64.cia2.write(0x00, 0x00);
    c64.drive.via1.write(0x02, 0x1a);
    c64.drive.via1.write(0x00, 0x00);

    expect(c64.iec.lines).toEqual({ atn: true, clk: true, data: true });
    c64.cia2.write(0x00, 0x10);
    expect(c64.drive.via1.read(0x00) & 0x04).toBe(0x04);
  });
});
