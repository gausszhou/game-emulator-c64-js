# WIKI 项目手册

面向开发者与贡献者的细节文档。README 是入口，本文件展开运行原理、模块边界、开发流程与排错；术语以 [CONTEXT.md](./CONTEXT.md) 为准，架构决策见 [docs/adr](./docs/adr/)，版本变化见 [CHANGELOG.md](./CHANGELOG.md)。

## 目录

- [快速开始](#快速开始)
- [仓库结构](#仓库结构)
- [时序与帧循环](#时序与帧循环)
- [核心 API](#核心-api)
- [硬件模块](#硬件模块)
- [内存映射](#内存映射)
- [ROM 与固件](#rom-与固件)
- [Web 宿主](#web-宿主)
- [测试](#测试)
- [构建与部署](#构建与部署)
- [开发约定](#开发约定)
- [故障排查](#故障排查)
- [已知限制](#已知限制)
- [路线图](#路线图)
- [参考资料](#参考资料)

## 快速开始

环境要求：Node.js ≥ 20.19、pnpm 11.22（`packageManager` 字段），建议用 Corepack 托管。

```bash
pnpm install
pnpm dev          # http://localhost:5329/
```

首次打开会从 `apps/web/public/roms/` 加载默认的 MEGA65 Open ROMs，几秒内进入 BASIC 的 `READY.`。

| 命令 | 作用 |
|---|---|
| `pnpm dev` | Vite 开发服务器，端口 **5329** |
| `pnpm build` | 构建 core 类型声明与 Web 静态站点 |
| `pnpm preview` | 预览构建产物（Vite 默认 4173） |
| `pnpm typecheck` | 两个包的 TypeScript 检查 |
| `pnpm test` | Vitest 跑全部测试 |
| `pnpm test:watch` | 测试监听模式 |
| `pnpm fetch:klaus` | 下载 Klaus 6502 功能测试到 `.tmp/`（已 gitignore） |

> 官方 ROM 与 `c64rom` 构建产物只放在 `.tmp/` 或本地，不入库、不随站点分发。

## 仓库结构

```text
packages/core/                 核心：零 DOM 依赖，可在 Node 中实例化
  src/
    cpu/CPU6510.ts            6510：官方指令集、十进制模式、中断
    bus/Bus.ts                $01 分页、ROM/RAM/IO 覆盖、颜色 RAM
    vic/VICII.ts              行级 VIC-II 渲染与寄存器
    vic/Palette.ts            Pepto 16 色调色板
    sid/SID.ts                三声部 SID、包络、滤波、采样生成
    cia/CIA6526.ts            定时器、ICR、并行端口
    via/VIA6522.ts            6522 骨架
    drive/Drive1541.ts        1541 骨架（M5/M6 落地）
    device/Keyboard.ts        8×8 键盘矩阵
    device/keyboardLayout.ts  字符 → 矩阵键映射
    rom/ROM.ts                ROM 尺寸校验与空 ROM 集
    C64.ts                    顶层编排与帧循环
  test/                       Vitest 用例

apps/web/                     宿主：Canvas、输入、音频、页面外壳
  src/main.ts                 帧循环、事件接线、启动流程
  src/screen.ts               384×272 RGBA → 2× Canvas
  src/input.ts                物理键盘 → 矩阵
  src/virtual-keyboard.ts     屏幕虚拟键盘
  src/audio.ts                AudioContext + AudioWorklet
  src/roms.ts                 默认 ROM 加载与拖放解析
  public/roms/                默认 Open ROMs 与许可证
  public/sid-processor.js     AudioWorklet 处理器
  public/favicon.svg          站点图标

docs/                         硬件摘要、术语表、ADR、演示资产
scripts/fetch-klaus.mjs       Klaus 测试下载脚本
```

依赖方向只能是 `apps/web → packages/core`。core 的 `tsconfig` 故意不包含 DOM lib，`document` / `window` / `AudioContext` 出现在核心里会直接编译失败。

## 时序与帧循环

PAL 6569 基准：

| 常量 | 值 |
|---|---|
| 时钟 | 985 248 Hz |
| 每行 | 63 周期 |
| 每帧 | 312 行 = 19 656 周期 |
| 帧率 | 50.125 Hz |

`C64.runFrame()` 的结构：

```text
for line in 0..311:
  vic.beginLine(line)
  while line budget > 0:
    if CIA1/VIC 中断挂起且 CPU 未禁中断: cpu.irq()
    else: cpu.step()
  vic.stepLine(line)
  sid.tick(63); cia1.tick(63); cia2.tick(63); drive.tick(63)
返回 vic.frameBuffer（384×272 RGBA）
```

要点：

- CPU 按**指令**推进，中断只在指令边界检查；VIC 按**行**合成，因此不是逐周期 VIC（见 [ADR-0001](./docs/adr/0001-line-level-vic-timing.md)）。
- CIA1 的 Timer A 与 VIC 光栅中断都汇到 IRQ；`C64.interrupts` 可看已响应次数。
- 每行按指令步进扣减 63 周期预算，跨行余量不结转，CPU 有效时钟会略快于标称值；v1 接受这个近似。
- 宿主用 `performance.now()` 累加器驱动 `runFrame()`，按真实时间补帧，避免 rAF 抖动导致黑屏。

## 核心 API

```ts
import {
  C64,
  PAL,
  ROM_SIZES,
  RETURN,
  createEmptyRomSet,
  keysForChar,
  validateRomSet,
  type RomSet,
} from "@gausszhou/core";

const roms: RomSet = {
  kernal: new Uint8Array(ROM_SIZES.kernal), // 8K
  basic: new Uint8Array(ROM_SIZES.basic),   // 8K
  chargen: new Uint8Array(ROM_SIZES.chargen), // 4K
};
validateRomSet(roms);

const c64 = new C64(roms);
const frame: Uint8ClampedArray = c64.runFrame(); // 384×272×4

// 矩阵按键：按下与松开都要发
c64.keyboard.setKey(RETURN.row, RETURN.column, true);
c64.keyboard.setKey(RETURN.row, RETURN.column, false);

// 排空 SID 采样（Float32Array，默认 44.1kHz）
const samples = c64.sid.drainSamples();
```

常用入口：

| 成员 | 说明 |
|---|---|
| `c64.bus` | 内存与 I/O；`bus.ram` 可直接观察屏幕 RAM |
| `c64.cpu` | 6510；`step()` / `irq()` / `reset()` |
| `c64.vic` | VIC-II；`frameBuffer`、`registers`、`colorRam` |
| `c64.sid` | SID；`drainSamples()`、`setSampleRate()` |
| `c64.cia1` / `cia2` | 定时器与端口 |
| `c64.keyboard` | 键盘矩阵 |
| `c64.drive` | 1541 子系统；`cpu`、`ram`、`via1`、`via2`、`loadRom()`、`tick()` |
| `c64.iec` | IEC 总线电气层；`lines`（ATN/CLK/DATA）、CIA2/VIA1 输入回调 |
| `c64.frames` / `c64.interrupts` | 诊断计数 |
| `c64.loadPrg(bytes)` | 解析 PRG、写入内存并设置 BASIC 指针，返回 `PrgImage` |
| `c64.mountDisk(bytes)` | 挂载 D64，返回磁盘名与目录；之后 KERNAL `LOAD` 走陷阱或真实 TALK |
| `c64.setDriveMode("trap" \| "true")` | 切换 LOAD 陷阱与真实 1541 IEC 路径 |
| `c64.firstFileBytes()` | 真实 TALK 路径发送的目录首个 PRG（含装载地址） |
| `c64.queueText(text)` | 超过 10 字节的键盘命令自动分段，等待上一段被取走 |
| `c64.mountCartridge(bytes)` | 解析 CRT，映射 16K/8K 卡带；有 CBM80 签名时从 `$8000` 启动 |
| `c64.ejectCartridge()` | 移除卡带映射 |
| `c64.snapshot()` | 内存存档：RAM、CPU、CIA、VIC、SID、处理器端口与帧计数 |
| `c64.restore(snapshot)` | 恢复存档；驱动器/键盘状态不包含 |
| `c64.loadFirstFile()` | 装载磁盘目录中的第一个 PRG |
| `c64.startProgram(program)` | BASIC 程序排队 `RUN`，机器码程序跳入口并保留返回 BASIC 的栈帧 |
| `c64.queueKeyboard(text)` | 向 KERNAL 键盘缓冲注入文本（最多 10 字节） |
| `c64.loadTrapCount` | 已拦截的 KERNAL `LOAD` 次数 |
| `C64.reset()` | 清 RAM、复位 CPU 与外设；不卸载磁盘 |

`createEmptyRomSet()` 只用于单元测试与骨架自检，不能启动。

## 硬件模块

### CPU：MOS 6510

- 6502 内核 + `$0000`/`$0001` 处理器端口；实现全部**官方**指令，不含未公开指令。
- 十进制模式、进位/溢出、`JMP ($xxFF)` 跨页缺陷、分支跨页额外周期均已覆盖。
- 复位向量 `$FFFC/$FFFD`，IRQ/BRK `$FFFE/$FFFF`，NMI `$FFFA/$FFFB`。
- Klaus 功能测试（`pnpm fetch:klaus`）会一直跑到成功陷阱 `$3469`。

### 总线：`$01` 分页

- LORAM/HIRAM/CHAREN 组合决定 `$A000-$BFFF`、`$D000-$DFFF`、`$E000-$FFFF` 看到 ROM、I/O 还是 CHARGEN。
- RAM 物理上铺满 64KB；写 ROM/IO 区会落到下面的 RAM，切换分页后可见。
- 颜色 RAM 只保留低 4 位。
- 默认端口值 `$37`，DDR `$2F`。

### VIC-II：MOS 6569（PAL）

- 384×272 帧缓冲：320×200 内容窗口位于光栅行 51–250，左右各 32 像素边框。
- 文本 / 多色文本 / ECM 文本；标准位图 / 多色位图；38 / 40 列；X / Y 滚动。
- 8 个精灵：24×21、多色、X/Y 扩展、优先级、精灵-精灵与精灵-数据碰撞；碰撞寄存器读后清零。
- 光栅比较中断；badline 只近似取样时机，**不抢 CPU 周期**。
- 调色板使用 Pepto 校准值（`PALETTE`）。

实现时容易踩的三个点：

1. **YSCROLL 是整体下移**：顶部 yscroll 行仍是窗口背景，不能裁掉字形顶部。
2. **精灵首像素在 `Y+1`**；`X=24` 对齐 320 像素窗口左缘，映射到帧缓冲是 `x+8`。
3. **文本模式码 bit7 是反显**（光标），渲染器必须处理；否则光标不可见。

### SID：MOS 6581 / 8580

- 3 路 24 位相位累加器：三角 / 锯齿 / 脉冲 / 噪声，多波形同选取按位与。
- ADSR 用线性计数近似；ring mod / sync 只做结构性近似。
- 两极点状态变量滤波器：低通 / 带通 / 高通 + 共振，逐声部路由。
- 默认 44.1kHz 单声道；每帧约 880 个采样，`drainSamples()` 返回副本并清空。
- 波形先中心化再乘包络，输出为交流耦合，避免直流偏置。
- `$D41B` 读第三声部输出，`$D41C` 读第三声部包络；`$D419/$D41A` 返回 `$FF`。

### CIA 6526 ×2

| 实例 | 基址 | 用途 |
|---|---|---|
| CIA1 | `$DC00` | 键盘矩阵、摇杆、Timer A 中断 |
| CIA2 | `$DD00` | IEC 总线、VIC 存储体选择、NMI |

实现包含 Timer A/B、ICR、端口与 DDR；CIA1 端口 B 的输入由键盘矩阵提供。

### 键盘矩阵

- 8 行 × 8 列。CIA1 **端口 A 输出行选（低有效）**，**端口 B 读列**：被选中行里按下的列读到 0。
- `keysForChar(char)` 把字符转成 `MatrixKey[]`：符号需要 Shift 时返回 `[LSHIFT, key]`，字母一律不带 Shift。
- 常用常量：`RETURN`、`DELETE`、`SPACE`、`RUN_STOP`、`LSHIFT`、`RSHIFT`、`COMMODORE`。

### VIA 6522 与 1541

- `VIA6522` 目前是驱动器/扩展用的骨架。
- `Drive1541` 已有独立 6510、2KB RAM、两个 6522（端口与 T1/T2 定时器）与 16KB DOS ROM 装载；未装载 ROM 时只累计周期。
- 地址译码：`$0000-$07FF` RAM、`$1800-$180F` VIA1、`$1C00-$1C0F` VIA2、`$C000-$FFFF` DOS ROM。
- 已接入 IEC 电气层：C64 CIA2（PA3/4/5 输出，PA6/7 输入）与驱动器 VIA1（PB0/2/7 输入，PB1/3/4 输出）通过开集电极 ATN/CLK/DATA 相连，含 ATNA 自动应答；串行线经 7406 反相，端口位 1 表示拉低。
- IEC 字节接收：ATN 低时按 CLK 上升沿采样 DATA，LSB 优先，8 位后在 DATA 上回 ACK。
- 驱动器端点：ATN 拉低后拉低 DATA 应答，CLK 释放后进入接收；解析 LISTEN/TALK/UNLISTEN/UNTALK 与 secondary。
- 周期同步：每扫描线 C64 与 1541 各推进 63 周期；`C64.runFrame()` 三帧后 `drive.elapsedCycles` 为 3×(63×312)。
- 真实 KERNAL 验证：`LOAD"*",8` 能收到 `$28`（LISTEN 8）与 `$F0`（OPEN secondary）；未完成的字节由 ATN 释放复位。
- OPEN secondary 后的字节按文件名/命令数据解析，直到 UNLISTEN。
- 官方 KERNAL `LOAD"*",8` 完整命令序列 `$28 $F0 $3F $48 $60`（LISTEN/OPEN/UNLISTEN/TALK/secondary）已被驱动器端接收。
- TALK 发送器：CLK 节拍、LSB 优先 DATA 位；每字节用 DATA 线握手（接收端拉低表示已收，释放表示可收下一字节）。
- 发送器启动时先拉低 CLK 满足 KERNAL `EDCC` 的结束等待，再释放；第 8 位后保持 CLK 低直到 C64 拉低 DATA。
- 官方 KERNAL 已把 TALK 字节写入 `$0801` 并完成 `LOAD` 收尾（`LOAD"*",8` secondary 0）。
- 真实驱动器模式：D64 目录首个 PRG 通过 `IecTalkSender` 发送；`LOAD"*",8,1` 可按文件头地址装载。
- Web 可切换 `Drive: Trap / True`；True 模式拖入 D64 会自动挂载并发送 `LOAD"*",8,1`，按文件头地址装载。
- EOI 采用兼容层：末字节前把 `$90` 设为 `$40`；关闭阶段短暂屏蔽 bit7 写入，使 UNTALK/close 成功。严格声控时序仍未实现。
- 真驱动器已能把 2989 字节 100BOX 装入 `$0801` 并 `RUN` 到标题画面。
- `true` 模式全程屏蔽 `$90` 的 bit7（设备不存在）；KERNAL 仍不发送 OPEN 文件名，原因待查。
- TALK 启动改为 ATN 释放后的第一次 CIA2 写入，避免在 C64 进入接收例程前抢跑。
- GCR：4→5 编码表、位流打包/解包；256 字节扇区编码为 320 字节。
- 机械层：VIA2 PB0-1 步进相位、PB2 电机、PB3 LED、PB4 写保护；300 RPM 旋转累计。
- 扇区布局：5×FF sync + 10 字节头 + 9×55 gap + 5×FF sync + 325 数据 + 4×55；整轨约 358×扇区数字节。
- `Drive1541.mountDisk()` 预生成 1–35 轨 GCR 流；`DriveMechanics.readByte()` 按旋转角度取字节。
- M6 尚未实现字节级 IEC 协议、GCR 与磁头旋转；当前装载仍走 M5 的 KERNAL `LOAD` 陷阱。两条路径的取舍见 [ADR-0003](./docs/adr/0003-true-drive-with-trap-fallback.md)。

## 内存映射

| 地址 | 内容 |
|---|---|
| `$0000-$00FF` | 零页 |
| `$0100-$01FF` | 栈 |
| `$0200-$03FF` | KERNAL/BASIC 工作区、键盘缓冲（`$0277`） |
| `$0400-$07FF` | 屏幕 RAM（默认 40×25） |
| `$0800-$9FFF` | BASIC 程序区 |
| `$A000-$BFFF` | BASIC ROM（8K） |
| `$C000-$CFFF` | 空闲 RAM |
| `$D000-$D3FF` | VIC-II 寄存器（镜像） |
| `$D400-$D7FF` | SID 寄存器（镜像） |
| `$D800-$DBFF` | 颜色 RAM（1K） |
| `$DC00-$DCFF` | CIA1 |
| `$DD00-$DDFF` | CIA2 |
| `$DE00-$DFFF` | 扩展端口 / I/O |
| `$E000-$FFFF` | KERNAL ROM（8K） |

更细的寄存器摘要见 [docs/Hardware.md](./docs/Hardware.md)。

## ROM 与固件

| ROM | 地址 | 大小 | 默认文件 |
|---|---|---|---|
| KERNAL | `$E000-$FFFF` | 8 KB | `kernal_generic.rom` |
| BASIC | `$A000-$BFFF` | 8 KB | `basic_generic.rom` |
| CHARGEN | `$D000-$DFFF` | 4 KB | `chargen_openroms.rom` |

- 默认固件是 [MEGA65 Open ROMs](https://github.com/MEGA65/open-roms) 通用构建，LGPL-3.0，来源与许可证在 `apps/web/public/roms/NOTICE.md`、`COPYING.LESSER`。
- 用户可以拖拽或选择三块官方 ROM 覆盖默认值；宿主按文件名关键字（kernal / basic / chargen）分桶，三块齐全才启动，当前只校验尺寸。
- 官方 ROM 的版权归 Commodore 等权利人，仓库与站点都不分发；页面只接受用户本地文件。
- 默认 Open ROMs 的 BASIC 不完整，只保证启动到 `READY.` 与 KERNAL 级功能；`PRINT`、变量、`LIST` 等交互验收需要官方 ROM。

测试夹具（可选、全部在 `.tmp/`）：

```bash
pnpm fetch:klaus                    # Klaus 6502 功能测试
git clone --depth 1 https://github.com/mist64/c64rom .tmp/c64rom
make -C .tmp/c64rom                 # 需要 cc65 工具链
```

`make` 若提示缺少 `crc32`，只会跳过校验和修补，产出的 `basic.bin` / `kernal.bin` 仍可用于测试。

## Web 宿主

### 帧循环

`FRAME_MS = 1000 / PAL.frameHz ≈ 19.95ms`。每帧把 rAF 的 delta 累加到 `accumulator`，够一帧就 `runFrame()`；正常速度最多补 4 帧，快进时按 2×/4× 提高补帧上限；delta 上限 250ms，避免切后台回来一次跑几百帧。暂停时清空累加器并丢弃 SID 采样，快进时跳过音频推送。

### 渲染

- `Screen` 先用 384×272 的 `ImageData` 承接帧缓冲，再以 `imageSmoothingEnabled = false` 放大 2× 到 768×544 的 Canvas。
- CSS 只负责缩放与外观，像素保持锐利。
- 页面外壳是 C64 显示器：扫描线、玻璃反光、暗角都只是叠加层，不影响帧缓冲。
- 机壳按钮提供暂停/继续、复位、1×/2×/4× 快进、内存存档/恢复、整数倍缩放、扫描线开关与全屏；右上角显示实时 FPS。F2/F3/F4/F11 为对应快捷键。
- 存档包含 RAM/CPU/CIA/VIC/SID/端口与帧计数，不含 1541 驱动器与键盘矩阵。
- Save 同时写入本机 `localStorage`；刷新页面后可 Restore；也可 Export 为 JSON 文件、Import 回来。TypedArray 通过 `{__u8:[...]}` 编码，损坏数据会被拒绝。

### 输入

- `Input` 监听 `window` 的 keydown/keyup；`Esc` 切换暂停；失焦时释放所有矩阵键，避免卡键。
- 字母按无 Shift 处理（默认字符集即大写）；符号按字符决定是否附带 `Shift`；方向键映射到 C64 的 `Shift+CRSR` 组合。
- 触屏（`pointer: coarse`）默认展开虚拟键盘；物理键盘与虚拟键盘可混用。

### 音频

- `AudioOutput` 必须由用户手势启动（首次 pointerdown / keydown）；启动后把实际 `AudioContext.sampleRate` 同步给 SID，避免音高偏移。
- `public/sid-processor.js` 是 AudioWorklet，内部 32768 采样环形缓冲；主线程每帧 `postMessage` 一帧采样。
- 静音通过 GainNode 实现，不中断采样生成。
- 启动后采样率会同步给 SID；模块 404 或自动播放被拦截时，状态栏会给出提示。

### ROM 与映像装载

- 拖放与文件选择共用 `handleFiles()`：三块 ROM 齐全则重建 `C64`；否则进入映像路径。
- `.prg`：若当前不在 `READY.` 先复位并等到 `READY.`，然后 `loadPrg()` 注入；BASIC 程序排队 `RUN`，机器码程序跳到装载地址。
- `.d64`：`D64Image` 只读解析目录链与文件链，自动装载目录中的第一个 PRG；同时挂载磁盘，KERNAL `LOAD"NAME",8` / `LOAD"$",8` 由 `$FFD5` 陷阱接管，`LOAD"$"` 会构造目录 BASIC 程序并自动 `LIST`。
- `.crt`：支持 C64 CARTRIDGE 头部与 CHIP 包；16K（GAME=0/EXROM=0）、8K 低（GAME=0）、8K 高（EXROM=0）映射；带 `CBM80` 签名时从 `$8000` 启动。
- 多 bank：`$DE00`/`$DE02` 写入低 6 位切换 bank（EasyFlash 风格）；其他特殊硬件寄存器未实现。
- 拖放时会显示全屏提示层，`dragleave` 到窗口外才收起；错误（格式、目录为空、装载地址异常）显示在状态栏。

![D64 自动装载](./docs/assets/m5-d64.png)

### 构建基路径

`apps/web/vite.config.ts` 读取两个环境变量：

| 变量 | 默认 | 用途 |
|---|---|---|
| `VITE_BASE_URL` | `/` | 站点基路径；Pages 下为 `/game-emulator-c64-js/` |
| `VITE_BUILD_DIR` | `dist` | 相对 `apps/web` 的输出目录 |

ROM、favicon、`sid-processor.js` 的 URL 都走 `import.meta.env.BASE_URL` 或 `document.baseURI`，因此子路径部署不会 404。

## 测试

Vitest 只在 Node 环境跑，`include: ["packages/*/test/**/*.test.ts"]`。

| 文件 | 覆盖 |
|---|---|
| `cpu.test.ts` | 指令、十进制、JSR/RTS、分支周期、`JMP ($xxFF)`、Klaus |
| `boot.test.ts` | Open ROMs 与官方 ROM 冷启动到 `READY.`、中断计数、光标反显 |
| `typing.test.ts` | 官方 ROM 下键入 `PRINT "HELLO"` |
| `keyboard.test.ts` | 矩阵读列、多键、字符映射与 Shift |
| `bus.test.ts` | `$01` 分页、ROM 覆盖 RAM、颜色 RAM、I/O |
| `c64.test.ts` | ROM 尺寸校验、复位向量、一帧 312 行、边框/背景 |
| `vic.test.ts` | 位图、多色、ECM、38/40 列、精灵、碰撞 |
| `vicSnapshot.test.ts` | 整帧 SHA-256 快照（`d1193477…428c7e`） |
| `sid.test.ts` | 采样率、四种波形、包络、音量、第三声部关闭、滤波 |
| `romAssets.test.ts` | 默认 Open ROMs 尺寸、复位向量、连续 10 帧 |

```bash
pnpm test
pnpm exec vitest run packages/core/test/vic.test.ts
pnpm exec vitest run -t "SID"
```

约定：

- 测试名与注释用中文，描述行为而不是实现。
- 冷启动用例 60s 超时，Klaus 180s；不要随意缩短。
- 官方 ROM 用例用 `skipIf`，缺少 `.tmp/c64rom` 时跳过而不是失败。
- Klaus 同理，缺少 `.tmp/6502_functional_test.bin` 时整组跳过。
- 改动 VIC 渲染后快照哈希会变；确认是预期变化再更新常量。

## 构建与部署

```bash
pnpm build     # core: tsc 仅产出 .d.ts；web: vite build -> apps/web/dist
```

GitHub Actions：

- `.github/workflows/ci.yml`：push 到 `main` 或 PR 时跑 `pnpm typecheck && pnpm test && pnpm build`。
- `.github/workflows/pages.yml`：push 到 `main` 时用 `VITE_BASE_URL=/game-emulator-c64-js/` 构建，上传 `apps/web/dist`，通过官方 Pages action 发布。

部署注意：

- 仓库 Settings → Pages → Source 必须设为 **GitHub Actions**。
- 基路径必须与仓库名一致；换仓库名要同步改 workflow 里的 `VITE_BASE_URL`。
- 本地验证子路径构建：`VITE_BASE_URL=/game-emulator-c64-js/ pnpm build`，再 `pnpm preview` 并访问对应子路径。
- 预览默认端口是 4173，开发服务器是 5329。
- 若用 HTTPS token 推送含 workflow 文件的提交，token 需要 `workflow` scope；否则改用 SSH 或 `gh auth refresh -s workflow`。

## 开发约定

- **术语**：新增概念先更新 [CONTEXT.md](./CONTEXT.md)，文档与代码命名跟随术语表。
- **决策**：影响架构的选择写 ADR（`docs/adr/NNNN-*.md`），并在 ROADMAP 的关键决策表登记。
- **边界**：core 不碰 DOM；需要浏览器能力时放到宿主，通过回调/接口注入（参考 `vic.readRam`、`cia1.portBInput`）。
- **类型**：`strict`、`noUnusedLocals`、`erasableSyntaxOnly`；不能用构造函数参数属性，字段显式声明后在构造函数赋值。
- **测试**：新行为配 Vitest 用例；涉及硬件时序的用例优先断言寄存器/帧缓冲，而不是内部字段。
- **提交**：里程碑用 `feat: Mx 中文标题`，文档/工程用 `docs:` / `chore:`；正文列关键改动。
- **ROM**：官方 ROM 与 `c64rom` 产物只进 `.tmp/`；默认 Open ROMs 变更时同步 `NOTICE.md`。

## 故障排查

| 现象 | 排查方向 |
|---|---|
| 页面一直黑屏 | 控制台是否有 ROM 404；必须通过 http(s) 打开，`file://` 下 fetch 会失败；确认 `runFrame()` 在跑 |
| 端口不是 5329 | 端口被占用时 Vite 会自动 +1；看启动日志，或用 `--strictPort` 强制失败 |
| 没有声音 | 需要一次用户手势；看状态栏是否提示启动失败；确认 `sid-processor.js` 返回 200；系统/标签页是否静音 |
| 键盘没反应 | 页面是否获得焦点；是否处于暂停（Esc）；虚拟键盘点击是否有矩阵事件 |
| 官方 ROM 测试被跳过 | `.tmp/c64rom/{kernal,basic}.bin` 不存在；按上文用 cc65 构建 |
| Klaus 测试被跳过 | 运行 `pnpm fetch:klaus` |
| Pages 静态资源 404 | `VITE_BASE_URL` 是否与仓库名一致、是否带首尾斜杠；artifact 路径是否为 `apps/web/dist` |
| 拖入 `.prg` / `.d64` 无反应 | M5 尚未实现，只支持 ROM 覆盖 |
| BASIC 命令报错或行为异常 | 默认 Open ROMs 的 BASIC 不完整；拖入官方 ROM 再验证 |
| CI 推送被拒（workflow 文件） | token 缺 `workflow` scope；用 SSH 推送或刷新授权 |

## 已知限制

- 只保证 PAL；NTSC 参数未验证。
- VIC 非 cycle-exact：badline 不抢 CPU 周期，精灵 DMA 竞争与边框技巧未建模；ECM 与位图的非法组合按位图近似。
- SID 的 ADSR 为线性近似，ring mod / sync、滤波器未按 VICE / 6581 校准；未做真实录音 A/B。
- 1541 已有 CPU/RAM/VIA/ROM 骨架与 IEC 电气层，但尚无字节级 IEC 协议、GCR 与磁头旋转；装载仍是「直接注入 + KERNAL `LOAD` 陷阱」，fastloader 不工作。
- `.crt` 仅实现 EasyFlash 风格 `$DE00/$DE02` bank 切换，不支持其他特殊硬件；`.d64` 只读，不支持写回、GCR 校验与 40 轨以外的扩展格式。
- `.d64` 自动装载固定取目录第一个 PRG；多文件磁盘需要手动 `LOAD`。
- 未实现未公开指令、磁带、打印机、RS-232、多 SID。
- 浏览器需要 AudioWorklet 与 Canvas 2D；不支持的环境只能静音运行。

## 路线图

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0–M4 | 骨架、启动、键盘、图形、SID | ✅ |
| M5 | `.prg` / `.d64` 装载，KERNAL `LOAD` 陷阱 | ✅ |
| M6 | 真 1541（IEC 位时序、GCR） | 🚧 |
| M7 | 暂停/重置/快进/存档、性能面板、全屏 | 🚧 |

细节与验收标准见 [ROADMAP.md](./ROADMAP.md)。

## 参考资料

- [C64-Wiki Memory Map](https://www.c64-wiki.com/wiki/Memory_Map)
- [Mapping the C64](https://www.pagetable.com/c64ref/c64mem/)
- [VICE Emulator](https://vice-emu.sourceforge.io/)
- [C64 keyboard matrix layout](https://sta.c64.org/cbm64kbdlay.html)
- [Pepto 的 VIC-II 调色板](https://www.pepto.de/projects/colorvic/)
- [MEGA65 Open ROMs](https://github.com/MEGA65/open-roms)
- [mist64/c64rom](https://github.com/mist64/c64rom)
- [Klaus 6502 functional tests](https://github.com/Klaus2m5/6502_65C02_functional_tests)
- [MDN AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet)


## 严格 EOI 调查

KERNAL `EE13` 依靠 CIA1 Timer B 超时置 EOI。Timer B 本身已通过独立测试，但 IRQ 处理会读走 ICR 标志；关闭 `$90` 注入后 C64 会停在串行等待循环。当前改为：末字节前抬高 CIA1 Timer B 的 ICR bit1，由 KERNAL 超时路径自己置 EOI；文件末尾追加一个哨兵字节，避免 KERNAL 写入的 `$80` 标记覆盖最后一个真实字节。
- 这不是真实声控时序，而是用模拟的 Timer B 标志走 KERNAL 官方 EOI 分支；直接写 `$90` 的兼容层已移除。
- 进一步实验：直接抬高 Timer B 的 ICR bit1 会让 KERNAL 自己置 EOI，但 KERNAL 会在数据末尾写一个 `$80` 标记；追加哨兵字节后真实数据不再被覆盖。
- 结论：当前用“Timer B 标志 + 哨兵字节”走官方 EOI 分支；仍不是实际 1ms 声控超时。
