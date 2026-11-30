import Foundation

public struct PitchPoint: Sendable, Equatable {
  public let seconds: Double
  public let hz: Double?
  public let estimated: Bool
  public init(seconds: Double, hz: Double?, estimated: Bool = false) {
    self.seconds = seconds
    self.hz = hz
    self.estimated = estimated
  }
}
public struct PitchResult: Sendable {
  public let tunerHz: Double?
  public let hints: [Double]
  public init(tunerHz: Double?, hints: [Double]) {
    self.tunerHz = tunerHz
    self.hints = hints
  }
}

public struct PitchDetector {
  let rate: Int
  let maxLag: Int
  let minLag: Int
  var difference: [Double]
  var raw: [Double]
  public init(rate: Int = 8_000) {
    self.rate = rate
    maxLag = rate / 36
    minLag = rate / 1150
    difference = Array(repeating: 0, count: rate / 36 + 2)
    raw = Array(repeating: 0, count: rate / 36 + 2)
  }
  public mutating func detect(_ x: [Double]) -> Double? {
    let length = x.count - maxLag - 1
    guard length > 0 else { return nil }
    var total = 0.0
    difference[0] = 1
    for lag in 1...maxLag + 1 {
      var sum = 0.0
      for i in 0..<length {
        let d = x[i] - x[i + lag]
        sum += d * d
      }
      raw[lag] = sum
      total += sum
      difference[lag] = total > 0 ? sum * Double(lag) / total : 1
    }
    var lag = minLag
    while lag < maxLag && difference[lag] >= 0.16 { lag += 1 }
    guard lag < maxLag else { return nil }
    while lag < maxLag && difference[lag + 1] < difference[lag] { lag += 1 }
    let l = raw[lag - 1]
    let c = raw[lag]
    let r = raw[lag + 1]
    let curv = l - 2 * c + r
    let shift = curv > 0 ? min(1, max(-1, 0.5 * (l - r) / curv)) : 0
    return Double(rate) / (Double(lag) + shift)
  }
}

public struct TempoDetector {
  private var onset = [Double](), smooth = 0.0, last = Double.nan, lastOnset = Double.nan,
    bpm: Int?, candidate: Int?, candidateFrames = 0, misses = 0, tick = 0
  public init() {}
  public mutating func reset() {
    onset = []
    smooth = 0
    last = .nan
    lastOnset = .nan
    bpm = nil
    candidate = nil
    candidateFrames = 0
    misses = 0
    tick = 0
  }
  public mutating func update(seconds: Double, rms: Double) -> Int? {
    if last.isNaN || seconds < last || seconds - last > 0.1 { reset() }
    last = seconds
    let attack = max(0, rms - smooth)
    smooth += (rms - smooth) * 0.12
    if attack > 0.0006 { lastOnset = seconds }
    if !lastOnset.isNaN && seconds - lastOnset > 1.5 {
      bpm = nil
      candidate = nil
      candidateFrames = 0
      misses = 0
      onset = []
    }
    if onset.count == 320 { onset.removeFirst() }
    onset.append(attack)
    tick += 1
    guard tick % 5 == 0 else { return bpm }
    guard let estimate = estimate() else {
      misses += 1
      if misses >= 5 {
        bpm = nil
        candidate = nil
        candidateFrames = 0
      }
      return bpm
    }
    misses = 0
    if candidate == estimate {
      candidateFrames += 1
    } else {
      candidate = estimate
      candidateFrames = 1
    }
    if candidateFrames >= 3 { bpm = candidate }
    return bpm
  }
  private func estimate() -> Int? {
    let minLag = 14
    let maxLag = 60
    guard onset.count >= 100, onset.max() ?? 0 >= 0.0006 else { return nil }
    var scores = [Double](repeating: 0, count: maxLag - minLag + 1)
    var bestLag = 0
    var best = 0.0
    for lag in minLag...maxLag {
      let n = onset.count - lag
      var sx = 0.0
      var sy = 0.0
      var sxy = 0.0
      var sxx = 0.0
      var syy = 0.0
      for i in 0..<n {
        let x = onset[i]
        let y = onset[i + lag]
        sx += x
        sy += y
        sxy += x * y
        sxx += x * x
        syy += y * y
      }
      let cov = sxy - sx * sy / Double(n)
      let vx = sxx - sx * sx / Double(n)
      let vy = syy - sy * sy / Double(n)
      let score = vx > 0 && vy > 0 ? cov / sqrt(vx * vy) : 0
      scores[lag - minLag] = score
      if score > best {
        best = score
        bestLag = lag
      }
    }
    guard best >= 0.20 else { return nil }
    var lag = bestLag
    var score = best
    while 60 / (Double(lag) * 0.02) > 155 && lag * 2 <= maxLag {
      let slower = scores[lag * 2 - minLag]
      if slower < score * 0.70 { break }
      lag *= 2
      score = slower
    }
    while 60 / (Double(lag) * 0.02) < 80 && lag / 2 >= minLag {
      let faster = scores[lag / 2 - minLag]
      if faster < score * 0.70 { break }
      lag /= 2
      score = faster
    }
    let i = lag - minLag
    let left = i > 0 ? scores[i - 1] : 0
    let right = i < scores.count - 1 ? scores[i + 1] : 0
    let curv = left - 2 * score + right
    let shift = curv > 1e-6 ? min(1, max(-1, 0.5 * (left - right) / curv)) : 0
    return min(240, max(40, Int((60 / ((Double(lag) + shift) * 0.02)).rounded())))
  }
}

public struct LivePitchTracker {
  private var pitch = PitchDetector()
  private var recentRMS = 0.0
  private var fallback: Double?
  private var fallbackFrames = 0
  private let window = (0..<800).map { 0.5 - 0.5 * cos(2 * Double.pi * Double($0) / 799) }

  public init() {}

  public mutating func detect(_ samples: [Double], rms: Double) -> PitchResult {
    recentRMS += (rms - recentRMS) * (rms > recentRMS ? 0.10 : 0.04)
    guard samples.count == 800, rms >= min(0.002, max(0.00012, recentRMS * 0.025)) else {
      fallback = nil
      fallbackFrames = 0
      return PitchResult(tunerHz: nil, hints: [])
    }
    let periodic = pitch.detect(samples)
    let peaks = spectrum(samples, excluding: periodic)
    var detected = periodic
    if periodic == nil, let first = peaks.first,
      peaks.count == 1 || first.power >= 4 * peaks[1].power
    {
      fallbackFrames =
        fallback.map { abs(log2(first.hz / $0)) * 1200 < 50 } == true ? fallbackFrames + 1 : 1
      fallback = first.hz
      if fallbackFrames >= 3 { detected = first.hz }
    } else {
      fallback = nil
      fallbackFrames = 0
    }
    return PitchResult(
      tunerHz: detected,
      hints: peaks.map(\.hz).filter { hz in
        guard periodic == nil, let detected else { return true }
        return abs(log2(hz / detected)) * 1200 >= 50
      })
  }

  private func spectrum(_ samples: [Double], excluding periodic: Double?) -> [(
    hz: Double, power: Double
  )] {
    let size = 2048
    let mean = samples.reduce(0, +) / 800
    var real = Array(repeating: 0.0, count: size)
    var imag = real
    var reverse = 0
    for i in 0..<size {
      if i < 800 { real[reverse] = (samples[i] - mean) * window[i] }
      var bit = size / 2
      while bit > 0 && reverse & bit != 0 {
        reverse ^= bit
        bit >>= 1
      }
      reverse ^= bit
    }
    var span = 2
    while span <= size {
      let half = span / 2
      for j in 0..<half {
        let phase = -2 * Double.pi * Double(j) / Double(span)
        let cosine = cos(phase)
        let sine = sin(phase)
        for start in stride(from: j, to: size, by: span) {
          let right = start + half
          let r = cosine * real[right] - sine * imag[right]
          let q = sine * real[right] + cosine * imag[right]
          real[right] = real[start] - r
          imag[right] = imag[start] - q
          real[start] += r
          imag[start] += q
        }
      }
      span *= 2
    }
    let low = 36 * size / 8000
    let high = 1150 * size / 8000
    let shoulder = 2 * size / 800
    var power = Array(repeating: 0.0, count: high + shoulder + 1)
    for i in (low - shoulder)...(high + shoulder) {
      power[i] = real[i] * real[i] + imag[i] * imag[i]
    }
    let sorted = power[low...high].sorted()
    let minimum = max(sorted[sorted.count / 2] * 16, sorted[sorted.count - 1] * 0.008)
    var peaks: [(hz: Double, power: Double)] = []
    for i in low...high {
      let peak = power[i]
      guard peak > minimum, peak > power[i - 1], peak >= power[i + 1],
        peak >= 4 * max(power[i - shoulder], power[i + shoulder])
      else { continue }
      let left = log(max(power[i - 1], 1e-30))
      let center = log(peak)
      let right = log(max(power[i + 1], 1e-30))
      let curvature = left - 2 * center + right
      let offset =
        abs(curvature) < 1e-12 ? 0 : min(0.5, max(-0.5, 0.5 * (left - right) / curvature))
      let hz = (Double(i) + offset) * 8000 / Double(size)
      if let periodic, abs(log2(hz / periodic)) < 1.0 / 24 { continue }
      peaks.append((hz, peak))
    }
    return Array(peaks.sorted { $0.power > $1.power }.prefix(periodic == nil ? 3 : 2))
  }
}

public struct TunerSmoother {
  private var older = 0.0
  private var newer = 0.0
  private var displayed: Double?
  private var misses = 0
  public init() {}

  public mutating func update(_ hz: Double?) -> Double? {
    guard let hz else {
      misses += 1
      if misses >= 3 { displayed = nil }
      return displayed.map(exp2)
    }
    misses = 0
    let pitch = log2(hz)
    if let last = displayed {
      let median = min(max(pitch, min(older, newer)), max(older, newer))
      let confirmed = abs(pitch - median) * 1200 < 50 && abs(newer - median) * 1200 < 50
      older = newer
      displayed =
        abs(median - last) * 1200 >= 50
        ? (confirmed ? median : last) : last + 0.30 * (median - last)
    } else {
      older = pitch
      displayed = pitch
    }
    newer = pitch
    return displayed.map(exp2)
  }
}

public func midi(_ hz: Double, a4: Int = 440) -> Double { 69 + 12 * log2(hz / Double(a4)) }
