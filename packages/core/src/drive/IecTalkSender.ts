/**
 * 驱动器 TALK 发送器。
 *
 * 由 1541 侧控制 CLK/DATA：每字节 LSB 优先，DATA 在 CLK 高电平期间有效。
 * 每字节前后用 DATA 线与 C64 握手：接收端拉低 DATA 表示字节已接收，
 * 随后释放 DATA 表示准备好接收下一字节。
 */
export class IecTalkSender {
  private readonly setDataLow: (low: boolean) => void;
  private readonly setClkLow: (low: boolean) => void;
  private readonly dataHigh: () => boolean;
  private readonly onEoi: () => void;

  private data: Uint8Array = new Uint8Array(0);
  private index = 0;
  private bit = 0;
  private timer = 0;
  private eoiSent = false;
  private state:
    | "idle"
    | "releaseClock"
    | "waitHigh"
    | "start"
    | "bitHigh"
    | "bitLow"
    | "waitLow"
    | "eoiPause"
    | "eoi" = "idle";

  constructor(
    setDataLow: (low: boolean) => void,
    setClkLow: (low: boolean) => void,
    dataHigh: () => boolean = () => true,
    onEoi: () => void = () => {},
  ) {
    this.setDataLow = setDataLow;
    this.setClkLow = setClkLow;
    this.dataHigh = dataHigh;
    this.onEoi = onEoi;
  }

  get busy(): boolean {
    return this.state !== "idle";
  }

  start(data: Uint8Array): void {
    this.data = data;
    this.index = 0;
    this.bit = 0;
    this.eoiSent = false;
    this.setDataLow(false);
    this.setClkLow(true);
    this.state = "releaseClock";
    this.timer = 100;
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

    switch (this.state) {
      case "releaseClock":
        // C64 的 EDCC 先等 CLK 低，再在 EE13 释放 CLK；这里释放让它继续。
        this.setClkLow(false);
        this.state = "waitHigh";
        this.timer = 200_000;
        break;

      case "waitHigh":
        if (this.dataHigh()) {
          this.state = "start";
          this.timer = 30;
        }
        break;

      case "start":
        // 末字节前先保持 DATA 低、CLK 高约 1ms，让 KERNAL 的超时路径置 EOI。
        if (!this.eoiSent && this.index === this.data.length - 1) {
          this.eoiSent = true;
          this.onEoi();
          this.setDataLow(true);
          this.setClkLow(false);
          this.state = "eoiPause";
          this.timer = 500;
          break;
        }
        // 拉低 CLK 表示开始新字节；C64 正在等待这个下降沿。
        this.setClkLow(true);
        this.setDataLow(false);
        this.state = "bitHigh";
        this.timer = 1000;
        break;

      case "eoiPause":
        this.setDataLow(false);
        this.setClkLow(true);
        this.state = "bitHigh";
        this.timer = 1000;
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
        this.timer = 1000;
        break;
      }

      case "bitLow":
        this.setClkLow(true);
        this.bit++;
        if (this.bit >= 8) {
          this.bit = 0;
          this.index++;
          this.state = "waitLow";
          this.timer = 5000;
          this.setDataLow(false);
          this.setClkLow(true);
        } else {
          this.state = "bitHigh";
          this.timer = 1000;
        }
        break;

      case "waitLow":
        // 第 8 位后 CLK 必须保持低，C64 的 EE67 才能看到低电平并结束本字节。
        if (!this.dataHigh() || this.timer <= 0) {
          this.setClkLow(false);
          this.setDataLow(false);
          this.state = "waitHigh";
          this.timer = 200_000;
        }
        break;

      case "eoi":
        this.setDataLow(false);
        this.setClkLow(false);
        this.state = "idle";
        break;
    }
  }
}
