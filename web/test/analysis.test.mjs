import assert from 'node:assert/strict'
import test from 'node:test'
import { PCMAnalysis, PitchTracker, TempoDetector, TunerSmoother, harmonicCents, isHarmonic } from '../src/analysis.mjs'
import { encodeWav } from '../src/wav.mjs'

const tone = hz => Float32Array.from({ length: 800 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / 8000))
const bandMix = Float32Array.from({ length: 800 }, (_, i) => {
  const t = 2 * Math.PI * i / 8000
  return 0.45 * Math.sin(220 * t) + 0.4 * Math.sin(319 * t) + 0.15 * Math.sin(137 * t) + 0.1 * Math.sin(503 * t)
})

test('YIN finds the fundamental and harmonic hints are suppressed by default', () => {
  const x = Float32Array.from({ length: 800 }, (_, i) => {
    const t = 2 * Math.PI * i / 8000
    return 0.5 * Math.sin(110 * t) + 0.2 * Math.sin(220 * t)
  })
  const tracker = new PitchTracker()
  const { hz, hints } = tracker.detect(x, 0.38)
  assert.ok(Math.abs(hz - 110) < 1)
  assert.ok(!hints.some(hz => Math.abs(hz - 220) < 2))
  assert.deepEqual(tracker.detect(new Float32Array(800), 0), { hz: null, hints: [] })
})

test('harmonic matching uses orders 2-6 with a 25-cent tolerance and needs a fundamental', () => {
  assert.ok(isHarmonic(220, 110))
  assert.ok(isHarmonic(660, 220))
  assert.ok(isHarmonic(445, 220))
  assert.ok(Math.abs(harmonicCents(445, 220) - 19.6) < 1)
  assert.ok(!isHarmonic(319, 220))
  assert.ok(!isHarmonic(110, 220))
  assert.ok(!isHarmonic(440, null))
})

test('crowdedness enters after three frames and exits after eight clean frames', () => {
  const tracker = new PitchTracker()
  for (let i = 0; i < 2; i++) tracker.detect(bandMix, 0.4)
  assert.equal(tracker.crowded, false)
  tracker.detect(bandMix, 0.4)
  assert.equal(tracker.crowded, true)
  for (let i = 0; i < 7; i++) tracker.detect(tone(220), 0.4)
  assert.equal(tracker.crowded, true)
  tracker.detect(tone(220), 0.4)
  assert.equal(tracker.crowded, false)
})

test('crowded frames keep at most one persistent hint and reject one-frame flashes', () => {
  const tracker = new PitchTracker()
  let result
  for (let i = 0; i < 4; i++) result = tracker.detect(bandMix, 0.4)
  assert.equal(tracker.crowded, true)
  assert.ok(result.hints.length <= 1)
  const flash = Float32Array.from({ length: 800 }, (_, i) => 0.45 * Math.sin(2 * Math.PI * 220 * i / 8000) + 0.4 * Math.sin(2 * Math.PI * 700 * i / 8000))
  const brief = tracker.detect(flash, 0.4)
  assert.ok(!brief.hints.some(hz => Math.abs(hz - 700) < 20))
})

test('tuner rejects two-frame spikes, confirms sustained changes and glides gently', () => {
  const tuner = new TunerSmoother()
  assert.ok(Math.abs(tuner.update(110) - 110) < 0.001)
  tuner.update(220)
  tuner.update(220)
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(tuner.update(110) - 110) < 0.001)
  tuner.update(220)
  tuner.update(220)
  assert.ok(Math.abs(tuner.update(220) - 220) < 0.001)
  const drift = new TunerSmoother()
  drift.update(440)
  const next = drift.update(445)
  assert.ok(next > 440 && next < 441, `unexpected glide: ${next}`)
})

test('tuner holds the note across four dropouts and clears on the fifth', () => {
  const tuner = new TunerSmoother()
  tuner.update(440)
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(tuner.update(null) - 440) < 0.001)
  assert.equal(tuner.update(null), null)
})

test('PCMAnalysis smooths the tuner readout while Jam keeps the raw measurement', () => {
  const analyzer = new PCMAnalysis(8000)
  let expected = 440
  analyzer.tracker = { detect: () => ({ hz: expected, hints: [] }) }
  analyzer.pitchCount = 800
  analyzer.analyzePitch(false)
  assert.ok(Math.abs(analyzer.hz - 440) < 0.001)
  const jamPoints = analyzer.pitch.length
  expected = null
  for (let i = 0; i < 4; i++) {
    analyzer.analyzePitch(false)
    assert.ok(Math.abs(analyzer.hz - 440) < 0.001)
    assert.equal(analyzer.pitch.length, jamPoints)
  }
  analyzer.analyzePitch(false)
  assert.equal(analyzer.hz, null)
  assert.equal(analyzer.pitch.length, jamPoints)
})

test('tempo follows a 120 to 150 BPM change and goes blank after silence', () => {
  const tempo = new TempoDetector()
  let bpm
  for (let frame = 0; frame < 800; frame++) {
    const period = frame < 300 ? 25 : 20
    bpm = tempo.update(frame * 0.02, frame >= 650 ? 0 : 0.02 + (frame % period === 0 ? 0.2 : 0))
    if (frame === 299) assert.equal(bpm, 120)
    if (frame === 649) assert.equal(bpm, 150)
  }
  assert.equal(bpm, null)
})

test('streaming audio handles irregular chunks at 44.1 kHz', () => {
  const rate = 44100, analyzer = new PCMAnalysis(rate)
  const samples = Float32Array.from({ length: rate }, (_, i) => 0.2 * Math.sin(i / rate * 2 * Math.PI * 440))
  for (let i = 0; i < samples.length; i += 173) analyzer.consume(samples.subarray(i, i + 173))
  const result = analyzer.snapshot()
  assert.equal(result.seconds, 1)
  assert.ok(Math.abs(result.hz - 440) < 1)
  assert.ok(result.pitch.length > 10)
})

test('WAV output contains a mono PCM16 header and clipped samples', async () => {
  const wav = encodeWav([Float32Array.of(-2, 0, 2)], 48000)
  assert.equal(wav.type, 'audio/wav')
  const data = Buffer.from(await wav.arrayBuffer())
  assert.equal(data.toString('ascii', 0, 4), 'RIFF')
  assert.equal(data.toString('ascii', 8, 12), 'WAVE')
  assert.equal(data.readUInt16LE(22), 1)
  assert.equal(data.readUInt32LE(24), 48000)
  assert.equal(data.readUInt32LE(40), 6)
  assert.deepEqual([44, 46, 48].map(offset => data.readInt16LE(offset)), [-32768, 0, 32767])
})
