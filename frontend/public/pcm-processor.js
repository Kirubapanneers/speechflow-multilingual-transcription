
class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.buffer = [];
    this.chunkSize = 1600; // 100 ms at 16 kHz
  }

  process(inputs) {
    const input = inputs[0];

    if (!input || !input[0]) {
      return true;
    }

    const samples = input[0];

    for (let i = 0; i < samples.length; i++) {
      this.buffer.push(samples[i]);
    }

    while (this.buffer.length >= this.chunkSize) {
      const chunk = this.buffer.splice(0, this.chunkSize);
      const pcm = new Int16Array(this.chunkSize);

      for (let i = 0; i < chunk.length; i++) {
        const sample = Math.max(-1, Math.min(1, chunk[i]));
        pcm[i] = sample < 0
          ? sample * 32768
          : sample * 32767;
      }

      this.port.postMessage(pcm.buffer, [pcm.buffer]);
    }

    return true;
  }
}

registerProcessor("pcm-processor", PCMProcessor);
