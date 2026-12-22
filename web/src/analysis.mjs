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

/** Distance in cents to the nearest low integer multiple of a credible fundamental. */
export function harmonicCents(hz, fundamental) {
  if (!fundamental || hz <= fundamental) return Infinity
  let nearest = Infinity
  for (let order = 2; order <= 6; order++) nearest = Math.min(nearest, centsApart(hz, order * fundamental))
  return nearest
}

export const isHarmonic = (hz, fundamental) => harmonicCents(hz, fundamental) <= 25

export class PitchTracker {
  recent = 0
  fallback = null
  confirmations = 0
  fallbackConfirmed = false
  periodicity = 1
  median = 0
  strongest = 0
  fundamental = null
  crowded = false
  crowdedFrames = 0
  cleanFrames = 0
  hintHistory = []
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
    if (lag >= maxLag) { this.periodicity = 1; return null }
    while (lag < maxLag && this.difference[lag + 1] < this.difference[lag]) lag++
    this.periodicity = this.difference[lag]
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
    this.median = sorted[sorted.length >> 1]
    this.strongest = sorted.at(-1)
    const minimum = Math.max(this.median * 16, this.strongest * 0.008)
    const peaks = []
    for (let i = low; i <= high; i++) {
      const peak = power[i]
      const local = Math.max(power[i - shoulder], power[i + shoulder])
      if (peak <= minimum || peak <= power[i - 1] || peak < power[i + 1] || peak < 4 * local) continue
      const left = Math.log(Math.max(1e-30, power[i - 1]))
      const center = Math.log(peak), right = Math.log(Math.max(1e-30, power[i + 1]))
      const curvature = left - 2 * center + right
      const offset = Math.abs(curvature) < 1e-12 ? 0 : clamp(0.5 * (left - right) / curvature, -0.5, 0.5)
      const hz = (i + offset) * rate / fftSize
      if (periodic === null || centsApart(hz, periodic) >= 50) peaks.push({ hz, power: peak, prominence: peak / Math.max(1e-30, local) })
    }
    return peaks.sort((a, b) => b.power - a.power).slice(0, periodic === null ? 3 : 2)
  }

  detect(samples, rms) {
    this.recent += (rms - this.recent) * (rms > this.recent ? 0.10 : 0.04)
    if (rms < clamp(this.recent * 0.025, 0.00012, 0.002)) {
      this.fallback = null
      this.confirmations = 0
      this.fallbackConfirmed = false
      this.periodicity = 1
      return { hz: null, hints: [] }
    }
    const periodic = this.periodic(samples)
    const peaks = this.spectrum(samples, periodic)
    let mainHz = periodic
    this.fallbackConfirmed = false
    if (periodic === null && peaks.length && (peaks.length === 1 || peaks[0].power >= 4 * peaks[1].power)) {
      const candidate = peaks[0].hz
      this.confirmations = this.fallback !== null && centsApart(candidate, this.fallback) < 50 ? this.confirmations + 1 : 1
      this.fallback = candidate
      if (this.confirmations >= 3) { mainHz = candidate; this.fallbackConfirmed = true }
    } else {
      this.fallback = null
      this.confirmations = 0
    }
    this.fundamental = periodic !== null || this.fallbackConfirmed ? mainHz : null
    const candidates = peaks
      .filter(peak => mainHz === null || centsApart(peak.hz, mainHz) >= 50)
      .filter(peak => !isHarmonic(peak.hz, this.fundamental))
    this.hintHistory.push(candidates.map(peak => peak.hz))
    if (this.hintHistory.length > 3) this.hintHistory.shift()
    this.updateCrowdedness(peaks)
    if (!this.crowded) return { hz: mainHz, hints: candidates.map(peak => peak.hz) }
    const confident = periodic !== null ? this.periodicity < 0.10 : this.fallbackConfirmed
    const strict = peak => peak.power >= 64 * this.median && peak.power >= 0.1 * this.strongest
    const persistent = hz => this.hintHistory.filter(frame => frame.some(value => centsApart(value, hz) < 50)).length >= 2
    let hz = confident ? mainHz : null
    let extra = null
    for (const peak of candidates) {
      if (!strict(peak) || !persistent(peak.hz)) continue
      extra = peak.hz
      break
    }
    if (hz === null && extra !== null) { hz = extra; extra = null }
    return { hz, hints: extra === null ? [] : [extra] }
  }

  updateCrowdedness(peaks) {
    const floor = this.median / Math.max(this.strongest, 1e-30)
    const competitors = peaks.filter(peak =>
      peak.power >= this.strongest * 0.25 && !isHarmonic(peak.hz, this.fundamental)).length
    const crowdedNow = floor > 0.06 || competitors > 0 || (this.periodicity >= 0.10 && peaks.length > 1)
    this.crowdedFrames = crowdedNow ? this.crowdedFrames + 1 : 0
    this.cleanFrames = crowdedNow ? 0 : this.cleanFrames + 1
    if (!this.crowded && this.crowdedFrames >= 3) this.crowded = true
    else if (this.crowded && this.cleanFrames >= 8) this.crowded = false
  }
}

/**
 * Smooths the tuner readout without changing the pitch samples plotted in Jam.
 * Five-reading median, gentle 15% glide, three-frame note-change confirmation
 * and a five-frame dropout hold.
 */
export class TunerSmoother {
  history = []
  displayed = null
  misses = 0

  reset() {
    this.history = []
    this.displayed = null
    this.misses = 0
  }

  update(hz) {
    if (hz === null) {
      if (++this.misses >= 5) this.reset()
      return this.displayed === null ? null : 2 ** this.displayed
    }
    this.misses = 0
    const pitch = Math.log2(hz)
    this.history.push(pitch)
    if (this.history.length > 5) this.history.shift()
    const sorted = [...this.history].sort((a, b) => a - b)
    const median = sorted[sorted.length >> 1]
    const last = this.displayed
    const recent = this.history.slice(-3)
    const target = recent[recent.length - 1]
    const confirmed = recent.length === 3 && recent.every(value => Math.abs(value - target) * 1200 < 50)
    const next = last === null ? median
      : Math.abs(median - last) * 1200 < 50 ? last + 0.15 * (median - last)
      : confirmed ? median
      : last
    this.displayed = next
    return 2 ** next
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
    // The Tuner smooths the Jam main measurement gently to steady the needle.
    this.hz = this.tuner.update(hz)
    for (const hint of hints) this.pitch.push({ seconds, hz: hint, estimated: true })
    if (hz !== null) this.pitch.push({ seconds, hz, estimated: false })
  }

  snapshot(seconds = this.seconds) {
    return { seconds, hz: this.hz, bpm: this.bpm, pitch: this.pitch, tempos: this.tempos }
  }
}
