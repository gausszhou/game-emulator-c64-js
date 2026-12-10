import { INSTRUCTIONS, type Instruction, type Mode } from "./opcodes";

/** CPU 只需要读写两个字节操作，总线由 C64 或测试夹具提供。 */
export interface CpuBus {
  read(address: number): number;
  write(address: number, value: number): void;
}

const FLAG_C = 0x01;
const FLAG_Z = 0x02;
const FLAG_I = 0x04;
const FLAG_D = 0x08;
const FLAG_B = 0x10;
const FLAG_U = 0x20;
const FLAG_V = 0x40;
const FLAG_N = 0x80;

interface Operand {
  addr: number;
  crossed: boolean;
}

/**
 * MOS 6510：6502 内核 + 处理器端口。
 * 处理器端口（$00/$01）由 Bus 处理，CPU 本身只按 64KB 地址空间读写。
 */
export class CPU6510 {
  a = 0;
  x = 0;
  y = 0;
  sp = 0xfd;
  pc = 0;
  status = 0x24;

  get carry(): boolean {
    return (this.status & FLAG_C) !== 0;
  }

  get interruptDisable(): boolean {
    return (this.status & FLAG_I) !== 0;
  }

  get decimal(): boolean {
    return (this.status & FLAG_D) !== 0;
  }

  reset(bus: CpuBus): void {
    this.a = 0;
    this.x = 0;
    this.y = 0;
    this.sp = 0xfd;
    this.status = 0x24;
    this.pc = this.read16(bus, 0xfffc);
  }

  /** 执行一条指令，返回消耗的周期数。 */
  step(bus: CpuBus): number {
    const opcode = bus.read(this.pc);
    const instruction = INSTRUCTIONS[opcode]!;
    this.pc = (this.pc + 1) & 0xffff;
    return this.execute(instruction, bus);
  }

  /** 响应 IRQ；I 置位时不响应，返回 0。 */
  irq(bus: CpuBus): number {
    if (this.interruptDisable) return 0;
    this.push16(bus, this.pc);
    this.push(bus, (this.status & ~FLAG_B) | FLAG_U);
    this.status |= FLAG_I;
    this.pc = this.read16(bus, 0xfffe);
    return 7;
  }

  /** 响应 NMI（忽略 I 标志）。 */
  nmi(bus: CpuBus): number {
    this.push16(bus, this.pc);
    this.push(bus, (this.status & ~FLAG_B) | FLAG_U);
    this.status |= FLAG_I;
    this.pc = this.read16(bus, 0xfffa);
    return 7;
  }

  private execute(instruction: Instruction, bus: CpuBus): number {
    switch (instruction.op) {
      case "BRK":
        return this.brk(bus);
      case "RTI": {
        this.status = (this.pull(bus) & ~FLAG_B) | FLAG_U;
        const low = this.pull(bus);
        const high = this.pull(bus);
        this.pc = (high << 8) | low;
        return 6;
      }
      case "RTS": {
        const low = this.pull(bus);
        const high = this.pull(bus);
        this.pc = ((high << 8) | low) + 1;
        return 6;
      }
      case "JSR": {
        const target = this.fetch16(bus);
        this.push16(bus, (this.pc - 1) & 0xffff);
        this.pc = target;
        return 6;
      }
      case "JMP": {
        if (instruction.mode === "ABS") {
          this.pc = this.fetch16(bus);
          return 3;
        }
        const pointer = this.fetch16(bus);
        // 6502 的著名缺陷：指针低字节为 $FF 时高字节取自同一页
        const high =
          (pointer & 0xff) === 0xff
            ? bus.read(pointer & 0xff00)
            : bus.read((pointer + 1) & 0xffff);
        this.pc = (high << 8) | bus.read(pointer);
        return 5;
      }
      case "BCC":
        return this.branch(bus, !this.carry);
      case "BCS":
        return this.branch(bus, this.carry);
      case "BEQ":
        return this.branch(bus, (this.status & FLAG_Z) !== 0);
      case "BNE":
        return this.branch(bus, (this.status & FLAG_Z) === 0);
      case "BMI":
        return this.branch(bus, (this.status & FLAG_N) !== 0);
      case "BPL":
        return this.branch(bus, (this.status & FLAG_N) === 0);
      case "BVC":
        return this.branch(bus, (this.status & FLAG_V) === 0);
      case "BVS":
        return this.branch(bus, (this.status & FLAG_V) !== 0);
      case "PHA":
        this.push(bus, this.a);
        return 3;
      case "PHP":
        this.push(bus, this.status | FLAG_B | FLAG_U);
        return 3;
      case "PLA": {
        this.a = this.pull(bus);
        this.setFlag(FLAG_N, (this.a & 0x80) !== 0);
        this.setFlag(FLAG_Z, this.a === 0);
        return 4;
      }
      case "PLP":
        this.status = (this.pull(bus) & ~FLAG_B) | FLAG_U;
        return 4;
      case "CLC":
        this.setFlag(FLAG_C, false);
        return 2;
      case "SEC":
        this.setFlag(FLAG_C, true);
        return 2;
      case "CLD":
        this.setFlag(FLAG_D, false);
        return 2;
      case "SED":
        this.setFlag(FLAG_D, true);
        return 2;
      case "CLI":
        this.setFlag(FLAG_I, false);
        return 2;
      case "SEI":
        this.setFlag(FLAG_I, true);
        return 2;
      case "CLV":
        this.setFlag(FLAG_V, false);
        return 2;
      case "NOP":
        return 2;
      case "TAX":
        this.x = this.a;
        this.setNZ(this.x);
        return 2;
      case "TAY":
        this.y = this.a;
        this.setNZ(this.y);
        return 2;
      case "TXA":
        this.a = this.x;
        this.setNZ(this.a);
        return 2;
      case "TYA":
        this.a = this.y;
        this.setNZ(this.a);
        return 2;
      case "TSX":
        this.x = this.sp;
        this.setNZ(this.x);
        return 2;
      case "TXS":
        this.sp = this.x;
        return 2;
      case "INX":
        this.x = (this.x + 1) & 0xff;
        this.setNZ(this.x);
        return 2;
      case "INY":
        this.y = (this.y + 1) & 0xff;
        this.setNZ(this.y);
        return 2;
      case "DEX":
        this.x = (this.x - 1) & 0xff;
        this.setNZ(this.x);
        return 2;
      case "DEY":
        this.y = (this.y - 1) & 0xff;
        this.setNZ(this.y);
        return 2;
      case "LDX": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.x = bus.read(addr);
        this.setNZ(this.x);
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "LDY": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.y = bus.read(addr);
        this.setNZ(this.y);
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "LDA": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.a = bus.read(addr);
        this.setNZ(this.a);
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "STA": {
        const { addr } = this.operand(bus, instruction.mode);
        bus.write(addr, this.a);
        return instruction.cycles;
      }
      case "STX": {
        const { addr } = this.operand(bus, instruction.mode);
        bus.write(addr, this.x);
        return instruction.cycles;
      }
      case "STY": {
        const { addr } = this.operand(bus, instruction.mode);
        bus.write(addr, this.y);
        return instruction.cycles;
      }
      case "ADC": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.adc(bus.read(addr));
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "SBC": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.sbc(bus.read(addr));
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "AND": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.a = (this.a & bus.read(addr)) & 0xff;
        this.setNZ(this.a);
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "ORA": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.a = (this.a | bus.read(addr)) & 0xff;
        this.setNZ(this.a);
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "EOR": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.a = (this.a ^ bus.read(addr)) & 0xff;
        this.setNZ(this.a);
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "CMP": {
        const { addr, crossed } = this.operand(bus, instruction.mode);
        this.compare(this.a, bus.read(addr));
        return instruction.cycles + (crossed ? 1 : 0);
      }
      case "CPX": {
        const { addr } = this.operand(bus, instruction.mode);
        this.compare(this.x, bus.read(addr));
        return instruction.cycles;
      }
      case "CPY": {
        const { addr } = this.operand(bus, instruction.mode);
        this.compare(this.y, bus.read(addr));
        return instruction.cycles;
      }
      case "BIT": {
        const { addr } = this.operand(bus, instruction.mode);
        const value = bus.read(addr);
        this.setFlag(FLAG_Z, (this.a & value) === 0);
        this.setFlag(FLAG_N, (value & 0x80) !== 0);
        this.setFlag(FLAG_V, (value & 0x40) !== 0);
        return instruction.cycles;
      }
      case "INC": {
        const { addr } = this.operand(bus, instruction.mode);
        const value = (bus.read(addr) + 1) & 0xff;
        bus.write(addr, value);
        this.setNZ(value);
        return instruction.cycles;
      }
      case "DEC": {
        const { addr } = this.operand(bus, instruction.mode);
        const value = (bus.read(addr) - 1) & 0xff;
        bus.write(addr, value);
        this.setNZ(value);
        return instruction.cycles;
      }
      case "ASL":
        return this.shift(instruction, bus, "ASL");
      case "LSR":
        return this.shift(instruction, bus, "LSR");
      case "ROL":
        return this.shift(instruction, bus, "ROL");
      case "ROR":
        return this.shift(instruction, bus, "ROR");
      default:
        throw new Error(`未实现的指令：${instruction.op as string}`);
    }
  }

  private shift(
    instruction: Instruction,
    bus: CpuBus,
    kind: "ASL" | "LSR" | "ROL" | "ROR",
  ): number {
    const accumulator = instruction.mode === "ACC";
    const { addr } = accumulator ? { addr: 0 } : this.operand(bus, instruction.mode);
    let value = accumulator ? this.a : bus.read(addr);
    const oldCarry = this.carry;

    switch (kind) {
      case "ASL":
        this.setFlag(FLAG_C, (value & 0x80) !== 0);
        value = (value << 1) & 0xff;
        break;
      case "LSR":
        this.setFlag(FLAG_C, (value & 0x01) !== 0);
        value = value >> 1;
        break;
      case "ROL":
        this.setFlag(FLAG_C, (value & 0x80) !== 0);
        value = ((value << 1) | (oldCarry ? 1 : 0)) & 0xff;
        break;
      case "ROR":
        this.setFlag(FLAG_C, (value & 0x01) !== 0);
        value = (value >> 1) | (oldCarry ? 0x80 : 0);
        break;
      default:
        break;
    }

    this.setNZ(value);
    if (accumulator) this.a = value;
    else bus.write(addr, value);
    return instruction.cycles;
  }

  private branch(bus: CpuBus, taken: boolean): number {
    const offset = this.fetch8(bus);
    if (!taken) return 2;
    const signed = offset < 0x80 ? offset : offset - 0x100;
    const target = (this.pc + signed) & 0xffff;
    const crossed = (target & 0xff00) !== (this.pc & 0xff00);
    this.pc = target;
    return crossed ? 4 : 3;
  }

  private brk(bus: CpuBus): number {
    this.pc = (this.pc + 1) & 0xffff;
    this.push16(bus, this.pc);
    this.push(bus, this.status | FLAG_B | FLAG_U);
    this.status |= FLAG_I;
    this.pc = this.read16(bus, 0xfffe);
    return 7;
  }

  private adc(value: number): void {
    const carry = this.carry ? 1 : 0;
    const sum = this.a + value + carry;

    this.setFlag(FLAG_Z, (sum & 0xff) === 0);
    this.setFlag(FLAG_N, (sum & 0x80) !== 0);
    this.setFlag(FLAG_V, ((~(this.a ^ value) & (this.a ^ sum)) & 0x80) !== 0);

    if (this.decimal) {
      let low = (this.a & 0x0f) + (value & 0x0f) + carry;
      let high = (this.a >> 4) + (value >> 4);
      if (low > 9) {
        low += 6;
        high += 1;
      }
      if (high > 9) high += 6;
      this.a = ((high << 4) | (low & 0x0f)) & 0xff;
      this.setFlag(FLAG_C, high > 0x0f);
    } else {
      this.a = sum & 0xff;
      this.setFlag(FLAG_C, sum > 0xff);
    }
  }

  private sbc(value: number): void {
    const borrow = this.carry ? 0 : 1;
    const difference = this.a - value - borrow;

    this.setFlag(FLAG_Z, (difference & 0xff) === 0);
    this.setFlag(FLAG_N, (difference & 0x80) !== 0);
    this.setFlag(FLAG_C, difference >= 0);
    this.setFlag(
      FLAG_V,
      (((this.a ^ value) & (this.a ^ difference)) & 0x80) !== 0,
    );

    if (this.decimal) {
      let low = (this.a & 0x0f) - (value & 0x0f) - borrow;
      let high = (this.a >> 4) - (value >> 4);
      if (low < 0) {
        low -= 6;
        high -= 1;
      }
      if (high < 0) high -= 6;
      this.a = ((high << 4) | (low & 0x0f)) & 0xff;
    } else {
      this.a = difference & 0xff;
    }
  }

  private compare(register: number, value: number): void {
    const result = (register - value) & 0x1ff;
    this.setFlag(FLAG_C, register >= value);
    this.setFlag(FLAG_Z, (result & 0xff) === 0);
    this.setFlag(FLAG_N, (result & 0x80) !== 0);
  }

  private operand(bus: CpuBus, mode: Mode): Operand {
    switch (mode) {
      case "IMP":
      case "ACC":
        return { addr: 0, crossed: false };
      case "IMM": {
        const addr = this.pc;
        this.pc = (this.pc + 1) & 0xffff;
        return { addr, crossed: false };
      }
      case "ZP":
        return { addr: this.fetch8(bus), crossed: false };
      case "ZPX":
        return { addr: (this.fetch8(bus) + this.x) & 0xff, crossed: false };
      case "ZPY":
        return { addr: (this.fetch8(bus) + this.y) & 0xff, crossed: false };
      case "ABS":
        return { addr: this.fetch16(bus), crossed: false };
      case "ABX": {
        const base = this.fetch16(bus);
        const addr = (base + this.x) & 0xffff;
        return { addr, crossed: (base & 0xff00) !== (addr & 0xff00) };
      }
      case "ABY": {
        const base = this.fetch16(bus);
        const addr = (base + this.y) & 0xffff;
        return { addr, crossed: (base & 0xff00) !== (addr & 0xff00) };
      }
      case "IZX": {
        const pointer = (this.fetch8(bus) + this.x) & 0xff;
        return { addr: this.read16ZeroPage(bus, pointer), crossed: false };
      }
      case "IZY": {
        const pointer = this.fetch8(bus);
        const base = this.read16ZeroPage(bus, pointer);
        const addr = (base + this.y) & 0xffff;
        return { addr, crossed: (base & 0xff00) !== (addr & 0xff00) };
      }
      case "IND":
      case "REL":
        throw new Error(`寻址模式 ${mode} 由专门的分支处理`);
      default:
        throw new Error(`未知寻址模式：${mode as string}`);
    }
  }

  private fetch8(bus: CpuBus): number {
    const value = bus.read(this.pc);
    this.pc = (this.pc + 1) & 0xffff;
    return value;
  }

  private fetch16(bus: CpuBus): number {
    const low = this.fetch8(bus);
    const high = this.fetch8(bus);
    return (high << 8) | low;
  }

  private read16(bus: CpuBus, addr: number): number {
    return bus.read(addr) | (bus.read((addr + 1) & 0xffff) << 8);
  }

  private read16ZeroPage(bus: CpuBus, pointer: number): number {
    return bus.read(pointer) | (bus.read((pointer + 1) & 0xff) << 8);
  }

  private push(bus: CpuBus, value: number): void {
    bus.write(0x0100 | this.sp, value & 0xff);
    this.sp = (this.sp - 1) & 0xff;
  }

  private push16(bus: CpuBus, value: number): void {
    this.push(bus, value >> 8);
    this.push(bus, value & 0xff);
  }

  private pull(bus: CpuBus): number {
    this.sp = (this.sp + 1) & 0xff;
    return bus.read(0x0100 | this.sp);
  }

  private setFlag(flag: number, on: boolean): void {
    if (on) this.status |= flag;
    else this.status &= ~flag;
  }

  private setNZ(value: number): void {
    this.setFlag(FLAG_N, (value & 0x80) !== 0);
    this.setFlag(FLAG_Z, (value & 0xff) === 0);
  }
}
