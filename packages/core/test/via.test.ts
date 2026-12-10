import { describe, expect, it } from "vitest";
import { VIA6522 } from "../src/index.ts";

describe("6522 VIA", () => {
  it("端口 DDR 决定输出锁存与外部输入的混合", () => {
    const via = new VIA6522();
    via.write(0x03, 0x0f); // DDRA：低 4 位输出
    via.write(0x01, 0x05); // ORA 输出锁存
    via.portAInput = () => 0xa0;
    expect(via.read(0x01)).toBe(0xa5);
  });

  it("T1 自由运行触发 IFR/IER 中断线", () => {
    const via = new VIA6522();
    via.write(0x0b, 0x40); // ACR：T1 free-run
    via.write(0x04, 0x09); // latch low
    via.write(0x05, 0x00); // latch high + start
    via.write(0x0e, 0xc0); // 使能 T1 中断

    via.tick(9);
    expect(via.irq).toBe(false);
    via.tick(1);
    expect(via.irq).toBe(true);

    const ifr = via.read(0x0d);
    expect(ifr & 0x40).toBe(0x40);
    expect(ifr & 0x80).toBe(0x80);
    expect(via.irq).toBe(false);
  });

  it("T2 是一次性定时器", () => {
    const via = new VIA6522();
    via.write(0x08, 0x04);
    via.write(0x09, 0x00);
    via.write(0x0e, 0xa0); // 使能 T2

    via.tick(4);
    expect(via.irq).toBe(false);
    via.tick(1);
    expect(via.irq).toBe(true);

    via.read(0x0d);
    via.tick(10);
    expect(via.irq).toBe(false);
  });
});
