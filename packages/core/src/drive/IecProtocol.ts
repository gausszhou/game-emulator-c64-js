import type { IecLines } from "./IecBus";

/** 接收端在字节结束时拉低 DATA 作为 ACK，下一字节 CLK 变低时释放。 */
export class IecByteReceiver {
  private previousClk = true;
  private bits = 0;
  private value = 0;
  private ack = false;
  private started = false;
  private sawClkLow = false;

  private readonly readLines: () => IecLines;
  private readonly pullData: (low: boolean) => void;

  constructor(readLines: () => IecLines, pullData: (low: boolean) => void) {
    this.readLines = readLines;
    this.pullData = pullData;
  }

  /** 每次总线电平变化后调用；返回本次新完成的字节。 */
  update(): number[] {
    const lines = this.readLines();
    const completed: number[] = [];

    if (lines.atn) {
      this.resetTransfer();
      this.started = false;
      this.sawClkLow = false;
      this.previousClk = lines.clk;
      return completed;
    }

    // ATN 应答后的第一次 CLK 低→高是握手，不是数据位。
    if (!this.started) {
      if (!lines.clk) {
        this.sawClkLow = true;
      } else if (this.sawClkLow) {
        this.started = true;
        this.sawClkLow = false;
      }
      this.previousClk = lines.clk;
      return completed;
    }

    // 上一字节的 ACK：发送端为下一字节释放 CLK 时，接收端释放 DATA。
    const releaseEdge = lines.clk && !this.previousClk && this.ack;
    if (releaseEdge) {
      this.ack = false;
      this.pullData(false);
    }

    // CLK 低 → 高：DATA 上的位有效；释放 ACK 的同一边沿不算数据位。
    if (lines.clk && !this.previousClk && !this.ack && !releaseEdge) {
      if (lines.data) this.value |= 1 << this.bits;
      this.bits++;
      if (this.bits === 8) {
        completed.push(this.value & 0xff);
        this.bits = 0;
        this.value = 0;
        this.ack = true;
        this.pullData(true);
      }
    }

    this.previousClk = lines.clk;
    return completed;
  }

  get pendingAck(): boolean {
    return this.ack;
  }

  resetTransfer(): void {
    this.bits = 0;
    this.value = 0;
    this.started = false;
    this.sawClkLow = false;
    if (this.ack) {
      this.ack = false;
      this.pullData(false);
    }
  }

  /** 复位位计数与 ACK。 */
  reset(): void {
    this.previousClk = true;
    this.resetTransfer();
  }
}
