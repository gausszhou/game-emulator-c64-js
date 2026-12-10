export type IecCommandEvent =
  | { type: "listen"; device: number }
  | { type: "talk"; device: number }
  | { type: "unlisten" }
  | { type: "untalk" }
  | { type: "secondary"; device: number; command: number; channel: number }
  | { type: "data"; byte: number };

/**
 * 解析 ATN 低电平期间收到的命令字节。
 *
 * 首字节是 LISTEN/TALK/UNLISTEN/UNTALK；LISTEN/TALK 的下一字节是
 * secondary address（高半字节为命令，低半字节为通道）。0x60/0x70
 * 命令通道后的字节（文件名等）作为 data 事件输出。
 */
export class IecCommandDecoder {
  private state: "idle" | "secondary" | "data" = "idle";
  private device = 0;

  feed(byte: number): IecCommandEvent[] {
    const value = byte & 0xff;

    if (value === 0x3f) {
      this.reset();
      return [{ type: "unlisten" }];
    }
    if (value === 0x5f) {
      this.reset();
      return [{ type: "untalk" }];
    }

    if (this.state === "idle") {
      if (value >= 0x20 && value <= 0x3e) {
        this.device = value & 0x1f;
        this.state = "secondary";
        return [{ type: "listen", device: this.device }];
      }
      if (value >= 0x40 && value <= 0x5e) {
        this.device = value & 0x1f;
        this.state = "secondary";
        return [{ type: "talk", device: this.device }];
      }
      return [];
    }

    if (this.state === "secondary") {
      const command = value & 0xf0;
      const channel = value & 0x0f;
      this.state = command === 0x60 || command === 0x70 || command === 0xf0 ? "data" : "idle";
      return [{ type: "secondary", device: this.device, command, channel }];
    }

    return [{ type: "data", byte: value }];
  }

  reset(): void {
    this.state = "idle";
    this.device = 0;
  }
}
