# game-emulator-c64-js

用 TypeScript + Vite 从零手写的 Commodore 64 模拟器，组织为 pnpm workspace。

> 在线体验：<https://gausszhou.github.io/game-emulator-c64-js/>

![C64 显示器外壳界面](./docs/assets/web-monitor.png)

> M0–M5 已完成：能启动到 BASIC `READY.`，键盘可输入，VIC-II 支持文本/位图/精灵，SID 可出声，`.prg` / `.d64` 可拖入装载。进度见 [ROADMAP.md](./ROADMAP.md)，变更记录见 [CHANGELOG.md](./CHANGELOG.md)。

## 包结构

| 包 | 路径 | 职责 |
|---|---|---|
| [`@gausszhou/core`](./packages/core/README.md) | [`packages/core`](./packages/core) | 模拟器核心：6510 / VIC-II / SID / CIA / VIA / 1541 / 总线与 ROM。**零 DOM 依赖**，可在 Node 中直接实例化 |
| [`@gausszhou/c64-web`](./apps/web/README.md) | [`apps/web`](./apps/web) | 浏览器宿主：Canvas 渲染、键盘与虚拟键盘、拖放装载、帧循环 |

依赖方向只能是 `apps/web → packages/core`。core 的 tsconfig 不含 DOM lib，`document` / `window` / `AudioContext` 一旦出现在 `packages/core` 里，类型检查会直接报错。

## 固件 ROM

C64 需要三块固件：KERNAL（`$E000-$FFFF`）、BASIC（`$A000-$BFFF`）、CHARGEN（`$D000-$DFFF`）。

- **默认**：随包分发的 [MEGA65 Open ROMs](https://github.com/MEGA65/open-roms) 通用构建（LGPL-3.0，见 `apps/web/public/roms/NOTICE.md`）。
- **覆盖**：页面支持拖拽/选择自备的官方 ROM（`basic.901226-01` / `kernal.901227-03` / `chargen.901225-01`），校验尺寸。
- **测试**：只用 `mist64/c64rom` 构建的原版 ROM 做本地夹具，放在 `.tmp/`（gitignore），不随仓库分发。

## 快速开始

```bash
pnpm install
pnpm dev        # 开发服务器
pnpm typecheck  # 两个包的类型检查
pnpm test       # 单元与集成测试（Vitest）
pnpm build      # core 类型产物 + web 静态站点
```

## 操作

- 键盘直接打字；`Esc` 暂停/继续。
- Shift 按字符自动附带：打 `"` 等同于 C64 的 `Shift+2`；字母一律按无 Shift 处理（默认字符集下就是大写）。
- 工具栏「虚拟键盘」可展开屏幕键盘，触屏设备默认展开；物理键盘与虚拟键盘可混用。
- 首次按键或点击会自动开启声音，工具栏「声音」按钮可静音；示例曲见 [`docs/assets/sid-demo.wav`](./docs/assets/sid-demo.wav)。
- 拖入 KERNAL / BASIC / CHARGEN 三个 ROM 可覆盖默认固件。
- 拖入 `.prg` 会重启到 `READY.` 后注入并从入口启动；拖入 `.d64` 会读取目录并自动装载第一个 PRG。KERNAL `LOAD"NAME",8` 与 `LOAD"$",8` 由陷阱接管，不需要驱动 ROM。

## 测试夹具

CPU 一致性测试用 Klaus Dormann 的 6502 functional test，不进仓库：

```bash
pnpm fetch:klaus   # 下载到 .tmp/6502_functional_test.bin（已 gitignore）
```

官方固件对照测试（可选）：用 cc65 构建 [mist64/c64rom](https://github.com/mist64/c64rom)：

```bash
git clone --depth 1 https://github.com/mist64/c64rom .tmp/c64rom
make -C .tmp/c64rom        # 需要 cc65 工具链
```

测试会自动检测 `.tmp/c64rom/{basic,kernal}.bin`，缺失时跳过官方 ROM 用例。

## 参考

- <https://github.com/gausszhou/game-emulator-chip8-js>（工程形态与设备分层）
- <https://github.com/gausszhou/game-emulator-nes-js>（workspace、测试与文档组织）
- <https://www.c64-wiki.com/wiki/Memory_Map>
- <https://vice-emu.sourceforge.io/>
- <https://github.com/MEGA65/open-roms>

## 文档

- [项目手册 WIKI](./WIKI.md)
- [核心包 README](./packages/core/README.md)
- [Web 宿主 README](./apps/web/README.md)
- [路线图 ROADMAP](./ROADMAP.md)
- [术语表 CONTEXT](./CONTEXT.md)
- [架构决策 ADR](./docs/adr/)

## License

代码 [Apache-2.0](./LICENSE)；ROM 资产沿用其上游许可证（LGPL-3.0），见 `apps/web/public/roms/COPYING.LESSER`。
