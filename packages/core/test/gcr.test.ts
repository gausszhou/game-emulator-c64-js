import { describe, expect, it } from "vitest";
import {
  DRIVE_CYCLES_PER_REVOLUTION,
  Drive1541,
  DriveMechanics,
  GCR_DECODE,
  GCR_ENCODE,
  decodeBytes,
  decodeNibbles,
  encodeBytes,
  encodeNibbles,
} from "../src/index.ts";

describe("1541 GCR 编解码", () => {
  it("编码表与解码表互逆", () => {
    expect(GCR_ENCODE).toHaveLength(16);
    for (let nibble = 0; nibble < 16; nibble++) {
      expect(GCR_DECODE[GCR_ENCODE[nibble]!]).toBe(nibble);
    }
  });

  it("256 字节编码成 320 字节并可完整还原", () => {
    const data = Uint8Array.from({ length: 256 }, (_, index) => index);
    const gcr = encodeBytes(data);
    expect(gcr).toHaveLength(320);
    expect(Array.from(decodeBytes(gcr, 256))).toEqual(Array.from(data));
  });

  it("半字节流与位流往返", () => {
    const nibbles = [0x0, 0xf, 0x5, 0xa, 0x3, 0xc];
    expect(decodeNibbles(encodeNibbles(nibbles), nibbles.length)).toEqual(nibbles);
  });

  it("拒绝非法 GCR 码", () => {
    expect(() => decodeNibbles(Uint8Array.from([0x00]), 1)).toThrow(/非法 GCR/);
  });
});

describe("1541 旋转与磁头步进", () => {
  it("步进相位驱动磁道上下移动并夹在 1..35", () => {
    const mechanics = new DriveMechanics();
    mechanics.writePortB(0x05); // phase 1，向上
    expect(mechanics.track).toBe(2);
    mechanics.writePortB(0x06); // phase 2
    expect(mechanics.track).toBe(3);
    mechanics.writePortB(0x07); // phase 3
    expect(mechanics.track).toBe(4);
    mechanics.writePortB(0x04); // phase 0
    expect(mechanics.track).toBe(5);
    mechanics.writePortB(0x03); // phase 3，向下
    expect(mechanics.track).toBe(4);

    for (let index = 0; index < 50; index++) mechanics.writePortB(0x05);
    expect(mechanics.track).toBeLessThanOrEqual(35);
    for (let index = 0; index < 50; index++) mechanics.writePortB(0x07);
    expect(mechanics.track).toBeGreaterThanOrEqual(1);
  });

  it("电机开启后按 300 RPM 累计旋转", () => {
    const mechanics = new DriveMechanics();
    mechanics.writePortB(0x04); // 电机开，相位 0
    mechanics.tick(DRIVE_CYCLES_PER_REVOLUTION / 4);
    expect(mechanics.rotation).toBeCloseTo(0.25, 5);
    mechanics.tick(DRIVE_CYCLES_PER_REVOLUTION * 0.75);
    expect(mechanics.rotation).toBeCloseTo(0.0, 5);
  });

  it("写保护通过 VIA2 端口 B bit4 回读", () => {
    const mechanics = new DriveMechanics();
    mechanics.writeProtected = true;
    expect(mechanics.readPortB()).toBe(0x10);
  });

  it("Drive1541 的 VIA2 输出接到机械层", () => {
    const drive = new Drive1541();
    drive.via2.write(0x02, 0x0f); // DDRB 输出
    drive.via2.write(0x00, 0x04); // 电机开
    drive.tick(DRIVE_CYCLES_PER_REVOLUTION / 4);
    expect(drive.mechanics.motorOn).toBe(true);
    expect(drive.mechanics.rotation).toBeCloseTo(0.25, 3);
  });
});
