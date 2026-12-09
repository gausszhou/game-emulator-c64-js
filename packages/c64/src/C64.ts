import { Bus } from "./bus/Bus";
import { CPU6510 } from "./cpu/CPU6510";
import { Drive1541 } from "./drive/Drive1541";
import { CIA6526 } from "./cia/CIA6526";
import { SID } from "./sid/SID";
import { PAL, type FrameBuffer, type RomSet } from "./types";
import { VICII } from "./vic/VICII";
import { validateRomSet } from "./rom/ROM";

/**
 * 顶层编排：一条 PAL 扫描线里先跑满 63 个 CPU 周期，再让 VIC-II、
 * SID、CIA 和驱动器各前进同样多的周期。
 */
export class C64 {
  readonly bus: Bus;
  readonly cpu = new CPU6510();
  readonly vic = new VICII();
  readonly sid = new SID();
  readonly cia1 = new CIA6526();
  readonly cia2 = new CIA6526();
  readonly drive = new Drive1541();
  readonly colorRam = new Uint8Array(0x400);

  private frameCount = 0;

  constructor(roms: RomSet) {
    validateRomSet(roms);
    this.bus = new Bus(roms, {
      vic: this.vic,
      sid: this.sid,
      cia1: this.cia1,
      cia2: this.cia2,
      colorRam: this.colorRam,
    });
    this.reset();
  }

  reset(): void {
    this.bus.ram.fill(0);
    this.colorRam.fill(0);
    this.cpu.reset(this.bus);
    this.drive.reset();
    this.vic.clear(0);
    this.frameCount = 0;
  }

  /** 推进一帧，返回 RGBA 帧缓冲（384×272）。 */
  runFrame(): FrameBuffer {
    for (let line = 0; line < PAL.linesPerFrame; line++) {
      let budget = PAL.cyclesPerLine;
      while (budget > 0) {
        const used = this.cpu.step(this.bus);
        budget -= used > 0 ? used : 1;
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
}
