import { PAL } from "../types";

const VOICES = 3;
const ACCUMULATOR_MASK = 0xffffff;
const ATTACK_RATES = [2, 8, 16, 24, 38, 56, 68, 80, 100, 250, 500, 800, 1000, 3000, 5000, 8000];
const DECAY_RATES = [8, 16, 24, 38, 56, 68, 80, 100, 250, 500, 800, 1000, 2000, 3000, 4000, 8000];

const ENV_OFF = 0;
const ENV_ATTACK = 1;
const ENV_DECAY = 2;
const ENV_SUSTAIN = 3;
const ENV_RELEASE = 4;

/**
 * MOS 6581/8580（SID）。
 *
 * 三个 24 位相位累加器，波形在三角/锯齿/脉冲/噪声之间按控制位组合
 * （多波形同时选中时取按位与，近似真实 SID 的线或结构）。
 * ADSR 用线性计数近似真实指数包络；滤波器是两极点状态变量近似。
 *
 * 音频按固定采样率生成，每帧由宿主排空一次。
 */
export interface SidSnapshot {
  registers: Uint8Array;
  accumulators: Float64Array;
  noiseLfsr: Uint32Array;
  envelopes: Uint8Array;
  wrapped: Uint8Array;
  envelopeStates: Uint8Array;
  envelopeCounters: Float64Array;
  cycles: number;
  sampleRate: number;
  sampleAccumulator: number;
  filterLow: number;
  filterBand: number;
  lastOsc3: number;
}

export class SID {
  readonly registers = new Uint8Array(0x20);

  private readonly accumulators = new Float64Array(VOICES);
  private readonly noiseLfsr = new Uint32Array(VOICES);
  private readonly envelopes = new Uint8Array(VOICES);
  private readonly wrapped = new Uint8Array(VOICES);
  private readonly envelopeStates = new Uint8Array(VOICES);
  private readonly envelopeCounters = new Float64Array(VOICES);

  private cycles = 0;
  private sampleRateValue: number;
  private cyclesPerSample: number;
  private sampleAccumulator = 0;

  private readonly sampleBuffer = new Float32Array(8192);
  private sampleCount = 0;

  /** 滤波器状态（两极点状态变量）。 */
  private filterLow = 0;
  private filterBand = 0;
  private lastOsc3 = 0;

  constructor(sampleRate = 44100) {
    this.sampleRateValue = sampleRate;
    this.cyclesPerSample = PAL.clockHz / sampleRate;
    this.noiseLfsr.fill(0x7fffff);
    this.reset();
  }

  get sampleRate(): number {
    return this.sampleRateValue;
  }

  setSampleRate(rate: number): void {
    this.sampleRateValue = rate;
    this.cyclesPerSample = PAL.clockHz / rate;
    this.sampleAccumulator = 0;
  }

  get elapsedCycles(): number {
    return this.cycles;
  }

  snapshot(): SidSnapshot {
    return {
      registers: this.registers.slice(),
      accumulators: this.accumulators.slice(),
      noiseLfsr: this.noiseLfsr.slice(),
      envelopes: this.envelopes.slice(),
      wrapped: this.wrapped.slice(),
      envelopeStates: this.envelopeStates.slice(),
      envelopeCounters: this.envelopeCounters.slice(),
      cycles: this.cycles,
      sampleRate: this.sampleRateValue,
      sampleAccumulator: this.sampleAccumulator,
      filterLow: this.filterLow,
      filterBand: this.filterBand,
      lastOsc3: this.lastOsc3,
    };
  }

  restore(state: SidSnapshot): void {
    this.registers.set(state.registers);
    this.accumulators.set(state.accumulators);
    this.noiseLfsr.set(state.noiseLfsr);
    this.envelopes.set(state.envelopes);
    this.wrapped.set(state.wrapped);
    this.envelopeStates.set(state.envelopeStates);
    this.envelopeCounters.set(state.envelopeCounters);
    this.cycles = state.cycles;
    this.setSampleRate(state.sampleRate);
    this.sampleAccumulator = state.sampleAccumulator;
    this.filterLow = state.filterLow;
    this.filterBand = state.filterBand;
    this.lastOsc3 = state.lastOsc3;
  }

  reset(): void {
    this.registers.fill(0);
    this.accumulators.fill(0);
    this.noiseLfsr.fill(0x7fffff);
    this.envelopes.fill(0);
    this.envelopeStates.fill(ENV_OFF);
    this.envelopeCounters.fill(0);
    this.cycles = 0;
    this.sampleAccumulator = 0;
    this.sampleCount = 0;
    this.filterLow = 0;
    this.filterBand = 0;
    this.lastOsc3 = 0;
  }

  read(address: number): number {
    const reg = address & 0x1f;
    switch (reg) {
      case 0x1b:
        return this.lastOsc3 & 0xff;
      case 0x1c:
        return this.envelopes[2]!;
      case 0x19:
      case 0x1a:
        return 0xff;
      default:
        return this.registers[reg]!;
    }
  }

  write(address: number, value: number): void {
    const reg = address & 0x1f;
    const byte = value & 0xff;
    const previous = this.registers[reg]!;
    this.registers[reg] = byte;

    if (reg <= 0x14) {
      const voice = Math.floor(reg / 7);
      const offset = reg % 7;
      if (offset === 4) {
        const gateBefore = (previous & 0x01) !== 0;
        const gateAfter = (byte & 0x01) !== 0;
        if (gateAfter && !gateBefore) {
          this.envelopeStates[voice] = ENV_ATTACK;
          this.envelopeCounters[voice] = 0;
        } else if (!gateAfter && gateBefore) {
          this.envelopeStates[voice] = ENV_RELEASE;
          this.envelopeCounters[voice] = 0;
        }
        if ((byte & 0x08) !== 0) this.accumulators[voice] = 0;
      }
    }
  }

  /** 推进给定周期数，生成落进采样缓冲的音频。 */
  tick(cycles: number): void {
    this.cycles += cycles;
    this.sampleAccumulator += cycles;
    while (this.sampleAccumulator >= this.cyclesPerSample) {
      this.sampleAccumulator -= this.cyclesPerSample;
      const sample = this.renderSample();
      if (this.sampleCount < this.sampleBuffer.length) {
        this.sampleBuffer[this.sampleCount++] = sample;
      }
    }
  }

  /** 取走自上次排空以来的采样；宿主应尽快消费这份副本。 */
  drainSamples(): Float32Array {
    const out = this.sampleBuffer.slice(0, this.sampleCount);
    this.sampleCount = 0;
    return out;
  }

  private renderSample(): number {
    const routing = this.registers[0x17]! & 0x0f;
    const voice3Off = (this.registers[0x18]! & 0x80) !== 0;
    let direct = 0;
    let filtered = 0;

    for (let voice = 0; voice < VOICES; voice++) {
      const output = this.advanceVoice(voice);
      if (voice === 2) this.lastOsc3 = output;
      if (voice === 2 && voice3Off) continue;
      if ((routing & (1 << voice)) !== 0) filtered += output;
      else direct += output;
    }

    let filterOutput = 0;
    const mode = this.registers[0x18]! & 0xf0;
    if (mode !== 0) filterOutput = this.runFilter(filtered);

    const volume = (this.registers[0x18]! & 0x0f) / 15;
    const mixed = ((direct + filterOutput) / (VOICES * 255)) * volume * 0.9;
    return Math.max(-1, Math.min(1, mixed));
  }

  private advanceVoice(voice: number): number {
    const base = voice * 7;
    const control = this.registers[base + 4]!;
    const frequency = this.registers[base]! | (this.registers[base + 1]! << 8);
    const previous = this.accumulators[voice]!;

    const raw = previous + frequency * this.cyclesPerSample;
    let accumulator = raw & ACCUMULATOR_MASK;
    this.wrapped[voice] = raw >= 0x1000000 ? 1 : 0;
    if ((control & 0x02) !== 0 && voice > 0 && this.wrapped[voice - 1] !== 0) {
      accumulator = 0;
      this.wrapped[voice] = 0;
    }

    if ((control & 0x08) !== 0) {
      accumulator = 0;
    }

    const bit19Set = (accumulator & 0x100000) !== 0;
    if (bit19Set && (previous & 0x100000) === 0) {
      const lfsr = this.noiseLfsr[voice]!;
      const feedback = ((lfsr >> 22) ^ (lfsr >> 17)) & 0x01;
      this.noiseLfsr[voice] = ((lfsr << 1) | feedback) & 0x7fffff;
    }

    this.accumulators[voice] = accumulator;
    this.advanceEnvelope(voice);

    const envelope = this.envelopes[voice]!;
    if (envelope === 0 || (control & 0xf0) === 0) return 0;

    const phase = (accumulator >> 12) & 0x0fff;
    let waveform = 0xff;
    let selected = false;

    if ((control & 0x10) !== 0) {
      selected = true;
      let trianglePhase = phase;
      if ((control & 0x04) !== 0) {
        const previousVoice = (voice + VOICES - 1) % VOICES;
        if ((this.accumulators[previousVoice]! & 0x800000) !== 0) trianglePhase ^= 0x800;
      }
      if ((trianglePhase & 0x800) !== 0) trianglePhase = 0x0fff - trianglePhase;
      waveform &= trianglePhase >> 3;
    }
    if ((control & 0x20) !== 0) {
      selected = true;
      waveform &= phase >> 4;
    }
    if ((control & 0x40) !== 0) {
      selected = true;
      const pulseWidth = this.registers[base + 2]! | ((this.registers[base + 3]! & 0x0f) << 8);
      waveform &= phase >= pulseWidth ? 0xff : 0x00;
    }
    if ((control & 0x80) !== 0) {
      selected = true;
      waveform &= (this.noiseLfsr[voice]! >> 15) & 0xff;
    }

    if (!selected) return 0;
    // 输出级是交流耦合的：先把 8 位波形中心化到 ±128
    return ((waveform - 128) * envelope) / 255;
  }

  private advanceEnvelope(voice: number): void {
    const base = voice * 7;
    const attackDecay = this.registers[base + 5]!;
    const sustainRelease = this.registers[base + 6]!;
    const state = this.envelopeStates[voice]!;
    if (state === ENV_OFF) return;

    const sustain = ((sustainRelease >> 4) & 0x0f) * 17;
    let level = this.envelopes[voice]!;
    let counter = this.envelopeCounters[voice]! + this.cyclesPerSample;

    switch (state) {
      case ENV_ATTACK: {
        const rate = ATTACK_RATES[attackDecay >> 4]!;
        while (counter >= rate && level < 255) {
          counter -= rate;
          level += 1;
        }
        if (level >= 255) {
          level = 255;
          this.envelopeStates[voice] = ENV_DECAY;
        }
        break;
      }
      case ENV_DECAY: {
        const rate = DECAY_RATES[attackDecay & 0x0f]!;
        while (counter >= rate && level > sustain) {
          counter -= rate;
          level = Math.max(sustain, level - 1);
        }
        if (level <= sustain) this.envelopeStates[voice] = ENV_SUSTAIN;
        break;
      }
      case ENV_SUSTAIN:
        level = sustain;
        counter = 0;
        break;
      case ENV_RELEASE: {
        const rate = DECAY_RATES[sustainRelease & 0x0f]!;
        while (counter >= rate && level > 0) {
          counter -= rate;
          level = Math.max(0, level - 1);
        }
        if (level <= 0) {
          level = 0;
          this.envelopeStates[voice] = ENV_OFF;
        }
        break;
      }
    }

    this.envelopes[voice] = level;
    this.envelopeCounters[voice] = counter;
  }

  private runFilter(input: number): number {
    const cutoff = this.registers[0x15]! | ((this.registers[0x16]! & 0x07) << 8);
    const normalized = cutoff / 2047;
    const frequency = 20 * Math.pow(600, normalized);
    const clamped = Math.min(frequency, this.sampleRateValue * 0.45);
    const f = 2 * Math.sin(Math.PI * clamped / this.sampleRateValue);
    const resonance = (this.registers[0x17]! >> 4) & 0x0f;
    const damping = 1.4 - resonance * 0.08;

    this.filterLow += f * this.filterBand;
    const high = input - this.filterLow - damping * this.filterBand;
    this.filterBand += f * high;

    const mode = this.registers[0x18]! & 0xf0;
    let output = 0;
    if ((mode & 0x10) !== 0) output += this.filterLow;
    if ((mode & 0x20) !== 0) output += this.filterBand * 0.6;
    if ((mode & 0x40) !== 0) output += high;
    return output;
  }
}
