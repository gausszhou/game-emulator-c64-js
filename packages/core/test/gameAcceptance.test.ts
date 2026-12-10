import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { C64, type RomSet } from "../src/index.ts";

const WEB_ROM_DIR = new URL("../../../apps/web/public/roms/", import.meta.url);
const OFFICIAL_DIR = new URL("../../../.tmp/c64rom/", import.meta.url);
const GAME_PATH = fileURLToPath(new URL("../../../.tmp/games/100box.prg", import.meta.url));
const hasOfficial =
  existsSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR))) &&
  existsSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR))) &&
  existsSync(GAME_PATH);

const SCREEN_TEXT = "@ABCDEFGHIJKLMNOPQRSTUVWXYZ[£]↑← !\"#$%&'()*+,-./0123456789:;<=>?";

function screenText(c64: C64): string {
  let text = "";
  for (let index = 0; index < 1000; index++) {
    text += SCREEN_TEXT[c64.bus.ram[0x0400 + index]!] ?? "·";
  }
  return text;
}

describe("真实游戏验收", () => {
  it.skipIf(!hasOfficial)(
    "100BOX homebrew PRG 可启动到标题画面",
    { timeout: 30_000 },
    () => {
      const roms: RomSet = {
        kernal: new Uint8Array(readFileSync(fileURLToPath(new URL("kernal.bin", OFFICIAL_DIR)))),
        basic: new Uint8Array(readFileSync(fileURLToPath(new URL("basic.bin", OFFICIAL_DIR)))),
        chargen: new Uint8Array(readFileSync(fileURLToPath(new URL("chargen_openroms.rom", WEB_ROM_DIR)))),
      };
      const c64 = new C64(roms);
      for (let frame = 0; frame < 400; frame++) c64.runFrame();

      const program = c64.loadPrg(new Uint8Array(readFileSync(GAME_PATH)));
      c64.startProgram(program);
      for (let frame = 0; frame < 180; frame++) c64.runFrame();

      const text = screenText(c64);
      expect(text).toContain("THE $100 BOX");
      expect(text).toContain("PRESS");
    },
  );
});
