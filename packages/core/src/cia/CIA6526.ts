export interface CIASnapshot {
  registers: Uint8Array;
  latchPortA: number;
  latchPortB: number;
  latchA: number;
  latchB: number;
  counterA: number;
  counterB: number;
  irqFlags: number;
  irqMask: number;
  runningA: boolean;
  runningB: boolean;
  oneShotA: boolean;
  oneShotB: boolean;
}

/**
 * MOS 6526（CIA）。
 *
 * CIA1：键盘矩阵、摇杆、Timer A 中断（KERNAL 的 60Hz jiffy）。
 * CIA2：IEC 串行总线与 VIC 存储体选择。
 *
 * 端口 B 与端口 A 的外部输入由宿主注入：键盘行、摇杆、串行总线都在这里汇合。
 */
export class CIA6526 {
  readonly registers = new Uint8Array(0x10);

  /** 端口 B 的外部输入（键盘行），未注入时读到 $FF。 */
  portBInput: (() => number) | null = null;
  /** 端口 A 的外部输入（摇杆），未注入时读到 $FF。 */
  portAInput: (() => number) | null = null;
  /** 端口 A 锁存器或 DDR 写入后的通知，用于 IEC 协议引擎。 */
  onPortAWrite: (() => void) | null = null;

  private latchPortA = 0;
  private latchPortB = 0;
  private latchA = 0xffff;
  private latchB = 0xffff;
  private counterA = 0xffff;
  private counterB = 0xffff;
  private irqFlags = 0;
  private irqMask = 0;
  private runningA = false;
  private runningB = false;
  private oneShotA = false;
  private oneShotB = false;

  /** 当前端口 A 的输出电平。 */
  get portAOutput(): number {
    return (this.latchPortA & this.registers[2]!) | (~this.registers[2]! & 0xff);
  }

  /** 端口 B 的输出电平。 */
  get portBOutput(): number {
    return (this.latchPortB & this.registers[3]!) | (~this.registers[3]! & 0xff);
  }

  /** 是否有已使能的中断。 */
  get irq(): boolean {
    return (this.irqFlags & this.irqMask & 0x1f) !== 0;
  }

  raiseTimerB(): void {
    this.irqFlags |= 0x02;
  }

  snapshot(): CIASnapshot {
    return {
      registers: this.registers.slice(),
      latchPortA: this.latchPortA,
      latchPortB: this.latchPortB,
      latchA: this.latchA,
      latchB: this.latchB,
      counterA: this.counterA,
      counterB: this.counterB,
      irqFlags: this.irqFlags,
      irqMask: this.irqMask,
      runningA: this.runningA,
      runningB: this.runningB,
      oneShotA: this.oneShotA,
      oneShotB: this.oneShotB,
    };
  }

  restore(state: CIASnapshot): void {
    this.registers.set(state.registers);
    this.latchPortA = state.latchPortA;
    this.latchPortB = state.latchPortB;
    this.latchA = state.latchA;
    this.latchB = state.latchB;
    this.counterA = state.counterA;
    this.counterB = state.counterB;
    this.irqFlags = state.irqFlags;
    this.irqMask = state.irqMask;
    this.runningA = state.runningA;
    this.runningB = state.runningB;
    this.oneShotA = state.oneShotA;
    this.oneShotB = state.oneShotB;
  }

  reset(): void {
    this.registers.fill(0);
    this.latchPortA = 0;
    this.latchPortB = 0;
    this.latchA = 0xffff;
    this.latchB = 0xffff;
    this.counterA = 0xffff;
    this.counterB = 0xffff;
    this.irqFlags = 0;
    this.irqMask = 0;
    this.runningA = false;
    this.runningB = false;
    this.oneShotA = false;
    this.oneShotB = false;
  }

  read(address: number): number {
    const reg = address & 0x0f;
    switch (reg) {
      case 0x00:
        return (this.latchPortA & this.registers[2]!) | ((this.portAInput?.() ?? 0xff) & ~this.registers[2]!);
      case 0x01:
        return (this.latchPortB & this.registers[3]!) | ((this.portBInput?.() ?? 0xff) & ~this.registers[3]!);
      case 0x04:
        return this.counterA & 0xff;
      case 0x05:
        return (this.counterA >> 8) & 0xff;
      case 0x06:
        return this.counterB & 0xff;
      case 0x07:
        return (this.counterB >> 8) & 0xff;
      case 0x0d: {
        const value = (this.irqFlags & 0x1f) | (this.irq ? 0x80 : 0);
        this.irqFlags = 0;
        return value;
      }
      case 0x0e:
        return this.registers[0x0e]!;
      case 0x0f:
        return this.registers[0x0f]!;
      default:
        return this.registers[reg]!;
    }
  }

  write(address: number, value: number): void {
    const reg = address & 0x0f;
    const byte = value & 0xff;

    switch (reg) {
      case 0x00:
        this.latchPortA = byte;
        this.onPortAWrite?.();
        break;
      case 0x01:
        this.latchPortB = byte;
        break;
      case 0x04:
        this.latchA = (this.latchA & 0xff00) | byte;
        break;
      case 0x05:
        this.latchA = (this.latchA & 0x00ff) | (byte << 8);
        this.counterA = this.latchA;
        break;
      case 0x06:
        this.latchB = (this.latchB & 0xff00) | byte;
        break;
      case 0x07:
        this.latchB = (this.latchB & 0x00ff) | (byte << 8);
        this.counterB = this.latchB;
        break;
      case 0x0d:
        if ((byte & 0x80) !== 0) this.irqMask |= byte & 0x1f;
        else this.irqMask &= ~(byte & 0x1f);
        break;
      case 0x0e:
        this.registers[0x0e] = byte;
        this.runningA = (byte & 0x01) !== 0;
        this.oneShotA = (byte & 0x08) !== 0;
        if ((byte & 0x10) !== 0) this.counterA = this.latchA;
        break;
      case 0x0f:
        this.registers[0x0f] = byte;
        this.runningB = (byte & 0x01) !== 0;
        this.oneShotB = (byte & 0x08) !== 0;
        if ((byte & 0x10) !== 0) this.counterB = this.latchB;
        break;
      default:
        this.registers[reg] = byte;
        break;
    }
  }

  tick(cycles: number): void {
    if (this.runningA) {
      const result = this.tickTimer(this.counterA, this.latchA, cycles, this.oneShotA);
      this.counterA = result.counter;
      if (result.fired) this.irqFlags |= 0x01;
      if (result.stopped) this.runningA = false;
    }
    if (this.runningB) {
      const result = this.tickTimer(this.counterB, this.latchB, cycles, this.oneShotB);
      this.counterB = result.counter;
      if (result.fired) this.irqFlags |= 0x02;
      if (result.stopped) this.runningB = false;
    }
  }

  private tickTimer(
    counter: number,
    latch: number,
    cycles: number,
    oneShot: boolean,
  ): { counter: number; fired: boolean; stopped: boolean } {
    const reload = latch === 0 ? 0x10000 : latch;
    let remaining = cycles;
    let fired = false;

    while (remaining > 0) {
      if (remaining >= counter) {
        remaining -= counter;
        fired = true;
        if (oneShot) {
          return { counter: reload & 0xffff, fired, stopped: true };
        }
        counter = reload;
      } else {
        counter -= remaining;
        remaining = 0;
      }
    }

    return { counter: counter & 0xffff, fired, stopped: false };
  }
}
