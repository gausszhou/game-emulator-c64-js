/** D64 目录项。 */
export interface D64Entry {
  /** 文件名（PETSCII 近似转 ASCII，去掉尾部 0xA0）。 */
  name: string;
  /** 原始文件类型字节；低 3 位是类型，0x80 表示已关闭。 */
  type: number;
  /** 文件首扇区。 */
  track: number;
  sector: number;
  /** 占用块数（254 字节一块）。 */
  blocks: number;
}

const DIRECTORY_TRACK = 18;
const DIRECTORY_SECTOR = 1;

/**
 * 1541 磁盘映像（D64）。
 *
 * 只做只读解析：目录链、文件链与扇区寻址。GCR、磁头与 IEC 时序不在这一层，
 * 它们属于 M6 的真驱动器。
 */
export class D64Image {
  readonly bytes: Uint8Array;
  readonly tracks: number;

  constructor(bytes: Uint8Array) {
    if (bytes.length < 174848) {
      throw new Error(`D64 文件过小：${bytes.length} 字节（35 轨至少 174848）`);
    }
    this.bytes = bytes;
    this.tracks = bytes.length >= 196608 ? 40 : 35;
  }

  sectorsPerTrack(track: number): number {
    if (track < 1 || track > this.tracks) return 0;
    if (track <= 17) return 21;
    if (track <= 24) return 19;
    if (track <= 30) return 18;
    return 17;
  }

  offset(track: number, sector: number): number {
    if (track < 1 || track > this.tracks) {
      throw new Error(`磁道越界：${track}`);
    }
    if (sector < 0 || sector >= this.sectorsPerTrack(track)) {
      throw new Error(`扇区越界：${track}/${sector}`);
    }
    let offset = 0;
    for (let t = 1; t < track; t++) {
      offset += this.sectorsPerTrack(t) * 256;
    }
    return offset + sector * 256;
  }

  readSector(track: number, sector: number): Uint8Array {
    const offset = this.offset(track, sector);
    return this.bytes.subarray(offset, offset + 256);
  }

  /** 磁盘名（18/0 的 0x90 起 16 字节）。 */
  diskName(): string {
    const sector = this.readSector(DIRECTORY_TRACK, 0);
    return petsciiToAscii(sector.subarray(0x90, 0xa0));
  }

  /** 磁盘 ID（18/0 的 0xA2/0xA3）；用于 GCR 扇区头。 */
  diskId(): { id1: number; id2: number } {
    const sector = this.readSector(DIRECTORY_TRACK, 0);
    return { id1: sector[0xa2]!, id2: sector[0xa3]! };
  }

  listDirectory(): D64Entry[] {
    const entries: D64Entry[] = [];
    let track = DIRECTORY_TRACK;
    let sector = DIRECTORY_SECTOR;
    let guard = 0;

    while (track !== 0 && guard++ < 64) {
      const block = this.readSector(track, sector);
      for (let slot = 0; slot < 8; slot++) {
        const offset = slot * 32;
        const type = block[offset + 2]!;
        if ((type & 0x07) === 0) continue;
        const firstTrack = block[offset + 3]!;
        if (firstTrack === 0) continue;
        entries.push({
          name: petsciiToAscii(block.subarray(offset + 5, offset + 21)),
          type,
          track: firstTrack,
          sector: block[offset + 4]!,
          blocks: block[offset + 30]! | (block[offset + 31]! << 8),
        });
      }
      track = block[0]!;
      sector = block[1]!;
    }

    return entries;
  }

  find(name: string): D64Entry | null {
    const pattern = name.trim();
    const entries = this.listDirectory();
    if (pattern === "" || pattern === "*") {
      return entries.find((entry) => (entry.type & 0x07) === 2) ?? entries[0] ?? null;
    }
    return entries.find((entry) => matches(pattern, entry.name)) ?? null;
  }

  /** 按扇区链读出文件内容（含 PRG 的装载地址）。 */
  readFile(entry: D64Entry): Uint8Array {
    const chunks: Uint8Array[] = [];
    let track = entry.track;
    let sector = entry.sector;
    let guard = 0;

    while (track !== 0 && guard++ < 2048) {
      const block = this.readSector(track, sector);
      chunks.push(block.subarray(2));
      track = block[0]!;
      sector = block[1]!;
    }

    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.length;
    }
    return data;
  }
}

export function petsciiToAscii(bytes: Uint8Array): string {
  let result = "";
  for (const byte of bytes) {
    if (byte === 0x00 || byte === 0xa0) {
      result += " ";
      continue;
    }
    if (byte >= 0xc1 && byte <= 0xda) {
      result += String.fromCharCode(byte - 0x80);
      continue;
    }
    if (byte >= 0x41 && byte <= 0x5a) {
      result += String.fromCharCode(byte);
      continue;
    }
    if (byte >= 0x61 && byte <= 0x7a) {
      result += String.fromCharCode(byte - 0x20);
      continue;
    }
    result += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : "?";
  }
  return result.replace(/ +$/, "");
}

function matches(pattern: string, name: string): boolean {
  const upperPattern = pattern.toUpperCase();
  const upperName = name.toUpperCase();
  const regex = new RegExp(
    "^" +
      upperPattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".") +
      "$",
  );
  return regex.test(upperName);
}
