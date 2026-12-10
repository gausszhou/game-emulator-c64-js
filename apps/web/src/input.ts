import {
  DELETE,
  LSHIFT,
  RETURN,
  SPACE,
  keysForChar,
  type MatrixKey,
} from "@gausszhou/core";

export interface MatrixHandler {
  (row: number, column: number, pressed: boolean): void;
}

/** 非字符键的矩阵位置。 */
const SPECIAL_KEYS: Record<string, MatrixKey[]> = {
  Enter: [RETURN],
  NumpadEnter: [RETURN],
  Backspace: [DELETE],
  Space: [SPACE],
  ArrowRight: [{ row: 0, column: 2 }],
  ArrowLeft: [LSHIFT, { row: 0, column: 2 }],
  ArrowDown: [{ row: 0, column: 7 }],
  ArrowUp: [LSHIFT, { row: 0, column: 7 }],
};

/** 把浏览器按键解析成 C64 矩阵键（可能带 Shift）。 */
export function keysForEvent(event: KeyboardEvent): MatrixKey[] | null {
  if (event.key.length === 1) return keysForChar(event.key);
  return SPECIAL_KEYS[event.code] ?? null;
}

/**
 * 物理键盘 → C64 矩阵。
 *
 * 字母按无 Shift 处理（C64 默认字符集里就是大写），符号按字符本身
 * 决定是否附带 Shift；因此按住 Shift 打 `2` 与直接打 `"` 等价。
 */
export class Input {
  private readonly active = new Map<string, MatrixKey[]>();
  private readonly handler: MatrixHandler;
  private readonly onPause: () => void;

  constructor(target: Window, handler: MatrixHandler, onPause: () => void) {
    this.handler = handler;
    this.onPause = onPause;

    target.addEventListener("keydown", (event) => {
      if (event.code === "Escape") {
        event.preventDefault();
        this.onPause();
        return;
      }

      const keys = keysForEvent(event);
      if (!keys) return;
      event.preventDefault();

      // 长按产生的重复 keydown 不重复按矩阵
      if (this.active.has(event.code)) return;
      this.active.set(event.code, keys);
      for (const key of keys) this.handler(key.row, key.column, true);
    });

    target.addEventListener("keyup", (event) => {
      const keys = this.active.get(event.code);
      if (!keys) return;
      this.active.delete(event.code);
      for (const key of [...keys].reverse()) this.handler(key.row, key.column, false);
    });

    // 失焦时释放所有按键，避免"卡键"
    target.addEventListener("blur", () => this.releaseAll());
  }

  releaseAll(): void {
    for (const keys of this.active.values()) {
      for (const key of [...keys].reverse()) this.handler(key.row, key.column, false);
    }
    this.active.clear();
  }
}
