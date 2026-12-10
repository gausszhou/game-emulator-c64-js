import { describe, expect, it } from "vitest";
import { IecTalkSender } from "../src/index.ts";

/** 模拟 C64 的 EE13 位循环：CLK 高沿采样 DATA。 */
function receiveBytes(data: Uint8Array): number[] {
  let dataHigh = true;
  let clkHigh = true;
  let previousClk = true;
  let bits = 0;
  let value = 0;
  let waitLow = false;
  const bytes: number[] = [];

  const sender = new IecTalkSender(
    (low) => {
      dataHigh = !low;
    },
    (low) => {
      clkHigh = !low;
    },
  );
  sender.start(data);

  for (let cycle = 0; cycle < 20_000 && bytes.length < data.length; cycle++) {
    sender.tick(1);
    if (!clkHigh) waitLow = false;
    if (clkHigh && !previousClk && !waitLow) {
      if (dataHigh) value |= 1 << bits;
      bits++;
      if (bits === 8) {
        bytes.push(value & 0xff);
        bits = 0;
        value = 0;
        waitLow = true;
      }
    }
    previousClk = clkHigh;
  }
  return bytes;
}

describe("IEC TALK 发送器", () => {
  it("LSB 优先发送单字节", () => {
    for (const byte of [0x00, 0xc0, 0x2a, 0xff, 0x01, 0x80]) {
      expect(receiveBytes(Uint8Array.from([byte]))).toEqual([byte]);
    }
  });
});
