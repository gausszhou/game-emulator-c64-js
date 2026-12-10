import { Bus } from "./bus/Bus";
import { CIA6526 } from "./cia/CIA6526";
import { CPU6510 } from "./cpu/CPU6510";
import { Keyboard } from "./device/Keyboard";
import { Drive1541 } from "./drive/Drive1541";
import { validateRomSet } from "./rom/ROM";
import { SID } from "./sid/SID";
import { PAL, type FrameBuffer, type RomSet } from "./types";
import { VICII } from "./vic/VICII";

/**
 * 顶层编排：一条 PAL 扫描线里先跑满 63 个 CPU 周期，再让 VIC-II、
 * SID、CIA 和驱动器各前进同样多的周期。
 *
 * 中断在指令边界检查；CIA1 的 Timer A 与 VIC 光栅中断都汇到 IRQ 线。
 */
export class C64 {
  readonly bus: Bus;
  readonly cpu = new CPU6510();
  readonly vic = new VICII();
  readonly sid = new SID();
  readonly cia1 = new CIA6526();
  readonly cia2 = new CIA6526();
  readonly drive = new Drive1541();
  readonly keyboard = new Keyboard();

  private frameCount = 0;
  private irqCount = 0;

  constructor(roms: RomSet) {
    validateRomSet(roms);
    this.bus = new Bus(roms, {
      vic: this.vic,
      sid: this.sid,
      cia1: this.cia1,
      cia2: this.cia2,
      colorRam: this.vic.colorRam,
    });

    this.vic.readRam = (offset) => {
      const bank = (~this.cia2.portAOutput) & 0x03;
      return this.bus.readVicRam(bank, offset);
    };
    this.vic.readChar = (offset) => {
      const bank = (~this.cia2.portAOutput) & 0x03;
      return this.bus.readVicChar(bank, offset);
    };
    this.cia1.portBInput = () => this.keyboard.readColumns(this.cia1.portAOutput);

    this.reset();
  }

  reset(): void {
    this.bus.ram.fill(0);
    this.cpu.reset(this.bus);
    this.vic.reset();
    this.cia1.reset();
    this.cia2.reset();
    this.drive.reset();
    this.keyboard.clear();
    this.frameCount = 0;
  }

  /** 推进一帧，返回 RGBA 帧缓冲（384×272）。 */
  runFrame(): FrameBuffer {
    for (let line = 0; line < PAL.linesPerFrame; line++) {
      this.vic.beginLine(line);

      let budget = PAL.cyclesPerLine;
      while (budget > 0) {
        if (!this.cpu.interruptDisable && (this.cia1.irq || this.vic.irq)) {
          budget -= this.cpu.irq(this.bus);
          this.irqCount++;
        } else {
          budget -= this.cpu.step(this.bus);
        }
      }

      this.vic.stepLine(line);
      this.sid.tick(PAL.cyclesPerLine);
      this.cia1.tick(PAL.cyclesPerLine);
      this.cia2.tick(PAL.cyclesPerLine);
      this.drive.tick(PAL.cyclesPerLine);
    }

    this.frameCount++;
    return this.vic.frameBuffer;
  }

  get frames(): number {
    return this.frameCount;
  }

  /** 已响应的中断次数，用于诊断。 */
  get interrupts(): number {
    return this.irqCount;
  }
}
