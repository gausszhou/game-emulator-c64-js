import type { RomSet } from "../types";

export const ROM_SIZES = {
  kernal: 0x2000,
  basic: 0x2000,
  chargen: 0x1000,
} as const;

export const ROM_NAMES = {
  kernal: "KERNAL",
  basic: "BASIC",
  chargen: "CHARGEN",
} as const;

/**
 * 校验 ROM 集。尺寸是硬约束：KERNAL/BASIC 各 8K，CHARGEN 4K；
 * 哈希校验由宿主在 Web Crypto 里做（core 保持无 DOM、无 Node 依赖）。
 */
export function validateRomSet(roms: RomSet): void {
  for (const key of Object.keys(ROM_SIZES) as Array<keyof RomSet>) {
    const expected = ROM_SIZES[key];
    const actual = roms[key].length;
    if (actual !== expected) {
      throw new Error(
        `${ROM_NAMES[key]} ROM 尺寸错误：期望 ${expected} 字节，实际 ${actual} 字节`,
      );
    }
  }
}

/** 生成全零 ROM 集，仅用于单元测试与骨架自检。 */
export function createEmptyRomSet(): RomSet {
  return {
    kernal: new Uint8Array(ROM_SIZES.kernal),
    basic: new Uint8Array(ROM_SIZES.basic),
    chargen: new Uint8Array(ROM_SIZES.chargen),
  };
}
