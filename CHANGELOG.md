# Changelog

记录模拟器核心与 Web 宿主的功能变化，日期为合并到 `main` 的时间。

## 2026-12-10

M5 装载：`.prg` / `.d64` 拖入即可运行，KERNAL `LOAD` 由陷阱接管。

### 新增

**模拟器核心（`@gausszhou/core`）**

- **PRG 装载**：`parsePrg()` 读取小端装载地址；`c64.loadPrg()` 注入内存并设置 `$AE/$AF` 与 BASIC 指针；`c64.startProgram()` 对 BASIC 程序排队 `RUN`，对机器码程序跳入口并压入返回 BASIC 的栈帧。
- **D64 只读解析**：`D64Image` 支持 35/40 轨几何、目录链、目录项、文件名通配与文件扇区链；`c64.mountDisk()` / `loadFirstFile()` 可直接装载目录中的第一个 PRG。
- **KERNAL `LOAD` 陷阱**：在 `$FFD5` 拦截 `LOAD"NAME",8`，从挂载的 D64 取文件、伪造 `$AE/$AF`、X/Y、`$90` 与进位返回；`LOAD"$",8` 构造目录 BASIC 程序并自动 `LIST`，不需要驱动 ROM。
- 新增 `loadTrapCount` 诊断计数。

**M6 驱动器骨架**

- `Drive1541` 接入独立 6510 CPU、2KB RAM、两个 6522 VIA 与 16KB DOS ROM；复位向量、地址译码和按周期推进已实现。
- `VIA6522` 补齐端口 DDR/锁存/输入回调与 T1/T2 定时器、IFR/IER/IRQ。
- `IecBus` 接入 C64 CIA2 与驱动器 VIA1：开集电极 ATN/CLK/DATA、输入回读与 ATNA 自动应答。
- GCR 4→5 编解码（位流打包/解包、256→320 字节）与 1541 机械层（300 RPM、磁头步进、电机/LED/写保护），VIA2 输出已接机械层。
- 1541 扇区/整轨布局：sync、header checksum、gap、data checksum 与 358 字节扇区块；`Drive1541.mountDisk()` 预生成 1–35 轨流，机械层可按旋转角度读字节。
- 修正 IEC 串行线极性：7406 反相后端口位 1 表示拉低；新增 `IecByteReceiver`（CLK 上升沿、LSB 优先、ACK）。
- `IecCommandDecoder` 解析 LISTEN/TALK/UNLISTEN/UNTALK 与 secondary；`DriveIec` 接入 C64 CIA2 写入，ATN 拉低时回 ACK 并接收命令。
- IEC 输入回读改为直接取线电平（输出仍经 7406 反相）；跳过 ATN 应答后的首个 CLK 上升沿，ACK 在下一字节起始沿释放。真实 KERNAL `LOAD"*",8` 已验证收到 LISTEN/OPEN secondary。
- OPEN secondary `$F0` 后的字节进入命令数据态，按文件名解析直到 UNLISTEN。
- 官方 KERNAL 验证完整命令序列 `$28 $F0 $3F $48 $60`。
- 新增 `IecTalkSender`：CLK 节拍、LSB 优先、字节 gap 与 EOI 保持；`DriveIec.setTalkData()` 接入。
- TALK 每字节增加 DATA 握手，发送器在 ATN 释放后的第一次 CIA2 写入启动。
- Web 宿主补齐 M7 控件：暂停/复位、1×/2×/4× 快进、FPS 面板、整数倍缩放、扫描线开关与全屏（F2/F3/F4/F11）。
- 新增 `.crt` 支持：C64 CARTRIDGE/CHIP 解析、16K/8K 低/8K 高映射、CBM80 自动启动；Web 可拖入 CRT。
- 新增内存存档/恢复：RAM、CPU、CIA、VIC、SID、处理器端口与帧计数；Web 提供 Save/Restore。
- TALK 时序修正：启动拉低 CLK 满足 `EDCC`，末位保持 CLK 低等 DATA 应答。
- 末字节前注入 `$90` EOI 状态位，官方 KERNAL `LOAD"*",8` 已完成数据写入与收尾；严格 EOI 时序待做。
- D64 目录首个 PRG 接入真实 TALK 发送器；新增 `C64.setDriveMode("trap"/"true")` 与 Web `Drive: Trap/True` 切换。
- 新增 `C64.queueText()` 长命令自动分段；真驱动器模式自动发送 `LOAD"*",8,1`，按 PRG 头地址装载。
- 存档持久化到 `localStorage`：TypedArray 编码/解码、损坏数据校验；刷新后可恢复。
- CRT 多 bank：`$DE00`/`$DE02` 低 6 位切换 EasyFlash 风格 bank。
- 增加 C64/1541 行级周期同步测试；ROADMAP 标记 UI 模式切换完成。
- 新增真实游戏验收记录与 100BOX homebrew 启动测试（夹具不入库，缺失跳过）。
- 存档支持 JSON 导出/导入；导入后写回 localStorage 并继续运行。
- EOI 状态注入改为 `$90 = $40`，清除此前残留的设备不存在位。
- 新增真驱动器 2989 字节大文件传输测试；数据完整。
- 关闭阶段短暂屏蔽 `$90` bit7，LOAD 成功并可 RUN；100BOX 经真实 1541 启动到标题画面。
- 新增 MARKANOID 多色位图游戏验收，画面出现 ≥5 种颜色。
- 真驱动器模式全程屏蔽 `$90` 设备不存在位；仍未收到 OPEN 文件名。
- TALK 位时序提速到 300 周期/位，3KB 文件 2000 帧内装载完成；RUN 测试缩短到 1200 帧。
- 真驱动器按 KERNAL 文件名指针选择 D64 文件；`LOAD"$"` 返回目录列表。
- 验证真驱动器目录 LIST，以及 MARKANOID 经真实 1541 启动到位图关卡。
- 增加 CIA Timer A/B 独立测试；严格 EOI 仍受 KERNAL IRQ 清 ICR 影响。
- 记录 Timer B 标志注入导致末字节错位的实验结论。
- 改为 Timer B ICR + 文件末尾哨兵字节触发 KERNAL 官方 EOI，移除直接写 `$90`。
- 未装载 DOS ROM 时驱动器只累计周期；IEC、GCR 与磁头旋转留待后续。

**Web 宿主（`@gausszhou/c64-web`）**

- 拖放 / 文件选择支持 `.prg` 与 `.d64`：非 `READY.` 状态会先复位并等待启动完成，再注入并运行；状态栏显示装载地址与启动方式。
- 文件选择 `accept` 与拖放提示更新为 ROM / PRG / D64；`.crt` 给出明确的暂不支持提示。

**文档**

- 新增 `packages/core/README.md`（核心 API、ROM、装载、模块结构与限制）与 `apps/web/README.md`（宿主功能、配置、部署与排查），根 README 增加入口。

**测试**

- 新增 PRG 解析、D64 目录/文件链、机器码 PRG、BASIC PRG `RUN`、KERNAL `LOAD` 陷阱与 `LOAD"$"` 目录测试；总计 117 个测试。

### 已知限制

- `.crt`（M5 的 P2 项）尚未实现。
- D64 只读，不校验 GCR，不支持写回；自动装载固定取目录第一个 PRG。
- 陷阱只覆盖 device 8 的 `$FFD5` 路径；fastloader 与真驱动器时序留给 M6。

## 2026-12-09

首个可玩版本：从工程骨架到能启动 BASIC、键盘输入、图形与声音，并部署到 GitHub Pages。

### 新增

**模拟器核心（`@gausszhou/core`）**

- **M0 工程骨架**：pnpm workspace、TypeScript + Vite + Vitest；6510 全部官方指令与十进制模式，Klaus 功能测试跑到 `$3469`；PAL 6569 时序（63 周期 × 312 行，50.125 Hz）；存储体切换、CIA / VIA / 1541 骨架与 ROM 装载。
- **M1 冷启动**：CIA1 定时器与 VIC 光栅中断，KERNAL / BASIC 初始化后进入 `READY.`；默认 MEGA65 Open ROMs，也支持官方 ROM。
- **M2 键盘矩阵**：CIA1 PA 选行、PB 读列，C64 键位与 Shift 组合；宿主可注入按键，自动化验收 `PRINT "HELLO"`。
- **M3 VIC-II 行级渲染**：文本 / 多色文本 / ECM、标准 / 多色位图、8 个精灵（多色、XY 扩展、优先级、碰撞）、38 / 40 列、X / Y 滚动、Pepto 调色板、384×272 帧缓冲；帧快照测试。
- **M4 SID**：三路振荡器（三角 / 锯齿 / 脉冲 / 噪声）、ADSR、ring mod / sync 近似、状态变量滤波器；44.1kHz 采样，每帧约 880 个。

**Web 宿主（`@gausszhou/c64-web`）**

- Canvas 渲染与 50.125Hz 帧循环，Esc 暂停。
- 物理键盘映射、屏幕虚拟键盘、ROM 文件选择与拖放装载。
- SID 音频输出：AudioWorklet 环形缓冲、首次交互自动开启、静音开关。
- C64 显示器外壳界面：米色机壳、屏幕凹槽、扫描线 / 反光 / 暗角、彩虹徽标、电源灯、实体按键、响应式布局。
- favicon（SVG + 16 / 32 PNG + apple-touch-icon）。

**工程与文档**

- GitHub Actions：CI（typecheck / test / build）与 GitHub Pages 部署。
- 文档：`README`、`WIKI`（项目手册）、`ROADMAP`、`CONTEXT`（术语表）、三份 ADR（行级 VIC、Open ROMs 优先、真驱动器 + 陷阱回退）。

### 变更

- 开发服务器默认端口改为 `5329`（原 Vite 默认 5173）。
- 核心包名从 `@gausszhou/c64` 改为 `@gausszhou/core`，目录同步改为 `packages/core`。
- ROM 策略：默认 MEGA65 Open ROMs（LGPL-3.0）；官方 ROM 由用户自备，不随仓库分发。

### 修复

- 宿主帧循环未累加 rAF 时间差，导致画面不刷新（黑屏）。
- VIC 的 YSCROLL 方向处理错误，启动画面顶部字符被裁掉。
- SID 波形为单极性，直出带直流偏置；改为中心化后交流耦合输出。

### 已知限制

- 仅保证 PAL；NTSC 未验证。
- VIC 非 cycle-exact：badline 不抢 CPU 周期，精灵 DMA 竞争与边框技巧未建模。
- SID 的 ADSR 为线性近似，ring mod / sync 与滤波器未按 VICE / 6581 校准。
- 尚未支持 `.prg` / `.d64` 装载（M5）与真 1541（M6）；拖入映像文件目前不会启动。
- MEGA65 Open ROMs 的 BASIC 不完整，交互验收需要自备官方 ROM。
