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

  private data: Uint8Array = new Uint8Array(0);
  private index = 0;
  private bit = 0;
  private timer = 0;
  private state:
    | "idle"
    | "waitHigh"
    | "start"
    | "bitHigh"
    | "bitLow"
    | "waitLow"
    | "eoi" = "idle";

  constructor(
    setDataLow: (low: boolean) => void,
    setClkLow: (low: boolean) => void,
    dataHigh: () => boolean = () => true,
  ) {
    this.setDataLow = setDataLow;
    this.setClkLow = setClkLow;
    this.dataHigh = dataHigh;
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
    this.state = "waitHigh";
    this.timer = 20_000;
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
      case "waitHigh":
        if (this.dataHigh()) {
          this.state = "start";
          this.timer = 30;
        } else if (this.timer <= 0) {
          this.reset();
        }
        break;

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
          this.state = "waitLow";
          this.timer = 5000;
          this.setDataLow(false);
          this.setClkLow(false);
        } else {
          this.state = "bitHigh";
          this.timer = 40;
        }
        break;

      case "waitLow":
        if (!this.dataHigh()) {
          this.state = "waitHigh";
          this.timer = 5000;
        } else if (this.timer <= 0) {
          this.state = "waitHigh";
          this.timer = 5000;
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
