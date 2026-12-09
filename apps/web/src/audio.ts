/**
 * 浏览器音频输出：把核心生成的采样推进 AudioWorklet 的环形缓冲。
 *
 * AudioContext 必须由用户手势启动；采样率以实际上下文为准，
 * 启动后要同步给 SID，避免音高偏移。
 */
export class AudioOutput {
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private muted = false;
  private starting = false;

  get started(): boolean {
    return this.context !== null;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  async start(): Promise<number> {
    if (!this.context) {
      if (this.starting) throw new Error("音频正在启动");
      this.starting = true;
      const context = new AudioContext({ sampleRate: 44100, latencyHint: "interactive" });
      try {
        const moduleUrl = new URL("sid-processor.js", document.baseURI).href;
        await context.audioWorklet.addModule(moduleUrl);

        const node = new AudioWorkletNode(context, "sid-processor", {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
        const gain = context.createGain();
        gain.gain.value = this.muted ? 0 : 1;
        node.connect(gain);
        gain.connect(context.destination);

        this.context = context;
        this.node = node;
        this.gain = gain;
      } catch (error) {
        this.context = null;
        this.node = null;
        this.gain = null;
        void context.close();
        throw error;
      } finally {
        this.starting = false;
      }
    }

    await this.context.resume();
    return this.context.sampleRate;
  }

  push(samples: Float32Array): void {
    if (!this.node || samples.length === 0) return;
    this.node.port.postMessage(samples, [samples.buffer]);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gain) this.gain.gain.value = muted ? 0 : 1;
  }
}
