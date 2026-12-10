import type { VIA6522 } from "../via/VIA6522";
import type { IecBus } from "./IecBus";
import { IecCommandDecoder, type IecCommandEvent } from "./IecCommand";
import { IecByteReceiver } from "./IecProtocol";

/**
 * 驱动器侧 IEC 协议端点：接收 ATN 命令字节、回 ACK，并解析命令。
 *
 * 目前只完成命令接收与解析；LISTEN/TALK 的数据通道在后续接入。
 */
export class DriveIec {
  readonly received: number[] = [];
  readonly events: IecCommandEvent[] = [];
  readonly decoder = new IecCommandDecoder();

  private readonly receiver: IecByteReceiver;
  private readonly bus: IecBus;
  private readonly via1: VIA6522;
  private atn = true;
  private atnPhase: "idle" | "ack" | "ready" = "idle";

  constructor(bus: IecBus, via1: VIA6522) {
    this.bus = bus;
    this.via1 = via1;
    this.receiver = new IecByteReceiver(
      () => this.bus.lines,
      (low) => this.setDataLow(low),
    );
  }

  reset(): void {
    this.received.length = 0;
    this.events.length = 0;
    this.decoder.reset();
    this.receiver.reset();
    this.atn = true;
    this.atnPhase = "idle";
    this.setDataLow(false);
  }

  /** C64 写入 CIA2 端口 A 后调用，推进字节接收。 */
  update(): void {
    const lines = this.bus.lines;
    if (lines.atn) {
      // ATN 释放，命令流结束。
      if (!this.atn) {
        this.decoder.reset();
        this.receiver.resetTransfer();
      }
      this.atnPhase = "idle";
      this.setDataLow(false);
    } else {
      if (this.atnPhase === "idle") {
        // ATN 拉低：所有设备必须在 1ms 内拉低 DATA 应答。
        this.atnPhase = "ack";
        this.setDataLow(true);
      } else if (this.atnPhase === "ack" && lines.clk) {
        // 控制器释放 CLK 表示开始传字节，接收端释放 DATA 表示准备好。
        this.atnPhase = "ready";
        this.setDataLow(false);
      }
    }
    this.atn = lines.atn;

    for (const byte of this.receiver.update()) {
      this.received.push(byte);
      this.events.push(...this.decoder.feed(byte));
    }
  }

  private setDataLow(low: boolean): void {
    const ddr = this.via1.registers[2]! | 0x02;
    this.via1.write(0x02, ddr);
    const latch = (this.via1.registers[0]! & ~0x02) | (low ? 0x02 : 0);
    this.via1.write(0x00, latch);
  }
}
