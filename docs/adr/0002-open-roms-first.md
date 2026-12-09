# 默认使用 Open ROMs，官方 ROM 由用户拖入

C64 必须有三块固件 ROM 才能启动。Commodore 官方 ROM 仍受版权保护，而本项目要公开挂 GitHub Pages，因此默认固件采用 [MEGA65 Open ROMs](https://github.com/MEGA65/open-roms) 的通用构建（`kernal_generic.rom` / `basic_generic.rom` / `chargen_openroms.rom`，LGPL-3.0，允许随附分发，但必须在仓库内保留其许可证与来源说明）。同时页面必须支持用户拖拽/选择自备的官方 ROM 覆盖默认固件——这既是兼容性兜底，也是用户最常用的路径。

这样做的代价是：默认固件是重新实现的 ROM，并非逐字节等价于 Commodore 版本，个别依赖原版 ROM 内部地址的程序可能表现不同；用户拖入官方 ROM 即可排除该变量。
