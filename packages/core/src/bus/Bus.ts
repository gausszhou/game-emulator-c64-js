import type { Cartridge } from "../cart/Cartridge";
import type { RomSet } from "../types";

/** 挂在 $D000-$DFFF 上的 I/O 设备（VIC-II、SID、CIA1、CIA2）。 */
export interface IoDevice {
  read(address: number): number;
  write(address: number, value: number): void;
}

export interface BusDevices {
  vic: IoDevice;
  sid: IoDevice;
  cia1: IoDevice;
  cia2: IoDevice;
  /** 1KB 颜色 RAM，位于 $D800-$DBFF。 */
  colorRam: Uint8Array;
}

/**
 * 6510 的 64KB 地址空间。
 *
 * RAM 在物理上铺满整个地址空间，ROM 与 I/O 只是"覆盖层"：
 * 覆盖是否生效由处理器端口 $01 的 LORAM/HIRAM/CHAREN 决定，
 * 向被覆盖区域写入时数据落到下面的 RAM 里。
 */
export class Bus {
  readonly ram = new Uint8Array(0x10000);

  readonly devices: BusDevices;
  private readonly roms: RomSet;
  cartridge: Cartridge | null = null;
  private portDirection = 0x2f;
  private portData = 0x37;

  constructor(roms: RomSet, devices: BusDevices) {
    this.roms = roms;
    this.devices = devices;
  }

  snapshotPort(): { direction: number; data: number } {
    return { direction: this.portDirection, data: this.portData };
  }

  restorePort(state: { direction: number; data: number }): void {
    this.portDirection = state.direction & 0x3f;
    this.portData = state.data & 0x3f;
  }

  /** 处理器端口的有效输出（未设为输出的位读作 1）。 */
  get processorPort(): number {
    return (this.portData & this.portDirection) | (~this.portDirection & 0xff);
  }

  private get loram(): boolean {
    return (this.processorPort & 0x01) !== 0;
  }

  private get hiram(): boolean {
    return (this.processorPort & 0x02) !== 0;
  }

  private get charen(): boolean {
    return (this.processorPort & 0x04) !== 0;
  }

  read(address: number): number {
    const addr = address & 0xffff;

    if (addr < 0x0002) {
      if (addr === 0x0000) return this.portDirection;
      return this.processorPort;
    }

    if (this.cartridge) {
      const mapped = this.cartridge.read(addr);
      if (mapped !== null) return mapped;
    }

    if (addr >= 0xa000 && addr <= 0xbfff && this.loram && this.hiram) {
      return this.roms.basic[addr - 0xa000]!;
    }

    if (addr >= 0xe000 && this.hiram) {
      return this.roms.kernal[addr - 0xe000]!;
    }

    if (addr >= 0xd000 && addr <= 0xdfff) {
      if (this.loram && this.hiram && this.charen) return this.readIo(addr);
      if (this.loram && this.hiram && !this.charen) {
        return this.roms.chargen[addr & 0x0fff]!;
      }
    }

    return this.ram[addr]!;
  }

  serialStatusMask = false;

  write(address: number, value: number): void {
    const addr = address & 0xffff;
    let byte = value & 0xff;
    if (this.serialStatusMask && addr === 0x90) byte &= 0x7f;

    if (addr < 0x0002) {
      if (addr === 0x0000) this.portDirection = byte & 0x3f;
      else this.portData = byte & 0x3f;
      return;
    }

    if (this.cartridge && (addr === 0xde00 || addr === 0xde02)) {
      this.cartridge.selectBank(byte & 0x3f);
      return;
    }

    if (addr >= 0xd000 && addr <= 0xdfff && this.loram && this.hiram && this.charen) {
      this.writeIo(addr, byte);
      return;
    }

    // 覆盖层之下的写入一律落到 RAM
    this.ram[addr] = byte;
  }

  /**
   * VIC-II 的 14 位地址空间（存储体 0-3）。bank 由 CIA2 端口 A 的低两位取反决定。
   * 图形/位图/精灵数据一律读 RAM；字符点阵才可能落在字符 ROM 上。
   */
  readVicRam(bank: number, offset: number): number {
    return this.ram[(bank * 0x4000 + (offset & 0x3fff)) & 0xffff]!;
  }

  /** 取字符点阵：$1000-$1FFF 段由字符 ROM 覆盖，其余仍是 RAM。 */
  readVicChar(bank: number, offset: number): number {
    const within = offset & 0x3fff;
    if ((within & 0x3000) === 0x1000) {
      return this.roms.chargen[within & 0x0fff]!;
    }
    return this.ram[(bank * 0x4000 + within) & 0xffff]!;
  }

  /** 调试用：跳过 I/O 副作用直接看 RAM。 */
  peekRam(address: number): number {
    return this.ram[address & 0xffff]!;
  }

  private readIo(addr: number): number {
    if (addr < 0xd400) return this.devices.vic.read(addr - 0xd000);
    if (addr < 0xd800) return this.devices.sid.read(addr - 0xd400);
    if (addr < 0xdc00) return (this.devices.colorRam[addr - 0xd800]! | 0xf0) & 0xff;
    if (addr < 0xdd00) return this.devices.cia1.read(addr - 0xdc00);
    if (addr < 0xde00) return this.devices.cia2.read(addr - 0xdd00);
    return 0xff;
  }

  private writeIo(addr: number, value: number): void {
    if (addr < 0xd400) {
      this.devices.vic.write(addr - 0xd000, value);
    } else if (addr < 0xd800) {
      this.devices.sid.write(addr - 0xd400, value);
    } else if (addr < 0xdc00) {
      this.devices.colorRam[addr - 0xd800] = value & 0x0f;
    } else if (addr < 0xdd00) {
      this.devices.cia1.write(addr - 0xdc00, value);
    } else if (addr < 0xde00) {
      this.devices.cia2.write(addr - 0xdd00, value);
    }
  }
}
