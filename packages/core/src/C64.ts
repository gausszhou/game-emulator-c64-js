import { Bus } from "./bus/Bus";
import { CIA6526, type CIASnapshot } from "./cia/CIA6526";
import { CPU6510 } from "./cpu/CPU6510";
import { Keyboard } from "./device/Keyboard";
import { Drive1541 } from "./drive/Drive1541";
import { IecBus } from "./drive/IecBus";
import { DriveIec } from "./drive/DriveIec";
import { Cartridge, parseCrt } from "./cart/Cartridge";
import { D64Image, petsciiToAscii, type D64Entry } from "./load/d64";
import { parsePrg, type PrgImage } from "./load/prg";
import { validateRomSet } from "./rom/ROM";
import { SID, type SidSnapshot } from "./sid/SID";
import { PAL, type FrameBuffer, type RomSet } from "./types";
import { VICII, type VICSnapshot } from "./vic/VICII";

export interface C64Snapshot {
  version: 1;
  ram: Uint8Array;
  port: { direction: number; data: number };
  cpu: { a: number; x: number; y: number; sp: number; pc: number; status: number };
  cia1: CIASnapshot;
  cia2: CIASnapshot;
  vic: VICSnapshot;
  sid: SidSnapshot;
  frameCount: number;
}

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
  readonly iec: IecBus;
  readonly driveIec: DriveIec;

  private frameCount = 0;
  private irqCount = 0;
  private diskImage: D64Image | null = null;
  private cartridgeImage: Cartridge | null = null;
  private loadTrapHits = 0;
  private trapMode: "trap" | "true" = "trap";
  private pendingKeyboard = "";
  private eoiStatusFrames = 0;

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

    this.iec = new IecBus(this.cia2, this.drive.via1);
    this.cia2.portAInput = () => this.iec.readC64PortA();
    this.drive.via1.portBInput = () => this.iec.readDrivePortB();

    this.driveIec = new DriveIec(this.iec, this.drive.via1, () => {
      // 兼容层：KERNAL 的串行超时在部分时序下不会置 EOI，这里在末字节前补状态位。
      this.cia1.raiseTimerB();
      this.bus.serialStatusMask = true;
      this.eoiStatusFrames = 100;
    }, () => this.firstFileBytes());
    this.cia2.onPortAWrite = () => this.driveIec.update();

    this.reset();
  }

  reset(): void {
    this.bus.ram.fill(0);
    this.cpu.reset(this.bus);
    this.vic.reset();
    this.cia1.reset();
    this.cia2.reset();
    this.drive.reset();
    this.driveIec.reset();
    this.keyboard.clear();
    this.pendingKeyboard = "";
    this.bus.serialStatusMask = this.trapMode === "true";
    this.frameCount = 0;
  }

  /** 推进一帧，返回 RGBA 帧缓冲（384×272）。 */
  runFrame(): FrameBuffer {
    if (this.eoiStatusFrames > 0) {
      this.bus.ram[0x90] = (this.bus.ram[0x90] ?? 0) & 0x7f;
      this.eoiStatusFrames--;
      if (this.eoiStatusFrames === 0) this.bus.serialStatusMask = false;
    }
    this.pumpKeyboard();
    for (let line = 0; line < PAL.linesPerFrame; line++) {
      this.vic.beginLine(line);

      let budget = PAL.cyclesPerLine;
      while (budget > 0) {
        if (this.trapMode === "trap" && this.diskImage && this.cpu.pc === 0xffd5 && this.handleLoadTrap()) {
          continue;
        }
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
      this.driveIec.tick(PAL.cyclesPerLine);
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

  /** 保存 RAM、CPU、CIA、VIC、SID 与端口状态；不含驱动器/键盘。 */
  snapshot(): C64Snapshot {
    return {
      version: 1,
      ram: this.bus.ram.slice(),
      port: this.bus.snapshotPort(),
      cpu: {
        a: this.cpu.a,
        x: this.cpu.x,
        y: this.cpu.y,
        sp: this.cpu.sp,
        pc: this.cpu.pc,
        status: this.cpu.status,
      },
      cia1: this.cia1.snapshot(),
      cia2: this.cia2.snapshot(),
      vic: this.vic.snapshot(),
      sid: this.sid.snapshot(),
      frameCount: this.frameCount,
    };
  }

  restore(state: C64Snapshot): void {
    if (state.version !== 1) throw new Error(`不支持的存档版本：${state.version}`);
    this.bus.ram.set(state.ram);
    this.bus.restorePort(state.port);
    this.cpu.a = state.cpu.a;
    this.cpu.x = state.cpu.x;
    this.cpu.y = state.cpu.y;
    this.cpu.sp = state.cpu.sp;
    this.cpu.pc = state.cpu.pc;
    this.cpu.status = state.cpu.status;
    this.cia1.restore(state.cia1);
    this.cia2.restore(state.cia2);
    this.vic.restore(state.vic);
    this.sid.restore(state.sid);
    this.drive.reset();
    this.driveIec.reset();
    this.frameCount = state.frameCount;
  }

  /** 已拦截的 KERNAL LOAD 调用次数。 */
  get loadTrapCount(): number {
    return this.loadTrapHits;
  }

  get mountedDisk(): D64Image | null {
    return this.diskImage;
  }

  get driveMode(): "trap" | "true" {
    return this.trapMode;
  }

  setDriveMode(mode: "trap" | "true"): void {
    this.trapMode = mode;
    this.bus.serialStatusMask = mode === "true";
  }

  /** 真实 TALK 路径要发送的文件字节（含装载地址）；按 KERNAL 当前文件名选择。 */
  firstFileBytes(): Uint8Array | null {
    if (!this.diskImage) return null;
    const name = this.currentFilename();
    const data = name === "$"
      ? this.directoryFileBytes()
      : (() => {
          const entry = this.diskImage!.find(name);
          return entry ? this.diskImage!.readFile(entry) : null;
        })();
    if (!data) return null;
    // KERNAL 在 EOI 时会写一个 $80 标记；追加哨兵字节保护最后一个真实字节。
    const withSentinel = new Uint8Array(data.length + 1);
    withSentinel.set(data);
    return withSentinel;
  }

  /** 从 KERNAL 的 $B7/$BB/$BC 读取当前文件名，失败时回退到 "*"。 */
  private currentFilename(): string {
    const length = this.bus.ram[0x00b7] ?? 0;
    if (length === 0) return "*";
    const pointer = (this.bus.ram[0x00bb] ?? 0) | ((this.bus.ram[0x00bc] ?? 0) << 8);
    let name = "";
    for (let index = 0; index < length; index++) {
      let byte = this.bus.ram[(pointer + index) & 0xffff] ?? 0;
      if (byte >= 0xc1 && byte <= 0xda) byte -= 0x80;
      name += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : "?";
    }
    return name.trim() || "*";
  }

  get cartridge(): Cartridge | null {
    return this.cartridgeImage;
  }

  /** 挂载 .crt；复位后由卡带 autostart 入口启动。 */
  mountCartridge(bytes: Uint8Array): Cartridge {
    const cartridge = new Cartridge(parseCrt(bytes));
    this.cartridgeImage = cartridge;
    this.bus.cartridge = cartridge;
    this.reset();
    if (cartridge.autostart) {
      this.cpu.pc = cartridge.entry;
      this.cpu.sp = 0xfd;
    }
    return cartridge;
  }

  ejectCartridge(): void {
    this.cartridgeImage = null;
    this.bus.cartridge = null;
  }

  /** 挂载 D64 映像；后续 KERNAL LOAD 会走陷阱，不再需要驱动 ROM。 */
  mountDisk(bytes: Uint8Array): { name: string; files: D64Entry[] } {
    this.diskImage = new D64Image(bytes);
    return { name: this.diskImage.diskName(), files: this.diskImage.listDirectory() };
  }

  ejectDisk(): void {
    this.diskImage = null;
  }

  /** 把 PRG 写进内存并设置 BASIC 指针（不负责启动）。 */
  loadPrg(bytes: Uint8Array): PrgImage {
    const program = parsePrg(bytes);
    program.endAddress = this.injectPrg(program);
    return program;
  }

  /** 装载磁盘目录里的第一个 PRG。 */
  loadFirstFile(): PrgImage | null {
    if (!this.diskImage) return null;
    const entry = this.diskImage.listDirectory().find((item) => (item.type & 0x07) === 2);
    if (!entry) return null;
    return this.loadPrg(this.diskImage.readFile(entry));
  }

  /** 启动已装载的程序：BASIC 走 RUN，机器码直接跳入口并保留返回 BASIC 的栈帧。 */
  startProgram(program: PrgImage): void {
    if (program.basic) {
      this.queueKeyboard("RUN\r");
      return;
    }
    const returnAddress = 0xe385; // RTS 后回到 KERNAL 主循环
    this.cpu.sp = 0xfb;
    this.bus.ram[0x01fc] = returnAddress & 0xff;
    this.bus.ram[0x01fd] = returnAddress >> 8;
    this.cpu.pc = program.entry;
  }

  /** 自动分段输入长命令：键盘缓冲只有 10 字节，前一段被取走后补下一段。 */
  queueText(text: string): void {
    if (this.pendingKeyboard.length > 0) {
      this.pendingKeyboard += text;
      return;
    }
    if (text.length <= 10) {
      this.queueKeyboard(text);
      return;
    }
    this.queueKeyboard(text.slice(0, 10));
    this.pendingKeyboard = text.slice(10);
  }

  private pumpKeyboard(): void {
    if (this.pendingKeyboard.length === 0 || this.bus.ram[0x0277] !== 0) return;
    const chunk = this.pendingKeyboard.slice(0, 10);
    this.pendingKeyboard = this.pendingKeyboard.slice(chunk.length);
    this.queueKeyboard(chunk);
  }

  /** 往 KERNAL 键盘缓冲塞入文本（最多 10 字节）。 */
  queueKeyboard(text: string): void {
    const length = Math.min(text.length, 10);
    for (let index = 0; index < length; index++) {
      this.bus.ram[0x0277 + index] = text.charCodeAt(index) & 0xff;
    }
    this.bus.ram[0x00c6] = length;
  }

  private injectPrg(program: PrgImage): number {
    const { loadAddress, data } = program;
    for (let index = 0; index < data.length; index++) {
      this.bus.ram[(loadAddress + index) & 0xffff] = data[index]!;
    }
    const endAddress = (loadAddress + data.length) & 0xffff;
    this.bus.ram[0xae] = endAddress & 0xff;
    this.bus.ram[0xaf] = endAddress >> 8;
    if (program.basic) {
      this.bus.ram[0x2b] = loadAddress & 0xff;
      this.bus.ram[0x2c] = loadAddress >> 8;
      this.bus.ram[0x2d] = endAddress & 0xff;
      this.bus.ram[0x2e] = endAddress >> 8;
      this.bus.ram[0x2f] = endAddress & 0xff;
      this.bus.ram[0x30] = endAddress >> 8;
      this.bus.ram[0x31] = endAddress & 0xff;
      this.bus.ram[0x32] = endAddress >> 8;
    }
    return endAddress;
  }

  /**
   * KERNAL LOAD 陷阱：在 $FFD5 直接完成磁盘读取，伪造 KERNAL 返回状态。
   * 返回 false 表示不处理，交回真实 KERNAL。
   */
  private handleLoadTrap(): boolean {
    if (!this.diskImage) return false;
    if (this.bus.read(0x00ba) !== 8) return false;

    const length = this.bus.read(0x00b7);
    const pointer = this.bus.read(0x00bb) | (this.bus.read(0x00bc) << 8);
    const nameBytes: number[] = [];
    for (let index = 0; index < length; index++) {
      nameBytes.push(this.bus.read((pointer + index) & 0xffff));
    }
    const name = length > 0 ? petsciiToAscii(Uint8Array.from(nameBytes)) : "*";

    if (name === "$") {
      this.loadDirectoryListing();
      this.loadTrapHits++;
      return true;
    }

    const entry = this.diskImage.find(name);
    if (!entry) {
      this.finishLoad(false, 0);
      this.loadTrapHits++;
      return true;
    }

    try {
      const program = parsePrg(this.diskImage.readFile(entry));
      const endAddress = this.injectPrg(program);
      this.finishLoad(true, endAddress);
    } catch {
      this.finishLoad(false, 0);
    }
    this.loadTrapHits++;
    return true;
  }

  /** 把目录构造成 BASIC 程序，交给 BASIC 的 LOAD 命令显示。 */
  private loadDirectoryListing(): void {
    const data = this.directoryPayload();
    const program: PrgImage = {
      loadAddress: 0x0801,
      endAddress: (0x0801 + data.length) & 0xffff,
      data,
      entry: 0x0801,
      basic: true,
    };
    const endAddress = this.injectPrg(program);
    this.finishLoad(true, endAddress);
    this.queueKeyboard("LIST\r");
  }

  /** 目录列表的 PRG 文件字节：2 字节装载地址 + BASIC 行。 */
  private directoryFileBytes(): Uint8Array {
    const data = this.directoryPayload();
    const bytes = new Uint8Array(2 + data.length);
    bytes[0] = 0x01;
    bytes[1] = 0x08;
    bytes.set(data, 2);
    return bytes;
  }

  private directoryPayload(): Uint8Array {
    const disk = this.diskImage!;
    const entries = disk.listDirectory();
    const lines: string[] = [`0 "${disk.diskName() || "DISK"}" 00 2A`];
    const typeNames = ["DEL", "SEQ", "PRG", "USR", "REL", "CBM", "DIR"];
    for (const [index, entry] of entries.entries()) {
      const type = typeNames[entry.type & 0x07] ?? "???";
      lines.push(`${index + 1} "${entry.name}" ${type} ${entry.blocks}`);
    }

    let address = 0x0801;
    const chunks: Uint8Array[] = [];
    for (const [index, line] of lines.entries()) {
      const text = Array.from(line, (character) => character.charCodeAt(0) & 0xff);
      const next = address + 4 + text.length + 1;
      const bytes = new Uint8Array(4 + text.length + 1);
      bytes[0] = next & 0xff;
      bytes[1] = next >> 8;
      bytes[2] = index & 0xff;
      bytes[3] = index >> 8;
      bytes.set(text, 4);
      bytes[bytes.length - 1] = 0;
      chunks.push(bytes);
      address = next;
    }
    chunks.push(Uint8Array.from([0x00, 0x00]));

    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.length;
    }
    return data;
  }

  private finishLoad(success: boolean, endAddress: number): void {
    if (success) {
      this.cpu.status &= ~0x01;
      this.cpu.a = 0;
      this.cpu.x = endAddress & 0xff;
      this.cpu.y = endAddress >> 8;
      this.bus.ram[0x00c3] = endAddress & 0xff;
      this.bus.ram[0x00c4] = endAddress >> 8;
      this.bus.ram[0x00ae] = endAddress & 0xff;
      this.bus.ram[0x00af] = endAddress >> 8;
      this.bus.ram[0x0090] = 0;
    } else {
      this.cpu.status |= 0x01;
      this.cpu.a = 4;
      this.bus.ram[0x0090] = 4;
    }

    const sp = this.cpu.sp;
    const low = this.bus.read(0x0100 | ((sp + 1) & 0xff));
    const high = this.bus.read(0x0100 | ((sp + 2) & 0xff));
    this.cpu.sp = (sp + 2) & 0xff;
    this.cpu.pc = (((high << 8) | low) + 1) & 0xffff;
  }
}
