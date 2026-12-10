import { SCREEN, VISIBLE_FIRST_LINE, type FrameBuffer } from "../types";
import { PALETTE } from "./Palette";

/** 可见区里 320×200 图形窗口的位置（含边框的帧缓冲坐标）。 */
const BORDER_X = 32;
const CONTENT_H = 200;
/** PAL 下图形窗口的第一条扫描线。 */
const CONTENT_FIRST_LINE = 51;

/**
 * MOS 6569（PAL VIC-II）。
 *
 * 行级渲染：每条扫描线从寄存器与 VIC 存储体取数据，合成到 384×272
 * 帧缓冲。支持标准/多色文本、标准/多色位图、ECM 文本与 8 个精灵；
 * 精灵优先级、精灵-精灵/精灵-图形碰撞、光栅中断都在这一层处理。
 *
 * 不追求逐周期一致：坏行（badline）只影响画面取样时机，不抢 CPU 周期；
 * 边框 trick / 精灵 DMA 争用属于已知近似。
 */
export interface VICSnapshot {
  registers: Uint8Array;
  colorRam: Uint8Array;
  rasterLine: number;
  irqFlags: number;
  irqMask: number;
  spriteSpriteCollisions: number;
  spriteDataCollisions: number;
}

export class VICII {
  /** $D000-$D03F，共 64 个寄存器。 */
  readonly registers = new Uint8Array(0x40);
  /** $D800-$DBFF 颜色 RAM（VIC 与 CPU 共用）。 */
  readonly colorRam = new Uint8Array(0x400);
  readonly frameBuffer: FrameBuffer = new Uint8ClampedArray(
    SCREEN.width * SCREEN.height * 4,
  );

  /** VIC 存储体里的 RAM 读取（图形、位图、屏幕矩阵、精灵数据）。 */
  readRam: (offset: number) => number = () => 0;
  /** 字符点阵读取（$1000-$1FFF 会命中字符 ROM）。 */
  readChar: (offset: number) => number = () => 0;

  private rasterLine = 0;
  private irqFlags = 0;
  private irqMask = 0;
  private spriteSpriteCollisions = 0;
  private spriteDataCollisions = 0;

  /** 当前扫描线的颜色索引与图形前景掩码。 */
  private readonly lineColors = new Uint8Array(SCREEN.width);
  private readonly graphicsMask = new Uint8Array(SCREEN.width);
  /** 每个精灵在当前扫描线的像素颜色，-1 表示透明。 */
  private readonly spriteColors = new Int8Array(8 * SCREEN.width);
  /** 当前扫描线每个像素被哪些精灵占据（位掩码）。 */
  private readonly spriteOccupancy = new Uint8Array(SCREEN.width);

  constructor() {
    this.clear(0);
  }

  get raster(): number {
    return this.rasterLine;
  }

  /** 是否有已使能的 VIC 中断（光栅/精灵碰撞）。 */
  get irq(): boolean {
    return (this.irqFlags & this.irqMask & 0x0f) !== 0;
  }

  /** 只读调试入口：当前帧缓冲。 */
  get frame(): FrameBuffer {
    return this.frameBuffer;
  }

  snapshot(): VICSnapshot {
    return {
      registers: this.registers.slice(),
      colorRam: this.colorRam.slice(),
      rasterLine: this.rasterLine,
      irqFlags: this.irqFlags,
      irqMask: this.irqMask,
      spriteSpriteCollisions: this.spriteSpriteCollisions,
      spriteDataCollisions: this.spriteDataCollisions,
    };
  }

  restore(state: VICSnapshot): void {
    this.registers.set(state.registers);
    this.colorRam.set(state.colorRam);
    this.rasterLine = state.rasterLine;
    this.irqFlags = state.irqFlags;
    this.irqMask = state.irqMask;
    this.spriteSpriteCollisions = state.spriteSpriteCollisions;
    this.spriteDataCollisions = state.spriteDataCollisions;
  }

  reset(): void {
    this.registers.fill(0);
    this.rasterLine = 0;
    this.irqFlags = 0;
    this.irqMask = 0;
    this.spriteSpriteCollisions = 0;
    this.spriteDataCollisions = 0;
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
      case 0x1e: {
        const value = this.spriteSpriteCollisions;
        this.spriteSpriteCollisions = 0;
        this.irqFlags &= ~0x04;
        return value;
      }
      case 0x1f: {
        const value = this.spriteDataCollisions;
        this.spriteDataCollisions = 0;
        this.irqFlags &= ~0x02;
        return value;
      }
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
    this.renderLine(line, y);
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

  private renderLine(rasterLine: number, y: number): void {
    const border = this.registers[0x20]! & 0x0f;
    this.lineColors.fill(border);
    this.graphicsMask.fill(0);

    const displayEnabled = (this.registers[0x11]! & 0x10) !== 0;
    if (
      displayEnabled &&
      rasterLine >= CONTENT_FIRST_LINE &&
      rasterLine < CONTENT_FIRST_LINE + CONTENT_H
    ) {
      // YSCROLL 把画面整体下移：顶部几行是窗口内的背景，不是被裁掉的字形
      const yscroll = this.registers[0x11]! & 0x07;
      const rows = (this.registers[0x11]! & 0x08) !== 0 ? 25 : 24;
      const relative = rasterLine - CONTENT_FIRST_LINE - yscroll;
      if (relative < 0) {
        this.fillContentWindowBackground();
      } else if (relative < rows * 8) {
        this.renderGraphics(relative);
      }
    }

    if ((this.registers[0x15]! & 0xff) !== 0) {
      this.renderSprites(rasterLine);
    }

    const rowStart = y * SCREEN.width * 4;
    for (let x = 0; x < SCREEN.width; x++) {
      const color = PALETTE[this.lineColors[x]! & 0x0f]!;
      const offset = rowStart + x * 4;
      this.frameBuffer[offset] = color[0];
      this.frameBuffer[offset + 1] = color[1];
      this.frameBuffer[offset + 2] = color[2];
      this.frameBuffer[offset + 3] = 0xff;
    }
  }

  private renderGraphics(relative: number): void {
    const regs = this.registers;
    const control1 = regs[0x11]!;
    const control2 = regs[0x16]!;
    const row = relative >> 3;
    const pixelRow = relative & 0x07;
    const ecm = (control1 & 0x40) !== 0;
    const bmm = (control1 & 0x20) !== 0;
    const mcm = (control2 & 0x10) !== 0;
    const xscroll = control2 & 0x07;
    const columns = (control2 & 0x08) !== 0 ? 40 : 38;

    const screenBase = ((regs[0x18]! >> 4) & 0x0f) << 10;
    const charBase = ((regs[0x18]! >> 1) & 0x07) << 11;
    const bitmapBase = (regs[0x18]! & 0x08) !== 0 ? 0x2000 : 0x0000;
    const background = regs[0x21]! & 0x0f;

    const windowLeft = BORDER_X + (columns === 40 ? 0 : 8);
    const windowWidth = columns * 8;
    const contentLeft = windowLeft - xscroll;

    // 整块窗口先铺背景色，X 滚动露出的空位才不会变成边框
    this.fillWindow(windowLeft, windowWidth, background);

    for (let column = 0; column < columns; column++) {
      const cellColumn = column + (columns === 40 ? 0 : 1);
      const cell = screenBase + row * 40 + cellColumn;
      const screenByte = this.readRam(cell);
      const cellColor = this.colorRam[cell & 0x3ff]! & 0x0f;
      const cellLeft = contentLeft + column * 8;

      if (bmm) {
        const data = this.readRam(bitmapBase + row * 320 + cellColumn * 8 + pixelRow);
        if (mcm) {
          this.drawMulticolorBitmap(cellLeft, data, screenByte, cellColor);
        } else {
          this.drawStandardBitmap(cellLeft, data, screenByte);
        }
      } else if (ecm) {
        this.drawEcmText(cellLeft, screenByte, pixelRow, charBase, cellColor);
      } else {
        this.drawText(cellLeft, screenByte, pixelRow, charBase, cellColor, mcm);
      }
    }
  }

  private drawText(
    left: number,
    screenByte: number,
    pixelRow: number,
    charBase: number,
    cellColor: number,
    multicolor: boolean,
  ): void {
    const regs = this.registers;
    const character = screenByte & 0x7f;
    const glyph = this.readChar(charBase + character * 8 + pixelRow);

    if (multicolor && (screenByte & 0x08) !== 0) {
      const colors = [regs[0x21]! & 0x0f, regs[0x22]! & 0x0f, regs[0x23]! & 0x0f, cellColor];
      for (let pair = 0; pair < 4; pair++) {
        const bits = (glyph >> (6 - pair * 2)) & 0x03;
        const color = colors[bits]!;
        this.setContentPixel(left + pair * 2, color, bits !== 0);
        this.setContentPixel(left + pair * 2 + 1, color, bits !== 0);
      }
      return;
    }

    const background = regs[0x21]! & 0x0f;
    const reverse = (screenByte & 0x80) !== 0;
    for (let bit = 0; bit < 8; bit++) {
      const on = (glyph & (0x80 >> bit)) !== 0;
      if (on !== reverse) this.setContentPixel(left + bit, cellColor, true);
      else this.setContentPixel(left + bit, background, false);
    }
  }

  private drawEcmText(
    left: number,
    screenByte: number,
    pixelRow: number,
    charBase: number,
    cellColor: number,
  ): void {
    const background = this.registers[0x21 + ((screenByte >> 6) & 0x03)]! & 0x0f;
    const glyph = this.readChar(charBase + (screenByte & 0x3f) * 8 + pixelRow);
    for (let bit = 0; bit < 8; bit++) {
      const on = (glyph & (0x80 >> bit)) !== 0;
      this.setContentPixel(left + bit, on ? cellColor : background, on);
    }
  }

  private drawStandardBitmap(left: number, data: number, screenByte: number): void {
    const foreground = (screenByte >> 4) & 0x0f;
    const background = screenByte & 0x0f;
    for (let bit = 0; bit < 8; bit++) {
      const on = (data & (0x80 >> bit)) !== 0;
      this.setContentPixel(left + bit, on ? foreground : background, on);
    }
  }

  private drawMulticolorBitmap(
    left: number,
    data: number,
    screenByte: number,
    cellColor: number,
  ): void {
    const colors = [
      this.registers[0x21]! & 0x0f,
      (screenByte >> 4) & 0x0f,
      screenByte & 0x0f,
      cellColor,
    ];
    for (let pair = 0; pair < 4; pair++) {
      const bits = (data >> (6 - pair * 2)) & 0x03;
      const color = colors[bits]!;
      this.setContentPixel(left + pair * 2, color, bits !== 0);
      this.setContentPixel(left + pair * 2 + 1, color, bits !== 0);
    }
  }

  /** 顶部 YSCROLL 造成的空行：整窗铺背景色。 */
  private fillContentWindowBackground(): void {
    const columns = (this.registers[0x16]! & 0x08) !== 0 ? 40 : 38;
    const left = BORDER_X + (columns === 40 ? 0 : 8);
    this.fillWindow(left, columns * 8, this.registers[0x21]! & 0x0f);
  }

  private fillWindow(left: number, width: number, colorIndex: number): void {
    for (let x = left; x < left + width && x < SCREEN.width; x++) {
      if (x >= 0) this.lineColors[x] = colorIndex;
    }
  }

  /** 图形窗口内的像素：窗口外丢弃，避免画到边框上。 */
  private setContentPixel(x: number, colorIndex: number, foreground: boolean): void {
    if (!this.inGraphicsWindow(x)) return;
    this.lineColors[x] = colorIndex;
    if (foreground) this.graphicsMask[x] = 1;
  }

  private inGraphicsWindow(x: number): boolean {
    const columns = (this.registers[0x16]! & 0x08) !== 0 ? 40 : 38;
    const left = BORDER_X + (columns === 40 ? 0 : 8);
    return x >= left && x < left + columns * 8;
  }

  private renderSprites(rasterLine: number): void {
    this.spriteColors.fill(-1);
    this.spriteOccupancy.fill(0);

    const regs = this.registers;
    const enable = regs[0x15]!;
    const expand = regs[0x1d]!;
    const multicolor = regs[0x1c]!;
    const priority = regs[0x1b]!;
    const screenBase = ((regs[0x18]! >> 4) & 0x0f) << 10;

    for (let sprite = 0; sprite < 8; sprite++) {
      if ((enable & (1 << sprite)) === 0) continue;
      this.computeSpriteLine(sprite, rasterLine, screenBase, expand, multicolor);
    }

    // 精灵之间编号小的优先；$D01B 只决定与图形的前后关系
    for (let sprite = 7; sprite >= 0; sprite--) {
      if ((enable & (1 << sprite)) === 0) continue;
      const behind = (priority & (1 << sprite)) !== 0;
      const base = sprite * SCREEN.width;
      for (let x = 0; x < SCREEN.width; x++) {
        const color = this.spriteColors[base + x]!;
        if (color < 0) continue;
        if (behind && this.graphicsMask[x] !== 0) continue;
        this.lineColors[x] = color;
      }
    }
  }

  private computeSpriteLine(
    sprite: number,
    rasterLine: number,
    screenBase: number,
    expand: number,
    multicolor: number,
  ): void {
    const regs = this.registers;
    let dy = rasterLine - (regs[0x01 + sprite * 2]! + 1);
    if (dy < 0) return;
    const expandY = (expand & (1 << sprite)) !== 0;
    if (expandY) {
      if (dy >= 42) return;
      dy >>= 1;
    } else if (dy >= 21) {
      return;
    }

    const pointer = this.readRam(screenBase + 0x3f8 + sprite);
    const address = pointer * 64 + dy * 3;
    const b0 = this.readRam(address);
    const b1 = this.readRam(address + 1);
    const b2 = this.readRam(address + 2);
    const bits = (b0 << 16) | (b1 << 8) | b2;

    const x = (regs[0x00 + sprite * 2]! | ((regs[0x10]! >> sprite) & 0x01) << 8) + 8;
    const spriteColor = regs[0x27 + sprite]! & 0x0f;
    const expandX = (expand & (1 << sprite)) !== 0;
    const scale = expandX ? 2 : 1;

    if ((multicolor & (1 << sprite)) !== 0) {
      const color0 = regs[0x25]! & 0x0f;
      const color1 = regs[0x26]! & 0x0f;
      for (let pair = 0; pair < 12; pair++) {
        const value = (bits >> (22 - pair * 2)) & 0x03;
        const color = value === 0 ? -1 : value === 1 ? color0 : value === 2 ? spriteColor : color1;
        for (let k = 0; k < 2 * scale; k++) {
          this.setSpritePixel(sprite, x + pair * 2 * scale + k, color);
        }
      }
      return;
    }

    for (let pixel = 0; pixel < 24; pixel++) {
      const on = (bits >> (23 - pixel)) & 0x01;
      const color = on === 1 ? spriteColor : -1;
      for (let k = 0; k < scale; k++) {
        this.setSpritePixel(sprite, x + pixel * scale + k, color);
      }
    }
  }

  private setSpritePixel(sprite: number, x: number, color: number): void {
    if (color < 0 || x < 0 || x >= SCREEN.width) return;

    if (this.graphicsMask[x] !== 0) {
      this.spriteDataCollisions |= 1 << sprite;
      this.irqFlags |= 0x02;
    }

    const occupied = this.spriteOccupancy[x]!;
    if (occupied !== 0) {
      this.spriteSpriteCollisions |= occupied | (1 << sprite);
      this.irqFlags |= 0x04;
    }
    this.spriteOccupancy[x] = occupied | (1 << sprite);
    this.spriteColors[sprite * SCREEN.width + x] = color;
  }
}
