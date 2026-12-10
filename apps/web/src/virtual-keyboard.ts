import {
  DELETE,
  RETURN,
  RUN_STOP,
  SPACE,
  keysForChar,
  type MatrixKey,
} from "@gausszhou/core";
import type { MatrixHandler } from "./input";

interface VirtualKey {
  label: string;
  keys: MatrixKey[];
}

const TEXT_ROWS = [
  "1234567890+",
  "QWERTYUIOP@*",
  "ASDFGHJKL:;",
  "ZXCVBNM,./←↑",
];

const SYMBOL_ROW = `" ' ( ) ! ? < > [ ] % & # $ £ = -`;

function virtualKey(label: string): VirtualKey | null {
  const keys = keysForChar(label);
  return keys ? { label, keys } : null;
}

/** 屏幕虚拟键盘：触屏或无键盘场景下把点击转成矩阵按键。 */
export class VirtualKeyboard {
  private readonly container: HTMLElement;
  private readonly handler: MatrixHandler;

  constructor(container: HTMLElement, handler: MatrixHandler) {
    this.container = container;
    this.handler = handler;

    const rows: string[][] = TEXT_ROWS.map((row) => [...row]);
    rows.push(SYMBOL_ROW.split(" "));

    for (const labels of rows) {
      const row = document.createElement("div");
      row.className = "vk-row";
      for (const label of labels) {
        const key = virtualKey(label);
        if (key) row.appendChild(this.createButton(key, "vk-key"));
      }
      this.container.appendChild(row);
    }

    const controlRow = document.createElement("div");
    controlRow.className = "vk-row";
    controlRow.append(
      this.createButton({ label: "DEL", keys: [DELETE] }, "vk-key vk-wide"),
      this.createButton({ label: "SPACE", keys: [SPACE] }, "vk-key vk-space"),
      this.createButton({ label: "RETURN", keys: [RETURN] }, "vk-key vk-wide"),
      this.createButton({ label: "RUN/STOP", keys: [RUN_STOP] }, "vk-key"),
    );
    this.container.appendChild(controlRow);
  }

  private createButton(key: VirtualKey, className: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = key.label;
    this.bindPress(button, key.keys);
    return button;
  }

  private bindPress(button: HTMLButtonElement, keys: MatrixKey[]): void {
    let pressed = false;

    const press = (event: PointerEvent): void => {
      event.preventDefault();
      if (pressed) return;
      pressed = true;
      for (const key of keys) this.handler(key.row, key.column, true);
    };

    const release = (): void => {
      if (!pressed) return;
      pressed = false;
      for (const key of [...keys].reverse()) this.handler(key.row, key.column, false);
    };

    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("pointerleave", (event) => {
      if (event.buttons === 0) release();
    });
    window.addEventListener("pointerup", release);
  }
}
