# game-emulator-c64-js

用 TypeScript 在浏览器里从零实现 Commodore 64 模拟器：核心无 DOM 依赖，宿主负责画面与输入。

## 语言

**核心（Core）**:
无头模拟器包 `@gausszhou/c64`，包含 6510、VIC-II、SID、CIA、内存总线与 ROM 装载；不引用任何 DOM API。
_避免使用_: 引擎、backend

**宿主（Host）**:
浏览器外壳 `@gausszhou/c64-web`，负责把核心接到 Canvas、键盘/摇杆、帧循环和文件拖放上。
_避免使用_: 前端、壳子

**ROM 集（ROM set）**:
启动 C64 所需的三块固件：KERNAL（8K）、BASIC（8K）、CHARGEN（4K）。默认由 MEGA65 Open ROMs 提供，也可被用户自备的官方 ROM 覆盖。
_避免使用_: 固件、bios

**键盘矩阵（Keyboard matrix）**:
CIA1 端口 A 输出行选、端口 B 读回列数据的 8×8 按键网络；KERNAL 的 `SCNKEY` 负责扫描、去抖与字符翻译。
_避免使用_: 键位表、键盘布局

**虚拟键盘（Virtual keyboard）**:
宿主页面上的屏幕键盘，把点击翻译成与物理键盘相同的矩阵按键，供触屏或无键盘设备使用。
_避免使用_: 软键盘

**行（Raster line）**:
VIC-II 的一条扫描线；PAL 下每行 63 个周期，每帧 312 行。
_避免使用_: 扫描行、line

**周期（Cycle）**:
6510 的一个时钟周期，是模拟器里时间与事件结算的最小单位。
_避免使用_: tick、clock

**帧（Frame）**:
一次完整的 312 行推进（PAL 约 19656 周期，50.125 Hz），也是宿主与核心之间交换画面的单位。
_避免使用_: 画面、screen

**映像（Image）**:
被装载进模拟器的程序或媒体文件：`.prg`、`.d64`、`.crt`、`.tap`。
_避免使用_: 文件、ROM（仅指固件时使用 ROM）

**自动装载（Autoload）**:
把映像直接注入内存并从入口启动，绕过真实的磁盘/磁带装载流程。
_避免使用_: 直接运行、加载

**陷阱（Trap）**:
在 KERNAL 公开入口（如 `LOAD`）上拦截调用，用宿主能力替代真实外设，从而不必模拟完整驱动器。
_避免使用_: hook、patch

**驱动器（Drive）**:
模拟 1541 软驱的子系统。真驱动器模式下它有自己的 6510、两个 6522 VIA、16KB 驱动 ROM 和 2KB RAM。
_避免使用_: 磁盘、floppy

**真驱动器（True drive）**:
硬件级驱动器模拟：C64 通过 IEC 总线与驱动器逐位握手，驱动器执行自己的 DOS 代码，因此 fastloader 与拷贝保护可工作。
_避免使用_: 完整模拟、硬件模拟

**驱动 ROM（Drive ROM）**:
1541 DOS 固件（16KB），不存在开源替代，必须由用户提供；缺失时只能走陷阱路径。
_避免使用_: dos、firmware
