# Hardware 硬件

Commodore 64 关键硬件规格摘要。寄存器细节以 [C64-Wiki](https://www.c64-wiki.com/) 与
[Mapping the C64](https://www.pagetable.com/c64ref/c64mem/) 为准。

## CPU：MOS 6510

- 6502 内核 + 6 位处理器端口（`$0000`/`$0001`）。
- PAL 时钟 985248 Hz（1.023 MHz），每帧 63 × 312 = 19656 周期，50.125 Hz。
- 复位向量 `$FFFC/$FFFD`，IRQ/BRK `$FFFE/$FFFF`，NMI `$FFFA/$FFFB`。

## 内存映射

| 地址 | 内容 |
|---|---|
| `$0000-$00FF` | 零页 |
| `$0100-$01FF` | 栈 |
| `$0200-$03FF` | KERNAL/BASIC 工作区、键盘缓冲（`$0277`） |
| `$0400-$07FF` | 屏幕 RAM（默认 40×25） |
| `$0800-$9FFF` | BASIC 程序区（默认上限 `$9FFF`） |
| `$A000-$BFFF` | BASIC ROM（8K） |
| `$C000-$CFFF` | 空闲 RAM |
| `$D000-$D3FF` | VIC-II 寄存器（镜像） |
| `$D400-$D7FF` | SID 寄存器（镜像） |
| `$D800-$DBFF` | 颜色 RAM（1K） |
| `$DC00-$DCFF` | CIA1 |
| `$DD00-$DDFF` | CIA2 |
| `$DE00-$DFFF` | 扩展端口 / I/O |
| `$E000-$FFFF` | KERNAL ROM（8K） |

## 处理器端口 $01

| 位 | 名称 | 作用 |
|---|---|---|
| 0 | LORAM | 1 = `$A000-$BFFF` 显示 BASIC ROM |
| 1 | HIRAM | 1 = `$E000-$FFFF` 显示 KERNAL ROM |
| 2 | CHAREN | 1 = `$D000-$DFFF` 显示 I/O；0 = 显示 CHARGEN |
| 3-5 | — | 磁带/串行/数据方向 |

默认值 `$37`（DDR `$2F`）。RAM 在物理上铺满 64KB，ROM/I/O 只是覆盖层；向覆盖区写入落到下面的 RAM。

## VIC-II：MOS 6569（PAL）

- 寄存器 `$D000-$D03F`（64 字节），实际使用 47 个。
- 40×25 文本、320×200 位图、ECM、多色文本/位图。
- 8 个精灵（24×21），支持多色、扩展、优先级与碰撞检测。
- 每帧 312 行、每行 63 周期；badline（`raster & 7 == YSCROLL`）时 CPU 被偷周期。
- 16 色，调色板采用 Pepto 校准值。

## SID：MOS 6581 / 8580

- 寄存器 `$D400-$D7FF`，32 字节。
- 3 个振荡器（三角/锯齿/脉冲/噪声），ADSR 包络，ring mod、sync、多模式滤波器。

## CIA：MOS 6526 ×2

| 实例 | 基址 | 用途 |
|---|---|---|
| CIA1 | `$DC00` | 键盘矩阵、摇杆、定时中断 |
| CIA2 | `$DD00` | IEC 串行总线、RS-232、NMI |

寄存器 16 字节：PRA/PRB/DDRA/DDRB、Timer A/B、TOD（BCD 时钟）、SDR、ICR、CRA/CRB。

## 1541 软驱

- 独立 6502 @ 1 MHz、2KB RAM、16KB DOS ROM、两个 6522 VIA。
- GCR 编码，35/40 磁道，300 RPM，每扇区 256 字节。
- 通过 IEC 串行总线（ATN/CLK/DATA）与 C64 的 CIA2 握手。
- DOS ROM 是 Commodore 版权作品，没有开源替代，必须由用户提供。

## 参考

- <https://www.c64-wiki.com/wiki/Memory_Map>
- <https://www.pagetable.com/c64ref/c64mem/>
- <https://vice-emu.sourceforge.io/>
- <https://www.c64-wiki.com/wiki/VIC-II>
