/** PAL 6569 的时序常量（v1 只保证 PAL）。 */
export const PAL = {
  clockHz: 985248,
  cyclesPerLine: 63,
  linesPerFrame: 312,
  frameHz: 985248 / (63 * 312),
} as const;

/** 可见区：320×200 内容 + 边框，PAL 下为 384×272。 */
export const SCREEN = {
  width: 384,
  height: 272,
} as const;

/** 可见区（含边框）的第一条扫描线；之前之后是消隐区。 */
export const VISIBLE_FIRST_LINE = 16;

/** 核心与宿主交换的 RGBA 帧缓冲。 */
export type FrameBuffer = Uint8ClampedArray;

/** 启动 C64 所需的三块固件。 */
export interface RomSet {
  /** KERNAL，$E000-$FFFF，8192 字节 */
  kernal: Uint8Array;
  /** BASIC，$A000-$BFFF，8192 字节 */
  basic: Uint8Array;
  /** 字符点阵，$D000-$DFFF，4096 字节 */
  chargen: Uint8Array;
}

/** 磁盘装载模式：KERNAL LOAD 陷阱，或真实 IEC TALK。 */
export type DriveMode = "trap" | "true";
