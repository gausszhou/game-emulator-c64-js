import { describe, expect, it } from "vitest";
import { CIA6526 } from "../src/index.ts";

describe("CIA 定时器", () => {
  it("Timer B 倒计时并在 ICR 置 bit1", () => {
    const cia = new CIA6526();
    cia.write(0x06, 100);
    cia.write(0x07, 0);
    cia.write(0x0f, 0x19); // 单次、强制装载、启动
    cia.tick(99);
    expect(cia.read(0x0d) & 0x02).toBe(0);
    cia.tick(1);
    expect(cia.read(0x0d) & 0x02).toBe(0x02);
  });

  it("Timer A 与 Timer B 可同时运行", () => {
    const cia = new CIA6526();
    cia.write(0x04, 50);
    cia.write(0x05, 0);
    cia.write(0x06, 80);
    cia.write(0x07, 0);
    cia.write(0x0e, 0x11);
    cia.write(0x0f, 0x11);
    cia.tick(80);
    const flags = cia.read(0x0d);
    expect(flags & 0x01).toBe(0x01);
    expect(flags & 0x02).toBe(0x02);
  });
});

describe("串行 EOI 支持", () => {
  it("raiseTimerB 置 ICR bit1 供 KERNAL 超时路径读取", () => {
    const cia = new CIA6526();
    cia.raiseTimerB();
    expect(cia.read(0x0d) & 0x02).toBe(0x02);
  });
});
