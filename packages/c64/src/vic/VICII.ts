import { SCREEN, VISIBLE_FIRST_LINE, type FrameBuffer } from "../types";
import { PALETTE } from "./Palette";

/**
 * MOS 6569（PAL VIC-II）。
 *
 * M0 只实现寄存器读写与背景色填充；文本/位图/精灵的行级渲染在 M3 落地。
 */
export class VICII {
  /** $D000-$D03F，共 64 个寄存器。 */
  readonly registers = new Uint8Array(0x40);
  readonly frameBuffer: FrameBuffer = new Uint8ClampedArray(
    SCREEN.width * SCREEN.height * 4,
  );

  private rasterLine = 0;

  constructor() {
    this.clear(0);
  }

  get raster(): number {
    return this.rasterLine;
  }

  read(address: number): number {
    return this.registers[address & 0x3f]!;
  }

  write(address: number, value: number): void {
    this.registers[address & 0x3f] = value & 0xff;
  }

  /** 推进一条扫描线。行级时序：调用方保证每行恰好调用一次。 */
  stepLine(line: number): void {
    this.rasterLine = line;
    const y = line - VISIBLE_FIRST_LINE;
    if (y < 0 || y >= SCREEN.height) return;
    this.fillRow(y, this.registers[0x21]! & 0x0f);
  }

  /** 清空整帧为指定颜色。 */
  clear(colorIndex: number): void {
    const color = PALETTE[colorIndex & 0x0f]!;
    for (let i = 0; i < SCREEN.width * SCREEN.height; i++) {
      const offset = i * 4;
      this.frameBuffer[offset] = color[0];
      this.frameBuffer[offset + 1] = color[1];
      this.frameBuffer[offset + 2] = color[2];
      this.frameBuffer[offset + 3] = 0xff;
    }
  }

  private fillRow(y: number, colorIndex: number): void {
    const color = PALETTE[colorIndex & 0x0f]!;
    const rowStart = y * SCREEN.width * 4;
    for (let x = 0; x < SCREEN.width; x++) {
      const offset = rowStart + x * 4;
      this.frameBuffer[offset] = color[0];
      this.frameBuffer[offset + 1] = color[1];
      this.frameBuffer[offset + 2] = color[2];
      this.frameBuffer[offset + 3] = 0xff;
    }
  }
}
