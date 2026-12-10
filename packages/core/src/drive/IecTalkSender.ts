/**
 * 驱动器 TALK 发送器。
 *
 * 由 1541 侧控制 CLK/DATA：每字节 LSB 优先，DATA 在 CLK 高电平期间有效。
 * 状态机按周期推进，避免依赖 C64 的写操作节奏。
 */
export class IecTalkSender {
  private readonly setDataLow: (low: boolean) => void;
  private readonly setClkLow: (low: boolean) => void;

  private data: Uint8Array = new Uint8Array(0);
  private index = 0;
  private bit = 0;
  private timer = 0;
  private state: "idle" | "start" | "bitHigh" | "bitLow" | "gap" | "eoi" = "idle";

  constructor(setDataLow: (low: boolean) => void, setClkLow: (low: boolean) => void) {
    this.setDataLow = setDataLow;
    this.setClkLow = setClkLow;
  }

  get busy(): boolean {
    return this.state !== "idle";
  }

  start(data: Uint8Array): void {
    this.data = data;
    this.index = 0;
    this.bit = 0;
    this.setDataLow(false);
    this.setClkLow(false);
    this.state = "start";
    this.timer = 500;
  }

  reset(): void {
    this.state = "idle";
    this.timer = 0;
    this.setDataLow(false);
    this.setClkLow(false);
  }

  tick(cycles: number): void {
    if (this.state === "idle") return;
    this.timer -= cycles;
    if (this.timer > 0) return;

    switch (this.state) {
      case "start":
        // 拉低 CLK 表示开始新字节；C64 正在等待这个下降沿。
        this.setClkLow(true);
        this.setDataLow(false);
        this.state = "bitHigh";
        this.timer = 60;
        break;

      case "bitHigh": {
        if (this.index >= this.data.length) {
          this.state = "eoi";
          this.setDataLow(true);
          this.setClkLow(false);
          this.timer = 2000;
          break;
        }
        const value = this.data[this.index]!;
        this.setDataLow(((value >> this.bit) & 1) === 0);
        this.setClkLow(false);
        this.state = "bitLow";
        this.timer = 40;
        break;
      }

      case "bitLow":
        this.setClkLow(true);
        this.bit++;
        if (this.bit >= 8) {
          this.bit = 0;
          this.index++;
          this.state = "gap";
          this.timer = 100;
        } else {
          this.state = "bitHigh";
          this.timer = 20;
        }
        break;

      case "gap":
        this.setClkLow(false);
        this.setDataLow(false);
        this.state = "start";
        this.timer = 100;
        break;

      case "eoi":
        this.setDataLow(false);
        this.setClkLow(false);
        this.state = "idle";
        break;
    }
  }
}
