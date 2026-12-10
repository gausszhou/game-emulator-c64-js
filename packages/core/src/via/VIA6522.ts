/**
 * MOS 6522（VIA）。1541 驱动器上有两个：一个接磁头/步进电机，一个接 IEC 总线。
 *
 * M0 只有寄存器与周期计数；定时器与端口握手在 M6 落地。
 */
export class VIA6522 {
  readonly registers = new Uint8Array(0x10);
  private cycles = 0;

  read(address: number): number {
    return this.registers[address & 0x0f]!;
  }

  write(address: number, value: number): void {
    this.registers[address & 0x0f] = value & 0xff;
  }

  tick(cycles: number): void {
    this.cycles += cycles;
  }

  get elapsedCycles(): number {
    return this.cycles;
  }
}
