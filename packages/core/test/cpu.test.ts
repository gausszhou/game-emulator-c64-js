import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CPU6510, type CpuBus } from "../src/index.ts";

class FlatBus implements CpuBus {
  readonly memory = new Uint8Array(0x10000);

  read(address: number): number {
    return this.memory[address & 0xffff]!;
  }

  write(address: number, value: number): void {
    this.memory[address & 0xffff] = value & 0xff;
  }
}

function run(program: number[], steps: number): { cpu: CPU6510; bus: FlatBus } {
  const bus = new FlatBus();
  bus.memory.set(program, 0x0600);
  bus.memory[0xfffc] = 0x00;
  bus.memory[0xfffd] = 0x06;

  const cpu = new CPU6510();
  cpu.reset(bus);
  for (let i = 0; i < steps; i++) cpu.step(bus);
  return { cpu, bus };
}

describe("CPU6510 指令", () => {
  it("LDA / ADC 二进制加法", () => {
    const { cpu } = run([0xa9, 0x01, 0x69, 0x01], 2);
    expect(cpu.a).toBe(0x02);
    expect(cpu.carry).toBe(false);
  });

  it("十进制模式 ADC 带进位", () => {
    const { cpu } = run([0xf8, 0xa9, 0x99, 0x18, 0x69, 0x01], 4);
    expect(cpu.a).toBe(0x00);
    expect(cpu.carry).toBe(true);
  });

  it("十进制模式 SBC 借位", () => {
    const { cpu } = run([0xf8, 0xa9, 0x00, 0x38, 0xe9, 0x01], 4);
    expect(cpu.a).toBe(0x99);
    expect(cpu.carry).toBe(false);
  });

  it("JSR / RTS 往返", () => {
    // $0600: JSR $0610, $0603: LDA #$2A
    // $0610: LDX #$07, RTS
    const program = [0x20, 0x10, 0x06, 0xa9, 0x2a];
    const bus = new FlatBus();
    bus.memory.set(program, 0x0600);
    bus.memory.set([0xa2, 0x07, 0x60], 0x0610);
    bus.memory[0xfffc] = 0x00;
    bus.memory[0xfffd] = 0x06;

    const cpu = new CPU6510();
    cpu.reset(bus);
    cpu.step(bus); // JSR
    expect(cpu.pc).toBe(0x0610);
    cpu.step(bus); // LDX
    cpu.step(bus); // RTS
    expect(cpu.pc).toBe(0x0603);
    cpu.step(bus);
    expect(cpu.a).toBe(0x2a);
    expect(cpu.x).toBe(0x07);
  });

  it("分支跨页多花一个周期", () => {
    // $06FD: BEQ +4 → $0703（跨页）
    const bus = new FlatBus();
    bus.memory.set([0xf0, 0x04], 0x06fd);
    bus.memory[0xfffc] = 0xfd;
    bus.memory[0xfffd] = 0x06;

    const cpu = new CPU6510();
    cpu.reset(bus);
    cpu.status |= 0x02; // Z
    expect(cpu.step(bus)).toBe(4);
    expect(cpu.pc).toBe(0x0703);
  });

  it("JMP ($xxFF) 的跨页缺陷", () => {
    const bus = new FlatBus();
    bus.memory[0xfffc] = 0x00;
    bus.memory[0xfffd] = 0x06;
    bus.memory.set([0x6c, 0xff, 0x12], 0x0600);
    bus.memory[0x12ff] = 0x00;
    bus.memory[0x1200] = 0x34; // 缺陷：高字节取自 $1200 而不是 $1300
    bus.memory[0x1300] = 0x99;

    const cpu = new CPU6510();
    cpu.reset(bus);
    cpu.step(bus);
    expect(cpu.pc).toBe(0x3400);
  });
});

const KLAUS_PATH = fileURLToPath(
  new URL("../../../.tmp/6502_functional_test.bin", import.meta.url),
);

describe.skipIf(!existsSync(KLAUS_PATH))("Klaus 6502 functional test", () => {
  it("跑完全部官方指令并停在成功陷阱", { timeout: 180_000 }, () => {
    const bus = new FlatBus();
    bus.memory.set(new Uint8Array(readFileSync(KLAUS_PATH)));

    const cpu = new CPU6510();
    cpu.pc = 0x0400;
    cpu.sp = 0xfd;
    cpu.status = 0x24;

    const SUCCESS = 0x3469;
    let previousPc = -1;
    for (let steps = 0; steps < 200_000_000; steps++) {
      if (cpu.pc === previousPc) break;
      previousPc = cpu.pc;
      cpu.step(bus);
    }

    expect(cpu.pc).toBe(SUCCESS);
  });
});
