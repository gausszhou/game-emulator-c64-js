import type { CIA6526 } from "../cia/CIA6526";
import type { VIA6522 } from "../via/VIA6522";

/** IEC 串行线电平；true 表示高电平（释放），false 表示被某一端拉低。 */
export interface IecLines {
  atn: boolean;
  clk: boolean;
  data: boolean;
}

const C64_ATN = 0x08;
const C64_CLK = 0x10;
const C64_DATA = 0x20;
const DRIVE_DATA = 0x02;
const DRIVE_CLK = 0x08;
const DRIVE_ATNA = 0x10;

/**
 * C64 与 1541 之间的 IEC 串行总线（ATN / CLK / DATA）。
 *
 * 五根线是开集电极，并经过 7406 反相：端口位为 1 时拉低，为 0 时释放；
 * 任一端的输出位为 1，整条线就是低，全部释放才为高。
 * C64 侧用 CIA2 端口 A（PA3/4/5 输出，PA6/7 输入），驱动器侧用 VIA1 端口 B
 * （PB0/2/7 输入，PB1/3 输出，PB4 为 ATNA 自动应答）。
 *
 * 本类只做电气层；字节传输、ATN 命令与 GCR 扇区留给后续。
 */
export class IecBus {
  private readonly cia2: CIA6526;
  private readonly via1: VIA6522;

  constructor(cia2: CIA6526, via1: VIA6522) {
    this.cia2 = cia2;
    this.via1 = via1;
  }

  get lines(): IecLines {
    const c64Ddr = this.cia2.registers[2]!;
    const c64Out = this.cia2.portAOutput;
    const driveDdr = this.via1.registers[2]!;
    const driveOut = this.via1.registers[0]!;

    // 串行线经 7406 反相：端口位为 1 时开集电极拉低，为 0 时释放。
    const c64AtnLow = (c64Ddr & C64_ATN) !== 0 && (c64Out & C64_ATN) !== 0;
    const c64ClkLow = (c64Ddr & C64_CLK) !== 0 && (c64Out & C64_CLK) !== 0;
    const c64DataLow = (c64Ddr & C64_DATA) !== 0 && (c64Out & C64_DATA) !== 0;
    const driveDataLow = (driveDdr & DRIVE_DATA) !== 0 && (driveOut & DRIVE_DATA) !== 0;
    const driveClkLow = (driveDdr & DRIVE_CLK) !== 0 && (driveOut & DRIVE_CLK) !== 0;

    const atnLow = c64AtnLow;
    // ATNA：ATN 为低时，驱动器把 DATA 拉低，用于存在检测/自动应答。
    const atna = atnLow && (driveDdr & DRIVE_ATNA) !== 0 && (driveOut & DRIVE_ATNA) !== 0;
    const dataLow = c64DataLow || driveDataLow || atna;
    const clkLow = c64ClkLow || driveClkLow;

    return { atn: !atnLow, clk: !clkLow, data: !dataLow };
  }

  // 输入不经过反相：线上为高时输入位为 1。输出则经过 7406，位 1 拉低。
  /** CIA2 端口 A 的输入位：PA6 = CLK，PA7 = DATA。 */
  readC64PortA(): number {
    const { clk, data } = this.lines;
    return 0x3f | (clk ? 0x40 : 0) | (data ? 0x80 : 0);
  }

  /** 驱动器 VIA1 端口 B 的输入位：PB0 = DATA，PB2 = CLK，PB7 = ATN。 */
  readDrivePortB(): number {
    const { atn, clk, data } = this.lines;
    return (data ? 0x01 : 0) | (clk ? 0x04 : 0) | (atn ? 0x80 : 0) | 0x60;
  }
}
