import assert from 'node:assert/strict'
import test from 'node:test'
import { PCMAnalysis, PitchTracker, TempoDetector, TunerSmoother } from '../src/analysis.mjs'
import { encodeWav } from '../src/wav.mjs'

test('YIN finds the fundamental and FFT supplies a separate harmonic', () => {
  const x = Float32Array.from({ length: 800 }, (_, i) => {
    const t = 2 * Math.PI * i / 8000
    return 0.5 * Math.sin(110 * t) + 0.2 * Math.sin(220 * t)
  })
  const tracker = new PitchTracker()
  const { hz, hints } = tracker.detect(x, 0.38)
  assert.ok(Math.abs(hz - 110) < 1)
  assert.ok(hints.some(hz => Math.abs(hz - 220) < 2))
  assert.deepEqual(tracker.detect(new Float32Array(800), 0), { hz: null, hints: [] })
})

test('tuner ignores a one-frame octave jump and clears after three missed readings', () => {
  const tuner = new TunerSmoother()
  for (const hz of [110, 220, 110, null, null]) assert.ok(Math.abs(tuner.update(hz) - 110) < 0.001)
  assert.equal(tuner.update(null), null)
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
