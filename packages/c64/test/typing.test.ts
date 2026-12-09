import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, RETURN, keysForChar, type RomSet } from "../src/index.ts";

const ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);
const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);

function read(path: URL): Uint8Array {
  return new Uint8Array(readFileSync(fileURLToPath(path)));
}

const hasOfficial = existsSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)));

const officialRoms: RomSet | null = hasOfficial
  ? {
      kernal: read(new URL("kernal.bin", OFFICIAL_DIR)),
      basic: read(new URL("basic.bin", OFFICIAL_DIR)),
      chargen: read(new URL("chargen_openroms.rom", ROM_DIR)),
    }
  : null;

const SCREEN_TEXT = "@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑← !\"#$%&'()*+,-./0123456789:;<=>?";

function screenLine(c64: C64, row: number): string {
  let text = "";
  for (let column = 0; column < 40; column++) {
    const code = c64.bus.ram[0x0400 + row * 40 + column]! & 0x7f;
    text += code < SCREEN_TEXT.length ? SCREEN_TEXT[code]! : "·";
  }
  return text;
}

function screenRows(c64: C64): string[] {
  return Array.from({ length: 25 }, (_, row) => screenLine(c64, row));
}

/** 按住若干帧让 KERNAL 的 SCNKEY 去抖，再松开。 */
function pressChar(c64: C64, char: string): void {
  const keys = keysForChar(char);
  if (!keys) throw new Error(`无法输入字符：${JSON.stringify(char)}`);
  for (const key of keys) c64.keyboard.setKey(key.row, key.column, true);
  for (let frame = 0; frame < 6; frame++) c64.runFrame();
  for (const key of [...keys].reverse()) c64.keyboard.setKey(key.row, key.column, false);
  for (let frame = 0; frame < 3; frame++) c64.runFrame();
}

function pressReturn(c64: C64): void {
  c64.keyboard.setKey(RETURN.row, RETURN.column, true);
  for (let frame = 0; frame < 6; frame++) c64.runFrame();
  c64.keyboard.setKey(RETURN.row, RETURN.column, false);
  for (let frame = 0; frame < 3; frame++) c64.runFrame();
}

describe("键盘输入", () => {
  it.skipIf(officialRoms === null)(
    "官方 ROM 里输入 PRINT \"HELLO\" 并回车",
    { timeout: 60_000 },
    () => {
      const c64 = new C64(officialRoms!);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      for (const char of 'PRINT "HELLO"') pressChar(c64, char);
      pressReturn(c64);
      for (let frame = 0; frame < 60; frame++) c64.runFrame();

      const rows = screenRows(c64);
      if (!rows.some((row) => row.includes("PRINT"))) {
        // eslint-disable-next-line no-console
        console.log(rows.map((row, index) => `${String(index).padStart(2, "0")}|${row}|`).join("\n"));
      }

      expect(rows.some((row) => row.includes("PRINT"))).toBe(true);
      expect(rows.filter((row) => row.includes("HELLO")).length).toBeGreaterThanOrEqual(2);
    },
  );
});
