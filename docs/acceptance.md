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

## 待验收

- Boulder Dash
- Bruce Lee
- Lode Runner
- International Karate
- fastloader 游戏（M6 验收）

这些商业游戏需要用户自备合法副本；没有夹具时无法自动化。
