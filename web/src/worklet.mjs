class GituneCapture extends AudioWorkletProcessor {
  size = Math.round(sampleRate / 25)
  buffer = new Float32Array(this.size)
  cursor = 0

  process(inputs) {
    const channels = inputs[0]
    if (!channels?.length) return true
    for (let frame = 0; frame < channels[0].length; frame++) {
      let sum = 0
      for (const channel of channels) sum += channel[frame]
      this.buffer[this.cursor++] = sum / channels.length
      if (this.cursor === this.size) {
        this.port.postMessage(this.buffer, [this.buffer.buffer])
        this.buffer = new Float32Array(this.size)
        this.cursor = 0
      }
    }
    return true
  }
}
registerProcessor('gitune-capture', GituneCapture)
