import { describe, expect, it } from "vitest";
import { C64, SID, createEmptyRomSet } from "../src/index.ts";

const FREQ_1KHZ = Math.round((1000 * 0x1000000) / 985248); // ≈ 17016

function configureVoice(
  sid: SID,
  voice: number,
  control: number,
  sustain = 0xf0,
): void {
  const base = 0xd400 + voice * 7;
  sid.write(base, FREQ_1KHZ & 0xff);
  sid.write(base + 1, (FREQ_1KHZ >> 8) & 0xff);
  sid.write(base + 2, 0x00);
  sid.write(base + 3, 0x08); // 脉冲宽度 50%
  sid.write(base + 5, 0x00); // 最快 attack / decay
  sid.write(base + 6, sustain); // sustain 高四位，release 0
  sid.write(base + 4, control);
}

function samplesFor(sid: SID, frames = 4): Float32Array {
  sid.tick(19656 * frames);
  return sid.drainSamples();
}

function stats(samples: Float32Array): { min: number; max: number; mean: number } {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const value of samples) {
    if (value < min) min = value;
    if (value > max) max = value;
    sum += value;
  }
  return { min, max, mean: sum / Math.max(1, samples.length) };
}

describe("SID 采样与振荡器", () => {
  it("一帧生成约 880 个 44.1kHz 采样，排空后清零", () => {
    const sid = new SID(44100);
    sid.tick(19656);
    const first = sid.drainSamples();
    expect(first.length).toBeGreaterThan(870);
    expect(first.length).toBeLessThan(890);
    expect(sid.drainSamples().length).toBe(0);
  });

  it("锯齿波在 1kHz 附近循环，输出不是常数", () => {
    const sid = new SID(44100);
    configureVoice(sid, 0, 0x21); // gate + sawtooth
    sid.write(0xd418, 0x0f);

    const samples = samplesFor(sid);
    const { min, max } = stats(samples);
    expect(max - min).toBeGreaterThan(0.15);
    for (const value of samples) expect(Number.isFinite(value)).toBe(true);
  });

  it("三角波有上下对称的行程", () => {
    const sid = new SID(44100);
    configureVoice(sid, 0, 0x11); // gate + triangle
    sid.write(0xd418, 0x0f);

    const samples = samplesFor(sid);
    const { max, min, mean } = stats(samples);
    expect(max - min).toBeGreaterThan(0.15);
    // 三角波上下对称，交流耦合后均值接近 0
    expect(Math.abs(mean)).toBeLessThan(0.02);
  });

  it("脉冲波 50% 占空比的平均值约为峰值一半", () => {
    const sid = new SID(44100);
    configureVoice(sid, 0, 0x41); // gate + pulse
    sid.write(0xd418, 0x0f);

    const samples = samplesFor(sid);
    const positive = samples.filter((value) => value > 0).length / samples.length;
    expect(positive).toBeGreaterThan(0.45);
    expect(positive).toBeLessThan(0.55);
  });

  it("噪声波形取值分散", () => {
    const sid = new SID(44100);
    configureVoice(sid, 0, 0x81); // gate + noise
    sid.write(0xd418, 0x0f);

    const samples = samplesFor(sid);
    expect(new Set(Array.from(samples, (value) => value.toFixed(4))).size).toBeGreaterThan(20);
  });
});

describe("SID 包络与混音", () => {
  it("门控触发 attack，松开后 release 到 0", () => {
    const sid = new SID(44100);
    configureVoice(sid, 2, 0x21); // 第三声部，方便读 $D41C
    sid.write(0xd418, 0x0f);

    sid.tick(19656);
    const attack = sid.read(0xd41c);
    expect(attack).toBeGreaterThan(200);

    sid.write(0xd40e + 4, 0x20); // 关掉 gate，保留锯齿波
    sid.tick(19656 * 30);
    expect(sid.read(0xd41c)).toBe(0);
  });

  it("音量为 0 时输出静音", () => {
    const sid = new SID(44100);
    configureVoice(sid, 0, 0x21);
    sid.write(0xd418, 0x00);

    const samples = samplesFor(sid);
    for (const value of samples) expect(Math.abs(value)).toBe(0);
  });

  it("$D418 bit7 会把第三声部从混音里去掉", () => {
    const make = (voice3Off: boolean): number => {
      const sid = new SID(44100);
      configureVoice(sid, 2, 0x21);
      sid.write(0xd418, voice3Off ? 0x8f : 0x0f);
      const samples = samplesFor(sid);
      return stats(samples).max;
    };
    expect(make(false)).toBeGreaterThan(0);
    expect(make(true)).toBe(0);
  });

  it("滤波器开启后输出仍然有限且非静音", () => {
    const sid = new SID(44100);
    configureVoice(sid, 0, 0x21);
    sid.write(0xd415, 0x80); // 截止频率
    sid.write(0xd416, 0x02);
    sid.write(0xd417, 0x91); // 声部 1 走滤波器 + 共振
    sid.write(0xd418, 0x1f); // 低通 + 音量 15

    const samples = samplesFor(sid);
    const { max } = stats(samples);
    expect(max).toBeGreaterThan(0);
    for (const value of samples) expect(Number.isFinite(value)).toBe(true);
  });

  it("C64 一帧能排空一帧音频", () => {
    const c64 = new C64(createEmptyRomSet());
    c64.runFrame();
    const samples = c64.sid.drainSamples();
    expect(samples.length).toBeGreaterThan(870);
    expect(samples.length).toBeLessThan(890);
  });
});
