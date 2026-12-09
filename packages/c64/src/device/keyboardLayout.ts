/**
 * C64 键盘矩阵布局。
 *
 * CIA1 端口 A 输出行选（$DC00），端口 B 读回列（$DC01）。
 * 位置来自 C64 Programmer's Reference Guide 的键盘矩阵表。
 */
export interface MatrixKey {
  row: number;
  column: number;
  /** 该字符需要同时按下 Shift。 */
  shift?: boolean;
}

export const LSHIFT: MatrixKey = { row: 1, column: 7 };
export const RSHIFT: MatrixKey = { row: 6, column: 4 };
export const RETURN: MatrixKey = { row: 0, column: 1 };
export const DELETE: MatrixKey = { row: 0, column: 0 };
export const SPACE: MatrixKey = { row: 7, column: 4 };
export const RUN_STOP: MatrixKey = { row: 7, column: 7 };
export const COMMODORE: MatrixKey = { row: 7, column: 5 };

const LETTERS: Record<string, MatrixKey> = {
  Q: { row: 7, column: 6 },
  W: { row: 1, column: 1 },
  E: { row: 1, column: 6 },
  R: { row: 2, column: 1 },
  T: { row: 2, column: 6 },
  Y: { row: 3, column: 1 },
  U: { row: 3, column: 6 },
  I: { row: 4, column: 1 },
  O: { row: 4, column: 6 },
  P: { row: 5, column: 1 },
  A: { row: 1, column: 2 },
  S: { row: 1, column: 5 },
  D: { row: 2, column: 2 },
  F: { row: 2, column: 5 },
  G: { row: 3, column: 2 },
  H: { row: 3, column: 5 },
  J: { row: 4, column: 2 },
  K: { row: 4, column: 5 },
  L: { row: 5, column: 2 },
  Z: { row: 1, column: 4 },
  X: { row: 2, column: 7 },
  C: { row: 2, column: 4 },
  V: { row: 3, column: 7 },
  B: { row: 3, column: 4 },
  N: { row: 4, column: 7 },
  M: { row: 4, column: 4 },
};

const DIGITS: Record<string, MatrixKey> = {
  "1": { row: 7, column: 0 },
  "2": { row: 7, column: 3 },
  "3": { row: 1, column: 0 },
  "4": { row: 1, column: 3 },
  "5": { row: 2, column: 0 },
  "6": { row: 2, column: 3 },
  "7": { row: 3, column: 0 },
  "8": { row: 3, column: 3 },
  "9": { row: 4, column: 0 },
  "0": { row: 4, column: 3 },
};

/** 无需 Shift 的符号键。 */
const SYMBOLS: Record<string, MatrixKey> = {
  "+": { row: 5, column: 0 },
  "-": { row: 5, column: 3 },
  ".": { row: 5, column: 4 },
  ":": { row: 5, column: 5 },
  "@": { row: 5, column: 6 },
  ",": { row: 5, column: 7 },
  "*": { row: 6, column: 1 },
  ";": { row: 6, column: 2 },
  "=": { row: 6, column: 5 },
  "/": { row: 6, column: 7 },
  "£": { row: 6, column: 0 },
  "↑": { row: 6, column: 6 },
  "←": { row: 7, column: 1 },
};

/** 需要 Shift 的符号键（C64 的 shifted 字符）。 */
const SHIFTED_SYMBOLS: Record<string, MatrixKey> = {
  "!": { row: 7, column: 0, shift: true },
  '"': { row: 7, column: 3, shift: true },
  "#": { row: 1, column: 0, shift: true },
  $: { row: 1, column: 3, shift: true },
  "%": { row: 2, column: 0, shift: true },
  "&": { row: 2, column: 3, shift: true },
  "'": { row: 3, column: 0, shift: true },
  "(": { row: 3, column: 3, shift: true },
  ")": { row: 4, column: 0, shift: true },
  "<": { row: 5, column: 7, shift: true },
  ">": { row: 5, column: 4, shift: true },
  "?": { row: 6, column: 7, shift: true },
  "[": { row: 5, column: 5, shift: true },
  "]": { row: 6, column: 2, shift: true },
};

function withShift(key: MatrixKey, shifted: boolean): MatrixKey[] {
  return shifted ? [LSHIFT, key] : [key];
}

/**
 * 把一个字符解析成需要按下的矩阵键（含可选的 Shift）。
 * 字母一律按无 Shift 处理：C64 默认字符集里无 Shift 的字母就是大写。
 */
export function keysForChar(char: string): MatrixKey[] | null {
  if (char === " ") return [SPACE];

  const upper = char.toUpperCase();
  const letter = LETTERS[upper];
  if (letter) return withShift(letter, false);

  const digit = DIGITS[char];
  if (digit) return withShift(digit, false);

  const symbol = SYMBOLS[char];
  if (symbol) return withShift(symbol, false);

  const shifted = SHIFTED_SYMBOLS[char];
  if (shifted) return withShift(shifted, true);

  return null;
}
