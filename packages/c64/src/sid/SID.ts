/**
 * MOS 6581/8580（SID）。
 *
 * M0 只保留 32 个寄存器与周期计数；振荡器、包络与滤波器在 M4 落地。
 */
export class SID {
  readonly registers = new Uint8Array(0x20);
  private cycles = 0;

  read(address: number): number {
    return this.registers[address & 0x1f]!;
  }

  write(address: number, value: number): void {
    this.registers[address & 0x1f] = value & 0xff;
  }

  tick(cycles: number): void {
    this.cycles += cycles;
  }

  get elapsedCycles(): number {
    return this.cycles;
  }
}
