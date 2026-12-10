export interface CrtChip {
  type: number;
  bank: number;
  loadAddress: number;
  data: Uint8Array;
}

export interface CrtImage {
  name: string;
  exrom: number;
  game: number;
  hardwareType: number;
  chips: CrtChip[];
}

const CRT_SIGNATURE = "C64 CARTRIDGE   ";

function u16(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset]! << 8) | bytes[offset + 1]!) & 0xffff;
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

/** 解析 C64 CARTRIDGE 映像；CHIP 包按大端字段读取。 */
export function parseCrt(bytes: Uint8Array): CrtImage {
  if (bytes.length < 0x40) throw new Error("CRT 文件过短");
  const signature = String.fromCharCode(...bytes.subarray(0, 16));
  if (signature !== CRT_SIGNATURE) throw new Error("不是 C64 CARTRIDGE 文件");

  const headerLength = u32(bytes, 0x10);
  if (headerLength < 0x40 || headerLength > bytes.length) {
    throw new Error(`CRT 头长度非法：${headerLength}`);
  }

  const chips: CrtChip[] = [];
  let offset = headerLength;
  while (offset + 16 <= bytes.length) {
    const sig = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    if (sig !== "CHIP") break;
    const packetLength = u32(bytes, offset + 4);
    if (packetLength < 16 || offset + packetLength > bytes.length) {
      throw new Error(`CRT CHIP 包长度非法：${packetLength}`);
    }
    const type = u16(bytes, offset + 8);
    const bank = u16(bytes, offset + 10);
    const loadAddress = u16(bytes, offset + 12);
    const imageSize = u16(bytes, offset + 14);
    if (offset + 16 + imageSize > bytes.length) throw new Error("CRT CHIP 数据截断");
    chips.push({
      type,
      bank,
      loadAddress,
      data: bytes.slice(offset + 16, offset + 16 + imageSize),
    });
    offset += packetLength;
  }
  if (chips.length === 0) throw new Error("CRT 未包含 CHIP 包");

  return {
    name: String.fromCharCode(...bytes.subarray(0x20, 0x40)).replace(/\0.*$/, "").trim(),
    exrom: bytes[0x18]!,
    game: bytes[0x19]!,
    hardwareType: u16(bytes, 0x16),
    chips,
  };
}

/**
 * 简化卡带映射：支持 16K（$8000-$BFFF）、8K 低（$8000）与 8K 高（$A000）。
 * 多 bank 映像默认 bank 0；$DE00/$DE02 写入低 6 位可切换 bank（EasyFlash 风格）。
 */
export class Cartridge {
  readonly image: CrtImage;
  private readonly rom = new Uint8Array(0x4000);
  private readonly mappedLow: boolean;
  private readonly mappedHigh: boolean;
  private bank = 0;

  constructor(image: CrtImage) {
    this.image = image;
    this.mappedLow = image.game === 0;
    this.mappedHigh = image.exrom === 0;
    this.loadBank(0);
  }

  get name(): string {
    return this.image.name;
  }

  get banks(): number {
    return Math.max(1, ...this.image.chips.map((chip) => chip.bank + 1));
  }

  get autostart(): boolean {
    if (!this.mappedLow) return false;
    const signature = String.fromCharCode(...this.rom.subarray(4, 9));
    return signature === "CBM80";
  }

  get entry(): number {
    return 0x8000;
  }

  read(address: number): number | null {
    if (address >= 0x8000 && address <= 0x9fff && this.mappedLow) {
      return this.rom[address - 0x8000]!;
    }
    if (address >= 0xa000 && address <= 0xbfff && this.mappedHigh) {
      return this.rom[address - 0x8000]!;
    }
    return null;
  }

  selectBank(bank: number): void {
    this.bank = Math.max(0, Math.min(this.banks - 1, bank));
    this.loadBank(this.bank);
  }

  get selectedBank(): number {
    return this.bank;
  }

  private loadBank(bank: number): void {
    this.rom.fill(0xff);
    for (const chip of this.image.chips) {
      if (chip.bank !== bank || chip.type !== 0) continue;
      const start = chip.loadAddress - 0x8000;
      if (start < 0 || start >= this.rom.length) continue;
      this.rom.set(chip.data.subarray(0, this.rom.length - start), start);
    }
  }
}
