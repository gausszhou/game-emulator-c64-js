import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { C64, createEmptyRomSet } from "../src/index.ts";

/**
 * 造一帧同时覆盖多色位图、精灵、精灵拉伸与优先级的画面，
 * 用来锁住渲染器的确定性输出。
 */
function buildDemoFrame(): Uint8ClampedArray {
  const c64 = new C64(createEmptyRomSet());

  // VIC 存储体 2：$8000-$BFFF
  c64.bus.write(0xdd02, 0x3f);
  c64.bus.write(0xdd00, 0xfd);

  c64.bus.write(0xd011, 0x38); // BMM + DEN + RSEL
  c64.bus.write(0xd016, 0x18); // MCM + 40 列
  c64.bus.write(0xd018, 0x18); // 屏幕偏移 $0400，位图偏移 $2000
  c64.bus.write(0xd020, 0x00);
  c64.bus.write(0xd021, 0x06);
  c64.bus.write(0xd022, 0x0a);
  c64.bus.write(0xd023, 0x02);

  for (let row = 0; row < 25; row++) {
    for (let col = 0; col < 40; col++) {
      for (let pixelRow = 0; pixelRow < 8; pixelRow++) {
        let data = 0;
        for (let pair = 0; pair < 4; pair++) {
          const px = col * 8 + pair * 2;
          const py = row * 8 + pixelRow;
          const distance = Math.hypot(px * 0.5 - 80, py - 100);
          data |= (Math.floor(distance / 9) & 3) << (6 - pair * 2);
        }
        c64.bus.write(0xa000 + row * 320 + col * 8 + pixelRow, data);
      }
      c64.bus.write(0x8400 + row * 40 + col, (((row + col) % 16) << 4) | ((row * 3 + col) % 16));
      c64.bus.write(0xd800 + row * 40 + col, (col + row * 2) % 16);
    }
  }

  const spriteColors = [0x01, 0x07, 0x02];
  for (let sprite = 0; sprite < 3; sprite++) {
    c64.bus.write(0x87f8 + sprite, 0x20 + sprite); // 数据在 $8800
    for (let row = 0; row < 21; row++) {
      let bits = 0;
      for (let pixel = 0; pixel < 24; pixel++) {
        const dx = pixel - 11.5;
        const dy = row - 10;
        if (dx * dx + dy * dy <= 100) bits |= 1 << (23 - pixel);
      }
      const address = 0x8800 + sprite * 64 + row * 3;
      c64.bus.write(address, (bits >> 16) & 0xff);
      c64.bus.write(address + 1, (bits >> 8) & 0xff);
      c64.bus.write(address + 2, bits & 0xff);
    }
    c64.bus.write(0xd000 + sprite * 2, 60 + sprite * 80);
    c64.bus.write(0xd001 + sprite * 2, 70 + sprite * 20);
    c64.bus.write(0xd027 + sprite, spriteColors[sprite]!);
  }
  c64.bus.write(0xd015, 0x07);
  c64.bus.write(0xd01d, 0x02); // 中间精灵纵向拉伸

  return c64.runFrame();
}

describe("VIC-II 渲染快照", () => {
  it("多色位图 + 三个精灵的整帧输出稳定", () => {
    const hash = createHash("sha256").update(buildDemoFrame()).digest("hex");
    expect(hash).toBe("d11934778b1dbc6be0ea06c172ba7b43c9edaaec3c9397d681a438f527428c7e");
  });
});
