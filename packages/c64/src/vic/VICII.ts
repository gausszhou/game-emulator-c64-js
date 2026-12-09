import { SCREEN, VISIBLE_FIRST_LINE, type FrameBuffer } from "../types";
import { PALETTE } from "./Palette";

/**
 * MOS 6569（PAL VIC-II）。
 *
 * M1 范围：寄存器、光栅计数与中断标志、40×25 标准文本模式渲染（含边框）。
 * 位图/多色/ECM/精灵/坏行争用在 M3 补齐。
 */
export class VICII {
  /** $D000-$D03F，共 64 个寄存器。 */
  readonly registers = new Uint8Array(0x40);
  /** $D800-$DBFF 颜色 RAM（VIC 与 CPU 共用）。 */
  readonly colorRam = new Uint8Array(0x400);
  readonly frameBuffer: FrameBuffer = new Uint8ClampedArray(
    SCREEN.width * SCREEN.height * 4,
  );

  /** 读取 VIC 的 14 位地址空间（由 C64 接到总线上，处理 bank 与字符 ROM）。 */
  readMemory: (offset: number) => number = () => 0;

  private rasterLine = 0;
  private irqFlags = 0;
  private irqMask = 0;

  constructor() {
    this.clear(0);
  }

  get raster(): number {
    return this.rasterLine;
  }

  /** 是否有已使能的 VIC 中断（光栅/精灵）。 */
  get irq(): boolean {
    return (this.irqFlags & this.irqMask & 0x0f) !== 0;
  }

  reset(): void {
    this.registers.fill(0);
    this.rasterLine = 0;
    this.irqFlags = 0;
    this.irqMask = 0;
    this.clear(0);
  }

  read(address: number): number {
    const reg = address & 0x3f;
    switch (reg) {
      case 0x11:
        return (this.registers[0x11]! & 0x7f) | ((this.rasterLine & 0x100) !== 0 ? 0x80 : 0);
      case 0x12:
        return this.rasterLine & 0xff;
      case 0x19:
        return (this.irqFlags & 0x0f) | (this.irq ? 0x80 : 0);
      case 0x1a:
        return this.irqMask;
      default:
        return this.registers[reg]!;
    }
  }

  write(address: number, value: number): void {
    const reg = address & 0x3f;
    const byte = value & 0xff;
    switch (reg) {
      case 0x19:
        // 写 1 应答对应中断标志
        this.irqFlags &= ~(byte & 0x0f);
        return;
      case 0x1a:
        this.irqMask = byte & 0x0f;
        return;
      default:
        this.registers[reg] = byte;
        break;
    }
  }

  /** 行开始：更新光栅计数并评估光栅中断。 */
  beginLine(line: number): void {
    this.rasterLine = line;
    if (line === this.rasterCompare()) {
      this.irqFlags |= 0x01;
    }
  }

  /** 行结束：把这一条扫描线合成进帧缓冲。 */
  stepLine(line: number): void {
    const y = line - VISIBLE_FIRST_LINE;
    if (y < 0 || y >= SCREEN.height) return;
    this.renderLine(y);
  }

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

  private rasterCompare(): number {
    return (this.registers[0x12]! | ((this.registers[0x11]! & 0x80) << 1)) & 0x1ff;
  }

  private renderLine(y: number): void {
    const border = this.registers[0x20]! & 0x0f;
    const background = this.registers[0x21]! & 0x0f;

    // 整行先刷成边框色
    this.fillSpan(y, 0, SCREEN.width, border);

    const displayEnabled = (this.registers[0x11]! & 0x10) !== 0;
    if (!displayEnabled) return;

    const yscroll = this.registers[0x11]! & 0x07;
    const contentTop = 35 + yscroll;
    if (y < contentTop) return;

    const rows = (this.registers[0x11]! & 0x08) !== 0 ? 25 : 24;
    const contentHeight = rows * 8;
    const relativeY = y - contentTop;
    if (relativeY >= contentHeight) return;

    const xscroll = this.registers[0x16]! & 0x07;
    const columns = (this.registers[0x16]! & 0x08) !== 0 ? 40 : 38;
    const contentLeft = 32 + xscroll;
    const contentWidth = columns * 8;

    this.fillSpan(y, contentLeft, contentWidth, background);

    const row = relativeY >> 3;
    const pixelRow = relativeY & 0x07;
    const screenBase = ((this.registers[0x18]! >> 4) & 0x0f) << 10;
    const charBase = ((this.registers[0x18]! >> 1) & 0x07) << 11;
    const multicolor = (this.registers[0x16]! & 0x10) !== 0;

    for (let col = 0; col < columns; col++) {
      const cell = screenBase + row * 40 + col;
      const character = this.readMemory(cell);
      const reverse = (character & 0x80) !== 0;
      const color = this.colorRam[cell & 0x3ff]! & 0x0f;
      const glyph = this.readMemory(charBase + (character & 0x7f) * 8 + pixelRow);
      const left = contentLeft + col * 8;

      // M1 只实现标准文本模式；多色文本在 M3 补
      if (multicolor && color >= 8) {
        this.fillSpan(y, left, 8, background);
        continue;
      }

      this.fillSpan(y, left, 8, background);
      for (let bit = 0; bit < 8; bit++) {
        const on = (glyph & (0x80 >> bit)) !== 0;
        if (on !== reverse) this.setPixel(y, left + bit, color);
      }
    }
  }

  private fillSpan(y: number, startX: number, width: number, colorIndex: number): void {
    const color = PALETTE[colorIndex & 0x0f]!;
    const rowStart = y * SCREEN.width * 4;
    for (let x = startX; x < startX + width && x < SCREEN.width; x++) {
      const offset = rowStart + x * 4;
      this.frameBuffer[offset] = color[0];
      this.frameBuffer[offset + 1] = color[1];
      this.frameBuffer[offset + 2] = color[2];
      this.frameBuffer[offset + 3] = 0xff;
    }
  }

  private setPixel(y: number, x: number, colorIndex: number): void {
    if (x < 0 || x >= SCREEN.width) return;
    const color = PALETTE[colorIndex & 0x0f]!;
    const offset = (y * SCREEN.width + x) * 4;
    this.frameBuffer[offset] = color[0];
    this.frameBuffer[offset + 1] = color[1];
    this.frameBuffer[offset + 2] = color[2];
    this.frameBuffer[offset + 3] = 0xff;
  }
}
