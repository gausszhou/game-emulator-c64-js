import type { VIA6522 } from "../via/VIA6522";
import type { IecBus } from "./IecBus";
import { IecCommandDecoder, type IecCommandEvent } from "./IecCommand";
import { IecByteReceiver } from "./IecProtocol";
import { IecTalkSender } from "./IecTalkSender";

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
  private readonly sender: IecTalkSender;
  private readonly talkDataProvider: (() => Uint8Array | null) | null;
  private readonly bus: IecBus;
  private readonly via1: VIA6522;
  private atn = true;
  private atnPhase: "idle" | "ack" | "ready" = "idle";
  private talkData: Uint8Array = new Uint8Array(0);
  private talkPending = false;
  private talkArmed = false;

  constructor(
    bus: IecBus,
    via1: VIA6522,
    onEoi: () => void = () => {},
    talkDataProvider: (() => Uint8Array | null) | null = null,
  ) {
    this.bus = bus;
    this.talkDataProvider = talkDataProvider;
    this.via1 = via1;
    this.receiver = new IecByteReceiver(
      () => this.bus.lines,
      (low) => this.setDataLow(low),
    );
    this.sender = new IecTalkSender(
      (low) => this.setDataLow(low),
      (low) => this.setClockLow(low),
      () => this.bus.lines.data,
      onEoi,
    );
  }

  reset(): void {
    this.received.length = 0;
    this.events.length = 0;
    this.decoder.reset();
    this.receiver.reset();
    this.atn = true;
    this.atnPhase = "idle";
    this.talkPending = false;
    this.talkArmed = false;
    this.sender.reset();
    this.setDataLow(false);
    this.setClockLow(false);
  }

  get talking(): boolean {
    return this.sender.busy;
  }

  /** 供外部设置 TALK 要发送的文件字节。 */
  setTalkData(data: Uint8Array): void {
    this.talkData = data;
  }

  /** 每个扫描线推进 TALK 发送状态机。 */
  tick(cycles: number): void {
    this.sender.tick(cycles);
  }

  /** C64 写入 CIA2 端口 A 后调用，推进字节接收。 */
  update(): void {
    const lines = this.bus.lines;
    let startTalk = false;
    if (this.talkArmed) {
      this.talkArmed = false;
      startTalk = true;
      this.decoder.reset();
      this.receiver.resetTransfer();
      this.setDataLow(false);
      this.setClockLow(false);
    }
    if (lines.atn) {
      // ATN 释放，命令流结束；若有 TALK 请求则开始发送。
      if (!this.atn) {
        this.decoder.reset();
        this.receiver.resetTransfer();
        if (this.talkPending) {
          this.talkPending = false;
          this.talkArmed = true;
        }
      }
      this.atnPhase = "idle";
      if (!this.sender.busy) this.setDataLow(false);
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

    if (!this.sender.busy) {
      for (const byte of this.receiver.update()) {
        this.received.push(byte);
        const events = this.decoder.feed(byte);
        this.events.push(...events);
        for (const event of events) {
          if (event.type === "talk") this.talkPending = true;
        }
      }
    }

    if (startTalk) {
      const provided = this.talkDataProvider?.();
      if (provided) this.talkData = provided;
      this.sender.start(this.talkData);
    }
  }

  private setClockLow(low: boolean): void {
    const ddr = this.via1.registers[2]! | 0x08;
    this.via1.write(0x02, ddr);
    const latch = (this.via1.registers[0]! & ~0x08) | (low ? 0x08 : 0);
    this.via1.write(0x00, latch);
  }

  private setDataLow(low: boolean): void {
    const ddr = this.via1.registers[2]! | 0x02;
    this.via1.write(0x02, ddr);
    const latch = (this.via1.registers[0]! & ~0x02) | (low ? 0x02 : 0);
    this.via1.write(0x00, latch);
  }
}
