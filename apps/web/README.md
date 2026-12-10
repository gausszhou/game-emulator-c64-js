# @gausszhou/c64-web

Commodore 64 模拟器的浏览器宿主：Canvas 渲染、键盘/虚拟键盘、SID 音频、ROM 与映像拖放。

核心逻辑在 [`@gausszhou/core`](../../packages/core/README.md)，本包只负责浏览器环境、帧循环和 C64 显示器外壳界面。在线体验：<https://gausszhou.github.io/game-emulator-c64-js/>。

## 功能

- **Canvas 渲染**：核心输出 384×272 RGBA，页面以 2× 整数放大到 768×544，关闭插值保持像素锐利。
- **50.125 Hz 帧循环**：用 rAF 时间差累加，够一帧才 `runFrame()`；切后台回来最多补 4 帧，避免快进。
- **键盘**：物理键盘映射到 C64 矩阵；`Esc` 暂停/继续；失焦自动释放按键。
- **运行控制**：暂停/继续、复位、1×/2×/4× 快进、存档/恢复（内存 + localStorage + JSON 导出/导入）、整数倍缩放、扫描线开关、全屏；右上角实时 FPS。
- **磁盘模式**：`Drive: Trap` 用 KERNAL LOAD 陷阱快速装载；`Drive: True` 走真实 1541 IEC。True 模式拖入 D64 会自动挂载首个 PRG 并发送 `LOAD"*",8,1`。
- **虚拟键盘**：屏幕键盘，触屏设备默认展开；与物理键盘可混用。
- **SID 音频**：AudioWorklet + 环形缓冲，首次点击/按键自动启动，工具栏可静音。
- **装载**：
  - 拖入 KERNAL / BASIC / CHARGEN 三块 ROM 可覆盖默认固件。
  - 拖入 `.prg` 自动注入并 `RUN` / 跳入口。
  - 拖入 `.d64` 读取目录并自动装载第一个 PRG；挂载后可在 BASIC 里 `LOAD"$",8` / `LOAD"NAME",8`。
  - `.crt` 暂不支持（M5 的 P2 项）。
- **外观**：米色 C64 机壳、屏幕凹槽、扫描线/反光/暗角、彩虹徽标、电源灯、响应式布局。

## 开发

要求 Node ≥ 20.19、pnpm 11。

在仓库根目录：

```bash
pnpm install
pnpm dev        # 启动本包，http://localhost:5329/
pnpm build      # 构建到 apps/web/dist
pnpm preview    # 预览构建产物，默认 4173
pnpm typecheck
```

也可以只操作本包：

```bash
pnpm --filter @gausszhou/c64-web dev
pnpm --filter @gausszhou/c64-web build
pnpm --filter @gausszhou/c64-web preview
pnpm --filter @gausszhou/c64-web typecheck
```

开发服务器端口固定为 **5329**；被占用时 Vite 默认会递增端口，需要严格失败可加 `--strictPort`。

## 操作

| 操作 | 行为 |
|---|---|
| 键盘直接输入 | 映射到 C64 矩阵；符号自动处理 Shift |
| `Esc` | 暂停 / 继续 |
| `F2` | 1× / 2× / 4× 快进 |
| `F3` | 画布缩放 1× / 2× / 3× |
| `F4` | 扫描线开关 |
| `F11` | 全屏 |
| 首次点击或按键 | 启动音频 |
| 拖入文件 | ROM / PRG / D64 / CRT 统一入口 |
| 工具栏「虚拟键盘」 | 展开/收起屏幕键盘 |
| 工具栏「声音」 | 静音 / 取消静音 |
| 文件选择 | 与拖放共用处理逻辑，`accept=".rom,.bin,.prg,.d64"` |

`.prg` / `.d64` 装载时，如果机器不在 `READY.`，会先复位并等待 BASIC 启动完成；状态栏会显示「正在重启并装载」，完成后显示装载地址与启动方式。`.d64` 自动装载固定取目录中的第一个 PRG，多文件磁盘需要手动 `LOAD`。

## 结构

```text
apps/web/
  index.html                  C64 显示器外壳与工具栏
  vite.config.ts              base、端口 5329、输出目录
  src/
    main.ts                   帧循环、拖放、装载状态机、工具栏
    screen.ts                 384×272 ImageData → 768×544 Canvas
    input.ts                  物理键盘 → C64 矩阵、Esc 暂停
    virtual-keyboard.ts       屏幕键盘
    audio.ts                  AudioContext / AudioWorklet / 静音
    roms.ts                   默认 ROM 加载与拖放文件分类
    style.css                 机壳、屏幕、扫描线、响应式
  public/
    roms/                     默认 Open ROMs + 许可证/来源说明
    sid-processor.js          AudioWorklet 环形缓冲
    favicon*.png / .svg       站点图标
```

## 配置

`vite.config.ts` 读取两个环境变量：

| 变量 | 默认 | 用途 |
|---|---|---|
| `VITE_BASE_URL` | `/` | 站点基路径；GitHub Pages 下为 `/game-emulator-c64-js/` |
| `VITE_BUILD_DIR` | `dist` | 相对 `apps/web` 的输出目录 |

默认 ROM、favicon、`sid-processor.js` 的 URL 都走 `import.meta.env.BASE_URL` 或 `document.baseURI`，因此子路径部署不会 404。

本地模拟 Pages 构建：

```bash
VITE_BASE_URL=/game-emulator-c64-js/ pnpm --filter @gausszhou/c64-web build
pnpm --filter @gausszhou/c64-web preview
```

## 部署

GitHub Actions：

- [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)：push/PR 到 `main` 时跑 typecheck、test、build。
- [`.github/workflows/pages.yml`](../../.github/workflows/pages.yml)：push 到 `main` 后以 `VITE_BASE_URL=/game-emulator-c64-js/` 构建并部署 `apps/web/dist` 到 GitHub Pages。

站点地址：<https://gausszhou.github.io/game-emulator-c64-js/>。

## ROM 与许可证

- 默认固件是 [MEGA65 Open ROMs](https://github.com/MEGA65/open-roms) 通用构建（LGPL-3.0），位于 `public/roms/`，来源与许可证见 `NOTICE.md`、`COPYING.LESSER`。
- 官方 ROM 受版权保护，只能由用户自备；仓库不携带，也不通过测试夹具分发。
- 代码 [Apache-2.0](../../LICENSE)。

## 浏览器要求

- 支持 Canvas 2D、ES2022、AudioWorklet 的现代浏览器（Chrome / Edge / Firefox / Safari 近期版本）。
- 音频必须由用户手势启动；不支持 AudioWorklet 时只能静音运行。
- 触屏设备使用屏幕键盘；物理键盘与虚拟键盘可同时使用。

## 排查

| 现象 | 处理 |
|---|---|
| 页面空白、无画面 | 确认默认 ROM 请求成功（Network 面板 `/roms/*.rom`）；状态栏会显示加载错误 |
| 没有声音 | 先点击页面或按键启动音频；检查 `sid-processor.js` 是否 404 |
| 端口不是 5329 | 被占用时 Vite 自动 +1；看启动日志，或 `--strictPort` 强制失败 |
| 拖入映像没反应 | 状态栏会给出格式/目录错误；`.crt` 目前不支持 |
| Pages 子路径资源 404 | 构建时设置 `VITE_BASE_URL=/game-emulator-c64-js/` |

更多细节见根 [WIKI.md](../../WIKI.md)、[ROADMAP.md](../../ROADMAP.md) 与 [CHANGELOG.md](../../CHANGELOG.md)。
