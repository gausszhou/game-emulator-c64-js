/**
 * C64 键盘矩阵（8 行 × 8 列）。
 *
 * CIA1 的端口 A 输出行选信号（$DC00），端口 B 读回列数据（$DC01）：
 * 被选中的行里，有键按下的列会读到 0。KERNAL 的 SCNKEY 负责扫描与去抖。
 */
export class Keyboard {
  /** rows[r] 的第 c 位为 1 表示 (r, c) 按下。 */
  readonly rows = new Uint8Array(8);

  setKey(row: number, column: number, pressed: boolean): void {
    if (row < 0 || row > 7 || column < 0 || column > 7) return;
    const mask = 1 << column;
    if (pressed) this.rows[row]! |= mask;
    else this.rows[row]! &= ~mask;
  }

  /** 给定端口 A 的行选信号（低有效），返回端口 B 上应读到的列电平。 */
  readColumns(rowMask: number): number {
    const selected = ~rowMask & 0xff;
    let result = 0xff;
    for (let row = 0; row < 8; row++) {
      if ((selected & (1 << row)) === 0) continue;
      if (this.rows[row]! !== 0) result &= ~this.rows[row]! & 0xff;
    }
    return result & 0xff;
  }

  clear(): void {
    this.rows.fill(0);
  }
}
