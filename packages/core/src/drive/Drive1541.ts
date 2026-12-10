import { CPU6510, type CpuBus } from "../cpu/CPU6510";
import { VIA6522 } from "../via/VIA6522";
import { D64Image } from "../load/d64";
import { DriveMechanics } from "./DriveMechanics";
import { encodeTrack } from "./track";

export const DRIVE_ROM_SIZE = 0x4000;
export const DRIVE_RAM_SIZE = 0x0800;

/**
 * 1541 软驱：独立 6510（1MHz）、2KB RAM、两个 6522 VIA 与 16KB DOS ROM。
 *
 * 地址译码（1541 侧）：
 *   $0000-$07FF  RAM
 *   $1800-$180F  VIA1（IEC 串行总线）
 *   $1C00-$1C0F  VIA2（磁头/步进电机）
 *   $C000-$FFFF  DOS ROM（未装载时读 $FF）
 *
 * M6 当前完成 CPU / RAM / VIA / ROM 骨架与 IEC 电气层；字节协议、GCR
 * 与磁头旋转在后续步骤接入。未装载 DOS ROM 时 `tick()` 只累计周期，不执行 CPU。
 */
export class Drive1541 {
  readonly cpu = new CPU6510();
  readonly ram = new Uint8Array(DRIVE_RAM_SIZE);
  readonly via1 = new VIA6522();
  readonly via2 = new VIA6522();
  readonly mechanics = new DriveMechanics();
  private diskImage: D64Image | null = null;
  private tracks: Uint8Array[] = [];

  private readonly rom = new Uint8Array(DRIVE_ROM_SIZE);
  private romLoaded = false;
  private cycles = 0;
  private readonly bus: CpuBus;

  constructor() {
    this.bus = {
      read: (address) => this.read(address),
      write: (address, value) => this.write(address, value),
    };
    this.via2.portBOutput = (value) => this.mechanics.writePortB(value);
    this.via2.portBInput = () => this.mechanics.readPortB();
    this.reset();
  }

  get elapsedCycles(): number {
    return this.cycles;
  }

  get hasRom(): boolean {
    return this.romLoaded;
  }

  get mountedDisk(): D64Image | null {
    return this.diskImage;
  }

  reset(): void {
    this.cycles = 0;
    this.ram.fill(0);
    this.via1.reset();
    this.via2.reset();
    this.mechanics.reset();
    this.cpu.reset(this.bus);
  }

  /** 装载 16KB 1541 DOS ROM；之后 reset() 会从 ROM 的复位向量启动。 */
  loadRom(rom: Uint8Array): void {
    if (rom.length !== DRIVE_ROM_SIZE) {
      throw new Error(`1541 DOS ROM 尺寸错误：期望 ${DRIVE_ROM_SIZE} 字节，实际 ${rom.length} 字节`);
    }
    this.rom.set(rom);
    this.romLoaded = true;
    this.reset();
  }

  /** 挂载 D64 并预生成整轨 GCR 流（索引 0 对应 1 轨）。 */
  mountDisk(bytes: Uint8Array): D64Image {
    const disk = new D64Image(bytes);
    this.diskImage = disk;
    this.tracks = [];
    for (let track = 1; track <= disk.tracks; track++) {
      this.tracks.push(encodeTrack(disk, track));
    }
    return disk;
  }

  ejectDisk(): void {
    this.diskImage = null;
    this.tracks = [];
  }

  /** 取某轨 GCR 流；track 从 1 开始。 */
  trackStream(track: number): Uint8Array | null {
    return this.tracks[track - 1] ?? null;
  }

  ejectRom(): void {
    this.rom.fill(0);
    this.romLoaded = false;
    this.reset();
  }

  tick(cycles: number): void {
    this.cycles += cycles;
    this.mechanics.tick(cycles);
    if (!this.romLoaded) return;

    let budget = cycles;
    while (budget > 0) {
      let used: number;
      if (!this.cpu.interruptDisable && (this.via1.irq || this.via2.irq)) {
        used = this.cpu.irq(this.bus);
      } else {
        used = this.cpu.step(this.bus);
      }
      if (used <= 0) break;
      this.via1.tick(used);
      this.via2.tick(used);
      budget -= used;
    }
  }

  read(address: number): number {
    const addr = address & 0xffff;
    if (addr < DRIVE_RAM_SIZE) return this.ram[addr]!;
    if (addr >= 0xc000) return this.romLoaded ? this.rom[addr - 0xc000]! : 0xff;
    if ((addr & 0xfff0) === 0x1800) return this.via1.read(addr & 0x0f);
    if ((addr & 0xfff0) === 0x1c00) return this.via2.read(addr & 0x0f);
    return 0xff;
  }

  write(address: number, value: number): void {
    const addr = address & 0xffff;
    const byte = value & 0xff;
    if (addr < DRIVE_RAM_SIZE) {
      this.ram[addr] = byte;
      return;
    }
    if ((addr & 0xfff0) === 0x1800) {
      this.via1.write(addr & 0x0f, byte);
      return;
    }
    if ((addr & 0xfff0) === 0x1c00) {
      this.via2.write(addr & 0x0f, byte);
    }
  }
}
