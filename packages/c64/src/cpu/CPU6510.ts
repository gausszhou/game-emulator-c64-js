import type { Bus } from "../bus/Bus";

/**
 * MOS 6510（6502 + 处理器端口）。C64 与 1541 共用同一个核心，
 * 由调用方决定挂在哪个总线上、跑多少 MHz。
 *
 * M0 只保留寄存器与取指骨架；M1 填入完整指令集与周期计数。
 */
export class CPU6510 {
  a = 0;
  x = 0;
  y = 0;
  sp = 0xfd;
  pc = 0;
  status = 0x24;

  /** 取复位向量并初始化寄存器，等价于真机的复位序列。 */
  reset(bus: Bus): void {
    this.a = 0;
    this.x = 0;
    this.y = 0;
    this.sp = 0xfd;
    this.status = 0x24;
    this.pc = bus.read(0xfffc) | (bus.read(0xfffd) << 8);
  }

  /** 执行一条指令，返回消耗的周期数。 */
  step(bus: Bus): number {
    // TODO(M1): 用操作码表替换为完整指令集
    bus.read(this.pc);
    this.pc = (this.pc + 1) & 0xffff;
    return 2;
  }
}
