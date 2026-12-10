# 手工验收记录

验收以“能实际跑到画面”为准，测试夹具不入库；没有夹具时对应测试自动跳过。

## 2026-12-10 · 100BOX

| 项 | 内容 |
|---|---|
| 程序 | 100BOX（The $100 Box, Cout 2018） |
| 来源 | [retrobrews/c64-games](https://github.com/retrobrews/c64-games) |
| 类型 | BASIC PRG，装载地址 `$0801` |
| 路径 | 陷阱装载 `.prg` → `RUN` |
| 观察 | 标题、规则说明、`PRESS 'SPACEBAR'` 提示均正确显示 |
| 结果 | ✅ 通过 |

截图只在本地生成（`.tmp/games/100box.png`），不随仓库分发；游戏文件同样只放 `.tmp/games/`。

## 2026-12-10 · 真驱动器传输 100BOX

| 项 | 内容 |
|---|---|
| 路径 | D64 → 真 1541 → TALK → `LOAD"*",8,1` |
| 数据量 | 2989 字节（3048 字节含扇区填充） |
| 观察 | `$0801` 起 2989 字节与 PRG 完全一致 |
| 结果 | ✅ 完整写入；关闭阶段成功，`RUN` 进入标题画面（见下） |

## 2026-12-10 · 真驱动器装载并 RUN

| 项 | 内容 |
|---|---|
| 命令 | `LOAD"*",8,1` + `RUN` |
| 路径 | D64 → 1541 DOS → TALK → KERNAL → BASIC |
| 观察 | 标题、说明与 `PRESS 'SPACEBAR'` 正常显示，PC 进入游戏代码 |
| 结果 | ✅ 通过 |

## 2026-12-10 · MARKANOID

| 项 | 内容 |
|---|---|
| 程序 | MARKANOID（public-domain homebrew） |
| 来源 | [retrobrews/c64-games](https://github.com/retrobrews/c64-games) |
| 类型 | 多色位图关卡 + 文字 HUD |
| 路径 | 陷阱装载 `.prg` → `RUN` |
| 观察 | 砖块图案、边框、SCORE/HIGHSCORE、PRESS FIRE 均正常渲染；≥5 种颜色 |
| 结果 | ✅ 通过 |

## 2026-12-10 · 真驱动器 + MARKANOID

| 项 | 内容 |
|---|---|
| 路径 | D64 → 1541 → TALK → KERNAL → BASIC → RUN |
| 数据量 | 4086 字节 |
| 观察 | 多色位图关卡正常渲染，≥5 种颜色 |
| 结果 | ✅ 通过 |

## 2026-12-10 · 真驱动器目录

`LOAD"$",8` 后 `LIST`，屏幕正确列出 `AAAA`、`BBBB` 两个文件。

## 待验收

- Boulder Dash
- Bruce Lee
- Lode Runner
- International Karate
- fastloader 游戏（M6 验收）

这些商业游戏需要用户自备合法副本；没有夹具时无法自动化。
