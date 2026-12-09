/**
 * 1541 软驱。
 *
 * M0 只有空壳；M5 通过 KERNAL 陷阱处理 .d64，M6 换成真驱动器
 * （第二颗 6510 + 两个 6522 + 16KB DOS ROM + GCR/磁头时序）。
 */
export class Drive1541 {
  private cycles = 0;

  reset(): void {
    this.cycles = 0;
  }

  tick(cycles: number): void {
    this.cycles += cycles;
  }

  get elapsedCycles(): number {
    return this.cycles;
  }
}
