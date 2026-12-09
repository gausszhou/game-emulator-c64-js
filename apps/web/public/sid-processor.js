class SidProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = 32768;
    this.buffer = new Float32Array(this.capacity);
    this.readIndex = 0;
    this.writeIndex = 0;
    this.available = 0;

    this.port.onmessage = (event) => {
      const samples = event.data;
      for (let i = 0; i < samples.length; i++) {
        if (this.available >= this.capacity) break;
        this.buffer[this.writeIndex] = samples[i];
        this.writeIndex = (this.writeIndex + 1) % this.capacity;
        this.available++;
      }
    };
  }

  process(inputs, outputs) {
    const output = outputs[0][0];
    for (let i = 0; i < output.length; i++) {
      if (this.available > 0) {
        output[i] = this.buffer[this.readIndex];
        this.readIndex = (this.readIndex + 1) % this.capacity;
        this.available--;
      } else {
        output[i] = 0;
      }
    }
    return true;
  }
}

registerProcessor("sid-processor", SidProcessor);
