/**
 * MOS 6522（VIA）。1541 驱动器上有两个：一个接磁头/步进电机，一个接 IEC 总线。
 *
 * 这一版实现寄存器、端口锁存/输入回调、T1/T2 定时器与 IFR/IER 中断线；
 * 具体的磁头步进与 IEC 位握手留给 M6 后续。
 */
export class VIA6522 {
  readonly registers = new Uint8Array(0x10);

  /** 端口输入回调；未设置时读回 0xFF（悬空）。 */
  portAInput: (() => number) | null = null;
  portBInput: (() => number) | null = null;
  /** 端口输出回调，用于后续接磁头/步进与 IEC 线。 */
  portAOutput: ((value: number) => void) | null = null;
  portBOutput: ((value: number) => void) | null = null;

  private cycles = 0;
  private timer1Counter = 0xffff;
  private timer1Latch = 0xffff;
  private timer1Running = false;
  private timer2Counter = 0xffff;
  private timer2Latch = 0xffff;
  private timer2Running = false;
  private ifr = 0;
  private ier = 0;

  get irq(): boolean {
    return (this.ifr & this.ier & 0x7f) !== 0;
  }

  get elapsedCycles(): number {
    return this.cycles;
  }

  reset(): void {
    this.registers.fill(0);
    this.cycles = 0;
    this.timer1Counter = 0xffff;
    this.timer1Latch = 0xffff;
    this.timer1Running = false;
    this.timer2Counter = 0xffff;
    this.timer2Latch = 0xffff;
    this.timer2Running = false;
    this.ifr = 0;
    this.ier = 0;
  }

  read(address: number): number {
    const index = address & 0x0f;
    switch (index) {
      case 0:
        return this.readPort(1);
      case 1:
      case 15:
        return this.readPort(0);
      case 2:
        return this.registers[2]!;
      case 3:
        return this.registers[3]!;
      case 4:
        this.ifr &= ~0x40;
        return this.timer1Counter & 0xff;
      case 5:
        return this.timer1Counter >> 8;
      case 6:
        return this.timer1Latch & 0xff;
      case 7:
        return this.timer1Latch >> 8;
      case 8:
        this.ifr &= ~0x20;
        return this.timer2Counter & 0xff;
      case 9:
        return this.timer2Counter >> 8;
      case 10:
        return this.registers[10]!;
      case 11:
        return this.registers[11]!;
      case 12:
        return this.registers[12]!;
      case 13: {
        const pending = this.irq;
        const value = this.ifr & 0x7f;
        this.ifr = 0;
        return value | (pending ? 0x80 : 0);
      }
      case 14:
        return this.ier | 0x80;
      default:
        return 0xff;
    }
  }

  write(address: number, value: number): void {
    const index = address & 0x0f;
    value &= 0xff;
    switch (index) {
      case 0:
        this.registers[0] = value;
        this.portBOutput?.(value);
        break;
      case 1:
      case 15:
        this.registers[1] = value;
        this.portAOutput?.(value);
        break;
      case 2:
        this.registers[2] = value;
        break;
      case 3:
        this.registers[3] = value;
        break;
      case 4:
        this.registers[4] = value;
        this.timer1Latch = (this.timer1Latch & 0xff00) | value;
        break;
      case 5:
        this.registers[5] = value;
        this.timer1Latch = (value << 8) | (this.timer1Latch & 0xff);
        this.timer1Counter = this.timer1Latch;
        this.timer1Running = true;
        this.ifr &= ~0x40;
        break;
      case 6:
        this.registers[6] = value;
        this.timer1Latch = (this.timer1Latch & 0xff00) | value;
        break;
      case 7:
        this.registers[7] = value;
        this.timer1Latch = (value << 8) | (this.timer1Latch & 0xff);
        break;
      case 8:
        this.registers[8] = value;
        this.timer2Latch = (this.timer2Latch & 0xff00) | value;
        break;
      case 9:
        this.registers[9] = value;
        this.timer2Latch = (value << 8) | (this.timer2Latch & 0xff);
        this.timer2Counter = this.timer2Latch;
        this.timer2Running = true;
        this.ifr &= ~0x20;
        break;
      case 10:
        this.registers[10] = value;
        break;
      case 11:
        this.registers[11] = value;
        break;
      case 12:
        this.registers[12] = value;
        break;
      case 13:
        this.ifr &= ~value;
        break;
      case 14:
        if ((value & 0x80) !== 0) this.ier |= value & 0x7f;
        else this.ier &= ~(value & 0x7f);
        break;
      default:
        break;
    }
  }

  tick(cycles: number): void {
    this.cycles += cycles;
    this.tickTimer1(cycles);
    this.tickTimer2(cycles);
  }

  private readPort(port: 0 | 1): number {
    const index = port === 0 ? 1 : 0;
    const ddrIndex = port === 0 ? 3 : 2;
    const latch = this.registers[index]!;
    const ddr = this.registers[ddrIndex]!;
    const input = port === 0 ? (this.portAInput?.() ?? 0xff) : (this.portBInput?.() ?? 0xff);
    return ((latch & ddr) | (input & ~ddr)) & 0xff;
  }

  private tickTimer1(cycles: number): void {
    if (!this.timer1Running) return;
    let value = this.timer1Counter - cycles;
    if (value < 0) {
      this.ifr |= 0x40;
      if ((this.registers[11]! & 0x40) !== 0) {
        const reload = this.timer1Latch + 1;
        value = ((value % reload) + reload) % reload;
      } else {
        value = 0;
        this.timer1Running = false;
      }
    }
    this.timer1Counter = value & 0xffff;
  }

  private tickTimer2(cycles: number): void {
    if (!this.timer2Running) return;
    const value = this.timer2Counter - cycles;
    if (value < 0) {
      this.ifr |= 0x20;
      this.timer2Counter = 0;
      this.timer2Running = false;
    } else {
      this.timer2Counter = value;
    }
  }
}
