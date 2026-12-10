import type { D64Image } from "../load/d64";
import { encodeBytes } from "./gcr";

export const SECTOR_SYNC_BYTES = 5;
export const SECTOR_HEADER_BYTES = 10;
export const SECTOR_GAP1_BYTES = 9;
export const SECTOR_DATA_BYTES = 325;
export const SECTOR_GAP2_BYTES = 4;
export const SECTOR_BLOCK_BYTES =
  SECTOR_SYNC_BYTES + SECTOR_HEADER_BYTES + SECTOR_GAP1_BYTES +
  SECTOR_SYNC_BYTES + SECTOR_DATA_BYTES + SECTOR_GAP2_BYTES;

/** 单扇区 358 字节 GCR 块：5×FF + 10 字节头 + 9×55 + 5×FF + 325 数据 + 4×55。 */
export function encodeSector(
  track: number,
  sector: number,
  data: Uint8Array,
  id1: number,
  id2: number,
): Uint8Array {
  if (data.length !== 256) {
    throw new Error(`扇区数据必须是 256 字节，实际 ${data.length}`);
  }

  let headerChecksum = track ^ sector ^ id1 ^ id2;
  headerChecksum &= 0xff;
  const header = encodeBytes(
    Uint8Array.from([0x08, headerChecksum, sector, track, id2, id1, 0x0f, 0x0f]),
  );

  let dataChecksum = 0;
  for (const byte of data) dataChecksum ^= byte;
  const payload = new Uint8Array(260);
  payload[0] = 0x07;
  payload.set(data, 1);
  payload[257] = dataChecksum;
  payload[258] = 0;
  payload[259] = 0;

  const block = new Uint8Array(SECTOR_BLOCK_BYTES);
  let offset = 0;
  block.fill(0xff, offset, offset + SECTOR_SYNC_BYTES);
  offset += SECTOR_SYNC_BYTES;
  block.set(header, offset);
  offset += SECTOR_HEADER_BYTES;
  block.fill(0x55, offset, offset + SECTOR_GAP1_BYTES);
  offset += SECTOR_GAP1_BYTES;
  block.fill(0xff, offset, offset + SECTOR_SYNC_BYTES);
  offset += SECTOR_SYNC_BYTES;
  block.set(encodeBytes(payload), offset);
  offset += SECTOR_DATA_BYTES;
  block.fill(0x55, offset, offset + SECTOR_GAP2_BYTES);
  return block;
}

/** 把一整条磁道的所有扇区串成 GCR 流。 */
export function encodeTrack(disk: D64Image, track: number): Uint8Array {
  const sectors = disk.sectorsPerTrack(track);
  if (sectors === 0) throw new Error(`磁道越界：${track}`);
  const { id1, id2 } = disk.diskId();
  const output = new Uint8Array(sectors * SECTOR_BLOCK_BYTES);
  for (let sector = 0; sector < sectors; sector++) {
    const block = encodeSector(
      track,
      sector,
      disk.readSector(track, sector),
      id1,
      id2,
    );
    output.set(block, sector * SECTOR_BLOCK_BYTES);
  }
  return output;
}
