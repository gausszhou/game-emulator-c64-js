/**
 * 键盘输入占位。M0 只维护物理按键集合；M2 会把它映射到 C64 的
 * 8×8 键盘矩阵（经 CIA1 扫描），摇杆映射到 CIA1 的 PA0-PA4。
 */
export class Input {
  private readonly pressed = new Set<string>();
  private readonly justPressed = new Set<string>();

  constructor(target: Window = window) {
    const swallow = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"];

    target.addEventListener("keydown", (event) => {
      if (!this.pressed.has(event.code)) this.justPressed.add(event.code);
      this.pressed.add(event.code);
      if (swallow.includes(event.code)) event.preventDefault();
    });

    target.addEventListener("keyup", (event) => {
      this.pressed.delete(event.code);
    });
  }

  isDown(code: string): boolean {
    return this.pressed.has(code);
  }

  /** 读取并清除一次性按下事件。 */
  consumePress(code: string): boolean {
    if (!this.justPressed.has(code)) return false;
    this.justPressed.delete(code);
    return true;
  }
}
