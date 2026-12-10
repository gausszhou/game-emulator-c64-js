/**
 * 1541 的 4→5 GCR 编码。
 *
 * 每个 4 位半字节映射到 5 位码，保证任意相邻 1 之间最多 4 个 0，
 * 便于驱动器用边沿间隔恢复时钟。256 字节扇区编码后正好 320 字节。
 */
export const GCR_ENCODE = Object.freeze([
  0x0a, 0x0b, 0x12, 0x13, 0x0e, 0x0f, 0x16, 0x17,
  0x09, 0x19, 0x1a, 0x1b, 0x0d, 0x1d, 0x1e, 0x15,
]) as readonly number[];

export const GCR_DECODE = (() => {
  const table = new Int8Array(32).fill(-1);
  GCR_ENCODE.forEach((code, nibble) => {
    table[code] = nibble;
  });
  return table;
})();

/** 把半字节流（每项 0..15）编码为 5-bit 连续位流。 */
export function encodeNibbles(nibbles: readonly number[]): Uint8Array {
  const output: number[] = [];
  let accumulator = 0;
  let bits = 0;

  for (const nibble of nibbles) {
    if (nibble < 0 || nibble > 15) {
      throw new Error(`非法半字节：${nibble}`);
    }
    accumulator = (accumulator << 5) | GCR_ENCODE[nibble]!;
    bits += 5;
    while (bits >= 8) {
      output.push((accumulator >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (bits > 0) output.push((accumulator << (8 - bits)) & 0xff);
  return Uint8Array.from(output);
}

/** 把 GCR 位流解回半字节；遇到非法 5-bit 码时抛错。 */
export function decodeNibbles(gcr: Uint8Array, count: number): number[] {
  const output: number[] = [];
  let accumulator = 0;
  let bits = 0;
  let index = 0;

  while (output.length < count) {
    while (bits < 5) {
      if (index >= gcr.length) {
        throw new Error(`GCR 数据不足：需要 ${count} 个半字节`);
      }
      accumulator = (accumulator << 8) | gcr[index++]!;
      bits += 8;
    }
    const code = (accumulator >>> (bits - 5)) & 0x1f;
    bits -= 5;
    const nibble = GCR_DECODE[code]!;
    if (nibble < 0) {
      throw new Error(`非法 GCR 码：$${code.toString(16).padStart(2, "0")}`);
    }
    output.push(nibble);
  }
  return output;
}

/** 字节 → GCR（高半字节在前），256 字节得到 320 字节。 */
export function encodeBytes(data: Uint8Array): Uint8Array {
  const nibbles: number[] = [];
  for (const byte of data) {
    nibbles.push(byte >> 4, byte & 0x0f);
  }
  return encodeNibbles(nibbles);
}

/** GCR → 字节；`byteCount` 决定输出长度。 */
export function decodeBytes(gcr: Uint8Array, byteCount: number): Uint8Array {
  const nibbles = decodeNibbles(gcr, byteCount * 2);
  const output = new Uint8Array(byteCount);
  for (let index = 0; index < byteCount; index++) {
    output[index] = (nibbles[index * 2]! << 4) | nibbles[index * 2 + 1]!;
  }
  return output;
}
