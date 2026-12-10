import { describe, expect, it } from "vitest";
import { C64, Cartridge, parseCrt, type RomSet } from "../src/index.ts";

function emptyRoms(): RomSet {
  return {
    kernal: new Uint8Array(0x2000),
    basic: new Uint8Array(0x2000),
    chargen: new Uint8Array(0x1000),
  };
}

function buildCrt(options: {
  name?: string;
  exrom?: number;
  game?: number;
  loadAddress?: number;
  data: Uint8Array;
}): Uint8Array {
  const header = new Uint8Array(0x40);
  header.set(new TextEncoder().encode("C64 CARTRIDGE   "), 0);
  header.set([0x00, 0x00, 0x00, 0x40], 0x10);
  header.set([0x01, 0x00], 0x14);
  header.set([0x00, 0x00], 0x16);
  header[0x18] = options.exrom ?? 0;
  header[0x19] = options.game ?? 0;
  header.set(new TextEncoder().encode((options.name ?? "TEST CART").padEnd(32, "\0")), 0x20);

  const chip = new Uint8Array(16 + options.data.length);
  chip.set(new TextEncoder().encode("CHIP"), 0);
  chip.set([((16 + options.data.length) >>> 24) & 0xff, (((16 + options.data.length) >>> 16) & 0xff), (((16 + options.data.length) >>> 8) & 0xff), (16 + options.data.length) & 0xff], 4);
  chip.set([0x00, 0x00], 8);
  chip.set([0x00, 0x00], 10);
  chip.set([((options.loadAddress ?? 0x8000) >> 8) & 0xff, (options.loadAddress ?? 0x8000) & 0xff], 12);
  chip.set([(options.data.length >> 8) & 0xff, options.data.length & 0xff], 14);
  chip.set(options.data, 16);

  const out = new Uint8Array(header.length + chip.length);
  out.set(header, 0);
  out.set(chip, header.length);
  return out;
}

function rom16k(): Uint8Array {
  const data = new Uint8Array(0x4000).fill(0xea);
  data.set(new TextEncoder().encode("CBM80"), 4);
  data[0] = 0x11;
  data[0x1fff] = 0x22;
  return data;
}

describe("CRT 卡带", () => {
  it("解析头部、名称与 CHIP 包", () => {
    const image = parseCrt(buildCrt({ data: rom16k() }));
    expect(image.name).toBe("TEST CART");
    expect(image.exrom).toBe(0);
    expect(image.game).toBe(0);
    expect(image.chips).toHaveLength(1);
    expect(image.chips[0]!.loadAddress).toBe(0x8000);
    expect(image.chips[0]!.data).toHaveLength(0x4000);
  });

  it("16K 映射 $8000-$BFFF 并识别 CBM80", () => {
    const cart = new Cartridge(parseCrt(buildCrt({ data: rom16k() })));
    expect(cart.autostart).toBe(true);
    expect(cart.read(0x8000)).toBe(0x11);
    expect(cart.read(0x9fff)).toBe(0x22);
    expect(cart.read(0xbfff)).toBe(0xea);
  });

  it("8K 高卡带只映射 $A000，并覆盖 BASIC", () => {
    const data = new Uint8Array(0x2000).fill(0x33);
    const c64 = new C64(emptyRoms());
    c64.mountCartridge(buildCrt({ exrom: 0, game: 1, loadAddress: 0xa000, data }));
    expect(c64.bus.read(0xa000)).toBe(0x33);
    expect(c64.bus.read(0x8000)).toBe(0);
  });

  it("C64 挂载后从 $8000 autostart", () => {
    const c64 = new C64(emptyRoms());
    c64.mountCartridge(buildCrt({ data: rom16k() }));
    expect(c64.cartridge?.name).toBe("TEST CART");
    expect(c64.bus.read(0x8000)).toBe(0x11);
    expect(c64.cpu.pc).toBe(0x8000);
  });
});

describe("CRT bank 切换", () => {
  it("$DE00/$DE02 切换 EasyFlash 风格 bank", () => {
    const header = new Uint8Array(0x40);
    header.set(new TextEncoder().encode("C64 CARTRIDGE   "), 0);
    header.set([0x00, 0x00, 0x00, 0x40], 0x10);
    header[0x18] = 0;
    header[0x19] = 0;
    header.set(new TextEncoder().encode("BANKS".padEnd(32, "\0")), 0x20);

    const chips: Uint8Array[] = [];
    for (const [bank, value] of [[0, 0x11], [1, 0x22]] as const) {
      const data = new Uint8Array(0x2000).fill(value);
      const chip = new Uint8Array(16 + data.length);
      chip.set(new TextEncoder().encode("CHIP"), 0);
      chip.set([0, 0, 0x20, 0x10], 4);
      chip.set([0, 0], 8);
      chip.set([0, bank], 10);
      chip.set([0x80, 0x00], 12);
      chip.set([0x20, 0x00], 14);
      chip.set(data, 16);
      chips.push(chip);
    }

    const out = new Uint8Array(header.length + chips.reduce((n, c) => n + c.length, 0));
    out.set(header, 0);
    let offset = header.length;
    for (const chip of chips) {
      out.set(chip, offset);
      offset += chip.length;
    }

    const c64 = new C64(emptyRoms());
    c64.mountCartridge(out);
    expect(c64.bus.read(0x8000)).toBe(0x11);
    c64.bus.write(0xde00, 1);
    expect(c64.bus.read(0x8000)).toBe(0x22);
    c64.bus.write(0xde02, 0);
    expect(c64.bus.read(0x8000)).toBe(0x11);
  });
});
