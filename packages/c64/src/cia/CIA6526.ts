/**
 * MOS 6526（CIA）。
 *
 * 两个实例：CIA1 管键盘/摇杆/定时中断，CIA2 管 IEC 总线与串行。
 * M0 只有寄存器与两个递减定时器；中断线、TOD 时钟在 M1 补全。
 */
export class CIA6526 {
  readonly registers = new Uint8Array(0x10);

  private timerA = 0xffff;
  private timerB = 0xffff;
  private latchA = 0xffff;
  private latchB = 0xffff;
  private irqFlags = 0;

  read(address: number): number {
    const reg = address & 0x0f;
    switch (reg) {
      case 0x04:
        return this.timerA & 0xff;
      case 0x05:
        return (this.timerA >> 8) & 0xff;
      case 0x06:
        return this.timerB & 0xff;
      case 0x07:
        return (this.timerB >> 8) & 0xff;
      case 0x0d:
        return this.irqFlags;
      default:
        return this.registers[reg]!;
    }
  }

  write(address: number, value: number): void {
    const reg = address & 0x0f;
    const byte = value & 0xff;
    this.registers[reg] = byte;
    switch (reg) {
      case 0x04:
        this.latchA = (this.latchA & 0xff00) | byte;
        break;
      case 0x05:
        this.latchA = (this.latchA & 0x00ff) | (byte << 8);
        this.timerA = this.latchA;
        break;
      case 0x06:
        this.latchB = (this.latchB & 0xff00) | byte;
        break;
      case 0x07:
        this.latchB = (this.latchB & 0x00ff) | (byte << 8);
        this.timerB = this.latchB;
        break;
      case 0x0d:
        // 写 ICR：清零被写 1 的标志位
        this.irqFlags &= ~byte;
        break;
      default:
        break;
    }
  }

  tick(cycles: number): void {
    this.timerA = this.decrement(this.timerA, this.latchA, cycles, 0x01);
    this.timerB = this.decrement(this.timerB, this.latchB, cycles, 0x02);
  }

  private decrement(
    timer: number,
    latch: number,
    cycles: number,
    flag: number,
  ): number {
    if (cycles >= timer) {
      this.irqFlags |= flag;
      return (latch - (cycles - timer)) & 0xffff;
    }
    return timer - cycles;
  }

  get pendingInterrupt(): boolean {
    return this.irqFlags !== 0;
  }
}
