import { PAL } from "../types";

export const DRIVE_RPM = 300;
export const DRIVE_CYCLES_PER_REVOLUTION = PAL.clockHz / (DRIVE_RPM / 60);
export const DRIVE_TRACKS = 35;

/**
 * 1541 的机械层：磁头步进、电机/LED、写保护与 300 RPM 旋转。
 *
 * VIA2 端口 B 的 bit0-1 是步进相位，bit2 电机，bit3 LED，bit4 写保护输入。
 * 相位序列是 00→01→10→11→00（向上）或 00→11→10→01→00（向下）。
 */
export class DriveMechanics {
  track = 1;
  motorOn = false;
  ledOn = false;
  writeProtected = false;
  rotation = 0;

  private phase = 0;

  reset(): void {
    this.track = 1;
    this.motorOn = false;
    this.ledOn = false;
    this.writeProtected = false;
    this.rotation = 0;
    this.phase = 0;
  }

  tick(cycles: number): void {
    if (!this.motorOn) return;
    this.rotation = (this.rotation + cycles / DRIVE_CYCLES_PER_REVOLUTION) % 1;
  }

  /** 处理 VIA2 端口 B 输出；步进相位变化时移动一条磁道。 */
  writePortB(value: number): void {
    const phase = value & 0x03;
    if (phase !== this.phase) {
      if (phase === ((this.phase + 1) & 0x03)) {
        this.track = Math.min(DRIVE_TRACKS, this.track + 1);
      } else if (phase === ((this.phase + 3) & 0x03)) {
        this.track = Math.max(1, this.track - 1);
      }
      this.phase = phase;
    }
    this.motorOn = (value & 0x04) !== 0;
    this.ledOn = (value & 0x08) !== 0;
  }

  /** VIA2 端口 B 的输入位：bit4 = 写保护。 */
  readPortB(): number {
    return this.writeProtected ? 0x10 : 0;
  }

  /** 按当前旋转角度从 GCR 轨流读一个字节（MSB 在前）。 */
  readByte(track: Uint8Array): number {
    if (track.length === 0) return 0;
    const totalBits = track.length * 8;
    const bitIndex = Math.floor(this.rotation * totalBits) % totalBits;
    const byteIndex = bitIndex >> 3;
    const bitOffset = bitIndex & 7;
    const word = (track[byteIndex]! << 8) | (track[(byteIndex + 1) % track.length]!);
    return (word >>> (8 - bitOffset)) & 0xff;
  }
}
