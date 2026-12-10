import type { RomSet } from "@gausszhou/core";
import { validateRomSet } from "@gausszhou/core";

/** 随宿主分发的默认固件：MEGA65 Open ROMs 通用构建。 */
export const DEFAULT_ROM_FILES = {
  kernal: "kernal_generic.rom",
  basic: "basic_generic.rom",
  chargen: "chargen_openroms.rom",
} as const;

const ROM_KEYWORDS: Array<[keyof RomSet, string[]]> = [
  ["kernal", ["kernal", "kern"]],
  ["basic", ["basic"]],
  ["chargen", ["chargen", "char"]],
];

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} 加载失败（HTTP ${response.status}）`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

export async function loadDefaultRoms(): Promise<RomSet> {
  const base = `${import.meta.env.BASE_URL}roms/`;
  const [kernal, basic, chargen] = await Promise.all([
    fetchBytes(base + DEFAULT_ROM_FILES.kernal),
    fetchBytes(base + DEFAULT_ROM_FILES.basic),
    fetchBytes(base + DEFAULT_ROM_FILES.chargen),
  ]);
  const roms: RomSet = { kernal, basic, chargen };
  validateRomSet(roms);
  return roms;
}

export interface DroppedFiles {
  /** 三个 ROM 齐全时给出可用的固件；否则为 null。 */
  roms: RomSet | null;
  /** 非 ROM 文件（.prg / .d64 / .crt），留给装载路径处理。 */
  images: File[];
}

/** 按文件名关键字识别用户拖入的 ROM，避免依赖文件顺序。 */
export async function parseDroppedFiles(files: File[]): Promise<DroppedFiles> {
  const buckets: Partial<Record<keyof RomSet, Uint8Array>> = {};
  const images: File[] = [];

  for (const file of files) {
    if (!/\.(rom|bin)$/i.test(file.name)) {
      images.push(file);
      continue;
    }
    const name = file.name.toLowerCase();
    const match = ROM_KEYWORDS.find(([, keywords]) =>
      keywords.some((keyword) => name.includes(keyword)),
    );
    if (!match) {
      images.push(file);
      continue;
    }
    buckets[match[0]] = new Uint8Array(await file.arrayBuffer());
  }

  const { kernal, basic, chargen } = buckets;
  if (!kernal || !basic || !chargen) return { roms: null, images };

  const roms: RomSet = { kernal, basic, chargen };
  validateRomSet(roms);
  return { roms, images };
}
