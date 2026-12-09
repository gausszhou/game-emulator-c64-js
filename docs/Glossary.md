# Glossary 词汇表

C64 技术讨论中的常用术语。

| 术语 | 说明 |
|---|---|
| **Autoload** 自动装载 | 把映像直接注入内存并从入口启动，绕过真实的盘/带装载流程。 |
| **Badline** | VIC-II 在特定扫描线上必须读取屏幕矩阵与字符点阵，CPU 被"偷"走 40 个周期。 |
| **BASIC ROM** | `$A000-$BFFF` 的 8KB 固件，Commodore BASIC V2。 |
| **CHARGEN** | `$D000-$DFFF`（CHAREN=0 时）的 4KB 字符点阵 ROM。 |
| **CIA** | Complex Interface Adapter，MOS 6526；C64 上有两个，管键盘、摇杆、定时器与串行总线。 |
| **Cycle** 周期 | 6510 的一个时钟周期，模拟器中时间推进的基本单位。 |
| **D64** | 1541 磁盘的扇区级映像格式，353 个扇区 × 256 字节。 |
| **Drive ROM** 驱动 ROM | 1541 的 16KB DOS 固件，无开源替代。 |
| **Fastloader** | 绕过 KERNAL 慢速 LOAD、直接与驱动器高速交换数据的装载器。 |
| **GCR** | Group Code Recording，1541 使用的磁盘编码。 |
| **IEC 总线** | C64 与驱动器/打印机之间的串行总线（ATN/CLK/DATA）。 |
| **Image** 映像 | 程序或媒体文件：`.prg`、`.d64`、`.crt`、`.tap`。 |
| **KERNAL** | `$E000-$FFFF` 的 8KB 固件，提供 I/O、装载与中断服务。 |
| **Open bus** 开放总线 | 未映射地址读到的是总线上残留的值（近似为 `$FF`）。 |
| **PLA** | Programmable Logic Array，C64 的地址译码芯片，决定 ROM/RAM/I/O 可见性。 |
| **Raster** 扫描线 | VIC-II 的当前行号（`$D012`），光栅中断按行触发。 |
| **ROM set** ROM 集 | 启动 C64 所需的三块固件：KERNAL、BASIC、CHARGEN。 |
| **SID** | Sound Interface Device，MOS 6581/8580，三声道合成器。 |
| **Sprite** 精灵 | VIC-II 的 8 个 24×21 硬件图形对象。 |
| **Trap** 陷阱 | 在 KERNAL 公开入口拦截调用，用宿主能力替代真实外设。 |
| **True drive** 真驱动器 | 硬件级 1541 模拟：C64 与驱动器经 IEC 总线逐位握手，驱动器执行自己的 DOS 代码。 |
| **VIC-II** | Video Interface Chip，MOS 6569（PAL）/6567（NTSC），图形与精灵。 |
| **VIA** | Versatile Interface Adapter，MOS 6522；1541 上有两个。 |
