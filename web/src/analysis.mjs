// Ports of PitchDetector, LivePitchTracker, TunerSmoother and TempoDetector.
export const notes = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export const colors = ['#FF997D', '#F7BE7A', '#F3D773', '#D5E97F', '#9DEB86', '#77E7AA',
  '#68E5CA', '#6DD9F0', '#80BCFA', '#A4A7FF', '#C494FA', '#F397D4']
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
export const midi = (hz, a4) => 69 + 12 * Math.log2(hz / a4)
export const pitchClass = n => ((n % 12) + 12) % 12

const rate = 8000, windowSize = 800, fftSize = 2048
const hann = Float64Array.from({ length: windowSize }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (windowSize - 1)))
const cos = Float64Array.from({ length: fftSize / 2 }, (_, i) => Math.cos(-2 * Math.PI * i / fftSize))
const sin = Float64Array.from(cos, (_, i) => Math.sin(-2 * Math.PI * i / fftSize))
const order = Uint16Array.from({ length: fftSize }, (_, index) => {
  let reverse = 0
  for (let bit = fftSize / 2; bit; bit >>= 1, index >>= 1) if (index & 1) reverse |= bit
  return reverse
})
const centsApart = (a, b) => 1200 * Math.abs(Math.log2(a / b))

export class PitchTracker {
  recent = 0
  fallback = null
  confirmations = 0
  raw = new Float64Array(224)
  difference = new Float64Array(224)
  real = new Float64Array(fftSize)
  imag = new Float64Array(fftSize)
  power = new Float64Array(fftSize / 2)

  periodic(samples) {
    const maxLag = Math.floor(rate / 36), count = samples.length - maxLag - 1
    let total = 0
    this.difference[0] = 1
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sum = 0
      for (let i = 0; i < count; i++) sum += (samples[i] - samples[i + lag]) ** 2
      this.raw[lag] = sum
      total += sum
      this.difference[lag] = total > 0 ? sum * lag / total : 1
    }
    let lag = Math.floor(rate / 1150)
    while (lag < maxLag && this.difference[lag] >= 0.16) lag++
    if (lag >= maxLag) return null
    while (lag < maxLag && this.difference[lag + 1] < this.difference[lag]) lag++
    const left = this.raw[lag - 1], center = this.raw[lag], right = this.raw[lag + 1]
    const curvature = left - 2 * center + right
    const shift = curvature > 0 ? clamp(0.5 * (left - right) / curvature, -1, 1) : 0
    return rate / (lag + shift)
  }

  spectrum(samples, periodic) {
    const { real, imag, power } = this
    real.fill(0)
    imag.fill(0)
    const mean = samples.reduce((a, b) => a + b, 0) / windowSize
    for (let i = 0; i < windowSize; i++) real[order[i]] = (samples[i] - mean) * hann[i]
    for (let span = 2; span <= fftSize; span *= 2) {
      const half = span / 2
      for (let j = 0; j < half; j++) {
        const phase = j * fftSize / span
        for (let left = j; left < fftSize; left += span) {
          const right = left + half
          const r = cos[phase] * real[right] - sin[phase] * imag[right]
          const q = sin[phase] * real[right] + cos[phase] * imag[right]
          real[right] = real[left] - r
          imag[right] = imag[left] - q
          real[left] += r
          imag[left] += q
        }
      }
    }
    const low = Math.floor(36 * fftSize / rate), high = Math.floor(1150 * fftSize / rate)
    const shoulder = Math.floor(fftSize * 2 / windowSize)
    for (let i = low - shoulder; i <= high + shoulder; i++) power[i] = real[i] ** 2 + imag[i] ** 2
    const sorted = power.slice(low, high + 1).sort()
    const minimum = Math.max(sorted[sorted.length >> 1] * 16, sorted.at(-1) * 0.008)
    const peaks = []
    for (let i = low; i <= high; i++) {
      const peak = power[i]
      if (peak <= minimum || peak <= power[i - 1] || peak < power[i + 1] ||
          peak < 4 * Math.max(power[i - shoulder], power[i + shoulder])) continue
      const left = Math.log(Math.max(1e-30, power[i - 1]))
      const center = Math.log(peak), right = Math.log(Math.max(1e-30, power[i + 1]))
      const curvature = left - 2 * center + right
      const offset = Math.abs(curvature) < 1e-12 ? 0 : clamp(0.5 * (left - right) / curvature, -0.5, 0.5)
      const hz = (i + offset) * rate / fftSize
      if (periodic === null || centsApart(hz, periodic) >= 50) peaks.push({ hz, power: peak })
    }
    return peaks.sort((a, b) => b.power - a.power).slice(0, periodic === null ? 3 : 2)
  }

  detect(samples, rms) {
    this.recent += (rms - this.recent) * (rms > this.recent ? 0.10 : 0.04)
    if (rms < clamp(this.recent * 0.025, 0.00012, 0.002)) {
      this.fallback = null
      this.confirmations = 0
      return { hz: null, hints: [] }
    }
    const periodic = this.periodic(samples)
    const peaks = this.spectrum(samples, periodic)
    let hz = periodic
    if (periodic === null && peaks.length && (peaks.length === 1 || peaks[0].power >= 4 * peaks[1].power)) {
      const candidate = peaks[0].hz
      this.confirmations = this.fallback !== null && centsApart(candidate, this.fallback) < 50 ? this.confirmations + 1 : 1
      this.fallback = candidate
      if (this.confirmations >= 3) hz = candidate
    } else {
      this.fallback = null
      this.confirmations = 0
    }
    return { hz, hints: peaks.map(peak => peak.hz).filter(hint => hz === null || centsApart(hint, hz) >= 50) }
  }
}

export class TunerSmoother {
  older = 0
  newer = 0
  displayed = null
  misses = 0

  update(hz) {
    if (hz === null) {
      if (++this.misses >= 3) this.displayed = null
    } else {
      this.misses = 0
      const pitch = Math.log2(hz)
      if (this.displayed === null) {
        this.older = pitch
        this.displayed = pitch
      } else {
        const median = clamp(pitch, Math.min(this.older, this.newer), Math.max(this.older, this.newer))
        const confirmed = Math.abs(pitch - median) * 1200 < 50 && Math.abs(this.newer - median) * 1200 < 50
        this.older = this.newer
        if (Math.abs(median - this.displayed) * 1200 < 50) this.displayed += 0.30 * (median - this.displayed)
        else if (confirmed) this.displayed = median
      }
      this.newer = pitch
    }
    return this.displayed === null ? null : 2 ** this.displayed
  }
}

export class TempoDetector {
  onsets = []
  smooth = 0
  lastAttack = -Infinity
  bpm = null
  candidate = null
  confirmations = 0
  misses = 0
  tick = 0

  update(seconds, rms) {
    const attack = Math.max(0, rms - this.smooth)
    this.smooth += (rms - this.smooth) * 0.12
    if (attack > 0.0006) this.lastAttack = seconds
    if (seconds - this.lastAttack > 1.5) {
      this.bpm = this.candidate = null
      this.confirmations = this.misses = this.onsets.length = 0
    }
    if (this.onsets.length === 320) this.onsets.shift()
    this.onsets.push(attack)
    if (++this.tick % 5) return this.bpm
    const estimate = this.estimate()
    if (estimate === null) {
      if (++this.misses >= 5) {
        this.bpm = this.candidate = null
        this.confirmations = 0
      }
    } else {
      this.misses = 0
      this.confirmations = this.candidate === estimate ? this.confirmations + 1 : 1
      this.candidate = estimate
      if (this.confirmations >= 3) this.bpm = estimate
    }
    return this.bpm
  }

  estimate() {
    if (this.onsets.length < 100 || Math.max(...this.onsets) < 0.0006) return null
    const scores = new Float64Array(61)
    let best = 0, lag = 0
    for (let offset = 14; offset <= 60; offset++) {
      const count = this.onsets.length - offset
      let x = 0, y = 0, xy = 0, xx = 0, yy = 0
      for (let i = 0; i < count; i++) {
        const a = this.onsets[i], b = this.onsets[i + offset]
        x += a
        y += b
        xy += a * b
        xx += a * a
        yy += b * b
      }
      const vx = xx - x * x / count, vy = yy - y * y / count
      const score = vx > 0 && vy > 0 ? (xy - x * y / count) / Math.sqrt(vx * vy) : 0
      scores[offset] = score
      if (score > best) { best = score; lag = offset }
    }
    if (best < 0.2) return null
    while (3000 / lag > 155 && lag * 2 <= 60 && scores[lag * 2] >= best * 0.7) {
      lag *= 2
      best = scores[lag]
    }
    while (3000 / lag < 80 && Math.floor(lag / 2) >= 14 && scores[Math.floor(lag / 2)] >= best * 0.7) {
      lag = Math.floor(lag / 2)
      best = scores[lag]
    }
    const left = scores[lag - 1], right = scores[lag + 1] ?? 0
    const curvature = left - 2 * best + right
    const shift = curvature > 1e-6 ? clamp(0.5 * (left - right) / curvature, -1, 1) : 0
    return clamp(Math.round(3000 / (lag + shift)), 40, 240)
  }
}

export class PCMAnalysis {
  tracker = new PitchTracker()
  tuner = new TunerSmoother()
  tempo = new TempoDetector()
  ring = new Float64Array(windowSize)
  window = new Float64Array(windowSize)
  frames = 0
  cursor = 0
  filled = 0
  phase = 0
  block = 0
  ticks = 0
  groupSum = 0
  groupCount = 0
  sum = 0
  squares = 0
  pitchSum = 0
  pitchSquares = 0
  pitchCount = 0
  pitch = []
  tempos = []
  hz = null
  bpm = null

  constructor(sampleRate, origin = 0, review = false) {
    this.rate = sampleRate
    this.origin = origin
    this.review = review
    this.blockSize = Math.floor(sampleRate / 50)
  }

  consume(pcm) {
    for (const value of pcm) {
      const sample = Number.isFinite(value) ? value : 0
      this.frames++
      this.block++
      this.sum += sample
      this.squares += sample * sample
      this.groupSum += sample
      this.groupCount++
      this.phase += rate
      if (this.phase >= this.rate) {
        this.phase -= this.rate
        const average = this.groupSum / this.groupCount
        this.ring[this.cursor % windowSize] = average
        this.cursor++
        this.groupSum = this.groupCount = 0
        this.pitchSum += average
        this.pitchSquares += average ** 2
        this.pitchCount++
        if (this.review && this.cursor >= windowSize && this.cursor % 400 === 0) this.analyzePitch(true)
      }
      if (this.block < this.blockSize) continue
      const seconds = this.seconds
      this.bpm = this.tempo.update(seconds, Math.sqrt(Math.max(0, this.squares / this.block - (this.sum / this.block) ** 2)))
      this.tempos.push({ seconds, bpm: this.bpm })
      if (!this.review && this.cursor >= windowSize && this.ticks % 2 === 0) this.analyzePitch(false)
      this.ticks++
      this.block = this.sum = this.squares = this.pitchSum = this.pitchSquares = this.pitchCount = 0
      while (this.pitch[0]?.seconds < seconds - 12) this.pitch.shift()
      while (this.tempos[0]?.seconds < seconds - 30) this.tempos.shift()
    }
  }

  get seconds() { return this.origin + this.frames / this.rate }

  analyzePitch(review) {
    let sum = 0, squares = 0
    for (let i = 0; i < windowSize; i++) {
      const sample = this.ring[(this.cursor + i) % windowSize]
      this.window[i] = sample
      sum += sample
      squares += sample ** 2
    }
    const count = review ? windowSize : this.pitchCount
    const mean = (review ? sum : this.pitchSum) / count
    const rms = Math.sqrt(Math.max(0, (review ? squares : this.pitchSquares) / count - mean ** 2))
    const { hz, hints } = this.tracker.detect(this.window, rms)
    const seconds = this.seconds
    this.hz = this.tuner.update(hz)
    for (const hint of hints) this.pitch.push({ seconds, hz: hint, estimated: true })
    if (hz !== null) this.pitch.push({ seconds, hz, estimated: false })
  }

  snapshot(seconds = this.seconds) {
    return { seconds, hz: this.hz, bpm: this.bpm, pitch: this.pitch, tempos: this.tempos }
  }
}
