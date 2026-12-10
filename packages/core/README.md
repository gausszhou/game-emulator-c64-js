# @gausszhou/core

Commodore 64 模拟器核心：6510 / VIC-II / SID / CIA / 总线 / ROM / 装载。

- **零 DOM 依赖**：不引用 `window`、`document`、`AudioContext`，可在 Node、Worker 或测试中直接实例化。
- **PAL 6569 时序**：63 周期 × 312 行，50.125 Hz；行级 VIC-II 渲染。
- **可装载**：PRG 直接注入，D64 只读解析；KERNAL `LOAD` 陷阱让 `.d64` 在没有驱动 ROM 时也能工作。
- 作为 pnpm workspace 包使用，当前未发布到 npm。

仓库根说明见 [README.md](../../README.md)，完整手册见 [WIKI.md](../../WIKI.md)，进度见 [ROADMAP.md](../../ROADMAP.md)。

## 快速开始

```ts
import { C64, validateRomSet, type RomSet } from "@gausszhou/core";
import { readFileSync } from "node:fs";

const roms: RomSet = {
  kernal: new Uint8Array(readFileSync("kernal.bin")), // 8 KiB
  basic: new Uint8Array(readFileSync("basic.bin")), // 8 KiB
  chargen: new Uint8Array(readFileSync("chargen.bin")), // 4 KiB
};
validateRomSet(roms);

const c64 = new C64(roms);

// 推进到 BASIC READY.；400 帧约 8 秒模拟时间，通常会更早出现
for (let frame = 0; frame < 400; frame++) {
  c64.runFrame();
}

// 之后每帧取 RGBA 帧缓冲：384×272，内容区 320×200
const pixels = c64.runFrame();
```

`runFrame()` 返回的 `Uint8ClampedArray` 是 VIC-II 内部复用缓冲区，下一帧会被覆盖；需要保留时自行拷贝。

### 键盘

键盘是 8×8 矩阵，按下与松开都要发送：

```ts
import { RETURN, keysForChar } from "@gausszhou/core";

const key = keysForChar("A"); // MatrixKey[] | null
for (const item of key ?? []) {
  c64.keyboard.setKey(item.row, item.column, true);
}
// ……至少保持一帧……
for (const item of key ?? []) {
  c64.keyboard.setKey(item.row, item.column, false);
}

c64.keyboard.setKey(RETURN.row, RETURN.column, true);
c64.keyboard.setKey(RETURN.row, RETURN.column, false);
```

字母默认不按 Shift（C64 默认字符集下无 Shift 即大写）；`"`、`!` 等符号会自动带上 `LSHIFT`。宿主失焦时应调用 `c64.keyboard.clear()`，避免卡键。

### 声音

SID 每帧产生约 880 个单声道采样：

```ts
c64.sid.setSampleRate(44_100);

for (let frame = 0; frame < 250; frame++) {
  c64.runFrame();
  const samples = c64.sid.drainSamples(); // Float32Array，约 ±1
  // 交给 AudioContext / AudioWorklet
}
```

采样率应与音频输出一致；不调用 `setSampleRate()` 时默认 44.1 kHz。

### 装载 PRG

```ts
import { parsePrg } from "@gausszhou/core";

const program = parsePrg(prgBytes); // { loadAddress, endAddress, data, entry, basic }
c64.loadPrg(prgBytes); // 注入内存并设置 $AE/$AF 与 BASIC 指针
c64.startProgram(program);
```

`startProgram()` 的行为：

- `loadAddress === $0801`：按 BASIC 程序处理，向 KERNAL 键盘缓冲写入 `RUN`。
- 其他地址：按机器码处理，跳转到装载地址，并在栈上放一个返回 KERNAL 主循环的地址。

装载前应确保机器已进入 `READY.`；核心不会自动复位或等待启动完成，这部分由宿主负责。

### 装载 D64

```ts
const disk = c64.mountDisk(d64Bytes); // { name, files }
const program = c64.loadFirstFile(); // 目录中的第一个 PRG
if (program) c64.startProgram(program);
```

挂载后，KERNAL `LOAD` 调用会被陷阱接管，可直接在 BASIC 里交互：

```text
LOAD"$",8        ← 目录，自动 LIST
LOAD"GAME",8     ← 按文件名装载
LOAD"*",8        ← 目录中的第一个 PRG
```

陷阱只处理设备号 8 的 `$FFD5` 入口；文件按 PRG 自带装载地址写入，`LOAD"$"` 会构造目录 BASIC 程序并排队 `LIST`。`queueKeyboard()` 一次最多写 10 字节，长命令需要分段发送。

## API

| 成员 | 说明 |
|---|---|
| `new C64(roms)` | 校验三块 ROM 并复位整机 |
| `runFrame()` | 推进一帧，返回 384×272 RGBA 帧缓冲 |
| `reset()` | 清 RAM、复位 CPU / VIC / CIA / 驱动；**不卸载磁盘** |
| `frames` / `interrupts` | 已运行帧数、已响应中断数 |
| `bus` | 内存与 I/O；`bus.ram` 可直接观察屏幕 RAM |
| `cpu` | 6510；`step()`、`irq()`、`reset()` |
| `vic` | VIC-II；`frameBuffer`、`registers`、`colorRam` |
| `sid` | SID；`drainSamples()`、`setSampleRate()` |
| `cia1` / `cia2` | 6526 定时器与端口 |
| `keyboard` | 8×8 键盘矩阵 |
| `drive` | 1541 子系统；`cpu`、`ram`、`via1`、`via2`、`loadRom()`、`tick()` |
| `iec` | IEC ATN/CLK/DATA 电气层；`lines` |
| `loadPrg(bytes)` | 注入 PRG，返回 `PrgImage` |
| `mountDisk(bytes)` | 挂载 D64，返回磁盘名与目录 |
| `ejectDisk()` | 卸载磁盘 |
| `loadFirstFile()` | 装载目录第一个 PRG |
| `startProgram(program)` | 启动已装载程序 |
| `queueKeyboard(text)` | 向 KERNAL 键盘缓冲写入文本（≤10 字节） |
| `loadTrapCount` | 已拦截的 KERNAL `LOAD` 次数 |
| `mountedDisk` | 当前 `D64Image` 或 `null` |

常用导出：`PAL`、`SCREEN`、`PALETTE`、`ROM_SIZES`、`validateRomSet`、`createEmptyRomSet`、`parsePrg`、`D64Image`、`keysForChar`、`RETURN`、`LSHIFT` 等。

## 固件 ROM

核心不包含任何 ROM，必须由调用方提供：

| ROM | 大小 | 地址 |
|---|---|---|
| KERNAL | 8192 | `$E000-$FFFF` |
| BASIC | 8192 | `$A000-$BFFF` |
| CHARGEN | 4096 | `$D000-$DFFF` |

`validateRomSet()` 只校验尺寸，不校验哈希。官方 ROM 受版权保护，只能由用户自备；仓库与站点默认使用 [MEGA65 Open ROMs](https://github.com/MEGA65/open-roms)（LGPL-3.0），来源说明见 `apps/web/public/roms/NOTICE.md`。

## 模块结构

```text
src/
  C64.ts                 顶层编排：行循环、中断、装载陷阱
  cpu/CPU6510.ts         6510：官方指令集、十进制模式、IRQ/NMI
  bus/Bus.ts             $01 分页、ROM/RAM/IO 覆盖、颜色 RAM
  vic/VICII.ts           行级 VIC-II：文本/位图/精灵/滚动
  vic/Palette.ts         Pepto 16 色调色板
  sid/SID.ts             三声部 SID、ADSR、滤波、采样
  cia/CIA6526.ts         定时器、ICR、并行端口
  via/VIA6522.ts         6522（驱动侧）
  drive/Drive1541.ts     1541：6510 + 2KB RAM + 2×6522 + DOS ROM
  drive/IecBus.ts        IEC ATN/CLK/DATA 开集电极总线
  drive/IecProtocol.ts   IEC 字节接收
  drive/IecCommand.ts    ATN 命令解析
  cart/Cartridge.ts      CRT 解析与卡带映射
  drive/DriveIec.ts      驱动器侧 IEC 端点
  drive/IecTalkSender.ts TALK 字节发送器
  drive/gcr.ts           4→5 GCR 编解码
  drive/track.ts         扇区 358 字节块与整轨 GCR 流
  drive/DriveMechanics.ts 300 RPM 旋转、磁头步进、写保护
  device/Keyboard.ts     键盘矩阵
  device/keyboardLayout.ts 键位与字符映射
  rom/ROM.ts             ROM 尺寸与校验
  load/prg.ts            PRG 解析
  load/d64.ts            D64 目录与文件链
  types.ts               PAL/SCREEN/RomSet/FrameBuffer
```

## 开发

在仓库根目录：

```bash
pnpm install
pnpm --filter @gausszhou/core typecheck
pnpm --filter @gausszhou/core build   # 只生成 dist/*.d.ts
pnpm test                             # 全部测试
```

只跑核心测试：

```bash
pnpm exec vitest run packages/core/test
```

CPU 一致性测试使用 Klaus Dormann 的 6502 functional test，夹具放在 `.tmp/`（gitignore），不随仓库分发；准备方式见根 [WIKI.md](../../WIKI.md) 的测试章节。

## 已知限制

- 只保证 PAL；NTSC 参数未验证。
- VIC-II 是行级近似，不是 cycle-exact：badline 不抢 CPU 周期，精灵 DMA 竞争与边框 trick 未建模。
- SID 的 ADSR 为线性近似，ring mod / sync、滤波器未按 VICE / 6581 校准。
- 1541 已有 CPU/RAM/VIA/ROM 骨架与 IEC 电气层，但尚无字节级 IEC 协议、GCR 与磁头旋转；装载依赖直接注入或 KERNAL `LOAD` 陷阱，fastloader 不工作。
- D64 只读，不校验 GCR，不支持写回；自动装载固定取目录第一个 PRG。
- 未实现未公开指令、磁带、打印机、RS-232、多 SID。

## License

代码 [Apache-2.0](../../LICENSE)。ROM 资产不属于本包，沿用其上游许可证。
