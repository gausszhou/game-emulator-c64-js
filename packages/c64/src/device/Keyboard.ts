/**
 * C64 键盘矩阵（8 行 × 8 列）。
 *
 * 行对应 CIA1 端口 B 的位，列对应端口 A 的输出位。扫描时端口 A
 * 逐列拉低，端口 B 读到 0 的行即表示该行该列有键按下。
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

  /** 给定端口 A 的列选信号，返回端口 B 上应读到的行电平。 */
  readRows(columnMask: number): number {
    let result = 0xff;
    for (let row = 0; row < 8; row++) {
      const pressed = this.rows[row]!;
      if (pressed === 0) continue;
      if ((pressed & ~columnMask & 0xff) !== 0) result &= ~(1 << row);
    }
    return result & 0xff;
  }

  clear(): void {
    this.rows.fill(0);
  }
}
