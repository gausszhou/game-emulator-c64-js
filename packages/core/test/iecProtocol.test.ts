import { describe, expect, it } from "vitest";
import { IecByteReceiver, type IecLines } from "../src/index.ts";

function makeReceiver() {
  let lines: IecLines = { atn: true, clk: true, data: true };
  let dataLow = false;
  const receiver = new IecByteReceiver(
    () => lines,
    (low) => {
      dataLow = low;
    },
  );
  return {
    receiver,
    lines: (next: Partial<IecLines>) => {
      lines = { ...lines, ...next };
    },
    dataLow: () => dataLow,
  };
}

/** 模拟控制器在 ATN 低时发送一个字节（LSB 在前）。 */
function sendByte(
  harness: ReturnType<typeof makeReceiver>,
  value: number,
  handshake = true,
): number[] {
  const completed: number[] = [];
  harness.lines({ atn: false, clk: false, data: true });
  completed.push(...harness.receiver.update());
  if (handshake) {
    harness.lines({ clk: true, data: true });
    completed.push(...harness.receiver.update());
  }
  for (let bit = 0; bit < 8; bit++) {
    harness.lines({ clk: false });
    completed.push(...harness.receiver.update());
    harness.lines({ clk: true, data: ((value >> bit) & 1) === 1 });
    completed.push(...harness.receiver.update());
  }
  return completed;
}

describe("IEC 字节接收", () => {
  it("按 CLK 上升沿采样 LSB 优先的 8 位", () => {
    const harness = makeReceiver();
    const bytes = sendByte(harness, 0xa5, true);
    expect(bytes).toEqual([0xa5]);
    expect(harness.dataLow()).toBe(true);
  });

  it("字节结束时拉低 DATA，下一字节 CLK 上升沿释放", () => {
    const harness = makeReceiver();
    sendByte(harness, 0x01);
    expect(harness.dataLow()).toBe(true);
    harness.lines({ clk: false });
    harness.receiver.update();
    expect(harness.dataLow()).toBe(true);
    harness.lines({ clk: true });
    harness.receiver.update();
    expect(harness.dataLow()).toBe(false);
  });

  it("ATN 释放时复位未完成的字节", () => {
    const harness = makeReceiver();
    harness.lines({ atn: false, clk: false, data: true });
    harness.receiver.update();
    harness.lines({ clk: true, data: true });
    harness.receiver.update();
    expect(harness.receiver.pendingAck).toBe(false);
    harness.lines({ atn: true });
    harness.receiver.update();
    expect(harness.receiver.update()).toEqual([]);
  });
});
