# ROADMAP 路线图

从零手写 Commodore 64 模拟器（TypeScript + Vite，pnpm workspace）。每个阶段都以「能跑通某类程序」为验收标准，而不是只堆代码。

- 图例：`[x]` 已完成 · `[ ]` 待办 · `[~]` 进行中
- 优先级：P0 必须 · P1 重要 · P2 增强

## 关键决策

| 决策 | 结论 | 记录 |
|---|---|---|
| 时序精度 | 指令级 CPU + 行级 VIC-II（PAL 63×312），接口留逐周期升级位 | [ADR-0001](./docs/adr/0001-line-level-vic-timing.md) |
| 固件来源 | 默认 MEGA65 Open ROMs（LGPL-3.0），官方 ROM 由用户拖拽/选择覆盖 | [ADR-0002](./docs/adr/0002-open-roms-first.md) |
| 磁盘访问 | 真 1541（M6）+ KERNAL `LOAD` 陷阱兜底（M5），UI 可切换 | [ADR-0003](./docs/adr/0003-true-drive-with-trap-fallback.md) |
| 工程形态 | pnpm workspace：`@gausszhou/core`（无 DOM）+ `@gausszhou/c64-web` | 本文件 |
| 许可证 | 代码 Apache-2.0；ROM 资产独立目录、附 LGPL-3.0 许可证与来源说明 | 本文件 |

## 非目标（v1 明确不做）

- cycle-exact VIC-II（边框 trick、sprite DMA 争用只做近似）
- NTSC 保证（参数预留，验收以 PAL 为准）
- 多 SID、MIDI、打印机、RS-232、磁带完整支持
- 与 VICE 的逐周期一致性；目标是「经典游戏可玩、启动可靠」

---

## M0 工程骨架

- [x] pnpm workspace：`packages/core`、`apps/web`、`tsconfig.base.json`、`vitest.config.ts`
- [x] core 的 tsconfig 不含 DOM lib（编译器守住边界）
- [x] 模块骨架：`CPU6510`、`Bus`、`VICII`、`SID`、`CIA6526`、`VIA6522`、`Drive1541`、`ROM`
- [x] 宿主骨架：Canvas、帧循环（固定步长）、键盘/拖放占位
- [x] `CONTEXT.md`、`docs/Hardware.md`（内存映射与寄存器摘要）、`docs/Glossary.md`
- [x] GitHub Actions：typecheck + test + build

**验收**：`pnpm dev` 打开页面，模拟器空转到第一帧；`pnpm typecheck && pnpm test` 通过。

---

## M1 启动到 READY.（P0，已完成）

目标：加载 ROM 集，冷启动进入 BASIC 提示符。

- [x] 6510 完整官方指令集 + 周期表；`RESET` 取复位向量
- [x] 内存分页：`$01` 的 LORAM/HIRAM/CHAREN 八种组合，RAM 垫在 ROM/IO 之下
- [x] KERNAL/BASIC/CHARGEN 装载与校验（默认 Open ROMs，可被拖入的官方 ROM 覆盖）
- [x] CIA1：Timer A 中断、键盘矩阵扫描（键位映射见 M2）
- [x] VIC-II：40×25 文本模式、字符点阵、边框与背景色
- [x] IRQ 链：CIA1 → KERNAL 默认处理程序（jiffy 时钟与光标闪烁均正常）
- [x] headless 集成测试：Node 中跑 400 帧后，屏幕文本缓冲出现 `READY.`

**验收**：✅ 浏览器与 headless 均进入 `READY.`；Klaus 6502 全量功能测试通过；
Open ROMs 与官方 KERNAL/BASIC（`.tmp` 夹具）两条路径都验证过，官方 ROM 下光标闪烁正常。

> 实现说明：C64 的 jiffy 时钟按 $A2/$A1/$A0 从低到高存放，测试里读反了会得到诡异的数值。
> CIA1 Timer A 在 Open ROMs 下按 60Hz 装载，因此 PAL 每帧会看到约 1.19 次中断，属预期。

---

## M2 文本与键盘（P0，已完成）

- [x] 键盘矩阵完整映射（物理键 → 行/列），Shift 符号自动附带；Ctrl / C= 键位已映射，组合键语义留待后续
- [x] KERNAL `SCNKEY` / 键盘缓冲走官方路径（去抖、重复、Shift 状态都由 KERNAL 处理）
- [x] VIC 文本模式细节：屏幕码 bit7 反显（光标）、颜色 RAM、滚动（KERNAL 搬屏）
- [x] 屏幕虚拟键盘（触屏默认展开，可与物理键盘混用）

**验收**：✅ 官方 ROM 下 headless 测试输入 `PRINT "HELLO"` 回车，屏幕出现命令回显与 `HELLO` 输出；
浏览器里 Open ROMs 下 `LIST` 可回显（BASIC 解释执行仍受 Open ROMs 限制）。

> 键位表来自 [C64 keyboard matrix layout](https://sta.c64.org/cbm64kbdlay.html)：端口 A 选行、端口 B 读列。
> 光标不是 VIC 画的特效，而是 KERNAL 把屏幕码 bit7 置为反显——渲染器必须处理这一位。

---

## M3 图形与精灵（P0，已完成）

- [x] 位图模式（标准/多色）、ECM 文本（ECM 与位图的非法组合按位图近似）
- [x] 8 个精灵：多色、扩展、优先级、碰撞检测（精灵-精灵 / 精灵-图形）
- [x] 光栅 IRQ 与比较行；badline 只近似取样时机，不抢 CPU 周期
- [x] 行级合成到 384×272 帧缓冲，Pepto 调色板
- [x] VIC 渲染快照测试（多色位图 + 三个精灵的整帧哈希）

**验收**：✅ 合成测试程序（多色位图、精灵、拉伸、优先级、碰撞）逐像素断言通过；
整帧快照哈希锁定渲染输出。真实游戏画面只做了结构验证，尚未逐个跑游戏。

> 实现说明：YSCROLL 是「画面整体下移」——顶部 yscroll 行仍是窗口内的背景，
> 不能把字形顶部裁掉，否则启动画面第一行会缺 3 行像素。
> 精灵首像素在 `Y+1` 行；X=24 对齐 320 像素窗口左缘，帧缓冲里映射到 x+8。

---

## M4 SID 音频（P1，已完成）

- [x] 3 个振荡器（三角/锯齿/脉冲/噪声）、ADSR、ring mod / sync（近似）
- [x] 简化多模式滤波器（两极点状态变量，低通/带通/高通 + 共振）
- [x] 按周期推进，每帧批量生成约 880 采样，`drainSamples()` 交给宿主
- [x] AudioWorklet 环形缓冲输出；波形中心化为交流耦合，无直流爆音

**验收**：✅ 示例曲 `docs/assets/sid-demo.wav` 可辨识（旋律 + 低音），
用 DFT 校验每个音的基频与目标音高一致；与真实 6581 录音的逐音色 A/B 尚未做。

> 实现说明：波形输出先减 128 变成双极性，否则整段音频带 DC 偏置、听感发闷。
> ADSR 用线性计数近似真实指数包络；ring mod / sync 只做结构性近似，未按 VICE 校准。

---

## M5 装载（P0）

- [x] 拖拽/选择 `.prg`：注入内存并从入口启动
- [x] 拖拽/选择 `.d64`：KERNAL `LOAD` 陷阱读目录与文件，伪造返回状态
- [x] 拖拽/选择 `.crt`（P2）：解析 C64 CARTRIDGE，16K/8K 映射，`$DE00`/`$DE02` bank 切换
- [x] ROM 与映像的拖放统一入口，错误提示（尺寸/格式）

**验收**：拖入经典单文件游戏即可游玩；无驱动 ROM 时 `.d64` 也能通过陷阱装载。

---

## M6 真 1541 驱动器（P1，进行中）

- [x] 复用 6510 核心作为驱动器 CPU（1MHz）
- [x] 两个 6522 VIA、2KB RAM、16KB DOS ROM 装载
- [~] IEC 总线：C64 侧 CIA2 逐位时序 + 驱动器侧响应（官方 KERNAL 命令序列、TALK 数据、D64 文件流已打通；2989 字节整文件可装入并 RUN；位时序约 300 B/s；按 KERNAL `$B7/$BB/$BC` 文件名选文件，支持 `LOAD"$"` 目录；EOI 走 KERNAL Timer B 超时分支并用哨兵字节保护末字节，fastloader 待做）
- [x] GCR 编解码、D64 扇区布局、300 RPM 旋转与磁头步进
- [~] 与 C64 侧按周期同步推进（每扫描线给驱动器 63 周期，行级同步已验证；周期相位未细调）
- [x] UI 在「陷阱 / 真驱动器」之间切换

**验收**：带 fastloader 的游戏可装载并运行；无 fastloader 时装载速度接近真机。

---

## M7 体验与工程化（P2）

- [x] 暂停 / 重置 / 快进 / 存档状态（内存 + localStorage + JSON 导出/导入）
- [x] 帧率与性能面板
- [x] 全屏、整数倍缩放、扫描线滤镜（可选）
- [x] GitHub Pages 自动发布
- [~] 手工验收清单：100BOX（文本）与 MARKANOID（位图）均通过陷阱与真实 1541 路径（[记录](./docs/acceptance.md)）；商业游戏待自备副本

---

## 风险与已知限制

- **Open ROMs 的 BASIC 不完整**：上游 `STATUS.md` 明确列出「多数 BASIC 命令」「整型/浮点变量与数组」「表达式处理」缺失，`CHRIN`/`GETIN` 也没有屏幕设备支持。因此默认固件只保证启动到 `READY.` 与 KERNAL 级功能；BASIC 交互（`PRINT`、`LIST`、变量）的验收必须用用户拖入的官方 ROM。
- **驱动 ROM 无开源替代**：真 1541 在公开站点上不可能开箱即用，无驱动 ROM 时只能走 KERNAL 陷阱。
- **行级时序对 IEC 位时序的约束**：真 1541 的位握手要求 C64 侧与驱动器侧在周期粒度同步，fastloader 对时序抖动敏感，M6 需要专门调试。
- **ROM 版权**：官方 ROM 与 `c64rom` 构建产物只进 `.tmp/`，不随仓库或站点分发。

## 里程碑总览

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0 | 工程骨架 | ✅ |
| M1 | 启动到 READY. | ✅ |
| M2 | 文本与键盘 | ✅ |
| M3 | 图形与精灵 | ✅ |
| M4 | SID 音频 | ✅ |
| M5 | 装载（PRG/D64 陷阱） | ✅ |
| M6 | 真 1541 | 🚧 |
| M7 | 体验与工程化 | 🚧 |
