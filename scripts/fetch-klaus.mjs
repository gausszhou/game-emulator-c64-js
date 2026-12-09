import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SOURCE =
  "https://github.com/Klaus2m5/6502_65C02_functional_tests/raw/master/bin_files/6502_functional_test.bin";
const target = fileURLToPath(new URL("../.tmp/6502_functional_test.bin", import.meta.url));

await mkdir(fileURLToPath(new URL("../.tmp/", import.meta.url)), { recursive: true });

const response = await fetch(SOURCE);
if (!response.ok) {
  throw new Error(`下载失败：HTTP ${response.status}`);
}

await writeFile(target, new Uint8Array(await response.arrayBuffer()));
console.log(`已下载 Klaus 6502 功能测试：${target}`);
