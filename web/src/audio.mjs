import { encodeWav } from './wav.mjs'

export const emptyReadout = () => ({ seconds: 0, hz: null, bpm: null, pitch: [], tempos: [] })
const compressed = [
  { type: 'audio/mp4;codecs=mp4a.40.2', extension: 'm4a', label: 'AAC' },
  { type: 'audio/mp4', extension: 'm4a', label: 'MP4' },
  { type: 'audio/webm;codecs=opus', extension: 'webm', label: 'Opus' },
  { type: 'audio/ogg;codecs=opus', extension: 'ogg', label: 'Opus' },
]
export const compressedFormat = () => compressed.find(format => globalThis.MediaRecorder?.isTypeSupported(format.type))

export class AudioSession {
  constructor({ readout, update, saved, error }) {
    this.readout = readout
    this.update = update
    this.saved = saved
    this.error = error
    this.worker = new Worker('./analysis-worker.js', { type: 'module' })
    this.player = new Audio()
    this.player.preload = 'metadata'
    this.reviewEpoch = 0
    this.player.addEventListener('durationchange', () => this.publish())
    this.player.addEventListener('ended', () => this.leaveReview(0))
    this.player.addEventListener('seeked', () => this.requestReview(true))
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'live' && this.stream && !this.reviewing) this.readout(data.result)
      if (data.type === 'review') {
        this.reviewPending = false
        if (this.reviewing && data.id === this.reviewEpoch && data.result) this.readout(data.result)
        if (this.reviewAgain && this.reviewing) this.requestReview(true)
      }
    }
    this.timer = setInterval(() => {
      if (this.recording || this.reviewing) this.publish()
      if (!this.player.paused) this.requestReview()
    }, 80)
  }

  publish() {
    this.update({
      listening: Boolean(this.stream), recording: Boolean(this.recording), starting: Boolean(this.starting),
      saving: Boolean(this.saving), playing: !this.player.paused && !this.player.ended,
      position: this.player.currentTime || 0, duration: this.duration,
      elapsed: this.recording ? (performance.now() - this.recording.started) / 1000 : 0,
    })
  }

  get duration() {
    if (Number.isFinite(this.player.duration) && this.player.duration > 0) return this.player.duration
    return this.decodedDuration ?? 0
  }

  async listen() {
    if (this.stream) return
    if (this.starting) return this.starting
    this.starting = this.openMicrophone()
    this.publish()
    try { await this.starting }
    finally { this.starting = null; this.publish() }
  }

  async openMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext) {
      throw new Error('Microphone access needs HTTPS and a browser with Web Audio.')
    }
    this.context ??= new AudioContext()
    const resume = this.context.resume()
    const input = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    resume.catch(() => {})
    let stream
    try {
      stream = await input
      await resume
      if (this.closed) throw new Error('Audio session closed.')
      this.workletReady ??= this.context.audioWorklet.addModule('./capture.js')
        .catch(error => { this.workletReady = null; throw error })
      await this.workletReady
      if (this.closed) throw new Error('Audio session closed.')
      this.source = this.context.createMediaStreamSource(stream)
      this.capture = new AudioWorkletNode(this.context, 'gitune-capture')
      this.capture.port.onmessage = ({ data: pcm }) => {
        const take = this.recording
        if (take?.format === 'wav') {
          take.chunks.push(pcm)
          this.worker.postMessage({ type: 'live', pcm })
        } else this.worker.postMessage({ type: 'live', pcm }, [pcm.buffer])
      }
      this.worker.postMessage({ type: 'liveStart', rate: this.context.sampleRate })
      this.source.connect(this.capture)
      this.capture.connect(this.context.destination) // The worklet writes silence to the output.
      this.stream = stream
      for (const track of stream.getTracks()) track.addEventListener('ended', () => {
        this.stopListening()
        if (!this.closed) this.error(new Error('The microphone disconnected.'))
      }, { once: true })
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop())
      throw error
    }
  }

  stopListening() {
    if (this.recording) this.stopRecording()
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = null
    this.source?.disconnect()
    this.capture?.disconnect()
    if (this.capture) this.capture.port.close()
    this.capture = this.source = null
    if (!this.reviewing) this.readout(emptyReadout())
    this.publish()
  }

  async startRecording(preference) {
    if (this.recording || this.saving || this.starting) return
    this.leaveReview(this.player.currentTime)
    await this.listen()
    const codec = preference === 'compressed' ? compressedFormat() : null
    const take = { started: performance.now(), chunks: [], format: codec ? 'compressed' : 'wav' }
    if (codec) {
      take.recorder = new MediaRecorder(this.stream, { mimeType: codec.type, audioBitsPerSecond: 128000 })
      take.codec = codec
      take.recorder.ondataavailable = ({ data }) => { if (data.size) take.chunks.push(data) }
      take.recorder.onstop = () => this.finishRecording(take)
      take.recorder.onerror = ({ error }) => {
        this.error(error)
        if (this.recording === take) this.stopRecording()
      }
      take.recorder.start(1000)
    }
    this.recording = take
    this.publish()
  }

  stopRecording() {
    const take = this.recording
    if (!take) return
    this.recording = null
    this.saving = true
    this.publish()
    if (take.recorder?.state === 'recording') take.recorder.stop()
    else if (!take.recorder) void this.finishRecording(take)
  }

  async finishRecording(take) {
    try {
      if (!take.chunks.length) throw new Error('No audio was captured.')
      const blob = take.codec ? new Blob(take.chunks, { type: take.recorder.mimeType })
        : encodeWav(take.chunks, this.context.sampleRate)
      const name = 'Gitune ' + new Date().toISOString().replace(/[:.]/g, '-') + '.' + (take.codec?.extension ?? 'wav')
      if (!this.closed) await this.saved(blob, name)
    } catch (error) {
      this.error(error)
    } finally {
      this.saving = false
      this.publish()
    }
  }

  select(item) {
    this.leaveReview(0)
    if (this.url) URL.revokeObjectURL(this.url)
    this.decodedDuration = 0
    this.url = item ? URL.createObjectURL(item.blob) : null
    this.player.removeAttribute('src')
    if (this.url) this.player.src = this.url
    this.player.load()
    this.publish()
  }

  async play() {
    if (!this.url || this.saving) return
    if (!this.player.paused) {
      this.player.pause()
      this.publish()
      return
    }
    if (this.recording) { this.stopRecording(); return }
    this.resumeLive = Boolean(this.stream) || this.resumeLive
    this.reviewing = true
    this.stopListening()
    try {
      await this.player.play()
      this.publish()
      this.requestReview(true)
    } catch (error) {
      this.leaveReview(0)
      throw error
    }
  }

  seek(seconds) {
    if (!this.url || !this.duration) return
    this.player.currentTime = Math.max(0, Math.min(this.duration, seconds))
    this.publish()
  }

  async decode(blob) {
    if (blob.size > 100 * 1024 * 1024) throw new Error('Choose an audio file smaller than 100 MB for local analysis.')
    const decodeContext = new OfflineAudioContext(1, 1, 48000)
    const buffer = await decodeContext.decodeAudioData(await blob.arrayBuffer())
    if (!buffer.length) throw new Error('The audio file is empty.')
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
    const mono = new Float32Array(buffer.length)
    const scale = 1 / channels.length
    for (const channel of channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] * scale
    return { samples: mono, rate: buffer.sampleRate }
  }

  setReviewAudio(audio) {
    this.decodedDuration = audio.samples.length / audio.rate
    this.worker.postMessage({ type: 'open', ...audio }, [audio.samples.buffer])
    this.publish()
    this.requestReview(true)
  }

  requestReview(reset = false) {
    if (!this.reviewing) return
    if (reset) this.reviewEpoch++
    if (this.reviewPending) { this.reviewAgain ||= reset; return }
    this.reviewAgain = false
    this.reviewPending = true
    this.worker.postMessage({ type: 'review', id: this.reviewEpoch, reset, seconds: this.player.currentTime })
  }

  leaveReview(position) {
    this.player.pause()
    if (this.url && this.duration) this.player.currentTime = position
    if (this.reviewing) this.readout(emptyReadout())
    this.reviewing = false
    this.reviewEpoch++
    this.reviewAgain = false
    if (this.resumeLive && !this.closed) this.listen().catch(this.error)
    this.resumeLive = false
    this.publish()
  }

  close() {
    this.closed = true
    clearInterval(this.timer)
    this.stopListening()
    this.leaveReview(0)
    this.worker.terminate()
    void this.context?.close()
    if (this.url) URL.revokeObjectURL(this.url)
  }
}
