# 默认固件来源（MEGA65 Open ROMs）

`kernal_generic.rom`、`basic_generic.rom`、`chargen_openroms.rom` 来自
[MEGA65/open-roms](https://github.com/MEGA65/open-roms) 的 `bin/` 目录。

- 上游提交：`ad178dbe4d48cd6a317737a8e0e7e662f7e33d32`（master，2026-12-09 取得）
- 上游许可证：GNU Lesser General Public License v3.0 或更新版本（见 `COPYING.LESSER`）
- 版权：Copyright Paul Gardner-Stephen, 2019；Copyright Roman Standzikowski (FeralChild64), 2019-2021
- CHARGEN 中的 PXL 字体由 Retrofan 创作，经允许以 LGPL-3.0 随附

| 文件 | 尺寸 | SHA-256 |
|---|---|---|
| `kernal_generic.rom` | 8192 | `88e86ed3d0c710edab8f90ad146faa8de1ead11f43494b176c7b54724ca721c6` |
| `basic_generic.rom` | 8192 | `54a1464b4b27c9dc61bbd62a818fdd12ec99af9089111005a5add0ad0e6bd5ec` |
| `chargen_openroms.rom` | 4096 | `5e3451466841b93df7e01e4b635b07b8d8633351bae483b1961d96b3131186e7` |

这些是重新实现的固件，不是 Commodore 原版 ROM 的副本。Commodore 官方 ROM
（`basic.901226-01` / `kernal.901227-03` / `chargen.901225-01`）仍受版权保护，
只能由用户自行拖入，不随本仓库分发。

已知限制：上游 `STATUS.md` 明确列出 BASIC 的多数命令、浮点变量与数组、表达式处理尚未实现，
`CHRIN`/`GETIN` 也没有屏幕设备支持。默认固件只保证启动到 `READY.` 与 KERNAL 级功能。
