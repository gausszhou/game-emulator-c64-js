import { describe, expect, it } from "vitest";
import {
  D64Image,
  Drive1541,
  DriveMechanics,
  SECTOR_BLOCK_BYTES,
  decodeBytes,
  encodeSector,
  encodeTrack,
} from "../src/index.ts";

const HEADER_EXAMPLE = [0x52, 0x54, 0xb5, 0x29, 0x4b, 0x7a, 0x5e, 0x95, 0x55, 0x55];

describe("1541 扇区/整轨 GCR 布局", () => {
  it("扇区头与已知 1541 样例一致", () => {
    const block = encodeSector(1, 0, new Uint8Array(256), 0x58, 0x58);
    expect(Array.from(block.subarray(5, 15))).toEqual(HEADER_EXAMPLE);

    const raw = decodeBytes(Uint8Array.from(HEADER_EXAMPLE), 8);
    expect(Array.from(raw)).toEqual([0x08, 0x01, 0x00, 0x01, 0x58, 0x58, 0x0f, 0x0f]);
  });

  it("单扇区块长度与数据块校验", () => {
    const data = Uint8Array.from({ length: 256 }, (_, index) => index);
    const block = encodeSector(18, 1, data, 0x41, 0x42);
    expect(block).toHaveLength(SECTOR_BLOCK_BYTES);

    expect(block[0]).toBe(0xff);
    expect(block[15]).toBe(0x55);
    expect(block[24]).toBe(0xff);
    expect(block[354]).toBe(0x55);

    const payload = decodeBytes(block.subarray(29, 354), 260);
    expect(payload[0]).toBe(0x07);
    expect(Array.from(payload.subarray(1, 257))).toEqual(Array.from(data));
    let checksum = 0;
    for (const byte of data) checksum ^= byte;
    expect(payload[257]).toBe(checksum);
    expect(payload[258]).toBe(0x00);
    expect(payload[259]).toBe(0x00);
  });

  it("可按旋转角度从轨流读字节", () => {
    const mechanics = new DriveMechanics();
    const track = Uint8Array.from([0xaa, 0x55]);
    mechanics.rotation = 0;
    expect(mechanics.readByte(track)).toBe(0xaa);
    mechanics.rotation = 0.25;
    expect(mechanics.readByte(track)).toBe(0xa5);
    mechanics.rotation = 0.5;
    expect(mechanics.readByte(track)).toBe(0x55);
  });

  it("驱动器挂载 D64 后预生成所有轨流", () => {
    const drive = new Drive1541();
    const disk = drive.mountDisk(new Uint8Array(174848));
    expect(disk.tracks).toBe(35);
    expect(drive.trackStream(1)).toHaveLength(21 * SECTOR_BLOCK_BYTES);
    expect(drive.trackStream(18)).toHaveLength(19 * SECTOR_BLOCK_BYTES);
    expect(drive.trackStream(36)).toBeNull();
  });

  it("整轨长度按该轨扇区数计算", () => {
    const image = new Uint8Array(174848);
    const disk = new D64Image(image);
    expect(encodeTrack(disk, 1)).toHaveLength(21 * SECTOR_BLOCK_BYTES);
    expect(encodeTrack(disk, 18)).toHaveLength(19 * SECTOR_BLOCK_BYTES);
    expect(encodeTrack(disk, 25)).toHaveLength(18 * SECTOR_BLOCK_BYTES);
    expect(encodeTrack(disk, 31)).toHaveLength(17 * SECTOR_BLOCK_BYTES);
  });
});
